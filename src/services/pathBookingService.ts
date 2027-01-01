import { v2PathBookingService, type V2BookingType, type V2PathBookingRequest } from './v2PathBookingService';
import {
  MANDIR_FIXED_ADDRESS,
  canAutoApprovePathBooking,
  getLocalTodayDateKey,
  normalizeIndianMobile,
  validatePathBookingForType,
  type BookingAvailabilitySlot,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingStatus,
  type PathBookingType,
} from '../utils/pathBooking';
import { getActiveMandalContext } from './supabaseLedgerService';
import { emitMandalEventsChanged } from '../utils/eventCalendarSync';
import {
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  readOfflineSnapshotAsync,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';
import { idbGetAllQueueItems } from '../utils/offlineDb';
import {
  canQueueOfflineAction,
  createTempOfflineId,
  isTempOfflineId,
  mergePendingBookingsIntoList,
  offlinePermissionDeniedMessage,
} from '../utils/offlineQueue';
import { enqueueOfflineAction } from './offlineSyncService';

export interface PathBookingListResult {
  items: PathBookingRequest[];
  availability: BookingAvailabilitySlot[];
  backendConnected: boolean;
}

export interface PathBookingSlotOption {
  id: string;
  startTime: string;
  endTime: string;
}

interface OfflineCallOptions {
  skipOfflineQueue?: boolean;
}

const toV2Type = (type: PathBookingType, venueType?: string): V2BookingType =>
  type === 'SATURDAY_MANDIR' ? 'TEMPLE' : venueType === 'OTHER_LOCATION' ? 'OTHER' : 'HOME';

const toLegacyType = (type: V2BookingType): PathBookingType =>
  type === 'TEMPLE' ? 'SATURDAY_MANDIR' : 'OTHER_DAY';

function toBookingModel(row: V2PathBookingRequest): PathBookingRequest {
  const bookingType = toLegacyType(row.bookingType);
  return {
    id: row.id,
    bookingType,
    venueType: row.bookingType === 'TEMPLE' ? 'MANDIR' : row.bookingType === 'OTHER' ? 'OTHER_LOCATION' : 'HOME',
    familyName: row.familyName ?? '',
    mobile: row.mobile ?? '',
    preferredDate: row.serviceDate,
    startTime: row.startTime,
    endTime: row.endTime,
    address: row.address ?? '',
    participantsCount: row.participantsCount ?? 1,
    notes: row.specialInstructions ?? undefined,
    status: row.status as PathBookingStatus,
    adminNote: row.adminNotes ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getCachedActor(): CachedMandalContext | null {
  const entry = readOfflineCache<CachedMandalContext>('mandal_context');
  return entry?.data ?? null;
}

async function getRequest(id: string): Promise<PathBookingRequest> {
  const requests = await v2PathBookingService.listRequests();
  const request = requests.find((item) => item.id === id);
  if (!request) throw new Error('पाठ बुकिंग नोंद अद्ययावत झाली; पण विनंती पुन्हा लोड करता आली नाही.');
  return toBookingModel(request);
}

async function readCachedAndMergeBookings(mandalId?: string): Promise<PathBookingListResult | null> {
  const cached = await readOfflineSnapshotAsync<PathBookingListResult>(
    'path_bookings',
    mandalId ? { mandalId } : undefined
  );
  const queueItems = await idbGetAllQueueItems();
  const baseItems = cached?.data?.items ?? [];
  const merged = mergePendingBookingsIntoList(baseItems, queueItems, mandalId);
  if (!cached && merged.length === 0) return null;
  return {
    items: merged,
    availability: cached?.data?.availability ?? [],
    backendConnected: false,
  };
}

export const pathBookingService = {
  async listAvailableSlots(date: string, type: PathBookingType, venueType?: string): Promise<PathBookingSlotOption[]> {
    if (isBrowserOffline()) return [];
    try {
      const slots = await v2PathBookingService.listCalendarSlots(date, date);
      return slots
        .filter((slot) => slot.availability === 'AVAILABLE' && slot.bookingType === toV2Type(type, venueType))
        .map((slot) => ({ id: slot.id, startTime: slot.startTime, endTime: slot.endTime }));
    } catch (err) {
      if (isLikelyNetworkError(err)) return [];
      throw err;
    }
  },

  async listBookings(_rangeStart?: string, _rangeEnd?: string): Promise<PathBookingListResult> {
    const cachedActor = getCachedActor();
    if (isBrowserOffline()) {
      const offline = await readCachedAndMergeBookings(cachedActor?.mandalId);
      if (offline) return offline;
    }

    try {
      const requests = await v2PathBookingService.listRequests();
      const serverItems = requests.map(toBookingModel);
      const result: PathBookingListResult = {
        items: serverItems,
        availability: [],
        backendConnected: true,
      };
      if (cachedActor?.mandalId) {
        writeOfflineCache('path_bookings', result, { mandalId: cachedActor.mandalId });
      } else {
        writeOfflineCache('path_bookings', result);
      }
      const queueItems = await idbGetAllQueueItems();
      const mergedItems = mergePendingBookingsIntoList(serverItems, queueItems, cachedActor?.mandalId);
      return { items: mergedItems, availability: [], backendConnected: true };
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const offline = await readCachedAndMergeBookings(cachedActor?.mandalId);
        if (offline) return offline;
      }
      throw err;
    }
  },

  async createBooking(
    input: PathBookingInput,
    options?: OfflineCallOptions
  ): Promise<PathBookingRequest> {
    const bookingType = input.bookingType ?? 'OTHER_DAY';
    const address = bookingType === 'SATURDAY_MANDIR' ? MANDIR_FIXED_ADDRESS : input.address.trim();
    const isSaturday = bookingType === 'SATURDAY_MANDIR';
    const startTime = isSaturday ? '18:00' : input.startTime;
    const endTime = isSaturday ? '21:30' : input.endTime;
    const payload: PathBookingInput = {
      ...input,
      bookingType,
      address,
      startTime,
      endTime,
      familyName: input.familyName.trim(),
      mobile: normalizeIndianMobile(input.mobile),
      notes: input.notes?.trim(),
    };
    const check = validatePathBookingForType(payload, bookingType, { todayKey: getLocalTodayDateKey() });
    if (!check.valid) throw new Error(check.errors.join(' '));

    const queueOffline = async (): Promise<PathBookingRequest> => {
      const actor = getCachedActor();
      if (!actor) {
        throw new Error('ऑफलाइन बुकिंग जतन करण्यासाठी आधी एकदा ऑनलाइन Sign in आवश्यक आहे.');
      }
      if (!canQueueOfflineAction(actor.role, 'path_booking', 'CREATE')) {
        throw new Error(offlinePermissionDeniedMessage('path_booking'));
      }
      const tempId = createTempOfflineId('booking');
      const queued = await enqueueOfflineAction({
        entity: 'path_booking',
        operation: 'CREATE',
        payload: payload as unknown as Record<string, unknown>,
        mandalId: actor.mandalId,
        userId: actor.userId,
        role: actor.role,
        tempId,
        label: `पाठ बुकिंग विनंती: ${payload.familyName} (${payload.preferredDate})`,
      });
      emitMandalEventsChanged();
      // NEVER mark an offline booking request as APPROVED/confirmed before server approval.
      return {
        id: queued.tempId ?? tempId,
        bookingType,
        venueType: payload.venueType ?? (isSaturday ? 'MANDIR' : 'HOME'),
        familyName: payload.familyName,
        mobile: payload.mobile,
        preferredDate: payload.preferredDate,
        startTime,
        endTime,
        address,
        participantsCount: Number(payload.participantsCount ?? 1) || 1,
        notes: payload.notes,
        status: 'PENDING',
        adminNote: null,
        createdAt: queued.createdAt,
        updatedAt: queued.updatedAt,
        syncState: 'PENDING_SYNC',
      };
    };

    if (!options?.skipOfflineQueue && isBrowserOffline()) {
      return queueOffline();
    }

    try {
      const ctx = await getActiveMandalContext().catch(() => null);
      const id = await v2PathBookingService.createRequest({
        serviceDate: payload.preferredDate,
        startTime,
        endTime,
        bookingType: toV2Type(bookingType, payload.venueType),
        familyName: payload.familyName,
        mobile: payload.mobile,
        address,
        specialInstructions: payload.notes,
        participantsCount: payload.participantsCount ?? 1,
      });

      let conflictWarning: string | undefined;
      if (canAutoApprovePathBooking(ctx?.role)) {
        try {
          await v2PathBookingService.reviewRequest({
            bookingId: id,
            action: 'APPROVE',
            adminNotes: 'Admin / Co-Admin द्वारे थेट मंजूर बुकिंग.',
          });
        } catch (approveErr) {
          conflictWarning =
            approveErr instanceof Error
              ? approveErr.message
              : 'थेट मंजुरी देता आली नाही; कृपया वेळ तपासून मंजूर करा.';
        }
      }

      emitMandalEventsChanged();
      const saved = await getRequest(id);
      return conflictWarning ? { ...saved, conflictWarning } : saved;
    } catch (err) {
      if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
        return queueOffline();
      }
      throw err;
    }
  },

  async cancelOwnBooking(id: string): Promise<PathBookingRequest> {
    if (isTempOfflineId(id) || isBrowserOffline()) {
      throw new Error('बुकिंग रद्द करण्यासाठी इंटरनेट कनेक्शन आवश्यक आहे. ऑनलाइन आल्यानंतर पुन्हा प्रयत्न करा.');
    }
    await v2PathBookingService.cancelOwnRequest(id);
    emitMandalEventsChanged();
    return getRequest(id);
  },

  async deleteBooking(id: string, options?: OfflineCallOptions): Promise<void> {
    const queueOffline = async (): Promise<void> => {
      const actor = getCachedActor();
      if (!actor) throw new Error('ऑफलाइन बदलासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
      if (!canQueueOfflineAction(actor.role, 'path_booking', 'DELETE')) {
        throw new Error(offlinePermissionDeniedMessage('path_booking'));
      }
      await enqueueOfflineAction({
        entity: 'path_booking',
        operation: 'DELETE',
        targetId: id,
        payload: { bookingId: id },
        mandalId: actor.mandalId,
        userId: actor.userId,
        role: actor.role,
        label: 'पाठ बुकिंग रद्दीकरण विनंती',
      });
      emitMandalEventsChanged();
    };

    if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
      await queueOffline();
      return;
    }

    try {
      // V2 keeps an audit trail: cancellation replaces destructive deletion.
      await v2PathBookingService.reviewRequest({ bookingId: id, action: 'CANCEL' });
      emitMandalEventsChanged();
    } catch (err) {
      if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
        await queueOffline();
        return;
      }
      throw err;
    }
  },

  async updateBookingStatus(
    id: string,
    status: Exclude<PathBookingStatus, 'PENDING'>,
    patch?: { preferredDate?: string; startTime?: string; endTime?: string; adminNote?: string },
    options?: OfflineCallOptions
  ): Promise<PathBookingRequest> {
    const queueOffline = async (): Promise<PathBookingRequest> => {
      const actor = getCachedActor();
      if (!actor) throw new Error('ऑफलाइन बदलासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
      if (!canQueueOfflineAction(actor.role, 'path_booking', 'UPDATE_STATUS')) {
        throw new Error(offlinePermissionDeniedMessage('path_booking'));
      }
      const cached = await readCachedAndMergeBookings(actor.mandalId);
      const existing = cached?.items.find((b) => b.id === id);
      const queued = await enqueueOfflineAction({
        entity: 'path_booking',
        operation: 'UPDATE_STATUS',
        targetId: id,
        payload: { status, patch },
        mandalId: actor.mandalId,
        userId: actor.userId,
        role: actor.role,
        label: `पाठ बुकिंग स्थिती बदल: ${existing?.familyName ?? id.slice(0, 8)} → ${status}`,
      });
      emitMandalEventsChanged();
      if (existing) {
        return {
          ...existing,
          adminNote: patch?.adminNote ?? existing.adminNote,
          updatedAt: queued.updatedAt,
          syncState: 'PENDING_SYNC',
        };
      }
      return {
        id,
        bookingType: 'OTHER_DAY',
        venueType: 'HOME',
        familyName: '',
        mobile: '',
        preferredDate: patch?.preferredDate ?? '',
        startTime: patch?.startTime ?? '18:00',
        endTime: patch?.endTime ?? '21:30',
        address: '',
        participantsCount: 1,
        status: 'PENDING',
        adminNote: patch?.adminNote ?? null,
        createdAt: queued.createdAt,
        updatedAt: queued.updatedAt,
        syncState: 'PENDING_SYNC',
      };
    };

    if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
      return queueOffline();
    }

    try {
      const action = status === 'APPROVED' ? 'APPROVE'
        : status === 'REJECTED' ? 'REJECT'
        : status === 'RESCHEDULED' ? 'RESCHEDULE'
        : 'CANCEL';
      let newSlotId: string | undefined;
      if (action === 'RESCHEDULE') {
        const current = await getRequest(id);
        const date = patch?.preferredDate ?? current.preferredDate;
        const isSaturday = current.bookingType === 'SATURDAY_MANDIR';
        newSlotId = await v2PathBookingService.createSlot({
          serviceDate: date,
          startTime: isSaturday ? '18:00' : (patch?.startTime ?? current.startTime),
          endTime: isSaturday ? '21:30' : (patch?.endTime ?? current.endTime),
          bookingType: toV2Type(current.bookingType, current.venueType),
        });
      }
      await v2PathBookingService.reviewRequest({
        bookingId: id,
        action,
        newSlotId,
        adminNotes: patch?.adminNote,
      });
      emitMandalEventsChanged();
      return getRequest(id);
    } catch (err) {
      if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
        return queueOffline();
      }
      throw err;
    }
  },
};
