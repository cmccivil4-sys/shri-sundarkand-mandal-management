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
  X,
} from 'lucide-react';
import { TraditionalPanchangCalendar } from './TraditionalPanchangCalendar';
import {
  CALENDAR_LANG_STORAGE_KEY,
  CALENDAR_STYLE_STORAGE_KEY,
  CALENDAR_UI_STRINGS,
  GREGORIAN_MONTHS,
  WEEKDAYS_SHORT,
  formatCalendarDisplayDate,
  formatCalendarNumber,
  getDailyPanchangInfo,
  getLocalizedPanchangShortLabel,
  getLocalizedPanchangTitle,
  getLocalizedUnifiedCategoryLabel,
  type CalendarLanguage,
  type CalendarStyle,
} from '../../utils/dailyPanchang';
import type { Program } from '../../types/Transaction';
import {
  DEFAULT_PANCHANG_LOCATION,
  MARATHI_PANCHANG_ENTRIES,
  PANCHANG_CATEGORY_META,
  formatMarathiDisplayDate,
  getMarathiMonthsForGregorianMonth,
  getPanchangForMonth,
  groupPanchangByDate,
  toDevanagariDigits,
  type PanchangEntry,
} from '../../utils/marathiCalendar';
import {
  buildMonthCalendarGrid,
  getDateBookingSummary,
  type BookingAvailabilitySlot,
  type PathBookingRequest,
  type PathBookingType,
} from '../../utils/pathBooking';
import {
  UNIFIED_CALENDAR_CATEGORIES,
  UNIFIED_CATEGORY_META_MAP,
  buildEventShareText,
  buildProgramsByDateMap,
  formatEventDateRangeMarathi,
  mapPanchangToUnifiedCategory,
  matchesEventSearch,
  resolveProgramCategory,
  type UnifiedCalendarCategory,
} from '../../utils/eventCalendarSync';
import { exportMandalCalendarPdf } from '../../services/calendarPdfService';
import { PROGRAM_STATUS_META } from '../../utils/programs';

const MONTH_NAMES_MR = [
  'जानेवारी',
  'फेब्रुवारी',
  'मार्च',
  'एप्रिल',
  'मे',
  'जून',
  'जुलै',
  'ऑगस्ट',
  'सप्टेंबर',
  'ऑक्टोबर',
  'नोव्हेंबर',
  'डिसेंबर',
];

const WEEKDAYS_MR = ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const QUICK_YEARS = [2026, 2027, 2028] as const;

interface DevotionalBookingCalendarProps {
  mode: PathBookingType;
  todayKey: string;
  selectedDate: string;
  bookings: PathBookingRequest[];
  availability: BookingAvailabilitySlot[];
  programs: Program[];
  onSelectAvailableDate: (dateKey: string) => void;
}

/** Subtle traditional lotus-diamond divider ornament */
const TraditionalDivider: React.FC = () => (
  <div className="flex items-center justify-center gap-3 py-0.5" aria-hidden="true">
    <span className="h-px flex-1 bg-[#DFC99B]" />
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      className="shrink-0 text-[#B08A42]"
    >
      <path
        d="M8 1L10.2 5.8L15 8L10.2 10.2L8 15L5.8 10.2L1 8L5.8 5.8L8 1Z"
        stroke="currentColor"
        strokeWidth="1.1"
        fill="#F5EBD6"
      />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" />
    </svg>
    <span className="h-px flex-1 bg-[#DFC99B]" />
  </div>
);

/** Compact restrained category dot colors harmonized with ivory/gold theme */
function getEventDotClass(program: Program): string {
  const cat = resolveProgramCategory(program);
  if (cat === 'SUNDARKAND_PATH') return 'bg-[#B85014]';
  if (cat === 'SPECIAL_RELIGIOUS') return 'bg-[#8F3A26]';
  if (cat === 'IMPORTANT_DAY') return 'bg-[#9A6B2F]';
  return 'bg-[#B08A42]';
}

function getPanchangDotClass(entry: PanchangEntry): string {
  if (entry.category === 'festival') return 'bg-[#A63A3A]';
  if (entry.category === 'holiday') return 'bg-[#5B5B8A]';
  if (entry.category === 'amavasya') return 'bg-[#6D1F1B]';
  if (entry.category === 'purnima') return 'bg-[#C28A20]';
  return 'bg-[#9A6B2F]';
}

function getFilterDotClass(key: UnifiedCalendarCategory): string {
  switch (key) {
    case 'FESTIVAL':
      return 'bg-[#A63A3A]';
    case 'PANCHANG':
      return 'bg-[#9A6B2F]';
    case 'MANDAL_PROGRAM':
      return 'bg-[#B08A42]';
    case 'SUNDARKAND_PATH':
      return 'bg-[#B85014]';
    case 'SPECIAL_RELIGIOUS':
      return 'bg-[#8F3A26]';
    case 'HOLIDAY':
      return 'bg-[#5B5B8A]';
    case 'IMPORTANT_DAY':
      return 'bg-[#7A5638]';
    case 'BOOKING_SATURDAY':
      return 'bg-[#7A6338]';
    case 'BOOKING_OTHER':
      return 'bg-[#A63A3A]';
    default:
      return 'bg-[#866A52]';
  }
}

