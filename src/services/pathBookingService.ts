import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
import {
  isLikelyNetworkError,
  readOfflineCache,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';
import {
  MANDIR_FIXED_ADDRESS,
  findClientSideSlotConflicts,
  getLocalTodayDateKey,
  normalizeIndianMobile,
  validatePathBookingForType,
  type BookingAvailabilitySlot,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingStatus,
  type PathBookingType,
  type PathVenueType,
} from '../utils/pathBooking';
import { emitMandalEventsChanged } from '../utils/eventCalendarSync';

export interface PathBookingListResult {
  items: PathBookingRequest[];
  availability: BookingAvailabilitySlot[];
  backendConnected: boolean;
}

interface DbPathBookingRow {
  id: string;
  mandal_id: string;
  booking_type: PathBookingType;
  venue_type: PathVenueType;
  applicant_name: string;
  mobile: string;
  preferred_date: string;
  start_time: string;
  end_time: string;
  address: string;
  participants_count: number;
  additional_info: string | null;
  status: PathBookingStatus;
  admin_note: string | null;
  requested_by: string | null;
  created_at: string;
  updated_at: string;
}

function toBookingModel(row: DbPathBookingRow): PathBookingRequest {
  return {
    id: row.id,
    bookingType: row.booking_type,
    venueType: row.venue_type,
    familyName: row.applicant_name,
    mobile: row.mobile,
    preferredDate: String(row.preferred_date).slice(0, 10),
    startTime: String(row.start_time).slice(0, 5),
    endTime: String(row.end_time).slice(0, 5),
    address: row.address,
    participantsCount: Number(row.participants_count || 1),
    notes: row.additional_info ?? undefined,
    status: row.status,
    requestedByUserId: row.requested_by,
    adminNote: row.admin_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isMissingBackendRelation(error: unknown): boolean {
  const msg = String((error as { message?: string; code?: string })?.message ?? '');
  const code = String((error as { code?: string })?.code ?? '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42883' ||
    /does not exist|schema cache|not found/i.test(msg)
  );
}

// Local preview store used ONLY when the Supabase migration is not yet applied
// on the connected project. Never used for auth or role authorization.
const memoryStore: PathBookingRequest[] = [];

export const pathBookingService = {
  async listBookings(rangeStart = '2026-01-01', rangeEnd = '2029-12-31'): Promise<PathBookingListResult> {
    if (supabase) {
      try {
        const ctx = await getActiveMandalContext();
        const [{ data: rows, error: rowsErr }, { data: avail, error: availErr }] = await Promise.all([
          supabase
            .from('path_bookings')
            .select(
              'id,mandal_id,booking_type,venue_type,applicant_name,mobile,preferred_date,start_time,end_time,address,participants_count,additional_info,status,admin_note,requested_by,created_at,updated_at'
            )
            .eq('mandal_id', ctx.mandalId)
            .order('preferred_date', { ascending: true })
            .order('start_time', { ascending: true }),
          supabase.rpc('get_path_booking_availability', {
            p_mandal_id: ctx.mandalId,
            p_start_date: rangeStart,
            p_end_date: rangeEnd,
          }),
        ]);

        if (rowsErr && isMissingBackendRelation(rowsErr)) {
          throw new Error('Path Booking database migration लागू झालेली नाही. कृपया Admin कडून Production migration लागू करून घ्या.');
        } else if (rowsErr) {
          throw new Error(rowsErr.message || 'पाठ बुकिंग यादी लोड करता आली नाही.');
        } else {
          const items = ((rows ?? []) as DbPathBookingRow[]).map(toBookingModel);
          const availability: BookingAvailabilitySlot[] =
            !availErr && Array.isArray(avail)
              ? avail.map((s: Record<string, unknown>) => ({
                  bookingDate: String(s.booking_date).slice(0, 10),
                  bookingType: (s.booking_type === 'SATURDAY_MANDIR'
                    ? 'SATURDAY_MANDIR'
                    : 'OTHER_DAY') as PathBookingType,
                  startTime: String(s.start_time).slice(0, 5),
                  endTime: String(s.end_time).slice(0, 5),
                  status: 'APPROVED' as const,
                }))
              : items
                  .filter((b) => b.status === 'APPROVED')
                  .map((b) => ({
                    bookingDate: b.preferredDate,
                    bookingType: b.bookingType,
                    startTime: b.startTime,
                    endTime: b.endTime,
                    status: 'APPROVED' as const,
                  }));

          writeOfflineCache('path_bookings', { items, availability }, { mandalId: ctx.mandalId });
          return { items, availability, backendConnected: true };
        }
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          const userId = sessionData.session?.user?.id;
          const targetMandalId = userId
            ? readOfflineCache<CachedMandalContext>('mandal_context', { userId })?.data.mandalId
            : undefined;
          const cached = readOfflineCache<{ items: PathBookingRequest[]; availability: BookingAvailabilitySlot[] }>(
            'path_bookings',
            targetMandalId ? { mandalId: targetMandalId } : undefined
          );
          if (cached) {
            return { items: cached.data.items, availability: cached.data.availability, backendConnected: false };
          }
        }
        if (isMissingBackendRelation(err)) {
          throw new Error('Path Booking database migration लागू झालेली नाही. बुकिंग कायमस्वरूपी जतन करण्यासाठी database migration आवश्यक आहे.');
        }
        throw err;
      }
    }

    const items = [...memoryStore].sort(
      (a, b) => a.preferredDate.localeCompare(b.preferredDate) || a.startTime.localeCompare(b.startTime)
    );
    const availability: BookingAvailabilitySlot[] = items
      .filter((b) => b.status === 'APPROVED')
      .map((b) => ({
        bookingDate: b.preferredDate,
        bookingType: b.bookingType,
        startTime: b.startTime,
        endTime: b.endTime,
        status: 'APPROVED' as const,
      }));
    return { items, availability, backendConnected: false };
  },

  async createBooking(input: PathBookingInput): Promise<PathBookingRequest> {
    const bookingType: PathBookingType = input.bookingType ?? 'OTHER_DAY';
    const venueType: PathVenueType =
      bookingType === 'SATURDAY_MANDIR'
        ? 'MANDIR'
        : input.venueType === 'OTHER_LOCATION'
        ? 'OTHER_LOCATION'
        : 'HOME';
    const address =
      bookingType === 'SATURDAY_MANDIR' ? MANDIR_FIXED_ADDRESS : input.address.trim();
    const participantsCount = Number(input.participantsCount ?? 1);

    const check = validatePathBookingForType(
      { ...input, bookingType, venueType, address, participantsCount },
      bookingType,
      { todayKey: getLocalTodayDateKey() }
    );
    if (!check.valid) {
      throw new Error(check.errors.join(' '));
    }

    if (supabase) {
      try {
        const ctx = await getActiveMandalContext();
        const { data: authData } = await supabase.auth.getUser();
        const requestedBy = authData.user?.id ?? null;
        const { data, error } = await supabase
          .from('path_bookings')
          .insert({
            mandal_id: ctx.mandalId,
            booking_type: bookingType,
            venue_type: venueType,
            applicant_name: input.familyName.trim(),
            mobile: normalizeIndianMobile(input.mobile),
            preferred_date: input.preferredDate,
            start_time: input.startTime,
            end_time: input.endTime,
            address,
            participants_count: participantsCount,
            additional_info: input.notes?.trim() || null,
            status: 'PENDING',
            requested_by: requestedBy,
          })
          .select(
            'id,mandal_id,booking_type,venue_type,applicant_name,mobile,preferred_date,start_time,end_time,address,participants_count,additional_info,status,admin_note,requested_by,created_at,updated_at'
          )
          .single();

        if (!error && data) {
          emitMandalEventsChanged();
          return toBookingModel(data as DbPathBookingRow);
        }
        if (error && isMissingBackendRelation(error)) {
          throw new Error('Path Booking database migration लागू झालेली नाही. ही विनंती कायमस्वरूपी जतन झालेली नाही.');
        }
        if (error) {
          throw new Error(error.message || 'पाठ बुकिंग विनंती नोंदवता आली नाही.');
        }
      } catch (err) {
        if (isMissingBackendRelation(err)) {
          throw new Error('Path Booking database migration लागू झालेली नाही. ही विनंती कायमस्वरूपी जतन झालेली नाही.');
        }
        throw err;
      }
    }

    const now = new Date().toISOString();
    const conflicts = findClientSideSlotConflicts(input, memoryStore);
    const record: PathBookingRequest = {
      id: `local-preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      bookingType,
      venueType,
      familyName: input.familyName.trim(),
      mobile: normalizeIndianMobile(input.mobile),
      preferredDate: input.preferredDate,
      startTime: input.startTime,
      endTime: input.endTime,
      address,
      participantsCount,
      notes: input.notes?.trim() || undefined,
      status: 'PENDING',
      conflictWarning:
        conflicts.length > 0
          ? `या तारखेस व वेळेत ${conflicts.length} मंजूर बुकिंग आधीच आहे.`
          : null,
      createdAt: now,
      updatedAt: now,
    };
    memoryStore.unshift(record);
    emitMandalEventsChanged();
    return record;
  },

  async deleteBooking(id: string): Promise<void> {
    if (supabase && !id.startsWith('local-preview-')) {
      const { error } = await supabase.rpc('delete_path_booking', {
        p_booking_id: id,
      });
      if (error && isMissingBackendRelation(error)) {
        throw new Error('Path Booking database migration लागू झालेली नाही. Delete सुविधा सुरू करण्यासाठी Production migration आवश्यक आहे.');
      }
      if (error) {
        throw new Error(error.message || 'पाठ बुकिंग हटवता आली नाही.');
      }
      emitMandalEventsChanged();
      return;
    }

    const idx = memoryStore.findIndex((booking) => booking.id === id);
    if (idx === -1) {
      throw new Error('Path Booking विनंती आढळली नाही.');
    }
    memoryStore.splice(idx, 1);
    emitMandalEventsChanged();
  },

  async updateBookingStatus(
    id: string,
    status: Exclude<PathBookingStatus, 'PENDING'>,
    patch?: { preferredDate?: string; startTime?: string; endTime?: string; adminNote?: string }
  ): Promise<PathBookingRequest> {
    if (supabase && !id.startsWith('local-preview-')) {
      const { data, error } = await supabase.rpc('decide_path_booking', {
        p_booking_id: id,
        p_status: status,
        p_preferred_date: patch?.preferredDate ?? null,
        p_start_time: patch?.startTime ?? null,
        p_end_time: patch?.endTime ?? null,
        p_admin_note: patch?.adminNote ?? null,
      });

      if (!error && data) {
        emitMandalEventsChanged();
        return toBookingModel(data as DbPathBookingRow);
      }
      if (error && isMissingBackendRelation(error)) {
        throw new Error('Path Booking database migration लागू झालेली नाही. बुकिंगची स्थिती बदलता आली नाही.');
      }
      if (error) {
        throw new Error(error.message || 'बुकिंग स्थिती अद्यतनित करता आली नाही.');
      }
    }

    const idx = memoryStore.findIndex((b) => b.id === id);
    if (idx === -1) {
      throw new Error('Path Booking विनंती आढळली नाही.');
    }
    const current = memoryStore[idx];
    const nextDate = patch?.preferredDate ?? current.preferredDate;
    const nextStart = patch?.startTime ?? current.startTime;
    const nextEnd = patch?.endTime ?? current.endTime;

    if (nextEnd <= nextStart) {
      throw new Error('समाप्तीची वेळ सुरुवातीच्या वेळेपेक्षा नंतरची असावी.');
    }

    const conflicts =
      status === 'APPROVED'
        ? findClientSideSlotConflicts(
            { preferredDate: nextDate, startTime: nextStart, endTime: nextEnd },
            memoryStore,
            id
          )
        : [];

    if (status === 'APPROVED' && conflicts.length > 0) {
      throw new Error('या तारखेस व वेळेत आधीच मंजूर (Approved) पाठ बुकिंग आहे. कृपया वेगळी वेळ निवडा.');
    }

    const updated: PathBookingRequest = {
      ...current,
      preferredDate: nextDate,
      startTime: nextStart,
      endTime: nextEnd,
      status,
      adminNote: patch?.adminNote?.trim() || current.adminNote || null,
      conflictWarning: null,
      updatedAt: new Date().toISOString(),
    };
    memoryStore[idx] = updated;
    emitMandalEventsChanged();
    return updated;
  },
};
