import { extractAsciiDigits } from './numerals';

export type PathBookingStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'RESCHEDULED';
export type PathBookingType = 'SATURDAY_MANDIR' | 'OTHER_DAY';
export type PathVenueType = 'MANDIR' | 'HOME' | 'OTHER_LOCATION';

export interface PathBookingRequest {
  id: string;
  bookingType: PathBookingType;
  venueType: PathVenueType;
  familyName: string; // Applicant / Family Name
  mobile: string;
  preferredDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  address: string;
  participantsCount: number;
  notes?: string; // Additional Information
  status: PathBookingStatus;
  conflictWarning?: string | null;
  requestedByUserId?: string | null;
  adminNote?: string | null;
  createdAt: string;
  updatedAt: string;
  syncState?: 'PENDING_SYNC' | 'NEEDS_ATTENTION';
  syncError?: string;
}

export interface PathBookingInput {
  bookingType?: PathBookingType;
  venueType?: PathVenueType;
  familyName: string;
  mobile: string;
  preferredDate: string;
  startTime: string;
  endTime: string;
  address: string;
  participantsCount?: number;
  notes?: string;
}

export interface BookingAvailabilitySlot {
  bookingDate: string; // YYYY-MM-DD
  bookingType: PathBookingType;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  status: 'APPROVED';
}

export const MANDIR_FIXED_ADDRESS = 'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर';

export const PATH_BOOKING_STATUS_LABELS: Record<PathBookingStatus, string> = {
  PENDING: 'प्रलंबित',
  APPROVED: 'मंजूर',
  REJECTED: 'नाकारलेले',
  CANCELLED: 'रद्द केलेले',
  RESCHEDULED: 'पुनर्नियोजित',
};

export const PATH_BOOKING_STATUS_CLASSES: Record<PathBookingStatus, string> = {
  PENDING: 'text-amber-800 bg-amber-50 border-amber-200',
  APPROVED: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  REJECTED: 'text-red-800 bg-red-50 border-red-200',
  CANCELLED: 'text-stone-700 bg-stone-100 border-stone-300',
  RESCHEDULED: 'text-blue-800 bg-blue-50 border-blue-200',
};

export const PATH_BOOKING_TYPE_LABELS: Record<PathBookingType, string> = {
  SATURDAY_MANDIR: 'शनिवारचा पाठ – मंदिरात',
  OTHER_DAY: 'इतर दिवशी पाठ – घरी / इतर ठिकाणी',
};

export const PATH_VENUE_TYPE_LABELS: Record<PathVenueType, string> = {
  MANDIR: 'मंदिर (Mandir)',
  HOME: 'घरी (Home)',
  OTHER_LOCATION: 'इतर ठिकाण (Other Location)',
};

export function canAutoApprovePathBooking(role?: string | null): boolean {
  return role === 'admin' || role === 'sub_admin';
}

export function canGenerateBookingReceipt(
  booking: Pick<PathBookingRequest, 'status'> | null | undefined
): boolean {
  return Boolean(booking && booking.status === 'APPROVED');
}

