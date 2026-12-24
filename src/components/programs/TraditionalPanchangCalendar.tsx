import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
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
  DEFAULT_PANCHANG_LOCATION,
  toDevanagariDigits,
  type MarathiMonthSpan,
  type PanchangEntry,
} from '../../utils/marathiCalendar';
import {
  getDateBookingSummary,
  type BookingAvailabilitySlot,
  type PathBookingRequest,
  type PathBookingType,
} from '../../utils/pathBooking';
import type { CalendarDayCell } from '../../utils/pathBooking';
import {
  UNIFIED_CALENDAR_CATEGORIES,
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
  getLocalizedMarathiMonth,
  getLocalizedPanchangShortLabel,
  getLocalizedPanchangTitle,
  getLocalizedUnifiedCategoryLabel,
  translateTithiText,
  type CalendarLanguage,
  type CalendarStyle,
} from '../../utils/dailyPanchang';

const QUICK_YEARS = [2026, 2027, 2028] as const;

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
  calendarStyle: CalendarStyle;
  onStyleChange: (style: CalendarStyle) => void;
  language: CalendarLanguage;
  onLanguageChange: (lang: CalendarLanguage) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onJumpYear: (yr: number) => void;
  onExportPdf: () => void;
  exportingPdf: boolean;
  shareNote: string;
  onShareProgram: (program: Program) => void;
  onSelectProgramDetails?: (program: Program) => void;
  /** Optional Path Booking integration props (provided by DevotionalBookingCalendar). */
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
  /** Hide booking rule strip when used purely as an event calendar. */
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
  calendarStyle,
  onStyleChange,
  language,
  onLanguageChange,
  onPrevMonth,
  onNextMonth,
  onToday,
  onJumpYear,
  onExportPdf,
  exportingPdf,
  shareNote,
  onShareProgram,
  onSelectProgramDetails,
  bookingMode,
  selectedBookingDate,
  bookings = [],
  availability = [],
  onSelectAvailableDate,
  monthFilteredBookingSlots = [],
  showBookingRules = false,
}) => {
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [detailDateKey, setDetailDateKey] = useState<string | null>(null);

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

  // Highlights strip: key Festivals, Ekadashi, Purnima, Amavasya, Sankashti for the displayed month
  const monthHighlights = useMemo(
    () =>
      monthPanchangList.filter((e) =>
        ['festival', 'ekadashi', 'purnima', 'amavasya', 'sankashti'].includes(e.category)
      ),
    [monthPanchangList]
  );

  // Detail modal data
  const detailPanchang = detailDateKey ? panchangByDate.get(detailDateKey) ?? [] : [];
  const detailPrograms = detailDateKey ? programsByDate.get(detailDateKey) ?? [] : [];
  const detailDaily = detailDateKey ? getDailyPanchangInfo(detailDateKey, detailPanchang) : null;
  const detailBooking =
    detailDateKey && isBookingAware
      ? getDateBookingSummary(detailDateKey, bookings, availability)
      : null;

  const isDetailPastOrToday = detailDateKey ? detailDateKey <= todayKey : false;
  const isDetailDayAllowed = detailBooking
    ? isSaturdayMode
      ? detailBooking.isSaturday
      : !detailBooking.isSaturday
    : false;
  const isDetailBooked = detailBooking ? !detailBooking.isAvailable : false;
  const canBookDetailDate = Boolean(
    isBookingAware && detailDateKey && !isDetailPastOrToday && isDetailDayAllowed && !isDetailBooked
  );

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
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h3 className="font-serif text-xl font-bold tracking-tight text-white sm:text-2xl lg:text-[26px]">
                {GREGORIAN_MONTHS[language][viewMonth]}{' '}
                {formatCalendarNumber(viewYear, language)}
              </h3>
              <span className="text-xs font-medium text-[#D6E4F8] tabular-nums sm:text-sm">
                ({language === 'mr' ? viewYear : toDevanagariDigits(viewYear)})
              </span>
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

          {/* Right Controls: Style Toggle + Language Toggle */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex rounded-lg border border-[#E0A82E]/70 bg-[#0A2245] p-0.5"
              role="group"
              aria-label="Calendar Style"
            >
              <button
                type="button"
                onClick={() => onStyleChange('traditional')}
                aria-pressed={calendarStyle === 'traditional'}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:text-xs ${
                  calendarStyle === 'traditional'
                    ? 'bg-[#E06D16] text-white shadow-sm'
                    : 'text-[#E3ECF9] hover:bg-white/10'
                }`}
              >
                {t.traditionalLabel}
              </button>
              <button
                type="button"
                onClick={() => onStyleChange('modern')}
                aria-pressed={calendarStyle === 'modern'}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:text-xs ${
                  calendarStyle === 'modern'
                    ? 'bg-[#E06D16] text-white shadow-sm'
                    : 'text-[#E3ECF9] hover:bg-white/10'
                }`}
              >
                {t.modernLabel}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onLanguageChange(language === 'mr' ? 'en' : 'mr')}
              aria-label={`Switch language to ${t.langToggleLabel}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0C15A] bg-[#FFF8E6] px-2.5 py-1.5 text-[11px] font-bold text-[#10366B] whitespace-nowrap transition hover:bg-[#FCEBBF] sm:text-xs"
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
            <button
              type="button"
              onClick={onExportPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E06D16] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#C2590B] disabled:opacity-50 sm:text-xs"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{exportingPdf ? t.downloadingPdf : t.downloadPdf}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="space-y-3.5 p-2.5 sm:p-4">
        {/* Optional Path Booking Rule Strip */}
        {showBookingRules && bookingMode && (
          <div className="rounded-lg border border-[#E5C97B] bg-[#FDF5E0] px-3 py-2 text-xs text-[#3C2B1A]">
            {isSaturdayMode ? (
              <span className="font-semibold text-[#133C75]">{t.saturdayRule}</span>
            ) : (
              <span className="font-semibold text-[#133C75]">{t.otherDayRule}</span>
            )}
            <span className="mx-1.5 text-[#C7A149]">·</span>
            <span>
              {language === 'mr'
                ? 'तारीख दाबून पूर्ण तिथी, नक्षत्र, कार्यक्रम आणि बुकिंग उपलब्धता पहा.'
                : 'Tap any date for full Tithi, Nakshatra, events, and booking availability.'}
            </span>
          </div>
        )}

        {/* Search & Category Filters */}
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
            {UNIFIED_CALENDAR_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => onCategoryChange(active ? 'ALL' : cat.key)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-[#D45E14] bg-[#FFF0E0] text-[#8F3B09]'
                      : 'border-[#E2D2AF] bg-white text-[#3F3527] hover:bg-[#FDF5E3]'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${cat.dotClass}`} aria-hidden="true" />
                  <span>{getLocalizedUnifiedCategoryLabel(cat.key, language)}</span>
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

        {/* ── 7-Column Traditional Monthly Grid ── */}
        {layout === 'grid' ? (
          <div className="overflow-hidden rounded-xl border-2 border-[#133C75]/85 bg-[#FFFBF2]">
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

                const bookingSummary = isBookingAware
                  ? getDateBookingSummary(cell.dateKey, bookings, availability)
                  : null;
                const isToday = cell.dateKey === todayKey;
                const isPastOrToday = cell.dateKey <= todayKey;
                const isBooked = bookingSummary ? !bookingSummary.isAvailable : false;
                const isDayAllowed = bookingSummary
                  ? isSaturdayMode
                    ? bookingSummary.isSaturday
                    : !bookingSummary.isSaturday
                  : true;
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

                // Determine cell surface using traditional blue, saffron, cream & gold highlights
                let cellBg = 'bg-[#F3EFE5]/60 text-[#A19684]';
                let accentBar = '';
                let dateColor = 'text-[#A19684]';

                if (cell.inCurrentMonth) {
                  cellBg = 'bg-[#FFFBF2] text-[#1D2B40] hover:bg-[#FFF2D6]';
                  dateColor = isSunday ? 'text-[#B93E14]' : 'text-[#10366B]';

                  if (isBooked && isBookingAware && !isPastOrToday) {
                    cellBg = 'bg-[#FCECE9] text-[#7D211A] hover:bg-[#F9DDD7]';
                    accentBar = 'border-l-[3px] border-l-[#C43C32]';
                    dateColor = 'text-[#8F1F18]';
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
                  } else if (isBookingAware && isSaturdayMode && !isPastOrToday && isDayAllowed) {
                    cellBg = 'bg-[#F0F7F1] text-[#1D4029] hover:bg-[#E1F0E4]';
                  } else if (isBookingAware && isPastOrToday) {
                    cellBg = 'bg-[#F5F1E8]/85 text-[#7A7060]';
                    dateColor = isSunday ? 'text-[#A46750]' : 'text-[#5A6475]';
                  }
                }

                if (cell.inCurrentMonth && isBookingFilter && !matchesBookingFilter) {
                  cellBg += ' opacity-45';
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

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    disabled={!cell.inCurrentMonth}
                    onClick={() => handleCellClick(cell.dateKey, cell.inCurrentMonth)}
                    aria-label={`${formatCalendarDisplayDate(cell.dateKey, language)} — ${
                      language === 'mr' ? daily.tithiMr : daily.tithiEn
                    }, ${language === 'mr' ? daily.nakshatraMr : daily.nakshatraEn}`}
                    className={`relative flex min-h-[68px] w-full flex-col justify-between overflow-hidden p-1 text-left transition sm:min-h-[112px] sm:p-1.5 lg:min-h-[126px] lg:p-2 ${cellBg} ${accentBar} ${
                      cell.inCurrentMonth ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      isSelectedBookDate
                        ? 'z-10 ring-2 ring-inset ring-[#E06D16]'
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
                          <span className="rounded bg-[#133C75] px-1 py-0.5 text-[8px] font-bold leading-none text-[#FFE59A] sm:px-1.5 sm:text-[9px]">
                            {t.today}
                          </span>
                        )}
                        {cell.inCurrentMonth && isBooked && isBookingAware && !isPastOrToday && (
                          <span className="rounded bg-[#C43C32] px-1 py-0.5 text-[7.5px] font-bold leading-none text-white sm:text-[9px]">
                            {t.bookedLabel}
                          </span>
                        )}
                        {cell.inCurrentMonth && !isBooked && highlight === 'purnima' && (
                          <Sun
                            className="h-3 w-3 shrink-0 fill-[#F5B727] text-[#B37500] sm:h-3.5 sm:w-3.5"
                            aria-hidden="true"
                          />
                        )}
                        {cell.inCurrentMonth && !isBooked && highlight === 'amavasya' && (
                          <Moon
                            className="h-3 w-3 shrink-0 fill-[#133C75] text-[#133C75] sm:h-3.5 sm:w-3.5"
                            aria-hidden="true"
                          />
                        )}
                        {cell.inCurrentMonth &&
                          isBookingAware &&
                          isSaturdayMode &&
                          !isBooked &&
                          !isPastOrToday &&
                          isDayAllowed && (
                            <span className="hidden rounded bg-[#1D7A44] px-1 py-0.5 text-[8.5px] font-bold leading-none text-white lg:inline-block">
                              {t.availableLabel}
                            </span>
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
                        {dayPrograms.slice(0, 1).map((p) => (
                          <div
                            key={p.id}
                            className="hidden truncate rounded border border-[#D4A024]/70 bg-[#FFF8E0] px-1 py-0.5 text-[9px] font-semibold leading-tight text-[#7A231D] sm:block"
                          >
                            {language === 'en' && p.titleEn ? p.titleEn : p.name}
                          </div>
                        ))}
                        {dayPrograms.length > 1 && (
                          <p className="hidden text-[8.5px] font-semibold text-[#7A231D] sm:block">
                            +{formatCalendarNumber(dayPrograms.length - 1, language)}
                          </p>
                        )}

                        {/* Compact mobile highlight dots */}
                        <div className="flex items-center gap-0.5 sm:hidden" aria-hidden="true">
                          {highlight === 'festival' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D45E14]" />
                          )}
                          {highlight === 'ekadashi' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#1D7A44]" />
                          )}
                          {highlight === 'purnima' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D99A14]" />
                          )}
                          {highlight === 'amavasya' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#133C75]" />
                          )}
                          {highlight === 'sankashti' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#E06D16]" />
                          )}
                          {dayPrograms.length > 0 && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#7A231D]" />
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
          <div className="space-y-2.5">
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
                    className="space-y-1.5 rounded-xl border border-[#CE7F78] bg-[#FCECE9] p-3 text-xs text-[#7D211A]"
                  >
                    <p className="text-[10.5px] font-bold">
                      {slot.bookingType === 'SATURDAY_MANDIR'
                        ? getLocalizedUnifiedCategoryLabel('BOOKING_SATURDAY', language)
                        : getLocalizedUnifiedCategoryLabel('BOOKING_OTHER', language)}
                    </p>
                    <p className="font-bold">
                      {slot.title ?? (language === 'mr' ? 'मंजूर पाठ बुकिंग' : 'Approved Path Booking')}
                    </p>
                    <p>{formatCalendarDisplayDate(slot.date, language)}</p>
                    <p className="tabular-nums">
                      {t.timeLabel}: {slot.startTime} – {slot.endTime}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetailDateKey(slot.date)}
                      className="rounded border border-[#CE7F78] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7D211A]"
                    >
                      {t.fullDetails}
                    </button>
                  </article>
                ))}
                {monthPrograms.map((p) => {
                  const catMeta = UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(p)];
                  return (
                    <article
                      key={p.id}
                      className="space-y-1.5 rounded-xl border-2 border-[#E0A82E]/70 bg-[#FFF8E4] p-3 text-xs text-[#1E2A3A]"
                    >
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                      >
                        {getLocalizedUnifiedCategoryLabel(resolveProgramCategory(p), language)}
                      </span>
                      <p className="font-bold text-[#7A231D]">
                        {language === 'en' && p.titleEn ? p.titleEn : p.name}
                      </p>
                      <p className="font-medium text-[#133C75]">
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
                          className="rounded bg-[#133C75] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          {t.fullDetails}
                        </button>
                        <button
                          type="button"
                          onClick={() => onShareProgram(p)}
                          className="inline-flex items-center gap-1 rounded border border-[#D4A024] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A231D]"
                        >
                          <Share2 className="h-3 w-3" /> {t.share}
                        </button>
                      </div>
                    </article>
                  );
                })}
                {monthPanchangList.map((entry) => {
                  const catLabel = getLocalizedCategoryLabel(entry.category, language);
                  const unifiedMeta = UNIFIED_CATEGORY_META_MAP[mapPanchangToUnifiedCategory(entry)];
                  return (
                    <article
                      key={entry.id}
                      onClick={() => setDetailDateKey(entry.date)}
                      className="cursor-pointer space-y-1 rounded-xl border border-[#DFCCA0] bg-white p-3 text-xs text-[#1E2A3A] transition hover:border-[#D45E14]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-[#133C75]">
                          {getLocalizedPanchangTitle(entry, language)}
                        </p>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${unifiedMeta.badgeClass}`}
                        >
                          {catLabel}
                        </span>
                      </div>
                      <p className="font-medium text-[#B93E14]">
                        {formatCalendarDisplayDate(entry.date, language)}
                      </p>
                      <p className="text-[11px] text-[#5C4A2D]">
                        {getLocalizedMarathiMonth(entry.marathiMonth, language)}
                        {entry.tithi ? ` · ${translateTithiText(entry.tithi, language)}` : ''}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Traditional Panchang Bottom Highlights Strip ── */}
        {monthHighlights.length > 0 && (
          <div className="rounded-xl border border-[#D4A024]/70 bg-gradient-to-r from-[#FDF5DF] via-[#FFFBF0] to-[#FDF5DF] p-3">
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#133C75] sm:text-sm">
              <Sparkles className="h-4 w-4 text-[#D45E14]" aria-hidden="true" />
              <span>{t.upcomingInMonth}</span>
            </h4>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {monthHighlights.map((entry) => {
                const dayNum = Number(entry.date.slice(8, 10));
                const badgeClass =
                  entry.category === 'festival'
                    ? 'border-[#E6A476] bg-[#FFF0E0] text-[#8F3B09]'
                    : entry.category === 'ekadashi'
                    ? 'border-[#8FC8A4] bg-[#EAF7EE] text-[#144729]'
                    : entry.category === 'purnima'
                    ? 'border-[#E6C062] bg-[#FFF5D1] text-[#664100]'
                    : entry.category === 'amavasya'
                    ? 'border-[#8DA4C7] bg-[#E9EFF8] text-[#122D54]'
                    : 'border-[#E8B185] bg-[#FFF4EB] text-[#733107]';
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setDetailDateKey(entry.date)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition hover:brightness-95 ${badgeClass}`}
                  >
                    <span className="inline-flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded bg-white/85 px-1 text-xs font-extrabold tabular-nums">
                      {formatCalendarNumber(dayNum, language)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {getLocalizedPanchangTitle(entry, language)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Legend & Panchang Reference Note ── */}
        <div className="space-y-2 border-t border-[#E5D3A8] pt-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-[#2A3342]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm border-l-[3px] border-[#E6A476] border-l-[#D45E14] bg-[#FFF0E0]" />
              <span>{t.legendFestival}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm border-l-[3px] border-[#8FC8A4] border-l-[#1D7A44] bg-[#EAF7EE]" />
              <span>{t.legendEkadashi}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm border-l-[3px] border-[#E6C062] border-l-[#D99A14] bg-[#FFF5D1]" />
              <span>{t.legendPurnima}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm border-l-[3px] border-[#8DA4C7] border-l-[#133C75] bg-[#E9EFF8]" />
              <span>{t.legendAmavasya}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#7A231D]" />
              <span>{t.legendProgram}</span>
            </span>
            {isBookingAware && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm border border-[#C43C32] bg-[#FCECE9]" />
                  <span>{t.legendBooked}</span>
                </span>
                {isSaturdayMode && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm border border-[#8FC8A4] bg-[#F0F7F1]" />
                    <span>{t.legendAvailableSat}</span>
                  </span>
                )}
              </>
            )}
          </div>
          <p className="text-[10.5px] leading-relaxed text-[#6E6049]">{t.approxNote}</p>
        </div>
      </div>

      {/* ── Clickable Date Detail Modal ── */}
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

            {/* Verified Festivals / Ekadashi / Purnima / Amavasya / Sankashti */}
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

            {/* Mandal Programs */}
            {detailPrograms.length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-[#7A231D] sm:text-sm">
                  {t.programsHeading} ({formatCalendarNumber(detailPrograms.length, language)})
                </h5>
                <div className="space-y-2">
                  {detailPrograms.map((p) => (
                    <div
                      key={p.id}
                      className="space-y-1.5 rounded-xl border border-[#D4A024] bg-[#FFF8E6] p-3 text-xs text-[#2B1F12]"
                    >
                      {p.imageUrl && (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="h-28 w-full rounded-lg border border-[#E5C97B] object-cover"
                        />
                      )}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#7A231D]">
                            {language === 'en' && p.titleEn ? p.titleEn : p.name}
                          </p>
                          {p.titleEn && language === 'mr' && (
                            <p className="text-[11px] text-[#8B6239]">{p.titleEn}</p>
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
                      <p className="font-medium text-[#133C75]">
                        {formatEventDateRangeMarathi(p.date, p.endDate)}
                      </p>
                      {(p.eventTime || p.location) && (
                        <div className="flex flex-wrap gap-3 text-[11px] text-[#5C442C]">
                          {p.eventTime && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-[#D45E14]" /> {p.eventTime}
                            </span>
                          )}
                          {p.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[#D45E14]" /> {p.location}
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
                            className="rounded-lg bg-[#133C75] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            {t.fullDetails}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onShareProgram(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4A024] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A231D]"
                        >
                          <Share2 className="h-3 w-3" /> {t.share}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Path Booking Status & Action */}
            {isBookingAware && detailBooking && (
              <div
                className={`space-y-2 rounded-xl border p-3 text-xs ${
                  detailBooking.isAvailable
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : 'border-[#C43C32] bg-[#FCECE9] text-[#7D211A]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold">
                      {t.bookingHeading}:{' '}
                      {detailBooking.isAvailable ? t.availableLabel : t.bookedLabel}
                    </p>
                    <p className="text-[11px] opacity-85">
                      {detailBooking.isSaturday ? t.saturdayRule : t.otherDayRule}
                    </p>
                  </div>
                  {canBookDetailDate && onSelectAvailableDate && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAvailableDate(detailDateKey);
                        setDetailDateKey(null);
                      }}
                      className="rounded-lg bg-[#D45E14] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B24C0D]"
                    >
                      {isSaturdayMode ? t.bookNowSaturday : t.bookNowOther}
                    </button>
                  )}
                </div>
                {!detailBooking.isAvailable && (
                  <p className="tabular-nums font-medium">
                    {t.bookedSlotsLabel}{' '}
                    {detailBooking.slots
                      .filter((s) => s.status === 'APPROVED')
                      .map((s) => `${s.startTime}–${s.endTime}`)
                      .join(' · ')}
                  </p>
                )}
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
