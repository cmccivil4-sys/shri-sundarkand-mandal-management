import { v2PathBookingService, type V2BookingType, type V2PathBookingRequest } from './v2PathBookingService';
import {
  MANDIR_FIXED_ADDRESS,
  getLocalTodayDateKey,
  normalizeIndianMobile,
  validatePathBookingForType,
  type BookingAvailabilitySlot,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingStatus,
  type PathBookingType,
} from '../utils/pathBooking';
import { emitMandalEventsChanged } from '../utils/eventCalendarSync';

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
    participantsCount: 1,
    notes: row.specialInstructions ?? undefined,
    status: row.status as PathBookingStatus,
    adminNote: row.adminNotes ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function datePlusDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function findAvailableSlot(date: string, type: PathBookingType, startTime?: string, endTime?: string, venueType?: string) {
  const slots = await v2PathBookingService.listCalendarSlots(date, date);
  return slots.find((slot) =>
    slot.availability === 'AVAILABLE'
    && slot.bookingType === toV2Type(type, venueType)
    && (!startTime || slot.startTime === startTime)
    && (!endTime || slot.endTime === endTime)
  );
}

async function getRequest(id: string): Promise<PathBookingRequest> {
  const requests = await v2PathBookingService.listRequests();
  const request = requests.find((item) => item.id === id);
  if (!request) throw new Error('पाठ बुकिंग नोंद अद्ययावत झाली; पण विनंती पुन्हा लोड करता आली नाही.');
  return toBookingModel(request);
}

export const pathBookingService = {
  async listAvailableSlots(date: string, type: PathBookingType, venueType?: string): Promise<PathBookingSlotOption[]> {
    const slots = await v2PathBookingService.listCalendarSlots(date, date);
    return slots
      .filter((slot) => slot.availability === 'AVAILABLE' && slot.bookingType === toV2Type(type, venueType))
      .map((slot) => ({ id: slot.id, startTime: slot.startTime, endTime: slot.endTime }));
  },

  async listBookings(_rangeStart?: string, _rangeEnd?: string): Promise<PathBookingListResult> {
    const today = getLocalTodayDateKey();
    const end = datePlusDays(today, 90);
    const [requests, slots] = await Promise.all([
      v2PathBookingService.listRequests(),
      v2PathBookingService.listCalendarSlots(today, end),
    ]);
    const items = requests.map(toBookingModel);
    const availability: BookingAvailabilitySlot[] = slots
      .filter((slot) => slot.availability === 'BOOKED')
      .map((slot) => ({
        bookingDate: slot.serviceDate,
        bookingType: toLegacyType(slot.bookingType),
        startTime: slot.startTime,
        endTime: slot.endTime,
        status: 'APPROVED' as const,
      }));
    return { items, availability, backendConnected: true };
  },

  async createBooking(input: PathBookingInput): Promise<PathBookingRequest> {
    const bookingType = input.bookingType ?? 'OTHER_DAY';
    const address = bookingType === 'SATURDAY_MANDIR' ? MANDIR_FIXED_ADDRESS : input.address.trim();
    const payload = { ...input, bookingType, address };
    const check = validatePathBookingForType(payload, bookingType, { todayKey: getLocalTodayDateKey() });
    if (!check.valid) throw new Error(check.errors.join(' '));
    const slot = await findAvailableSlot(input.preferredDate, bookingType, input.startTime, input.endTime, input.venueType);
    if (!slot) throw new Error('या तारखेस आणि वेळेस उपलब्ध स्लॉट नाही. कृपया कॅलेंडरमधील उपलब्ध वेळ निवडा.');
    const id = await v2PathBookingService.createRequest({
      slotId: slot.id,
      familyName: input.familyName.trim(),
      mobile: normalizeIndianMobile(input.mobile),
      address,
      specialInstructions: input.notes?.trim(),
    });
    emitMandalEventsChanged();
    return getRequest(id);
  },

  async deleteBooking(id: string): Promise<void> {
    // V2 keeps an audit trail: cancellation replaces destructive deletion.
    await v2PathBookingService.reviewRequest({ bookingId: id, action: 'CANCEL' });
    emitMandalEventsChanged();
  },

  async updateBookingStatus(
    id: string,
    status: Exclude<PathBookingStatus, 'PENDING'>,
    patch?: { preferredDate?: string; startTime?: string; endTime?: string; adminNote?: string }
  ): Promise<PathBookingRequest> {
    const action = status === 'APPROVED' ? 'APPROVE'
      : status === 'REJECTED' ? 'REJECT'
      : status === 'RESCHEDULED' ? 'RESCHEDULE'
      : 'CANCEL';
    let newSlotId: string | undefined;
    if (action === 'RESCHEDULE') {
      const current = await getRequest(id);
      const date = patch?.preferredDate ?? current.preferredDate;
      const slot = await findAvailableSlot(date, current.bookingType, patch?.startTime, patch?.endTime, current.venueType);
      if (!slot) throw new Error('नवीन तारीख व वेळेस उपलब्ध स्लॉट नाही. कृपया उपलब्ध वेळ निवडा.');
      newSlotId = slot.id;
    }
    await v2PathBookingService.reviewRequest({
      bookingId: id,
      action,
      newSlotId,
      adminNotes: patch?.adminNote,
    });
    if (action === 'RESCHEDULE') emitMandalEventsChanged();
    else emitMandalEventsChanged();
    return getRequest(id);
  },
};