export function normalizeIndianMobile(raw: string): string {
  const digits = extractAsciiDigits(raw);
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function getLocalTodayDateKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function validatePathBookingInput(input: PathBookingInput): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!input.familyName.trim()) {
    errors.push('अर्जदार / कुटुंबाचे नाव आवश्यक आहे.');
  }
  const normalizedPhone = normalizeIndianMobile(input.mobile);
  if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
    errors.push('कृपया वैध १०-अंकी मोबाईल क्रमांक प्रविष्ट करा.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.preferredDate)) {
    errors.push('कृपया वैध पसंतीची तारीख निवडा.');
  }
  if (!/^\d{2}:\d{2}$/.test(input.startTime) || !/^\d{2}:\d{2}$/.test(input.endTime)) {
    errors.push('कृपया सुरुवातीची आणि समाप्तीची वेळ निवडा.');
  } else if (input.endTime <= input.startTime) {
    errors.push('समाप्तीची वेळ सुरुवातीच्या वेळेपेक्षा नंतरची असावी.');
  }
  if (input.address.trim().length < 5) {
    errors.push('कृपया संपूर्ण पत्ता प्रविष्ट करा.');
  }
  if (input.participantsCount !== undefined) {
    const count = Number(input.participantsCount);
    if (!Number.isInteger(count) || count < 1 || count > 2000) {
      errors.push('सहभागींची संख्या १ ते २००० दरम्यान असावी.');
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validatePathBookingForType(
  input: PathBookingInput,
  bookingType: PathBookingType,
  options?: { todayKey?: string; allowPastForExisting?: boolean }
): { valid: boolean; errors: string[] } {
  const effectiveAddress =
    bookingType === 'SATURDAY_MANDIR' ? MANDIR_FIXED_ADDRESS : input.address;
  const base = validatePathBookingInput({ ...input, address: effectiveAddress });
  const errors = [...base.errors];

  if (/^\d{4}-\d{2}-\d{2}$/.test(input.preferredDate)) {
    const isSat = isSaturdayDateKey(input.preferredDate);
    if (!options?.allowPastForExisting && options?.todayKey && input.preferredDate <= options.todayKey) {
      errors.push('आजची किंवा मागील तारीख बुक करता येत नाही. कृपया पुढील उपलब्ध तारीख निवडा.');
    }
    if (bookingType === 'SATURDAY_MANDIR' && !isSat) {
      errors.push(
        'मंदिर पाठ बुकिंग केवळ शनिवारसाठीच उपलब्ध आहे. इतर दिवसासाठी "इतर दिवशी पाठ" पर्याय वापरा.'
      );
    }
    if (bookingType === 'SATURDAY_MANDIR' && isSat
      && (input.startTime !== '18:00' || input.endTime !== '21:30')) {
      errors.push('शनिवार मंदिर पाठाची निश्चित वेळ सायंकाळी ६:०० ते रात्री ९:३० आहे.');
    }
    if (bookingType === 'OTHER_DAY' && isSat) {
      errors.push(
        'शनिवारचा दिवस मंदिर पाठासाठी राखीव आहे. कृपया रविवार ते शुक्रवार यापैकी तारीख निवडा.'
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export function doTimeRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Pure frontend advisory check used only to surface non-authoritative slot hints.
 * Pending requests do NOT block dates; only APPROVED bookings block overlapping slots.
 * Final conflict prevention is enforced server-side in PostgreSQL.
 */
export function findClientSideSlotConflicts(
  candidate: Pick<PathBookingRequest, 'preferredDate' | 'startTime' | 'endTime'>,
  existingBookings: PathBookingRequest[],
  excludeBookingId?: string
): PathBookingRequest[] {
  return existingBookings.filter((booking) => {
    if (excludeBookingId && booking.id === excludeBookingId) return false;
    if (booking.status !== 'APPROVED') return false;
    if (booking.preferredDate !== candidate.preferredDate) return false;
    return doTimeRangesOverlap(
      candidate.startTime,
      candidate.endTime,
      booking.startTime,
      booking.endTime
    );
  });
}

export interface CalendarDayCell {
  dateKey: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function buildMonthCalendarGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const toDateKey = (y: number, m: number, d: number) =>
    `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const cells: CalendarDayCell[] = [];

  for (let i = startWeekday - 1; i >= 0; i -= 1) {
    const prevDate = new Date(year, monthIndex - 1, prevMonthDays - i);
    cells.push({
      dateKey: toDateKey(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      dayNumber: prevDate.getDate(),
      inCurrentMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({
      dateKey: toDateKey(year, monthIndex, d),
      dayNumber: d,
      inCurrentMonth: true,
    });
  }

  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailing = 7 - remainder;
    for (let d = 1; d <= trailing; d += 1) {
      const nextDate = new Date(year, monthIndex + 1, d);
      cells.push({
        dateKey: toDateKey(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
        dayNumber: nextDate.getDate(),
        inCurrentMonth: false,
      });
    }
  }

  return cells;
}

export function isSafeExternalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSaturdayDateKey(dateKey: string): boolean {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return false;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && dt.getDay() === 6;
}

export interface DateBookingSummary {
  totalActive: number;
  approvedCount: number;
  pendingCount: number;
  isSaturday: boolean;
  /** True when NO APPROVED booking blocks this date (pending requests do NOT block dates). */
  isAvailable: boolean;
  slots: Array<{ startTime: string; endTime: string; status: PathBookingStatus }>;
}

export function getDateBookingSummary(
  dateKey: string,
  bookings: PathBookingRequest[],
  availabilitySlots?: BookingAvailabilitySlot[]
): DateBookingSummary {
  const matchingBookings = bookings.filter(
    (b) => b.preferredDate === dateKey && b.status !== 'REJECTED' && b.status !== 'CANCELLED'
  );
  const approvedFromBookings = matchingBookings.filter((b) => b.status === 'APPROVED');
  const pendingFromBookings = matchingBookings.filter(
    (b) => b.status === 'PENDING' || b.status === 'RESCHEDULED'
  );
  const approvedFromSlots = (availabilitySlots ?? []).filter((s) => s.bookingDate === dateKey);

  const approvedCount = Math.max(approvedFromBookings.length, approvedFromSlots.length);
  const pendingCount = pendingFromBookings.length;

  const slots =
    approvedFromBookings.length >= approvedFromSlots.length
      ? matchingBookings.map((b) => ({
          startTime: b.startTime,
          endTime: b.endTime,
          status: b.status,
        }))
      : [
          ...approvedFromSlots.map((s) => ({
            startTime: s.startTime,
            endTime: s.endTime,
            status: 'APPROVED' as PathBookingStatus,
          })),
          ...pendingFromBookings.map((b) => ({
            startTime: b.startTime,
            endTime: b.endTime,
            status: b.status,
          })),
        ];

  return {
    totalActive: approvedCount + pendingCount,
    approvedCount,
    pendingCount,
    isSaturday: isSaturdayDateKey(dateKey),
    // Per specification: Pending requests do NOT block dates; only APPROVED bookings block dates.
    isAvailable: approvedCount === 0,
    slots,
  };
}

/**
 * Generates a structured Marathi WhatsApp booking receipt message.
 * Keeps booking receipts strictly separate from financial/donation receipts.
 */
export function buildBookingReceiptMessage(booking: PathBookingRequest): string {
  const shortRef = booking.id.slice(0, 8).toUpperCase();
  const lines = [
    '🙏 *श्री सुंदरकांड मंडळ, ऊर्जानगर*',
    '📜 *सुंदरकांड पाठ बुकिंग पावती*',
    '━━━━━━━━━━━━━━━━',
    `🔖 *संदर्भ क्र.:* ${shortRef}`,
    `📌 *स्थिती:* ${PATH_BOOKING_STATUS_LABELS[booking.status]}`,
    `🪔 *प्रकार:* ${PATH_BOOKING_TYPE_LABELS[booking.bookingType]}`,
    `👤 *यजमान / कुटुंब:* ${booking.familyName}`,
    `📞 *मोबाईल:* ${booking.mobile}`,
    `📅 *तारीख:* ${booking.preferredDate}`,
    `⏰ *वेळ:* ${booking.startTime} ते ${booking.endTime}`,
    `🏠 *ठिकाण प्रकार:* ${PATH_VENUE_TYPE_LABELS[booking.venueType]}`,
    `📍 *पत्ता:* ${booking.address}`,
    `👥 *सहभागी संख्या:* ${booking.participantsCount}`,
  ];

  if (booking.notes?.trim()) {
    lines.push(`📝 *अतिरिक्त माहिती:* ${booking.notes.trim()}`);
  }
  if (booking.adminNote?.trim()) {
    lines.push(`✅ *प्रशासक टीप:* ${booking.adminNote.trim()}`);
  }

  lines.push(
    '━━━━━━━━━━━━━━━━',
    '_सूचना: ही केवळ पाठ बुकिंग पावती आहे; याचा आर्थिक देवाणघेवाणीशी संबंध नाही._',
    'जय श्रीराम! 🚩'
  );

  return lines.join('\n');
}

/**
 * Builds a safe WhatsApp wa.me share URL pre-filled with the booking receipt.
 * Uses normalized 10-digit Indian mobile when valid; otherwise opens general WhatsApp share.
 */
export function buildWhatsAppBookingReceiptUrl(booking: PathBookingRequest): string {
  const message = encodeURIComponent(buildBookingReceiptMessage(booking));
  const digits = normalizeIndianMobile(booking.mobile);
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `https://wa.me/91${digits}?text=${message}`;
  }
  return `https://wa.me/?text=${message}`;
}

const SHORT_MARATHI_MONTHS = [
  'जाने',
  'फेब्रु',
  'मार्च',
  'एप्रि',
  'मे',
  'जून',
  'जुलै',
  'ऑग',
  'सप्टें',
  'ऑक्टो',
  'नोव्हें',
  'डिसें',
] as const;

const SHORT_MARATHI_WEEKDAYS = ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'] as const;

/**
 * Selects confirmed (APPROVED) booked paths, optionally filtered by booking type
 * and excluding past dates, sorted chronologically by date then start time.
 */
export function selectBookedPaths(
  bookings: ReadonlyArray<PathBookingRequest>,
  options?: { bookingType?: PathBookingType; todayKey?: string; includePast?: boolean }
): PathBookingRequest[] {
  return [...bookings]
    .filter((b) => {
      if (b.status !== 'APPROVED') return false;
      if (options?.bookingType && b.bookingType !== options.bookingType) return false;
      if (!options?.includePast && options?.todayKey && b.preferredDate < options.todayKey) {
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        a.preferredDate.localeCompare(b.preferredDate) ||
        a.startTime.localeCompare(b.startTime) ||
        a.familyName.localeCompare(b.familyName)
    );
}

/**
 * Parses a YYYY-MM-DD key into compact Marathi parts for square date-tab cards.
 */
export function getBookedPathDateParts(dateKey: string): {
  day: string;
  monthShort: string;
  weekdayShort: string;
  year: string;
} {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { day: '-', monthShort: '', weekdayShort: '', year: '' };
  }
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return { day: '-', monthShort: '', weekdayShort: '', year: '' };
  }
  return {
    day: String(d),
    monthShort: SHORT_MARATHI_MONTHS[dt.getMonth()] ?? '',
    weekdayShort: SHORT_MARATHI_WEEKDAYS[dt.getDay()] ?? '',
    year: String(y),
  };
}


