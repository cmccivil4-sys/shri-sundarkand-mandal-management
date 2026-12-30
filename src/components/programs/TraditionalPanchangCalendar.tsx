import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Languages,
  List,
  MapPin,
  Moon,
  Search,
  Share2,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { Program } from '../../types/Transaction';
import { Modal } from '../common/Modal';
import {
  getFlipClassName,
  getFlipDirection,
  isHorizontalFlipSwipe,
} from '../../utils/pageFlip';
import {
  DEFAULT_PANCHANG_LOCATION,
  toDevanagariDigits,
  type MarathiMonthSpan,
  type PanchangEntry,
} from '../../utils/marathiCalendar';
import {
  PATH_BOOKING_STATUS_CLASSES,
  PATH_BOOKING_STATUS_LABELS,
  PATH_BOOKING_TYPE_LABELS,
  getDateBookingSummary,
  type BookingAvailabilitySlot,
  type CalendarDayCell,
  type PathBookingRequest,
  type PathBookingType,
} from '../../utils/pathBooking';
import {
  UNIFIED_CATEGORY_META_MAP,
  formatEventDateRangeMarathi,
  mapPanchangToUnifiedCategory,
  resolveProgramCategory,
  type UnifiedCalendarCategory,
} from '../../utils/eventCalendarSync';
import { PROGRAM_STATUS_META } from '../../utils/programs';
import {
  CALENDAR_UI_STRINGS,
  GREGORIAN_MONTHS,
  WEEKDAYS_FULL,
  WEEKDAYS_SHORT,
  formatCalendarDisplayDate,
  formatCalendarNumber,
  getDailyPanchangInfo,
  getHighlightKind,
  getLocalizedCategoryLabel,
  getLocalizedPanchangShortLabel,
  getLocalizedPanchangTitle,
  getLocalizedUnifiedCategoryLabel,
  translateTithiText,
  type CalendarLanguage,
} from '../../utils/dailyPanchang';

const QUICK_YEARS = [2026, 2027, 2028] as const;

/** Only the 3 main sections requested by the user. */
const ALLOWED_FILTER_KEYS: UnifiedCalendarCategory[] = [
  'BOOKING_SATURDAY',
  'BOOKING_OTHER',
  'MANDAL_PROGRAM',
];

export interface TraditionalPanchangCalendarProps {
  viewYear: number;
  viewMonth: number;
  todayKey: string;
  cells: CalendarDayCell[];
  marathiMonthSpans: MarathiMonthSpan[];
  programsByDate: Map<string, Program[]>;
  panchangByDate: Map<string, PanchangEntry[]>;
  monthPrograms: Program[];
  monthPanchangList: PanchangEntry[];
  searchQuery: string;
  onSearchChange: (val: string) => void;
  activeCategory: UnifiedCalendarCategory | 'ALL';
  onCategoryChange: (cat: UnifiedCalendarCategory | 'ALL') => void;
  language: CalendarLanguage;
  onLanguageChange: (lang: CalendarLanguage) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onJumpYear: (yr: number) => void;
  shareNote: string;
  onShareProgram: (program: Program) => void;
  onSelectProgramDetails?: (program: Program) => void;
  /** When set, activates booking availability colors, instruction banner, and booking popup action. */
  bookingMode?: PathBookingType;
  selectedBookingDate?: string;
  bookings?: PathBookingRequest[];
  availability?: BookingAvailabilitySlot[];
  onSelectAvailableDate?: (dateKey: string) => void;
  /** Optional filtered booking slots for list view. */
  monthFilteredBookingSlots?: Array<{
    key: string;
    date: string;
    bookingType: PathBookingType;
    startTime: string;
    endTime: string;
    title?: string;
  }>;
  /** Optional callback from standalone Panchang view to open the attached booking calendar for a date. */
  onOpenBookingCalendar?: (dateKey: string, bookingType: PathBookingType) => void;
  /** Show booking instruction banner ("बुकिंग करण्यासाठी उपलब्ध तारखेवर क्लिक करा.") */
  showBookingRules?: boolean;
}