export const DevotionalBookingCalendar: React.FC<DevotionalBookingCalendarProps> = ({
  mode,
  todayKey,
  selectedDate,
  bookings,
  availability,
  programs,
  onSelectAvailableDate,
}) => {
  const initialDate = useMemo(() => {
    const parts = todayKey.split('-').map(Number);
    return parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
  }, [todayKey]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [calendarLayout, setCalendarLayout] = useState<'grid' | 'list'>('grid');
  const [calendarStyle, setCalendarStyle] = useState<CalendarStyle>(() => {
    try {
      const saved = window.localStorage.getItem(CALENDAR_STYLE_STORAGE_KEY);
      return saved === 'modern' ? 'modern' : 'traditional';
    } catch {
      return 'traditional';
    }
  });
  const [language, setLanguage] = useState<CalendarLanguage>(() => {
    try {
      const saved = window.localStorage.getItem(CALENDAR_LANG_STORAGE_KEY);
      return saved === 'en' ? 'en' : 'mr';
    } catch {
      return 'mr';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<UnifiedCalendarCategory | 'ALL'>('ALL');
  const [inspectedDateKey, setInspectedDateKey] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleStyleChange = (next: CalendarStyle) => {
    setCalendarStyle(next);
    try {
      window.localStorage.setItem(CALENDAR_STYLE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const handleLanguageChange = (next: CalendarLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(CALENDAR_LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const ui = CALENDAR_UI_STRINGS[language];

  const isSaturdayMode = mode === 'SATURDAY_MANDIR';

  const cells = useMemo(
    () => buildMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const rangeStart = cells[0]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
  const rangeEnd =
    cells[cells.length - 1]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-31`;

  // Filter synchronized public.programs (single source of truth)
  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (!matchesEventSearch(p, searchQuery)) return false;
      if (activeCategory === 'ALL') return true;
      return resolveProgramCategory(p) === activeCategory;
    });
  }, [programs, searchQuery, activeCategory]);

  // Expand single-day, multi-day, and recurring events cleanly with zero duplicates
  const programsByDate = useMemo(
    () => buildProgramsByDateMap(filteredPrograms, rangeStart, rangeEnd),
    [filteredPrograms, rangeStart, rangeEnd]
  );

  const filteredPanchangEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MARATHI_PANCHANG_ENTRIES.filter((entry) => {
      const unified = mapPanchangToUnifiedCategory(entry);
      if (activeCategory !== 'ALL' && unified !== activeCategory) return false;
      if (!q) return true;
      const daily = getDailyPanchangInfo(entry.date, [entry]);
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.shortLabel.toLowerCase().includes(q) ||
        entry.marathiMonth.toLowerCase().includes(q) ||
        (entry.tithi ?? '').toLowerCase().includes(q) ||
        daily.nakshatraMr.toLowerCase().includes(q) ||
        daily.nakshatraEn.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeCategory]);

  const panchangByDate = useMemo(
    () => groupPanchangByDate(filteredPanchangEntries),
    [filteredPanchangEntries]
  );

  const monthPanchangList = useMemo(
    () => getPanchangForMonth(viewYear, viewMonth, filteredPanchangEntries),
    [viewYear, viewMonth, filteredPanchangEntries]
  );

  const monthPrograms = useMemo(() => {
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    const seen = new Set<string>();
    const list: Program[] = [];
    for (const [dateKey, items] of programsByDate.entries()) {
      if (!dateKey.startsWith(monthPrefix)) continue;
      for (const item of items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        list.push(item);
      }
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [programsByDate, viewYear, viewMonth]);

  const marathiMonthSpans = useMemo(
    () => getMarathiMonthsForGregorianMonth(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
    setInspectedDateKey(null);
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
    setInspectedDateKey(null);
  };

  const goToday = () => {
    setViewYear(initialDate.getFullYear());
    setViewMonth(initialDate.getMonth());
    setInspectedDateKey(todayKey);
  };

  const jumpToYear = (yr: number) => {
    setViewYear(yr);
    if (yr === 2026) setViewMonth(11);
    else if (viewYear !== yr) setViewMonth(0);
    setInspectedDateKey(null);
  };

  const handleShareProgram = async (program: Program) => {
    const text = buildEventShareText(program);
    try {
      if (navigator.share) {
        await navigator.share({ title: program.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareNote('कार्यक्रमाचा तपशील कॉपी झाला!');
        window.setTimeout(() => setShareNote(''), 2500);
      }
    } catch {
      // User cancelled share
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportMandalCalendarPdf({
        monthLabel: MONTH_NAMES_MR[viewMonth],
        year: viewYear,
        marathiMonthsLabel: marathiMonthSpans.map((s) => s.marathiLabel).join(' / '),
        programs: monthPrograms,
        panchangEntries: monthPanchangList,
      });
      setShareNote('कॅलेंडर PDF यशस्वीरीत्या डाउनलोड झाले!');
      window.setTimeout(() => setShareNote(''), 3000);
    } catch {
      setShareNote('PDF तयार करताना अडचण आली.');
      window.setTimeout(() => setShareNote(''), 3000);
    } finally {
      setExportingPdf(false);
    }
  };

  // Show ALL 9 category filters + 'सर्व' = all 10 requested filters at all times
  const visibleCategoryFilters = UNIFIED_CALENDAR_CATEGORIES;

  // Map confirmed (APPROVED) booking types per date for category filtering
  const confirmedBookingTypesByDate = useMemo(() => {
    const map = new Map<string, Set<PathBookingType>>();
    const addType = (dateKey: string, type: PathBookingType) => {
      if (!dateKey) return;
      const existing = map.get(dateKey);
      if (existing) existing.add(type);
      else map.set(dateKey, new Set([type]));
    };
    for (const slot of availability) {
      if (slot.status === 'APPROVED') {
        addType(slot.bookingDate.slice(0, 10), slot.bookingType);
      }
    }
    for (const b of bookings) {
      if (b.status === 'APPROVED') {
        addType(b.preferredDate.slice(0, 10), b.bookingType);
      }
    }
    return map;
  }, [availability, bookings]);

  const monthFilteredBookingSlots = useMemo(() => {
    if (activeCategory !== 'BOOKING_SATURDAY' && activeCategory !== 'BOOKING_OTHER') {
      return [] as Array<{
        key: string;
        date: string;
        bookingType: PathBookingType;
        startTime: string;
        endTime: string;
        title?: string;
      }>;
    }
    const targetType: PathBookingType =
      activeCategory === 'BOOKING_SATURDAY' ? 'SATURDAY_MANDIR' : 'OTHER_DAY';
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    const seen = new Set<string>();
    const list: Array<{
      key: string;
      date: string;
      bookingType: PathBookingType;
      startTime: string;
      endTime: string;
      title?: string;
    }> = [];
    for (const b of bookings) {
      const date = b.preferredDate.slice(0, 10);
      if (b.status !== 'APPROVED' || b.bookingType !== targetType || !date.startsWith(monthPrefix)) {
        continue;
      }
      const key = `${date}|${b.bookingType}|${b.startTime}|${b.endTime}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        date,
        bookingType: b.bookingType,
        startTime: b.startTime,
        endTime: b.endTime,
        title: b.familyName,
      });
    }
    for (const s of availability) {
      const date = s.bookingDate.slice(0, 10);
      if (s.status !== 'APPROVED' || s.bookingType !== targetType || !date.startsWith(monthPrefix)) {
        continue;
      }
      const key = `${date}|${s.bookingType}|${s.startTime}|${s.endTime}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        date,
        bookingType: s.bookingType,
        startTime: s.startTime,
        endTime: s.endTime,
      });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  }, [activeCategory, availability, bookings, viewMonth, viewYear]);

  const inspectedPanchang: PanchangEntry[] = inspectedDateKey
    ? panchangByDate.get(inspectedDateKey) ?? []
    : [];
  const inspectedPrograms: Program[] = inspectedDateKey
    ? programsByDate.get(inspectedDateKey) ?? []
    : [];
  const inspectedSummary = inspectedDateKey
    ? getDateBookingSummary(inspectedDateKey, bookings, availability)
    : null;

  const isInspectedPastOrToday = inspectedDateKey ? inspectedDateKey <= todayKey : false;
  const isInspectedDayAllowed = inspectedSummary
    ? isSaturdayMode
      ? inspectedSummary.isSaturday
      : !inspectedSummary.isSaturday
    : false;
  const isInspectedBooked = inspectedSummary ? !inspectedSummary.isAvailable : false;
  const canBookInspectedDate = Boolean(
    inspectedDateKey && !isInspectedPastOrToday && isInspectedDayAllowed && !isInspectedBooked
  );

  const handleCellClick = (dateKey: string, isSelectable: boolean) => {
    setInspectedDateKey(dateKey);
    if (isSelectable) {
      onSelectAvailableDate(dateKey);
    }
  };

  if (calendarStyle === 'traditional') {
    return (
      <div id="shared-marathi-calendar" data-booking-mode={mode}>
        <TraditionalPanchangCalendar
          viewYear={viewYear}
          viewMonth={viewMonth}
          todayKey={todayKey}
          cells={cells}
          marathiMonthSpans={marathiMonthSpans}
          programsByDate={programsByDate}
          panchangByDate={panchangByDate}
          monthPrograms={monthPrograms}
          monthPanchangList={monthPanchangList}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeCategory={activeCategory}
          onCategoryChange={setActiveCategory}
          calendarStyle={calendarStyle}
          onStyleChange={handleStyleChange}
          language={language}
          onLanguageChange={handleLanguageChange}
          onPrevMonth={goPrevMonth}
          onNextMonth={goNextMonth}
          onToday={goToday}
          onJumpYear={jumpToYear}
          onExportPdf={() => void handleExportPdf()}
          exportingPdf={exportingPdf}
          shareNote={shareNote}
          onShareProgram={(p) => void handleShareProgram(p)}
          bookingMode={mode}
          selectedBookingDate={selectedDate}
          bookings={bookings}
          availability={availability}
          onSelectAvailableDate={onSelectAvailableDate}
          monthFilteredBookingSlots={monthFilteredBookingSlots}
          showBookingRules
        />
      </div>
    );
  }

  return (
    <div
      id="shared-marathi-calendar"
      data-booking-mode={mode}
      className="space-y-4 rounded-xl border border-[#D8C39A] bg-[#FBF8F1] p-3.5 sm:p-5"
    >
      {/* Header: Traditional Month / Year & Refined Navigation */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h4 className="font-serif text-lg font-semibold tracking-tight text-[#2E1D12] sm:text-xl">
              {GREGORIAN_MONTHS[language][viewMonth]} {formatCalendarNumber(viewYear, language)}
              <span className="ml-2 text-sm font-normal text-[#866A52] tabular-nums">
                ({language === 'mr' ? viewYear : toDevanagariDigits(viewYear)})
              </span>
            </h4>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B4F39]">
              <span className="font-medium text-[#6D1F1B]">
                {marathiMonthSpans
                  .map((s) => (language === 'mr' ? s.marathiLabel : s.month))
                  .join(' · ')}
              </span>
              <span aria-hidden="true" className="text-[#C7A667]">
                ·
              </span>
              <span>
                {language === 'mr'
                  ? DEFAULT_PANCHANG_LOCATION
                  : 'Chandrapur, Maharashtra (IST)'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex shrink-0 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] p-0.5"
              role="group"
              aria-label="Calendar Style"
            >
              <button
                type="button"
                onClick={() => handleStyleChange('traditional')}
                aria-pressed={false}
                className="rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap text-[#133C75] transition-colors hover:bg-[#EAF1FA] sm:text-xs"
              >
                {ui.traditionalLabel}
              </button>
              <button
                type="button"
                onClick={() => handleStyleChange('modern')}
                aria-pressed={true}
                className="rounded-md bg-[#6D1F1B] px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-[#FFF9EE] sm:text-xs"
              >
                {ui.modernLabel}
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleLanguageChange(language === 'mr' ? 'en' : 'mr')}
              aria-label={`Switch language to ${ui.langToggleLabel}`}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] px-2 py-1.5 text-[11px] font-semibold text-[#133C75] whitespace-nowrap transition-colors hover:bg-[#F3EBDC] sm:text-xs"
            >
              <Languages className="h-3.5 w-3.5 text-[#B85014]" aria-hidden="true" />
              <span>{ui.langToggleLabel}</span>
            </button>

            <div className="inline-flex shrink-0 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] p-0.5">
              {QUICK_YEARS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => jumpToYear(yr)}
                  aria-pressed={viewYear === yr}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    viewYear === yr
                      ? 'bg-[#B85014] text-[#FFFDF9]'
                      : 'text-[#5E4431] hover:bg-[#F3EBDC]'
                  }`}
                >
                  {formatCalendarNumber(yr, language)}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={goToday}
              className="rounded-lg border border-[#D8C39A] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-medium text-[#5E4431] whitespace-nowrap transition-colors hover:bg-[#F3EBDC]"
            >
              {ui.today}
            </button>

            <div className="inline-flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label={ui.prevMonth}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D8C39A] bg-[#FFFDF9] text-[#5E4431] transition-colors hover:bg-[#F3EBDC]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label={ui.nextMonth}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D8C39A] bg-[#FFFDF9] text-[#5E4431] transition-colors hover:bg-[#F3EBDC]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <TraditionalDivider />

        {/* Utility Toolbar: Mode Rule Summary + Search + Grid/List + PDF */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-xs leading-relaxed text-[#5E4431]">
            {isSaturdayMode ? (
              <>
                <span className="font-semibold text-[#6D1F1B]">शनिवारचा पाठ (मंदिरात):</span> फक्त
                येत्या शनिवारच्या तारखा निवडण्यासाठी खुल्या आहेत. बुक झालेल्या तारखा{' '}
                <span className="font-semibold text-[#9E2A22]">लाल</span> रंगात दिसतात.
              </>
            ) : (
              <>
                <span className="font-semibold text-[#6D1F1B]">
                  इतर दिवशी पाठ (घरी / इतर ठिकाणी):
                </span>{' '}
                रविवार ते शुक्रवार दरम्यान कोणतीही तारीख निवडा. बुक झालेल्या तारखा{' '}
                <span className="font-semibold text-[#9E2A22]">लाल</span> रंगात दिसतात; शनिवार बंद
                आहेत.
              </>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#866A52]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="सण, तिथी किंवा कार्यक्रम शोधा…"
                aria-label="सण, तिथी किंवा कार्यक्रम शोधा"
                className="w-full rounded-lg border border-[#D8C39A] bg-[#FFFDF9] py-1.5 pl-8 pr-2.5 text-xs text-[#2E1D12] placeholder:text-[#9A8470] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setCalendarLayout((v) => (v === 'grid' ? 'list' : 'grid'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-medium text-[#5E4431] whitespace-nowrap transition-colors hover:bg-[#F3EBDC]"
            >
              {calendarLayout === 'grid' ? (
                <List className="h-3.5 w-3.5" />
              ) : (
                <CalendarDays className="h-3.5 w-3.5" />
              )}
              <span>{calendarLayout === 'grid' ? ui.listView : ui.gridView}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D1F1B] px-3 py-1.5 text-xs font-medium text-[#FFF9EE] whitespace-nowrap transition-colors hover:bg-[#561714] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportingPdf ? ui.downloadingPdf : ui.downloadPdf}</span>
            </button>
          </div>
        </div>

        {/* Restrained Category Filter Row */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E5D6BA] pt-2.5">
          <button
            type="button"
            onClick={() => setActiveCategory('ALL')}
            aria-pressed={activeCategory === 'ALL'}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              activeCategory === 'ALL'
                ? 'bg-[#6D1F1B] text-[#FFF9EE]'
                : 'text-[#5E4431] hover:bg-[#EFE6D5]'
            }`}
          >
            {ui.allFilter}
          </button>
          {visibleCategoryFilters.map((cat) => {
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategory(active ? 'ALL' : cat.key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#EDE0C6] text-[#2E1D12] ring-1 ring-[#C7A667]'
                    : 'text-[#6B4F39] hover:bg-[#F3EBDC]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${getFilterDotClass(cat.key)}`}
                  aria-hidden="true"
                />
                <span>{getLocalizedUnifiedCategoryLabel(cat.key, language)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {shareNote && (
        <p
          role="status"
          className="rounded-lg border border-[#D8C39A] bg-[#F5EBD6] px-3 py-1.5 text-xs font-medium text-[#2E1D12]"
        >
          {shareNote}
        </p>
      )}

      {/* Monthly Grid View (fits all 7 columns cleanly on mobile, tablet, desktop) */}
      {calendarLayout === 'grid' ? (
        <div className="w-full">
          <div className="grid grid-cols-7 gap-0.5 border-b border-[#D8C39A] pb-2 text-center text-[11px] font-semibold text-[#6D1F1B] sm:gap-1.5 sm:text-xs">
            {WEEKDAYS_SHORT[language].map((wd, idx) => (
              <div
                key={wd}
                className={`py-1 ${
                  isSaturdayMode && idx === 6
                    ? 'rounded-md bg-[#EFE5CF] text-[#6D1F1B]'
                    : !isSaturdayMode && idx === 6
                    ? 'text-[#A69787]'
                    : ''
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 pt-2 sm:gap-1.5">
            {cells.map((cell) => {
              const summary = getDateBookingSummary(cell.dateKey, bookings, availability);
              const panchangItems = panchangByDate.get(cell.dateKey) ?? [];
              const dayPrograms = programsByDate.get(cell.dateKey) ?? [];
              const isToday = cell.dateKey === todayKey;
              const isPastOrToday = cell.dateKey <= todayKey;
              const isDayAllowed = isSaturdayMode ? summary.isSaturday : !summary.isSaturday;
              // ONLY APPROVED bookings mark a date as booked/red; PENDING never blocks
              const isBooked = !summary.isAvailable;
              const isSelectable =
                cell.inCurrentMonth && !isPastOrToday && isDayAllowed && !isBooked;
              const isSelected = selectedDate === cell.dateKey;
              const isInspected = inspectedDateKey === cell.dateKey;
              const hasInfo = panchangItems.length > 0 || dayPrograms.length > 0;

              const festivalEntry = panchangItems.find((p) => p.category === 'festival');
              const holidayEntry = panchangItems.find((p) => p.category === 'holiday');
              const tithiEntry = panchangItems.find(
                (p) =>
                  p.category === 'ekadashi' ||
                  p.category === 'purnima' ||
                  p.category === 'amavasya' ||
                  p.category === 'sankashti' ||
                  p.category === 'pradosh' ||
                  p.category === 'vrat'
              );
              const primaryLabel =
                dayPrograms[0]?.name ??
                (festivalEntry ? getLocalizedPanchangShortLabel(festivalEntry, language) : undefined) ??
                (holidayEntry ? getLocalizedPanchangShortLabel(holidayEntry, language) : undefined) ??
                (tithiEntry ? getLocalizedPanchangShortLabel(tithiEntry, language) : undefined) ??
                '';

              const dayBookingTypes = confirmedBookingTypesByDate.get(cell.dateKey);
              const isBookingCategoryFilter =
                activeCategory === 'BOOKING_SATURDAY' || activeCategory === 'BOOKING_OTHER';
              const matchesFilteredBooking =
                activeCategory === 'BOOKING_SATURDAY'
                  ? Boolean(dayBookingTypes?.has('SATURDAY_MANDIR'))
                  : activeCategory === 'BOOKING_OTHER'
                  ? Boolean(dayBookingTypes?.has('OTHER_DAY'))
                  : false;

              // Traditional palette state rules:
              // 1. Out-of-month or past/today or disallowed weekday -> calm muted ivory/limestone
              // 2. Booked (APPROVED only) -> refined traditional vermilion/red in BOTH modes
              // 3. OTHER_DAY eligible -> NEUTRAL warm ivory/cream (NO green anywhere!)
              // 4. SATURDAY_MANDIR eligible -> tasteful muted sage highlight so Saturdays stand out
              let cellSurfaceClass =
                'border-[#EAE1CF] bg-[#F5F0E6]/65 text-[#A49585]';

              if (cell.inCurrentMonth) {
                if (isBooked && !isPastOrToday) {
                  // Confirmed booking highlighted in red in BOTH modes
                  cellSurfaceClass =
                    'border-[#CE7F78] bg-[#FBF0EE] text-[#7D2620] hover:border-[#A63A3A]';
                } else if (isPastOrToday) {
                  cellSurfaceClass =
                    'border-[#E7DEC9] bg-[#F4EFE5]/90 text-[#9B8B7A]';
                } else if (!isDayAllowed) {
                  // Saturdays disabled in OTHER_DAY; Sun–Fri disabled in SATURDAY_MANDIR
                  cellSurfaceClass =
                    'border-[#E7DEC9] bg-[#F2EDE3]/80 text-[#9E8F80]';
                } else if (isSaturdayMode) {
                  // Eligible future Saturday in Mandir mode
                  cellSurfaceClass =
                    'border-[#B9CBB3] bg-[#F2F6EE] text-[#2B4326] hover:border-[#4F7347] hover:bg-[#E7EFE1]';
                } else {
                  // Eligible future Sun–Fri in Other-Day mode: strictly NEUTRAL (no green!)
                  cellSurfaceClass =
                    'border-[#DFD0B2] bg-[#FFFDF9] text-[#2E1D12] hover:border-[#B85014] hover:bg-[#F9F2E4]';
                }
              }

              // Subtle filter emphasis when a booking category filter is active
              if (cell.inCurrentMonth && isBookingCategoryFilter) {
                if (matchesFilteredBooking) {
                  cellSurfaceClass =
                    activeCategory === 'BOOKING_SATURDAY'
                      ? 'border-[#9B7E46] bg-[#F6EFE0] text-[#5B431B] ring-1 ring-[#9B7E46] hover:border-[#7A6338]'
                      : 'border-[#CE7F78] bg-[#FBF0EE] text-[#7D2620] ring-1 ring-[#B23A32] hover:border-[#A63A3A]';
                } else if (!isSelected && !isInspected) {
                  cellSurfaceClass += ' opacity-55';
                }
              }

              // Selected / Today highlights
              if (isSelected) {
                cellSurfaceClass += ' ring-2 ring-[#B85014] border-[#B85014]';
              } else if (isInspected) {
                cellSurfaceClass += ' ring-1 ring-[#6D1F1B] border-[#6D1F1B]';
              } else if (isToday && cell.inCurrentMonth) {
                cellSurfaceClass += ' border-[#6D1F1B]';
              }

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => handleCellClick(cell.dateKey, isSelectable)}
                  aria-label={`${formatMarathiDisplayDate(cell.dateKey)} — ${
                    !cell.inCurrentMonth
                      ? 'इतर महिना'
                      : isBooked && !isPastOrToday
                      ? 'बुक झालेले'
                      : isPastOrToday
                      ? isToday
                        ? 'आज (तपशील पहा)'
                        : 'मागील तारीख'
                      : !isDayAllowed
                      ? isSaturdayMode
                        ? 'शनिवार मंदिर पाठासाठी बंद'
                        : 'शनिवार बंद'
                      : 'बुकिंगसाठी निवडा'
                  }`}
                  className={`relative flex min-h-[58px] w-full overflow-hidden flex-col justify-between rounded-lg border p-0.5 text-left transition-colors sm:min-h-[78px] sm:p-1 lg:min-h-[86px] lg:p-1.5 ${cellSurfaceClass} ${
                    cell.inCurrentMonth ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {/* Top Row: Devanagari + Gregorian Day & Restrained Status Text */}
                  <div className="flex w-full min-w-0 items-start justify-between gap-0.5">
                    <span
                      className={`inline-flex shrink-0 flex-col leading-none tabular-nums xl:flex-row xl:items-baseline xl:gap-1 ${
                        isToday && cell.inCurrentMonth
                          ? 'rounded bg-[#6D1F1B] px-1 py-0.5 text-[#FFF9EE]'
                          : ''
                      }`}
                    >
                      <span className="text-[11px] font-semibold sm:text-[12px]">
                        {toDevanagariDigits(cell.dayNumber)}
                      </span>
                      <span
                        className={`text-[8px] sm:text-[9px] xl:text-[9.5px] ${
                          isToday && cell.inCurrentMonth ? 'text-[#F3DFBE]' : 'opacity-65'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                    </span>

                    {/* Status label: Booked=Red in BOTH modes; Open cue ONLY in Saturday mode */}
                    {cell.inCurrentMonth && isBooked && !isPastOrToday && (
                      <span className="shrink-0 rounded bg-[#EBC6C2] px-[3px] py-[2px] text-[7px] font-semibold leading-none text-[#7D2620] sm:px-1 sm:text-[8px] xl:text-[9.5px]">
                        बुक
                      </span>
                    )}
                    {cell.inCurrentMonth &&
                      !isBooked &&
                      !isPastOrToday &&
                      isDayAllowed &&
                      isSaturdayMode && (
                        <span className="hidden shrink-0 rounded bg-[#DDE8D6] px-1 py-0.5 text-[9px] font-semibold leading-none text-[#2B4326] xl:inline-block">
                          उपलब्ध
                        </span>
                      )}
                  </div>

                  {/* Middle Row: Event / Tithi Short Text (tablet/desktop only to keep mobile crisp) */}
                  <div className="mt-1 hidden w-full sm:block">
                    {primaryLabel ? (
                      <p
                        className={`truncate text-[9.5px] font-medium leading-tight md:text-[10px] ${
                          isBooked && !isPastOrToday
                            ? 'text-[#7D2620]'
                            : !isDayAllowed && cell.inCurrentMonth
                            ? 'text-[#8D7D6D]'
                            : 'text-[#5E4431]'
                        }`}
                      >
                        {primaryLabel}
                      </p>
                    ) : (
                      cell.inCurrentMonth &&
                      !isPastOrToday &&
                      !isDayAllowed &&
                      !isSaturdayMode &&
                      summary.isSaturday && (
                        <p className="truncate text-[9.5px] text-[#9A8B7C]">बंद</p>
                      )
                    )}
                  </div>

                  {/* Bottom Row: Compact Colored Event Dots */}
                  <div className="mt-1 flex min-h-[6px] items-center gap-0.5 sm:gap-1" aria-hidden="true">
                    {hasInfo && (
                      <>
                        {dayPrograms.slice(0, 2).map((p) => (
                          <span
                            key={p.id}
                            className={`h-1.5 w-1.5 rounded-full ${getEventDotClass(p)}`}
                          />
                        ))}
                        {tithiEntry && (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${getPanchangDotClass(tithiEntry)}`}
                          />
                        )}
                        {festivalEntry && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#A63A3A]" />
                        )}
                        {holidayEntry && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#5B5B8A]" />
                        )}
                      </>
                    )}
                    {cell.inCurrentMonth &&
                      isBooked &&
                      !isPastOrToday &&
                      !hasInfo && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#B23A32]" />
                      )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* Month List View */
        <div className="space-y-2.5">
          {monthPrograms.length === 0 &&
          monthPanchangList.length === 0 &&
          monthFilteredBookingSlots.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#D8C39A] bg-[#FFFDF9] px-4 py-6 text-center text-xs text-[#6B4F39]">
              निवडलेल्या महिन्यात व शोध अटींनुसार कोणतीही नोंद आढळली नाही.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {monthFilteredBookingSlots.map((slot) => (
                <article
                  key={slot.key}
                  className="space-y-1.5 rounded-lg border border-[#CE7F78] bg-[#FBF0EE] p-3 text-xs text-[#7D2620]"
                >
                  <p className="text-[10.5px] font-medium text-[#9E2A22]">
                    {slot.bookingType === 'SATURDAY_MANDIR'
                      ? 'शनिवार मंदिर बुकिंग'
                      : 'इतर दिवशी पाठ बुकिंग'}
                  </p>
                  <p className="font-semibold">
                    {slot.title ? slot.title : 'मंजूर पाठ बुकिंग'}
                  </p>
                  <p className="text-[11px]">{formatMarathiDisplayDate(slot.date)}</p>
                  <p className="text-[11px] tabular-nums">
                    वेळ: {slot.startTime} – {slot.endTime}
                  </p>
                  <button
                    type="button"
                    onClick={() => setInspectedDateKey(slot.date)}
                    className="rounded border border-[#CE7F78] bg-white px-2 py-1 text-[11px] font-medium text-[#7D2620] hover:bg-[#F7E4E1]"
                  >
                    तपशील पहा
                  </button>
                </article>
              ))}
              {monthPrograms.map((p) => {
                const catMeta = UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(p)];
                return (
                  <article
                    key={p.id}
                    className="space-y-1.5 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] p-3 text-xs text-[#2E1D12]"
                  >
                    <p className="text-[10.5px] font-medium text-[#866A52]">{catMeta.label}</p>
                    <p className="font-semibold text-[#2E1D12]">{p.name}</p>
                    <p className="text-[11px] text-[#5E4431]">
                      {formatEventDateRangeMarathi(p.date, p.endDate)}
                    </p>
                    {p.eventTime && (
                      <p className="text-[11px] text-[#6B4F39]">वेळ: {p.eventTime}</p>
                    )}
                    {p.location && (
                      <p className="text-[11px] text-[#6B4F39]">ठिकाण: {p.location}</p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setInspectedDateKey(p.date.slice(0, 10))}
                        className="rounded border border-[#D8C39A] bg-[#FBF8F1] px-2 py-1 text-[11px] font-medium text-[#5E4431] hover:bg-[#F3EBDC]"
                      >
                        तपशील
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareProgram(p)}
                        className="inline-flex items-center gap-1 rounded border border-[#D8C39A] bg-[#FFFDF9] px-2 py-1 text-[11px] font-medium text-[#6D1F1B] hover:bg-[#F3EBDC]"
                      >
                        <Share2 className="h-3 w-3" /> शेअर
                      </button>
                    </div>
                  </article>
                );
              })}
              {monthPanchangList.map((entry) => (
                <article
                  key={entry.id}
                  className="space-y-1 rounded-lg border border-[#E2D3B6] bg-[#FFFDF9] p-3 text-xs text-[#2E1D12]"
                >
                  <p className="text-[10.5px] font-medium text-[#866A52]">
                    {PANCHANG_CATEGORY_META[entry.category].label}
                    {' · '}
                    {entry.marathiMonth}
                  </p>
                  <p className="font-semibold">{getLocalizedPanchangTitle(entry, language)}</p>
                  <p className="text-[11px] text-[#5E4431]">
                    {formatCalendarDisplayDate(entry.date, language)}
                  </p>
                  {entry.tithi && (
                    <p className="text-[11px] text-[#6B4F39]">{entry.tithi}</p>
                  )}
                  {entry.tithiWindow && (
                    <p className="text-[10.5px] text-[#866A52]">{ui.tithiLabel}: {entry.tithiWindow}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Selected / Inspected Date Details Drawer */}
      {inspectedDateKey && (
        <div
          role="region"
          aria-label="निवडलेल्या तारखेचे पंचांग व कार्यक्रम तपशील"
          className="space-y-3 rounded-xl border border-[#C7A667] bg-[#FFFDF9] p-3.5 sm:p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EAE0CC] pb-2.5">
            <div>
              <h5 className="font-serif text-sm font-semibold text-[#2E1D12] sm:text-base">
                {formatCalendarDisplayDate(inspectedDateKey, language)}
                <span className="ml-2 text-xs font-normal text-[#866A52] tabular-nums">
                  ({inspectedDateKey})
                </span>
              </h5>
              <p className="mt-0.5 text-[11px] text-[#6B4F39]">
                {inspectedSummary?.isSaturday
                  ? 'शनिवार · मंदिर पाठ दिवस'
                  : 'रविवार ते शुक्रवार · घरी / इतर ठिकाण पाठ'}
                {inspectedSummary && !inspectedSummary.isAvailable && (
                  <>
                    {' · '}
                    <span className="font-semibold text-[#9E2A22]">बुक झालेले</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {canBookInspectedDate && (
                <button
                  type="button"
                  onClick={() => onSelectAvailableDate(inspectedDateKey)}
                  className="rounded-lg bg-[#B85014] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] transition-colors hover:bg-[#97400D]"
                >
                  {isSaturdayMode ? 'शनिवार अर्ज भरा' : 'बुकिंग अर्ज भरा'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspectedDateKey(null)}
                aria-label="बंद करा"
                className="rounded-lg border border-[#D8C39A] p-1.5 text-[#5E4431] hover:bg-[#F3EBDC]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {inspectedSummary && !inspectedSummary.isAvailable && (
            <div className="rounded-lg border border-[#CE7F78] bg-[#FBF0EE] px-3 py-2 text-xs text-[#7D2620]">
              <p className="font-semibold">मंजूर (बुक) वेळ स्लॉट:</p>
              <p className="mt-0.5 tabular-nums">
                {inspectedSummary.slots
                  .filter((s) => s.status === 'APPROVED')
                  .map((s) => `${s.startTime} – ${s.endTime}`)
                  .join(' · ')}
              </p>
            </div>
          )}

          {inspectedPrograms.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#6D1F1B]">
                मंडळाचे कार्यक्रम ({toDevanagariDigits(inspectedPrograms.length)})
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {inspectedPrograms.map((p) => {
                  const statusMeta = PROGRAM_STATUS_META[p.status];
                  return (
                    <div
                      key={p.id}
                      className="space-y-1.5 rounded-lg border border-[#DFD0B2] bg-[#FBF8F1] p-3 text-xs text-[#2E1D12]"
                    >
                      {p.imageUrl && (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="h-24 w-full rounded border border-[#E2D3B6] object-cover"
                        />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-[#2E1D12]">{p.name}</p>
                        <span className="shrink-0 text-[10.5px] font-medium text-[#866A52]">
                          {statusMeta.shortLabel}
                        </span>
                      </div>
                      {p.description && (
                        <p className="text-[11px] leading-relaxed text-[#5E4431]">
                          {p.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B4F39]">
                        {p.eventTime && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-[#B85014]" /> {p.eventTime}
                          </span>
                        )}
                        {p.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-[#B85014]" /> {p.location}
                          </span>
                        )}
                      </div>
                      <div className="pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleShareProgram(p)}
                          className="inline-flex items-center gap-1 rounded border border-[#D8C39A] bg-[#FFFDF9] px-2 py-1 text-[11px] font-medium text-[#6D1F1B] hover:bg-[#F3EBDC]"
                        >
                          <Share2 className="h-3 w-3" /> शेअर करा
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {inspectedPanchang.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#6D1F1B]">मराठी पंचांग व सण</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {inspectedPanchang.map((entry) => (
                  <div
                    key={entry.id}
                    className="space-y-0.5 rounded-lg border border-[#E2D3B6] bg-[#FBF8F1] p-2.5 text-xs text-[#2E1D12]"
                  >
                    <p className="text-[10.5px] font-medium text-[#866A52]">
                      {PANCHANG_CATEGORY_META[entry.category].label}
                      {' · '}
                      {entry.marathiMonth}
                    </p>
                    <p className="font-semibold">{entry.title}</p>
                    {entry.tithi && (
                      <p className="text-[11px] text-[#5E4431]">{entry.tithi}</p>
                    )}
                    {entry.tithiWindow && (
                      <p className="text-[10.5px] text-[#866A52]">तिथी: {entry.tithiWindow}</p>
                    )}
                    {entry.moonriseIst && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] text-[#6B4F39]">
                        <Moon className="h-3 w-3" /> चंद्रोदय: {entry.moonriseIst}
                      </p>
                    )}
                    {entry.note && (
                      <p className="text-[10.5px] italic text-[#866A52]">{entry.note}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {inspectedPrograms.length === 0 &&
            inspectedPanchang.length === 0 &&
            inspectedSummary?.isAvailable && (
              <p className="text-xs text-[#866A52]">
                या तारखेसाठी कोणताही विशेष सण किंवा कार्यक्रम नोंदलेला नाही.
              </p>
            )}
        </div>
      )}

      {/* Mode-aware Legend (NO green indicator shown in OTHER_DAY mode!) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#E5D6BA] pt-2.5 text-[11px] text-[#5E4431]">
        {isSaturdayMode && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#B9CBB3] bg-[#E7EFE1]" />
            <span>उपलब्ध शनिवार</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-[#CE7F78] bg-[#FBF0EE]" />
          <span>बुक झालेले</span>
        </span>
        {!isSaturdayMode && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#E7DEC9] bg-[#F2EDE3]" />
            <span>शनिवार / मागील (बंद)</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#B85014]" />
          <span>मंडळ कार्यक्रम</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#9A6B2F]" />
          <span>तिथी / व्रत</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#A63A3A]" />
          <span>सण / उत्सव</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#5B5B8A]" />
          <span>सार्वजनिक सुट्टी</span>
        </span>
      </div>
    </div>
  );
};