export const TraditionalPanchangCalendar: React.FC<TraditionalPanchangCalendarProps> = ({
  viewYear,
  viewMonth,
  todayKey,
  cells,
  marathiMonthSpans,
  programsByDate,
  panchangByDate,
  monthPrograms,
  monthPanchangList,
  searchQuery,
  onSearchChange,
  activeCategory,
  onCategoryChange,
  language,
  onLanguageChange,
  onPrevMonth,
  onNextMonth,
  onToday,
  onJumpYear,
  shareNote,
  onShareProgram,
  onSelectProgramDetails,
  bookingMode,
  selectedBookingDate,
  bookings = [],
  availability = [],
  onSelectAvailableDate,
  onOpenBookingCalendar,
  monthFilteredBookingSlots = [],
  showBookingRules = false,
}) => {
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [detailDateKey, setDetailDateKey] = useState<string | null>(null);

  const periodIndex = viewYear * 12 + viewMonth;
  const prevPeriodRef = useRef<number>(periodIndex);
  const slideDirRef = useRef<'none' | 'next' | 'prev'>('none');
  if (prevPeriodRef.current !== periodIndex) {
    slideDirRef.current = getFlipDirection(prevPeriodRef.current, periodIndex);
    prevPeriodRef.current = periodIndex;
  }
  const pageSlideClass = getFlipClassName(slideDirRef.current, 'calendar');
  const titleSlideClass =
    slideDirRef.current === 'next'
      ? 'mandal-cal-title-next'
      : slideDirRef.current === 'prev'
      ? 'mandal-cal-title-prev'
      : '';

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };
  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dir = isHorizontalFlipSwipe(touch.clientX - start.x, touch.clientY - start.y, 50);
    if (dir === 'next') onNextMonth();
    else if (dir === 'prev') onPrevMonth();
  };

  React.useEffect(() => {
    if (detailDateKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) {
        return;
      }
      if (e.key === 'ArrowRight') onNextMonth();
      else if (e.key === 'ArrowLeft') onPrevMonth();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailDateKey, onNextMonth, onPrevMonth]);

  const t = CALENDAR_UI_STRINGS[language];
  const isBookingAware = Boolean(bookingMode && onSelectAvailableDate);
  const isSaturdayMode = bookingMode === 'SATURDAY_MANDIR';

  const confirmedBookingTypesByDate = useMemo(() => {
    const map = new Map<string, Set<PathBookingType>>();
    const addType = (dateKey: string, type: PathBookingType) => {
      if (!dateKey) return;
      const set = map.get(dateKey);
      if (set) set.add(type);
      else map.set(dateKey, new Set([type]));
    };
    for (const s of availability) {
      if (s.status === 'APPROVED') addType(s.bookingDate.slice(0, 10), s.bookingType);
    }
    for (const b of bookings) {
      if (b.status === 'APPROVED') addType(b.preferredDate.slice(0, 10), b.bookingType);
    }
    return map;
  }, [availability, bookings]);

  const bookedEntriesByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        key: string;
        bookingType: PathBookingType;
        startTime: string;
        endTime: string;
        shortLabel: string;
      }>
    >();
    const seen = new Set<string>();
    const pushEntry = (
      dateKey: string,
      bookingType: PathBookingType,
      startTime: string,
      endTime: string,
      familyName?: string
    ) => {
      if (!dateKey) return;
      if (activeCategory === 'MANDAL_PROGRAM') return;
      if (activeCategory === 'BOOKING_SATURDAY' && bookingType !== 'SATURDAY_MANDIR') return;
      if (activeCategory === 'BOOKING_OTHER' && bookingType !== 'OTHER_DAY') return;
      const key = `${dateKey}|${bookingType}|${startTime}|${endTime}`;
      if (seen.has(key)) return;
      seen.add(key);
      const bookedTypeText =
        bookingType === 'SATURDAY_MANDIR'
          ? language === 'mr'
            ? 'शनिवार मंदिर बुक'
            : 'Sat. Mandir Booked'
          : language === 'mr'
          ? 'इतर दिवस बुक'
          : 'Other Day Booked';
      const shortLabel = familyName?.trim()
        ? `${familyName.trim()} · ${bookedTypeText}`
        : bookedTypeText;
      const existing = map.get(dateKey);
      const item = { key, bookingType, startTime, endTime, shortLabel };
      if (existing) existing.push(item);
      else map.set(dateKey, [item]);
    };
    for (const b of bookings) {
      if (b.status !== 'APPROVED') continue;
      pushEntry(b.preferredDate.slice(0, 10), b.bookingType, b.startTime, b.endTime, b.familyName);
    }
    for (const s of availability) {
      if (s.status !== 'APPROVED') continue;
      pushEntry(s.bookingDate.slice(0, 10), s.bookingType, s.startTime, s.endTime);
    }
    return map;
  }, [activeCategory, availability, bookings, language]);

  const monthBookingCounts = useMemo(() => {
    const isBookingFilterView =
      isBookingAware ||
      activeCategory === 'BOOKING_SATURDAY' ||
      activeCategory === 'BOOKING_OTHER';
    const wantSat = isBookingAware
      ? isSaturdayMode
      : activeCategory === 'BOOKING_SATURDAY';
    const wantOther = isBookingAware
      ? !isSaturdayMode
      : activeCategory === 'BOOKING_OTHER';

    let available = 0;
    let booked = 0;
    let unavailable = 0;

    for (const cell of cells) {
      if (!cell.inCurrentMonth) continue;
      const summary = getDateBookingSummary(cell.dateKey, bookings, availability);
      const isPast = cell.dateKey <= todayKey;
      const dayTypes = confirmedBookingTypesByDate.get(cell.dateKey);
      const isTypeBooked = wantSat
        ? Boolean(dayTypes?.has('SATURDAY_MANDIR'))
        : wantOther
        ? Boolean(dayTypes?.has('OTHER_DAY'))
        : !summary.isAvailable;
      const isDayMatch = wantSat
        ? summary.isSaturday
        : wantOther
        ? !summary.isSaturday
        : true;

      if (isBookingFilterView) {
        if (isTypeBooked && (!isPast || !isBookingAware)) {
          booked += 1;
        } else if (!isPast && summary.isAvailable && isDayMatch) {
          available += 1;
        } else {
          unavailable += 1;
        }
      } else {
        if (!summary.isAvailable) {
          booked += 1;
        } else if (!isPast) {
          available += 1;
        } else {
          unavailable += 1;
        }
      }
    }

    return { available, booked, unavailable, isBookingFilterView };
  }, [
    activeCategory,
    availability,
    bookings,
    cells,
    confirmedBookingTypesByDate,
    isBookingAware,
    isSaturdayMode,
    todayKey,
  ]);

  // Detail modal data
  const detailPanchang = detailDateKey ? panchangByDate.get(detailDateKey) ?? [] : [];
  const detailPrograms = detailDateKey ? programsByDate.get(detailDateKey) ?? [] : [];
  const detailDaily = detailDateKey ? getDailyPanchangInfo(detailDateKey, detailPanchang) : null;
  const detailBooking = detailDateKey
    ? getDateBookingSummary(detailDateKey, bookings, availability)
    : null;

  const detailVisibleBookings = useMemo(() => {
    if (!detailDateKey) return [] as PathBookingRequest[];
    return bookings.filter(
      (b) =>
        b.preferredDate.slice(0, 10) === detailDateKey &&
        b.status !== 'REJECTED' &&
        b.status !== 'CANCELLED'
    );
  }, [bookings, detailDateKey]);

  const detailApprovedSlots = useMemo(() => {
    if (!detailBooking) return [];
    return detailBooking.slots.filter((s) => s.status === 'APPROVED');
  }, [detailBooking]);

  const detailApprovedBookings = useMemo(
    () => detailVisibleBookings.filter((b) => b.status === 'APPROVED'),
    [detailVisibleBookings]
  );

  const detailBookedUserNames = useMemo(() => {
    const names = Array.from(
      new Set(detailApprovedBookings.map((b) => b.familyName.trim()).filter(Boolean))
    );
    return names.join(', ');
  }, [detailApprovedBookings]);

  const detailBookedTypeMessage = useMemo(() => {
    const dayTypes = detailDateKey ? confirmedBookingTypesByDate.get(detailDateKey) : undefined;
    const hasSat =
      detailApprovedBookings.some((b) => b.bookingType === 'SATURDAY_MANDIR') ||
      Boolean(dayTypes?.has('SATURDAY_MANDIR'));
    const hasOther =
      detailApprovedBookings.some((b) => b.bookingType === 'OTHER_DAY') ||
      Boolean(dayTypes?.has('OTHER_DAY'));
    if (hasSat && hasOther) {
      return language === 'mr'
        ? 'शनिवार मंदिर व इतर दिवशीचा पाठ बुक झाला आहे'
        : 'Saturday Mandir & Other-Day Path Booked';
    }
    if (hasSat || (!hasOther && detailBooking?.isSaturday)) {
      return language === 'mr'
        ? 'शनिवार मंदिर सुंदरकांड पाठ बुक झाला आहे'
        : 'Saturday Mandir Sundarkand Path Booked';
    }
    return language === 'mr'
      ? 'इतर दिवशीचा सुंदरकांड पाठ बुक झाला आहे'
      : 'Other-Day Sundarkand Path Booked';
  }, [confirmedBookingTypesByDate, detailApprovedBookings, detailBooking, detailDateKey, language]);

  const isDetailPastOrToday = detailDateKey ? detailDateKey <= todayKey : false;
  const isDetailDayAllowed = detailBooking
    ? isBookingAware
      ? isSaturdayMode
        ? detailBooking.isSaturday
        : !detailBooking.isSaturday
      : activeCategory === 'BOOKING_SATURDAY'
      ? detailBooking.isSaturday
      : activeCategory === 'BOOKING_OTHER'
      ? !detailBooking.isSaturday
      : true
    : false;
  const isDetailBooked = detailBooking ? !detailBooking.isAvailable : false;
  const canBookDetailDate = Boolean(
    isBookingAware && detailDateKey && !isDetailPastOrToday && isDetailDayAllowed
  );
  const canOpenUnifiedDetailBooking = Boolean(
    !isBookingAware &&
      onOpenBookingCalendar &&
      detailDateKey &&
      !isDetailPastOrToday &&
      isDetailDayAllowed &&
      !isDetailBooked
  );
  const isDetailAvailableForBooking = Boolean(
    !isDetailBooked && (canBookDetailDate || canOpenUnifiedDetailBooking)
  );
  const detailUnavailableText =
    language === 'mr' ? 'बुकिंग उपलब्ध नाही आहे' : 'Booking is not available';

  const detailUnavailableReason = useMemo(() => {
    if (!detailDateKey || isDetailBooked || isDetailAvailableForBooking) return '';
    if (isDetailPastOrToday) return t.closedBookingReasonPast;
    if (
      (isBookingAware && isSaturdayMode && !detailBooking?.isSaturday) ||
      (!isBookingAware && activeCategory === 'BOOKING_SATURDAY' && !detailBooking?.isSaturday)
    ) {
      return t.closedBookingReasonOnlySat;
    }
    if (
      (isBookingAware && !isSaturdayMode && detailBooking?.isSaturday) ||
      (!isBookingAware && activeCategory === 'BOOKING_OTHER' && detailBooking?.isSaturday)
    ) {
      return t.closedBookingReasonNoSat;
    }
    return '';
  }, [
    activeCategory,
    isBookingAware,
    detailDateKey,
    isDetailBooked,
    isDetailAvailableForBooking,
    isDetailPastOrToday,
    isSaturdayMode,
    detailBooking,
    t,
  ]);

  const handleCellClick = (dateKey: string, inCurrentMonth: boolean) => {
    if (!inCurrentMonth) return;
    setDetailDateKey(dateKey);
  };

  return (
    <div
      id="traditional-marathi-panchang"
      className="overflow-hidden rounded-2xl border-2 border-[#133C75] bg-[#FFFDF5] shadow-md"
    >
      {/* ── Traditional Royal Blue, Saffron & Gold Header Banner ── */}
      <div className="border-b-4 border-[#E0A82E] bg-gradient-to-r from-[#0C2C59] via-[#154484] to-[#0C2C59] px-3.5 py-3.5 text-[#FFF8E7] sm:px-5 sm:py-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold tracking-wide text-[#F9C75E]">
              {t.shriLabel} · {t.titleHeader}
            </p>
            <div className="overflow-hidden">
              <div
                key={`title-${viewYear}-${viewMonth}`}
                className={`flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 ${titleSlideClass}`}
              >
                <h3 className="font-serif text-xl font-bold tracking-tight text-white sm:text-2xl lg:text-[26px]">
                  {GREGORIAN_MONTHS[language][viewMonth]}{' '}
                  {formatCalendarNumber(viewYear, language)}
                </h3>
                <span className="text-xs font-medium text-[#D6E4F8] tabular-nums sm:text-sm">
                  ({language === 'mr' ? viewYear : toDevanagariDigits(viewYear)})
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {marathiMonthSpans.map((span) => (
                <span
                  key={`${span.year}-${span.month}`}
                  className="inline-flex items-center gap-1 rounded border border-[#E6B242]/70 bg-[#D45E14] px-2 py-0.5 text-[11px] font-semibold text-[#FFF9EC]"
                >
                  <Sparkles className="h-3 w-3 text-[#FFE59A]" aria-hidden="true" />
                  <span>{language === 'mr' ? span.marathiLabel : span.month}</span>
                </span>
              ))}
              <span className="text-[11px] text-[#DCE8FA]">
                ·{' '}
                {language === 'mr'
                  ? DEFAULT_PANCHANG_LOCATION
                  : 'Chandrapur, Maharashtra (IST)'}
              </span>
            </div>
          </div>

          {/* Right Controls: Only Language Toggle */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onLanguageChange(language === 'mr' ? 'en' : 'mr')}
              aria-label={`Switch language to ${t.langToggleLabel}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0C15A] bg-[#FFF8E6] px-3 py-1.5 text-xs font-bold text-[#10366B] whitespace-nowrap transition hover:bg-[#FCEBBF]"
            >
              <Languages className="h-3.5 w-3.5 text-[#D45E14]" aria-hidden="true" />
              <span>{t.langToggleLabel}</span>
            </button>
          </div>
        </div>

        {/* Navigation Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-white/25 bg-[#0A2245]/80 p-0.5">
              {QUICK_YEARS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => onJumpYear(yr)}
                  aria-pressed={viewYear === yr}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition sm:text-xs ${
                    viewYear === yr
                      ? 'bg-[#E0A82E] text-[#0D2E5E]'
                      : 'text-[#DCE8FA] hover:bg-white/10'
                  }`}
                >
                  {formatCalendarNumber(yr, language)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onToday}
              className="rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20 sm:text-xs"
            >
              {t.today}
            </button>
            <button
              type="button"
              onClick={onPrevMonth}
              aria-label={t.prevMonth}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/30 bg-white/10 text-white transition hover:bg-white/20"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNextMonth}
              aria-label={t.nextMonth}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/30 bg-white/10 text-white transition hover:bg-white/20"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLayout((v) => (v === 'grid' ? 'list' : 'grid'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/20 sm:text-xs"
            >
              {layout === 'grid' ? (
                <List className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{layout === 'grid' ? t.listView : t.gridView}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="space-y-3.5 p-2.5 sm:p-4">
        {/* Highlighted Booking Instruction Banner */}
        {showBookingRules && bookingMode && (
          <div
            role="note"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#D45E14] bg-gradient-to-r from-[#FFF3DF] via-[#FFF9EC] to-[#FFF3DF] px-3.5 py-2.5 text-[#5C2307] shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D45E14] text-white">
                <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-extrabold sm:text-sm">{t.bookingInstruction}</p>
                <p className="text-[11px] font-medium text-[#7A3F14]">
                  {isSaturdayMode ? t.saturdayRule : t.otherDayRule}
                </p>
              </div>
            </div>
            <span className="rounded-md bg-[#133C75] px-2.5 py-1 text-[11px] font-semibold text-[#FFE59A]">
              {isSaturdayMode ? t.saturdayBookingHeading : t.otherDayBookingHeading}
            </span>
          </div>
        )}

        {/* Search & ONLY the 3 Requested Main Section Filters */}
        <div className="space-y-2 border-b border-[#E5D3A8] pb-2.5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#133C75]/70" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full rounded-lg border border-[#C9B382] bg-white py-1.5 pl-8 pr-3 text-xs text-[#1E2A3A] placeholder:text-[#867963] focus:border-[#133C75] focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCategoryChange('ALL')}
              aria-pressed={activeCategory === 'ALL'}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                activeCategory === 'ALL'
                  ? 'border-[#133C75] bg-[#133C75] text-white'
                  : 'border-[#D8C59B] bg-[#FFFBF0] text-[#133C75] hover:bg-[#F6EBD0]'
              }`}
            >
              {t.allFilter}
            </button>
            {ALLOWED_FILTER_KEYS.map((key) => {
              const meta = UNIFIED_CATEGORY_META_MAP[key];
              const active = activeCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onCategoryChange(active ? 'ALL' : key)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'border-[#D45E14] bg-[#FFF0E0] text-[#8F3B09]'
                      : 'border-[#E2D2AF] bg-white text-[#3F3527] hover:bg-[#FDF5E3]'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                  <span>{getLocalizedUnifiedCategoryLabel(key, language)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {shareNote && (
          <p
            role="status"
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900"
          >
            {shareNote}
          </p>
        )}

        {/* Monthly Booking Status Summary Strip */}
        {activeCategory !== 'MANDAL_PROGRAM' && (
          <div
            aria-label={language === 'mr' ? 'या महिन्यातील बुकिंग स्थिती सारांश' : 'Monthly booking summary'}
            className="grid grid-cols-3 gap-2"
          >
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-gradient-to-br from-[#ECFDF5] to-[#DCFCE7] px-2.5 py-2 text-[#14532D] shadow-sm sm:px-3">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#16A34A] text-white sm:h-8 sm:w-8">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 leading-tight">
                <p className="text-base font-extrabold tabular-nums sm:text-lg">
                  {formatCalendarNumber(monthBookingCounts.available, language)}
                </p>
                <p className="truncate text-[10px] font-semibold sm:text-[11px]">
                  {language === 'mr' ? 'उपलब्ध तारखा' : 'Available'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-gradient-to-br from-[#FEF2F2] to-[#FEE2E2] px-2.5 py-2 text-[#7F1D1D] shadow-sm sm:px-3">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] text-white sm:h-8 sm:w-8">
                <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 leading-tight">
                <p className="text-base font-extrabold tabular-nums sm:text-lg">
                  {formatCalendarNumber(monthBookingCounts.booked, language)}
                </p>
                <p className="truncate text-[10px] font-semibold sm:text-[11px]">
                  {language === 'mr' ? 'आरक्षित / बुक' : 'Reserved'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#D8C59B] bg-[#F8F3E8] px-2.5 py-2 text-[#5C4A2D] shadow-sm sm:px-3">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#8A795E] text-white sm:h-8 sm:w-8">
                <Ban className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 leading-tight">
                <p className="text-base font-extrabold tabular-nums sm:text-lg">
                  {formatCalendarNumber(monthBookingCounts.unavailable, language)}
                </p>
                <p className="truncate text-[10px] font-semibold sm:text-[11px]">
                  {language === 'mr' ? 'उपलब्ध नाही' : 'Unavailable'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── 7-Column Traditional Monthly Grid / List with 3D page-flip transition ── */}
        <div
          className="page-flip-stage overflow-x-hidden"
          data-no-pull-refresh
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
        {layout === 'grid' ? (
          <div
            key={`grid-${viewYear}-${viewMonth}`}
            className={`overflow-hidden rounded-xl border-2 border-[#133C75]/85 bg-[#FFFBF2] ${pageSlideClass}`}
          >
            {/* Weekday Header Row */}
            <div className="grid grid-cols-7 border-b-2 border-[#D4A024] bg-[#133C75] text-center text-[#FFE59A]">
              {WEEKDAYS_SHORT[language].map((wd, idx) => (
                <div
                  key={wd}
                  className={`py-2 text-[11px] font-bold tracking-wide sm:text-xs md:text-sm ${
                    idx === 0
                      ? 'bg-[#B93E14] text-[#FFF8E7]'
                      : idx < 6
                      ? 'border-r border-white/15'
                      : ''
                  } ${
                    isBookingAware && isSaturdayMode && idx === 6
                      ? 'bg-[#1D5A47] text-[#E6FFF4]'
                      : ''
                  }`}
                >
                  <span className="sm:hidden">{wd}</span>
                  <span className="hidden sm:inline">{WEEKDAYS_FULL[language][idx]}</span>
                </div>
              ))}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-[#DFCCA0]">
              {cells.map((cell, cellIdx) => {
                const isSunday = cellIdx % 7 === 0;
                const panchangItems = panchangByDate.get(cell.dateKey) ?? [];
                const dayPrograms = programsByDate.get(cell.dateKey) ?? [];
                const daily = getDailyPanchangInfo(cell.dateKey, panchangItems);
                const highlight = getHighlightKind(panchangItems);

                const bookingSummary = getDateBookingSummary(cell.dateKey, bookings, availability);
                const isToday = cell.dateKey === todayKey;
                const isPastOrToday = cell.dateKey <= todayKey;
                const isBooked = !bookingSummary.isAvailable;
                const isDayAllowed = isBookingAware
                  ? isSaturdayMode
                    ? bookingSummary.isSaturday
                    : !bookingSummary.isSaturday
                  : true;
                const isBookableCell =
                  isBookingAware && cell.inCurrentMonth && !isPastOrToday && isDayAllowed;
                const isSelectedBookDate = Boolean(
                  selectedBookingDate && selectedBookingDate === cell.dateKey
                );

                const dayBookingTypes = confirmedBookingTypesByDate.get(cell.dateKey);
                const isBookingFilter =
                  activeCategory === 'BOOKING_SATURDAY' || activeCategory === 'BOOKING_OTHER';
                const matchesBookingFilter =
                  activeCategory === 'BOOKING_SATURDAY'
                    ? Boolean(dayBookingTypes?.has('SATURDAY_MANDIR'))
                    : activeCategory === 'BOOKING_OTHER'
                    ? Boolean(dayBookingTypes?.has('OTHER_DAY'))
                    : false;
                const dayBookedEntries = bookedEntriesByDate.get(cell.dateKey) ?? [];
                const showBookedHighlight = isBooked && (!isPastOrToday || !isBookingAware);
                const hasProgramOnCell = dayPrograms.length > 0;
                const hasRedHighlightBox =
                  cell.inCurrentMonth &&
                  !isBookingAware &&
                  (showBookedHighlight || hasProgramOnCell);
                const isUnifiedBookingOpenCell =
                  !isBookingAware &&
                  cell.inCurrentMonth &&
                  isBookingFilter &&
                  !isPastOrToday &&
                  !isBooked &&
                  (activeCategory === 'BOOKING_SATURDAY'
                    ? bookingSummary.isSaturday
                    : !bookingSummary.isSaturday);
                const hasVisibleBookingBadge =
                  cell.inCurrentMonth &&
                  showBookedHighlight &&
                  (activeCategory === 'ALL' || isBookingFilter);

                // Determine cell surface:
                // In booking mode: Red = already approved booking; dates remain requestable until Admin review.
                // In standalone Panchang mode: Any booked path OR Mandal program renders in a red highlighted box.
                let cellBg = 'bg-[#F3EFE5]/60 text-[#A19684]';
                let accentBar = '';
                let dateColor = 'text-[#A19684]';

                if (cell.inCurrentMonth) {
                  cellBg = 'bg-[#FFFBF2] text-[#1D2B40] hover:bg-[#FFF2D6]';
                  dateColor = isSunday ? 'text-[#B93E14]' : 'text-[#10366B]';

                  if (hasRedHighlightBox) {
                    // Red highlighted box for booked paths & any Mandal program
                    cellBg = 'bg-gradient-to-br from-[#FEF2F2] to-[#FEE2E2] text-[#7F1D1D] hover:from-[#FEE2E2] hover:to-[#FECACA]';
                    accentBar = 'border-l-[4px] border-l-[#DC2626]';
                    dateColor = 'text-[#991B1B]';
                  } else if (showBookedHighlight) {
                    // Booking mode: Red dates = Already booked
                    cellBg = 'bg-gradient-to-br from-[#FEF2F2] to-[#FEE2E2] text-[#7F1D1D] hover:from-[#FEE2E2] hover:to-[#FECACA]';
                    accentBar = 'border-l-[4px] border-l-[#DC2626]';
                    dateColor = 'text-[#991B1B]';
                  } else if (isUnifiedBookingOpenCell) {
                    // Standalone unified calendar booking filter: Green highlighted box = Available
                    cellBg = 'bg-gradient-to-br from-[#ECFDF5] to-[#DCFCE7] text-[#14532D] hover:from-[#D1FAE5] hover:to-[#BBF7D0]';
                    accentBar = 'border-l-[4px] border-l-[#15803D]';
                    dateColor = 'text-[#166534]';
                  } else if (isBookingAware && isBookableCell && !isBooked) {
                    // Green = future date eligible for a new request; server remains authoritative.
                    cellBg = 'bg-gradient-to-br from-[#ECFDF5] to-[#DCFCE7] text-[#14532D] hover:from-[#D1FAE5] hover:to-[#BBF7D0]';
                    accentBar = 'border-l-[4px] border-l-[#15803D]';
                    dateColor = 'text-[#166534]';
                  } else if (isBookingAware && isPastOrToday) {
                    cellBg = 'bg-[#F4F0E8]/95 text-[#7A6F5E]';
                    dateColor = isSunday ? 'text-[#A6715C]' : 'text-[#6A7382]';
                  } else if (isBookingAware && !isDayAllowed) {
                    cellBg = 'bg-[#F4F0E8]/95 text-[#7A6F5E]';
                    dateColor = isSunday ? 'text-[#A6715C]' : 'text-[#757D8A]';
                  } else if (highlight === 'festival') {
                    cellBg = 'bg-[#FFF0E0] text-[#5C2307] hover:bg-[#FFE3C7]';
                    accentBar = 'border-l-[3px] border-l-[#D45E14]';
                    dateColor = 'text-[#B93E14]';
                  } else if (highlight === 'ekadashi') {
                    cellBg = 'bg-[#EAF7EE] text-[#144729] hover:bg-[#DAF0E1]';
                    accentBar = 'border-l-[3px] border-l-[#1D7A44]';
                    dateColor = 'text-[#145932]';
                  } else if (highlight === 'purnima') {
                    cellBg = 'bg-[#FFF5D1] text-[#664100] hover:bg-[#FDEBA8]';
                    accentBar = 'border-l-[3px] border-l-[#D99A14]';
                    dateColor = 'text-[#9A6000]';
                  } else if (highlight === 'amavasya') {
                    cellBg = 'bg-[#E9EFF8] text-[#122D54] hover:bg-[#D9E5F5]';
                    accentBar = 'border-l-[3px] border-l-[#133C75]';
                    dateColor = 'text-[#0E2F60]';
                  } else if (highlight === 'sankashti') {
                    cellBg = 'bg-[#FFF4EB] text-[#733107] hover:bg-[#FDE6D4]';
                    accentBar = 'border-l-[3px] border-l-[#D9691A]';
                  }
                }

                if (
                  cell.inCurrentMonth &&
                  isBookingFilter &&
                  !matchesBookingFilter &&
                  !isUnifiedBookingOpenCell
                ) {
                  cellBg += ' opacity-40';
                }

                const primaryFestival = panchangItems.find((e) => e.category === 'festival');
                const primaryHoliday = panchangItems.find((e) => e.category === 'holiday');
                const primaryObservance = panchangItems.find(
                  (e) =>
                    e.category === 'ekadashi' ||
                    e.category === 'purnima' ||
                    e.category === 'amavasya' ||
                    e.category === 'sankashti' ||
                    e.category === 'pradosh'
                );

                const shortBadgeLabel = primaryFestival
                  ? getLocalizedPanchangShortLabel(primaryFestival, language)
                  : primaryObservance
                  ? getLocalizedPanchangShortLabel(primaryObservance, language)
                  : primaryHoliday
                  ? getLocalizedPanchangShortLabel(primaryHoliday, language)
                  : '';

                const isGreenAvailableCell =
                  isUnifiedBookingOpenCell || (isBookingAware && isBookableCell && !isBooked);
                const isAllViewOpenFutureCell =
                  !isBookingAware &&
                  activeCategory === 'ALL' &&
                  cell.inCurrentMonth &&
                  !isPastOrToday &&
                  !isBooked &&
                  !hasProgramOnCell;
                const isUnavailableBookingCell =
                  cell.inCurrentMonth &&
                  (isBookingFilter || isBookingAware) &&
                  !isBooked &&
                  !isGreenAvailableCell;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    disabled={!cell.inCurrentMonth}
                    onClick={() => handleCellClick(cell.dateKey, cell.inCurrentMonth)}
                    aria-label={`${formatCalendarDisplayDate(cell.dateKey, language)} — ${
                      isBooked
                        ? `${t.bookedLabel}${dayBookedEntries[0]?.shortLabel ? `: ${dayBookedEntries[0].shortLabel}` : ''}`
                        : isGreenAvailableCell
                        ? (language === 'mr' ? 'बुकिंग उपलब्ध आहे' : 'Booking available')
                        : isUnavailableBookingCell
                        ? (language === 'mr' ? 'बुकिंग उपलब्ध नाही आहे' : 'Booking is not available')
                        : language === 'mr'
                        ? daily.tithiMr
                        : daily.tithiEn
                    }`}
                    className={`relative flex min-h-[70px] w-full flex-col justify-between overflow-hidden p-1 text-left transition sm:min-h-[112px] sm:p-1.5 lg:min-h-[126px] lg:p-2 ${cellBg} ${accentBar} ${
                      cell.inCurrentMonth ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      isSelectedBookDate
                        ? 'z-10 ring-2 ring-inset ring-[#E06D16]'
                        : hasRedHighlightBox || (showBookedHighlight && cell.inCurrentMonth)
                        ? 'z-10 ring-2 ring-inset ring-[#DC2626]'
                        : isGreenAvailableCell
                        ? 'z-10 ring-2 ring-inset ring-[#16A34A]'
                        : isToday && cell.inCurrentMonth
                        ? 'z-10 ring-2 ring-inset ring-[#133C75]'
                        : ''
                    }`}
                  >
                    {/* Top Row: Large Marathi Date Number + Highlight Icon/Badge */}
                    <div className="flex w-full items-start justify-between gap-0.5">
                      <div className="flex items-baseline gap-1">
                        <span
                          className={`text-lg font-extrabold leading-none tabular-nums sm:text-2xl lg:text-[28px] ${dateColor}`}
                        >
                          {formatCalendarNumber(cell.dayNumber, language)}
                        </span>
                        <span className="hidden text-[9.5px] font-semibold opacity-60 tabular-nums sm:inline">
                          {language === 'mr' ? cell.dayNumber : toDevanagariDigits(cell.dayNumber)}
                        </span>
                      </div>

                      <div className="flex flex-col items-end gap-0.5">
                        {isToday && cell.inCurrentMonth && (
                          <span className="rounded bg-[#133C75] px-1 py-0.5 text-[7.5px] font-bold leading-none text-[#FFE59A] sm:px-1.5 sm:text-[9px]">
                            {t.today}
                          </span>
                        )}
                        {hasVisibleBookingBadge && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[7.5px] font-bold leading-none text-white shadow-sm sm:text-[9px]">
                            <CalendarCheck2 className="hidden h-2.5 w-2.5 sm:inline" aria-hidden="true" />
                            <span>{t.bookedLabel}</span>
                          </span>
                        )}
                        {!hasVisibleBookingBadge && isGreenAvailableCell && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#16A34A] px-1.5 py-0.5 text-[7px] font-bold leading-none text-white shadow-sm sm:text-[9px]">
                            <CheckCircle2 className="hidden h-2.5 w-2.5 sm:inline" aria-hidden="true" />
                            <span>{t.availableLabel}</span>
                          </span>
                        )}
                        {!hasVisibleBookingBadge &&
                          !isGreenAvailableCell &&
                          isAllViewOpenFutureCell && (
                            <span
                              title={language === 'mr' ? 'बुकिंग उपलब्ध आहे' : 'Booking available'}
                              className="inline-flex items-center gap-0.5 rounded-full border border-emerald-300 bg-emerald-50/95 px-1.5 py-0.5 text-[7px] font-bold leading-none text-emerald-800 sm:text-[8.5px]"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                              <span className="hidden sm:inline">{t.availableLabel}</span>
                            </span>
                          )}
                        {cell.inCurrentMonth &&
                          !isBookingAware &&
                          hasProgramOnCell &&
                          !hasVisibleBookingBadge && (
                            <span className="rounded bg-[#DC2626] px-1 py-0.5 text-[7px] font-bold leading-none text-white sm:px-1.5 sm:text-[9px]">
                              {language === 'mr' ? 'कार्य.' : 'Event'}
                            </span>
                          )}
                        {cell.inCurrentMonth &&
                          !hasVisibleBookingBadge &&
                          !hasProgramOnCell &&
                          !isBookableCell &&
                          highlight === 'purnima' && (
                            <Sun
                              className="h-3 w-3 shrink-0 fill-[#F5B727] text-[#B37500] sm:h-3.5 sm:w-3.5"
                              aria-hidden="true"
                            />
                          )}
                        {cell.inCurrentMonth &&
                          !hasVisibleBookingBadge &&
                          !hasProgramOnCell &&
                          !isBookableCell &&
                          highlight === 'amavasya' && (
                            <Moon
                              className="h-3 w-3 shrink-0 fill-[#133C75] text-[#133C75] sm:h-3.5 sm:w-3.5"
                              aria-hidden="true"
                            />
                          )}
                      </div>
                    </div>

                    {/* Middle Row: Daily Tithi & Nakshatra */}
                    {cell.inCurrentMonth && (
                      <div className="mt-1 space-y-0.5">
                        <p className="truncate text-[7.5px] font-bold leading-tight text-[#133C75] sm:text-[10.5px] lg:text-[11px]">
                          <span className="sm:hidden">
                            {language === 'mr' ? daily.tithiShortMr : daily.tithiShortEn}
                          </span>
                          <span className="hidden sm:inline">
                            {language === 'mr' ? daily.tithiMr : daily.tithiEn}
                          </span>
                        </p>
                        <p className="hidden truncate text-[9.5px] font-medium leading-tight text-[#7A5416] sm:block lg:text-[10px]">
                          {language === 'mr' ? daily.nakshatraMr : daily.nakshatraEn}
                        </p>
                      </div>
                    )}

                    {/* Bottom Row: Festival / Observance / Mandal Programs */}
                    {cell.inCurrentMonth && (
                      <div className="mt-1 space-y-0.5">
                        {shortBadgeLabel && (
                          <div
                            className={`hidden truncate rounded px-1 py-0.5 text-[9px] font-bold leading-tight sm:block lg:text-[9.5px] ${
                              highlight === 'festival'
                                ? 'bg-[#D45E14] text-white'
                                : highlight === 'ekadashi'
                                ? 'bg-[#1D7A44] text-white'
                                : highlight === 'purnima'
                                ? 'bg-[#D99A14] text-[#FFFDF5]'
                                : highlight === 'amavasya'
                                ? 'bg-[#133C75] text-[#FFE8A3]'
                                : highlight === 'sankashti'
                                ? 'bg-[#C85A17]/90 text-white'
                                : 'bg-[#465392] text-white'
                            }`}
                          >
                            {shortBadgeLabel}
                          </div>
                        )}
                        {dayBookedEntries.slice(0, 1).map((entry) => (
                          <div
                            key={entry.key}
                            title={entry.shortLabel}
                            className="hidden truncate rounded border border-[#DC2626] bg-[#FEE2E2] px-1 py-0.5 text-[9px] font-bold leading-tight text-[#7F1D1D] sm:block"
                          >
                            {entry.shortLabel}
                          </div>
                        ))}
                        {dayBookedEntries.length > 1 && (
                          <p className="hidden text-[8.5px] font-bold text-[#991B1B] sm:block">
                            +{formatCalendarNumber(dayBookedEntries.length - 1, language)}{' '}
                            {language === 'mr' ? 'पाठ' : 'more'}
                          </p>
                        )}
                        {isGreenAvailableCell && (
                          <div className="hidden items-center gap-1 rounded border border-[#16A34A]/45 bg-white/80 px-1 py-0.5 text-[8.5px] font-bold leading-tight text-[#166534] sm:flex">
                            <CheckCircle2 className="h-2.5 w-2.5 shrink-0 text-[#16A34A]" aria-hidden="true" />
                            <span className="truncate">
                              {language === 'mr' ? 'बुकिंग उपलब्ध' : 'Open to book'}
                            </span>
                          </div>
                        )}
                        {isUnavailableBookingCell && (
                          <span className="hidden truncate rounded bg-[#E6DFD2] px-1 py-0.5 text-[8.5px] font-semibold text-[#6E6353] sm:inline-block">
                            {language === 'mr' ? 'उपलब्ध नाही' : 'Not available'}
                          </span>
                        )}
                        {dayPrograms.slice(0, 1).map((p) => (
                          <div
                            key={p.id}
                            className="hidden truncate rounded border border-[#DC2626] bg-[#FEE2E2] px-1 py-0.5 text-[9px] font-bold leading-tight text-[#7F1D1D] sm:block"
                          >
                            {language === 'en' && p.titleEn ? p.titleEn : p.name}
                          </div>
                        ))}
                        {dayPrograms.length > 1 && (
                          <p className="hidden text-[8.5px] font-bold text-[#991B1B] sm:block">
                            +{formatCalendarNumber(dayPrograms.length - 1, language)}
                          </p>
                        )}

                        {/* Compact mobile indicator dots */}
                        <div className="flex items-center gap-0.5 sm:hidden" aria-hidden="true">
                          {(isBookableCell || isUnifiedBookingOpenCell) && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#1D7A44]" />
                          )}
                          {showBookedHighlight && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                          )}
                          {highlight === 'festival' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D45E14]" />
                          )}
                          {highlight === 'ekadashi' && !isBookableCell && !isUnifiedBookingOpenCell && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#1D7A44]" />
                          )}
                          {highlight === 'purnima' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D99A14]" />
                          )}
                          {highlight === 'amavasya' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#133C75]" />
                          )}
                          {dayPrograms.length > 0 && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                          )}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* ── Month List View ── */
          <div
            key={`list-${viewYear}-${viewMonth}`}
            className={`space-y-2.5 ${pageSlideClass}`}
          >
            {monthPrograms.length === 0 &&
            monthPanchangList.length === 0 &&
            monthFilteredBookingSlots.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#D8C59B] bg-[#FFFBF2] px-4 py-8 text-center text-xs text-[#6B4E3B]">
                {t.emptyList}
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {monthFilteredBookingSlots.map((slot) => (
                  <article
                    key={slot.key}
                    className="space-y-1.5 rounded-xl border-2 border-[#DC2626] bg-[#FEF2F2] p-3 text-xs text-[#7F1D1D] shadow-sm"
                  >
                    <span className="inline-block rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {slot.bookingType === 'SATURDAY_MANDIR'
                        ? getLocalizedUnifiedCategoryLabel('BOOKING_SATURDAY', language)
                        : getLocalizedUnifiedCategoryLabel('BOOKING_OTHER', language)}
                    </span>
                    <p className="font-bold text-[#7F1D1D]">
                      {slot.title ? `${slot.title} · ` : ''}
                      {slot.bookingType === 'SATURDAY_MANDIR'
                        ? language === 'mr'
                          ? 'शनिवार मंदिर पाठ बुक'
                          : 'Saturday Mandir Booked'
                        : language === 'mr'
                        ? 'इतर दिवस पाठ बुक'
                        : 'Other-Day Path Booked'}
                    </p>
                    <p className="font-medium text-[#991B1B]">
                      {formatCalendarDisplayDate(slot.date, language)}
                    </p>
                    <p className="tabular-nums">
                      {t.timeLabel}: {slot.startTime} – {slot.endTime}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetailDateKey(slot.date)}
                      className="rounded border border-[#DC2626] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7F1D1D] hover:bg-[#FEE2E2]"
                    >
                      {t.fullDetails}
                    </button>
                  </article>
                ))}
                {monthPrograms.map((p) => (
                  <article
                    key={p.id}
                    className="space-y-1.5 rounded-xl border-2 border-[#DC2626] bg-[#FEF2F2] p-3 text-xs text-[#450A0A] shadow-sm"
                  >
                    <span className="inline-block rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {getLocalizedUnifiedCategoryLabel(resolveProgramCategory(p), language)}
                    </span>
                    <p className="font-bold text-[#7F1D1D]">
                      {language === 'en' && p.titleEn ? p.titleEn : p.name}
                    </p>
                    <p className="font-medium text-[#991B1B]">
                      {formatEventDateRangeMarathi(p.date, p.endDate)}
                    </p>
                    {p.eventTime && (
                      <p>
                        {t.timeLabel}: {p.eventTime}
                      </p>
                    )}
                    {p.location && (
                      <p>
                        {t.locationLabel}: {p.location}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setDetailDateKey(p.date.slice(0, 10))}
                        className="rounded bg-[#B91C1C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#991B1B]"
                      >
                        {t.fullDetails}
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareProgram(p)}
                        className="inline-flex items-center gap-1 rounded border border-[#DC2626] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7F1D1D] hover:bg-[#FEE2E2]"
                      >
                        <Share2 className="h-3 w-3" /> {t.share}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
        </div>

        {/* ── Legend & Panchang Reference Note ── */}
        <div className="space-y-2 border-t border-[#E5D3A8] pt-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#2A3342]">
            {(isBookingAware ||
              activeCategory === 'BOOKING_SATURDAY' ||
              activeCategory === 'BOOKING_OTHER') ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1 text-[#14532D]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                  <span>{t.legendAvailable}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-[#FEF2F2] px-2.5 py-1 text-[#7F1D1D]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                  <span>{t.legendBooked}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D8CEBB] bg-[#F4F0E8] px-2.5 py-1 text-[#5C4A2D]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#8A795E]" aria-hidden="true" />
                  <span>{language === 'mr' ? 'बुकिंग उपलब्ध नाही आहे' : 'Not Available'}</span>
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1 text-[#14532D]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                  <span>{language === 'mr' ? 'उपलब्ध तारीख' : 'Available'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-[#FEF2F2] px-2.5 py-1 text-[#7F1D1D]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                  <span>{t.legendBooked}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6A476] bg-[#FFF0E0] px-2.5 py-1 text-[#5C2307]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D45E14]" aria-hidden="true" />
                  <span>{t.legendFestival}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8FC8A4] bg-[#EAF7EE] px-2.5 py-1 text-[#144729]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#1D7A44]" aria-hidden="true" />
                  <span>{t.legendEkadashi}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6C062] bg-[#FFF5D1] px-2.5 py-1 text-[#664100]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D99A14]" aria-hidden="true" />
                  <span>{t.legendPurnima}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8DA4C7] bg-[#E9EFF8] px-2.5 py-1 text-[#122D54]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#133C75]" aria-hidden="true" />
                  <span>{t.legendAmavasya}</span>
                </span>
              </>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-[#FEE2E2] px-2.5 py-1 text-[#7F1D1D]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#B91C1C]" aria-hidden="true" />
              <span>{t.legendProgram}</span>
            </span>
          </div>
          <p className="text-[10.5px] leading-relaxed text-[#6E6049]">{t.approxNote}</p>
        </div>
      </div>

      {/* ── Clickable Date Detail Popup ── */}
      <Modal
        isOpen={Boolean(detailDateKey)}
        onClose={() => setDetailDateKey(null)}
        title={detailDateKey ? formatCalendarDisplayDate(detailDateKey, language) : ''}
        maxWidthClass="max-w-2xl"
      >
        {detailDateKey && detailDaily && (
          <div className="space-y-4">
            {/* Traditional Panchang Summary Grid */}
            <div className="overflow-hidden rounded-xl border-2 border-[#133C75]/80 bg-[#FFFBF0]">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#133C75] px-3.5 py-2 text-xs font-semibold text-[#FFE59A]">
                <span>
                  {t.marathiMonthLabel}:{' '}
                  {language === 'mr' ? detailDaily.marathiMonthMr : detailDaily.marathiMonthEn}
                </span>
                <span className="tabular-nums text-[#DCE8FA]">{detailDateKey}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[#E5D3A8] bg-white p-2.5">
                  <p className="text-[10.5px] font-semibold text-[#8A6D32]">{t.pakshaLabel}</p>
                  <p className="mt-0.5 text-xs font-bold text-[#133C75] sm:text-sm">
                    {language === 'mr' ? detailDaily.pakshaMr : detailDaily.pakshaEn}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5D3A8] bg-white p-2.5">
                  <p className="text-[10.5px] font-semibold text-[#8A6D32]">{t.tithiLabel}</p>
                  <p className="mt-0.5 text-xs font-bold text-[#B93E14] sm:text-sm">
                    {language === 'mr' ? detailDaily.tithiMr : detailDaily.tithiEn}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5D3A8] bg-white p-2.5">
                  <p className="text-[10.5px] font-semibold text-[#8A6D32]">{t.nakshatraLabel}</p>
                  <p className="mt-0.5 text-xs font-bold text-[#133C75] sm:text-sm">
                    {language === 'mr' ? detailDaily.nakshatraMr : detailDaily.nakshatraEn}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5D3A8] bg-white p-2.5">
                  <p className="text-[10.5px] font-semibold text-[#8A6D32]">
                    {t.marathiMonthLabel}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-[#1D4729] sm:text-sm">
                    {language === 'mr' ? detailDaily.marathiMonthMr : detailDaily.marathiMonthEn}
                  </p>
                </div>
              </div>
            </div>

            {/* Existing Bookings & Availability Status */}
            {detailBooking && (
              <div
                className={`space-y-2.5 rounded-xl border-2 p-3.5 text-xs ${
                  isDetailBooked
                    ? 'border-[#DC2626] bg-[#FEF2F2] text-[#7F1D1D]'
                    : isDetailAvailableForBooking
                    ? 'border-[#16A34A] bg-[#ECFDF3] text-[#14532D]'
                    : 'border-[#D8C59B] bg-[#F8F3E8] text-[#5C4A2D]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${
                        isDetailBooked
                          ? 'bg-[#DC2626]'
                          : isDetailAvailableForBooking
                          ? 'bg-[#16A34A]'
                          : 'bg-[#8A795E]'
                      }`}
                    >
                      {isDetailBooked ? (
                        <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                      ) : isDetailAvailableForBooking ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Ban className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold">
                        {t.existingBookingsHeading}:{' '}
                        {isDetailBooked
                          ? `${detailBookedUserNames ? `${detailBookedUserNames} — ` : ''}${detailBookedTypeMessage}`
                          : isDetailAvailableForBooking
                          ? language === 'mr'
                            ? 'बुकिंग उपलब्ध आहे'
                            : 'Booking is available'
                          : detailUnavailableText}
                      </p>
                      <p className="text-[11px] opacity-90">
                        {detailBooking.isSaturday ? t.saturdayRule : t.otherDayRule}
                      </p>
                    </div>
                  </div>

                  {canBookDetailDate && onSelectAvailableDate && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAvailableDate(detailDateKey);
                        setDetailDateKey(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#D45E14] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#B24C0D]"
                    >
                      <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                      <span>{detailBooking.isSaturday ? t.bookNowSaturday : t.bookNowOther}</span>
                    </button>
                  )}

                  {canOpenUnifiedDetailBooking && onOpenBookingCalendar && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenBookingCalendar(
                          detailDateKey,
                          detailBooking.isSaturday ? 'SATURDAY_MANDIR' : 'OTHER_DAY'
                        );
                        setDetailDateKey(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#15803D]"
                    >
                      <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {detailBooking.isSaturday ? t.bookNowSaturday : t.bookNowOther}
                      </span>
                    </button>
                  )}
                </div>

                {detailUnavailableReason && (
                  <p className="inline-flex items-center gap-1.5 rounded-lg bg-white/75 px-2.5 py-1.5 text-[11px] font-semibold">
                    <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{detailUnavailableReason}</span>
                  </p>
                )}

                {detailVisibleBookings.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    {detailVisibleBookings.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 bg-white/85 px-2.5 py-2 text-[11px] text-[#2B1F12]"
                      >
                        <div>
                          <p className="font-bold text-[#7A231D]">{b.familyName}</p>
                          <p className="text-[#5E4431]">
                            {PATH_BOOKING_TYPE_LABELS[b.bookingType]} ·{' '}
                            <span className="tabular-nums font-semibold">
                              {b.startTime}–{b.endTime}
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {b.syncState === 'PENDING_SYNC' && (
                            <span className="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              प्रलंबित Sync
                            </span>
                          )}
                          {b.syncState === 'NEEDS_ATTENTION' && (
                            <span className="rounded border border-red-300 bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-900">
                              लक्ष आवश्यक
                            </span>
                          )}
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${PATH_BOOKING_STATUS_CLASSES[b.status]}`}
                          >
                            {PATH_BOOKING_STATUS_LABELS[b.status]}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : detailApprovedSlots.length > 0 ? (
                  <div className="space-y-1 pt-0.5">
                    <p className="font-semibold">{t.bookedSlotsLabel}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {detailApprovedSlots.map((s) => (
                        <span
                          key={`${detailDateKey}-${s.startTime}-${s.endTime}`}
                          className="rounded border border-[#CE7F78] bg-white px-2 py-0.5 font-semibold tabular-nums"
                        >
                          {detailBooking.isSaturday
                            ? PATH_BOOKING_TYPE_LABELS.SATURDAY_MANDIR
                            : PATH_BOOKING_TYPE_LABELS.OTHER_DAY}{' '}
                          · {s.startTime}–{s.endTime}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Mandal Programs on this specific date */}
            {detailPrograms.length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-[#7A231D] sm:text-sm">
                  {t.programsHeading} ({formatCalendarNumber(detailPrograms.length, language)})
                </h5>
                <div className="space-y-2">
                  {detailPrograms.map((p) => (
                    <div
                      key={p.id}
                      className="space-y-1.5 rounded-xl border-2 border-[#DC2626] bg-[#FEF2F2] p-3 text-xs text-[#450A0A]"
                    >
                      {p.imageUrl && (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="h-28 w-full rounded-lg border border-[#DC2626]/40 object-cover"
                        />
                      )}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#7F1D1D]">
                            {language === 'en' && p.titleEn ? p.titleEn : p.name}
                          </p>
                          {p.titleEn && language === 'mr' && (
                            <p className="text-[11px] text-[#991B1B]">{p.titleEn}</p>
                          )}
                        </div>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            PROGRAM_STATUS_META[p.status].badgeClass
                          }`}
                        >
                          {PROGRAM_STATUS_META[p.status].shortLabel}
                        </span>
                      </div>
                      <p className="font-medium text-[#991B1B]">
                        {formatEventDateRangeMarathi(p.date, p.endDate)}
                      </p>
                      {(p.eventTime || p.location) && (
                        <div className="flex flex-wrap gap-3 text-[11px] text-[#7F1D1D]">
                          {p.eventTime && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-[#DC2626]" /> {p.eventTime}
                            </span>
                          )}
                          {p.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[#DC2626]" /> {p.location}
                            </span>
                          )}
                        </div>
                      )}
                      {p.description && <p className="leading-relaxed">{p.description}</p>}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {onSelectProgramDetails && (
                          <button
                            type="button"
                            onClick={() => {
                              setDetailDateKey(null);
                              onSelectProgramDetails(p);
                            }}
                            className="rounded-lg bg-[#B91C1C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#991B1B]"
                          >
                            {t.fullDetails}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onShareProgram(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DC2626] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7F1D1D] hover:bg-[#FEE2E2]"
                        >
                          <Share2 className="h-3 w-3" /> {t.share}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Specific Religious Festival / Tithi for THIS date */}
            {detailPanchang.length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-[#133C75] sm:text-sm">
                  {t.festivalsHeading}
                </h5>
                <div className="space-y-2">
                  {detailPanchang.map((entry) => {
                    const catLabel = getLocalizedCategoryLabel(entry.category, language);
                    const unifiedMeta =
                      UNIFIED_CATEGORY_META_MAP[mapPanchangToUnifiedCategory(entry)];
                    return (
                      <div
                        key={entry.id}
                        className={`space-y-1 rounded-xl border p-3 text-xs ${unifiedMeta.pillClass}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="font-bold">{getLocalizedPanchangTitle(entry, language)}</p>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${unifiedMeta.badgeClass}`}
                          >
                            {catLabel}
                          </span>
                        </div>
                        {entry.tithi && (
                          <p className="text-[11px] font-medium opacity-90">
                            {t.tithiLabel}: {translateTithiText(entry.tithi, language)}
                          </p>
                        )}
                        {entry.tithiWindow && (
                          <p className="text-[11px] opacity-85">
                            {t.timeLabel}: {entry.tithiWindow}
                          </p>
                        )}
                        {entry.moonriseIst && (
                          <p className="inline-flex items-center gap-1 text-[11px]">
                            <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {t.moonriseLabel}: {entry.moonriseIst}
                            </span>
                          </p>
                        )}
                        {entry.note && <p className="text-[11px] italic opacity-85">{entry.note}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {detailPanchang.length === 0 && detailPrograms.length === 0 && (
              <p className="rounded-lg border border-dashed border-[#DFCCA0] bg-[#FFFBF2] px-4 py-4 text-center text-xs text-[#6E6049]">
                {t.noEntries}
              </p>
            )}

            <p className="text-[10.5px] leading-relaxed text-[#6E6049]">{t.approxNote}</p>
          </div>
        )}
      </Modal>
    </div>
  );
};
