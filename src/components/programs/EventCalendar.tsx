import React, { useEffect, useMemo, useState } from 'react';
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
  X,
} from 'lucide-react';
import { TraditionalPanchangCalendar } from './TraditionalPanchangCalendar';
import {
  CALENDAR_LANG_STORAGE_KEY,
  CALENDAR_STYLE_STORAGE_KEY,
  CALENDAR_UI_STRINGS,
  GREGORIAN_MONTHS,
  formatCalendarNumber,
  getDailyPanchangInfo,
  getLocalizedUnifiedCategoryLabel,
  type CalendarLanguage,
  type CalendarStyle,
} from '../../utils/dailyPanchang';
import type { Program } from '../../types/Transaction';
import { PROGRAM_STATUS_META } from '../../utils/programs';
import {
  buildMonthCalendarGrid,
  getDateBookingSummary,
  getLocalTodayDateKey,
  type BookingAvailabilitySlot,
  type PathBookingRequest,
} from '../../utils/pathBooking';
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
  MANDAL_EVENTS_CHANGED_EVENT,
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
import { pathBookingService } from '../../services/pathBookingService';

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

interface EventCalendarProps {
  programs: Program[];
  onSelectProgram: (program: Program) => void;
}

export const EventCalendar: React.FC<EventCalendarProps> = ({ programs, onSelectProgram }) => {
  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getLocalTodayDateKey(now), [now]);

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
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
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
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

  // Non-PII approved booking slots so calendar distinguishes Saturday Mandir vs Other-Day Bookings
  const [bookings, setBookings] = useState<PathBookingRequest[]>([]);
  const [availability, setAvailability] = useState<BookingAvailabilitySlot[]>([]);

  useEffect(() => {
    let active = true;
    const loadSlots = async () => {
      try {
        const res = await pathBookingService.listBookings();
        if (!active) return;
        setBookings(res.items);
        setAvailability(res.availability);
      } catch {
        // Keep calendar resilient even when bookings relation isn't applied yet
      }
    };
    void loadSlots();
    const handler = () => void loadSlots();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    return () => {
      active = false;
      window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    };
  }, []);

  const cells = useMemo(() => buildMonthCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const rangeStart = cells[0]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
  const rangeEnd =
    cells[cells.length - 1]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-31`;

  // Filter programs (single source of truth from public.programs) by search & category
  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (!matchesEventSearch(p, searchQuery)) return false;
      if (activeCategory === 'ALL') return true;
      return resolveProgramCategory(p) === activeCategory;
    });
  }, [programs, searchQuery, activeCategory]);

  // Expand single-day, multi-day, and recurring events into calendar grid with zero duplicates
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

  const selectedDayPrograms = selectedDateKey ? programsByDate.get(selectedDateKey) ?? [] : [];
  const selectedDayPanchang = selectedDateKey ? panchangByDate.get(selectedDateKey) ?? [] : [];
  const selectedDayBooking = selectedDateKey
    ? getDateBookingSummary(selectedDateKey, bookings, availability)
    : null;

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
    setSelectedDateKey(null);
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
    setSelectedDateKey(null);
  };

  const goToday = () => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(todayKey);
  };

  const jumpToYear = (year: number) => {
    setViewYear(year);
    if (year === 2026) setViewMonth(11);
    else if (viewYear !== year) setViewMonth(0);
    setSelectedDateKey(null);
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
      // cancelled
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

  const renderPanchangCard = (entry: PanchangEntry) => {
    const unified = mapPanchangToUnifiedCategory(entry);
    const meta = UNIFIED_CATEGORY_META_MAP[unified];
    return (
      <div key={entry.id} className={`rounded-lg border p-3 text-xs ${meta.pillClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="font-bold leading-snug">{entry.title}</p>
          <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
            {PANCHANG_CATEGORY_META[entry.category].label}
          </span>
        </div>
        <p className="mt-1 text-[11px] opacity-90">
          {entry.marathiMonth}
          {entry.tithi ? ` · ${entry.tithi}` : ''}
        </p>
        {entry.tithiWindow && <p className="text-[10.5px] opacity-85">तिथी: {entry.tithiWindow}</p>}
        {entry.moonriseIst && (
          <p className="mt-0.5 inline-flex items-center gap-1 text-[10.5px]">
            <Moon className="h-3 w-3 shrink-0" /> चंद्रोदय (चंद्रपूर): {entry.moonriseIst}
          </p>
        )}
        {entry.note && <p className="text-[10.5px] italic opacity-85">{entry.note}</p>}
      </div>
    );
  };

  if (calendarStyle === 'traditional') {
    return (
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
        onSelectProgramDetails={onSelectProgram}
        bookings={bookings}
        availability={availability}
      />
    );
  }

  return (
    <section
      aria-labelledby="event-calendar-heading"
      className="space-y-4 rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-b from-[#FFFDF7] to-[#FFF8EA] p-3.5 shadow-sm sm:p-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarDays className="h-5 w-5 shrink-0 text-[#7A231D]" aria-hidden="true" />
            <h3 id="event-calendar-heading" className="section-title text-[#7A231D]">
              {GREGORIAN_MONTHS[language][viewMonth]} {formatCalendarNumber(viewYear, language)} ({viewYear})
            </h3>
          </div>
          <p className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#70430D]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            {marathiMonthSpans.map((span) => (
              <span
                key={`${span.year}-${span.month}`}
                className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-[#7A231D]"
              >
                {language === 'mr' ? span.marathiLabel : span.month}
              </span>
            ))}
            <span className="text-[#8B6239]">
              ·{' '}
              {language === 'mr'
                ? DEFAULT_PANCHANG_LOCATION
                : 'Chandrapur, Maharashtra (IST)'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="inline-flex rounded-lg border border-amber-300 bg-white p-0.5"
            role="group"
            aria-label="Calendar Style"
          >
            <button
              type="button"
              onClick={() => handleStyleChange('traditional')}
              aria-pressed={false}
              className="rounded-md px-2 py-1 text-[11px] font-medium text-[#133C75] hover:bg-[#EAF1FA] sm:text-xs"
            >
              {ui.traditionalLabel}
            </button>
            <button
              type="button"
              onClick={() => handleStyleChange('modern')}
              aria-pressed={true}
              className="rounded-md bg-[#7A231D] px-2 py-1 text-[11px] font-semibold text-white sm:text-xs"
            >
              {ui.modernLabel}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleLanguageChange(language === 'mr' ? 'en' : 'mr')}
            aria-label={`Switch language to ${ui.langToggleLabel}`}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-[#133C75] hover:bg-amber-50 sm:text-xs"
          >
            <Languages className="h-3.5 w-3.5 text-[#C85A17]" aria-hidden="true" />
            <span>{ui.langToggleLabel}</span>
          </button>
          <div className="inline-flex rounded-lg border border-amber-300 bg-white p-0.5">
            {QUICK_YEARS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => jumpToYear(yr)}
                aria-pressed={viewYear === yr}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                  viewYear === yr ? 'bg-[#C85A17] text-white' : 'text-[#7A231D] hover:bg-amber-50'
                }`}
              >
                {toDevanagariDigits(yr)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={goToday}
            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-50"
          >
            आज
          </button>
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="मागील महिना"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-white text-[#7A231D] hover:bg-amber-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="पुढील महिना"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-white text-[#7A231D] hover:bg-amber-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCalendarLayout((v) => (v === 'grid' ? 'list' : 'grid'))}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-50"
          >
            {calendarLayout === 'grid' ? <List className="h-3.5 w-3.5" /> : <CalendarDays className="h-3.5 w-3.5" />}
            <span>{calendarLayout === 'grid' ? 'यादी' : 'महिना'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7A231D] px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportingPdf ? 'तयार होत आहे…' : 'PDF डाउनलोड'}</span>
          </button>
        </div>
      </div>

      {/* Search Bar & 9-Category Indicator Filter */}
      <div className="space-y-2.5 border-y border-amber-200/80 py-2.5">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B6239]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="कार्यक्रम, सण, एकादशी किंवा ठिकाण शोधा…"
            className="w-full rounded-lg border border-amber-300 bg-white py-1.5 pl-9 pr-3 text-xs sm:text-sm focus:border-[#C85A17] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory('ALL')}
            aria-pressed={activeCategory === 'ALL'}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              activeCategory === 'ALL'
                ? 'border-[#7A231D] bg-[#7A231D] text-white'
                : 'border-amber-200 bg-white text-[#7A231D] hover:bg-amber-50'
            }`}
          >
            सर्व
          </button>
          {UNIFIED_CALENDAR_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategory(active ? 'ALL' : cat.key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  active ? cat.badgeClass : 'border-stone-200 bg-white text-stone-700 hover:bg-amber-50/50'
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
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
          {shareNote}
        </p>
      )}

      {/* Monthly Grid View */}
      {calendarLayout === 'grid' ? (
        <div className="overflow-x-auto">
          <div className="min-w-[620px]">
            <div className="grid grid-cols-7 border-b border-amber-300/70 pb-1.5 text-center text-xs font-bold text-[#7A231D]">
              {WEEKDAYS_MR.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 pt-2">
              {cells.map((cell) => {
                const items = programsByDate.get(cell.dateKey) ?? [];
                const panchangItems = panchangByDate.get(cell.dateKey) ?? [];
                const bookingSummary = getDateBookingSummary(cell.dateKey, bookings, availability);
                const hasApprovedBooking = bookingSummary.approvedCount > 0;
                const bookingCat = bookingSummary.isSaturday
                  ? UNIFIED_CATEGORY_META_MAP.BOOKING_SATURDAY
                  : UNIFIED_CATEGORY_META_MAP.BOOKING_OTHER;
                const showBookingPill =
                  hasApprovedBooking &&
                  (activeCategory === 'ALL' ||
                    (bookingSummary.isSaturday && activeCategory === 'BOOKING_SATURDAY') ||
                    (!bookingSummary.isSaturday && activeCategory === 'BOOKING_OTHER'));

                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedDateKey;
                const hasAny = items.length > 0 || panchangItems.length > 0 || showBookingPill;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.dateKey)}
                    className={`flex min-h-[92px] flex-col gap-1 rounded-lg border p-1.5 text-left transition hover:border-[#C85A17] ${
                      isSelected
                        ? 'border-2 border-[#C85A17] bg-amber-50/95 shadow-sm'
                        : isToday
                        ? 'border-2 border-[#7A231D] bg-[#FFF4E0]'
                        : cell.inCurrentMonth
                        ? 'border-amber-200/80 bg-white'
                        : 'border-stone-100 bg-stone-50/60 text-stone-400'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-baseline gap-1 tabular-nums ${
                          isToday ? 'rounded bg-[#7A231D] px-1.5 py-0.5 text-[#FFF9EC]' : ''
                        }`}
                      >
                        <span className="text-[12px] font-bold">{toDevanagariDigits(cell.dayNumber)}</span>
                        <span className="text-[9.5px] opacity-70">{cell.dayNumber}</span>
                      </span>
                      {hasAny && (
                        <span className="flex items-center gap-0.5" aria-hidden="true">
                          {items.slice(0, 2).map((p) => (
                            <span
                              key={p.id}
                              className={`h-1.5 w-1.5 rounded-full ${
                                UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(p)].dotClass
                              }`}
                            />
                          ))}
                          {panchangItems.slice(0, 2).map((e) => (
                            <span
                              key={e.id}
                              className={`h-1.5 w-1.5 rounded-full ${
                                UNIFIED_CATEGORY_META_MAP[mapPanchangToUnifiedCategory(e)].dotClass
                              }`}
                            />
                          ))}
                          {showBookingPill && <span className={`h-1.5 w-1.5 rounded-full ${bookingCat.dotClass}`} />}
                        </span>
                      )}
                    </div>

                    <div className="w-full space-y-0.5">
                      {items.slice(0, 2).map((p) => {
                        const meta = UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(p)];
                        return (
                          <div
                            key={p.id}
                            className={`w-full truncate rounded border px-1 py-0.5 text-[9.5px] font-semibold ${meta.pillClass}`}
                          >
                            {p.name}
                          </div>
                        );
                      })}
                      {panchangItems.slice(0, items.length > 0 ? 1 : 2).map((entry) => {
                        const meta = UNIFIED_CATEGORY_META_MAP[mapPanchangToUnifiedCategory(entry)];
                        return (
                          <div
                            key={entry.id}
                            className={`w-full truncate rounded border px-1 py-0.5 text-[9.5px] font-medium ${meta.pillClass}`}
                          >
                            {entry.shortLabel}
                          </div>
                        );
                      })}
                      {showBookingPill && (
                        <div className={`w-full truncate rounded border px-1 py-0.5 text-[9px] font-semibold ${bookingCat.pillClass}`}>
                          {bookingSummary.isSaturday ? 'मंदिर बुकिंग' : 'पाठ बुकिंग'}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* List View */
        <div className="space-y-3">
          {monthPrograms.length === 0 && monthPanchangList.length === 0 ? (
            <p className="rounded-lg border border-dashed border-amber-200 bg-white px-4 py-6 text-center text-xs text-[#6B4E3B]">
              निवडलेल्या महिन्यात व शोध अटींनुसार कोणतीही नोंद आढळली नाही.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {monthPrograms.map((p) => {
                const meta = UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(p)];
                return (
                  <article key={p.id} className={`rounded-xl border p-3 text-xs ${meta.pillClass}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold">{p.name}</p>
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-1 font-medium">{formatEventDateRangeMarathi(p.date, p.endDate)}</p>
                    {p.eventTime && <p className="opacity-85">वेळ: {p.eventTime}</p>}
                    {p.location && <p className="opacity-85">ठिकाण: {p.location}</p>}
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectProgram(p)}
                        className="rounded border border-current/30 bg-white/80 px-2 py-0.5 font-semibold"
                      >
                        तपशील
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareProgram(p)}
                        className="inline-flex items-center gap-1 rounded border border-current/30 bg-white/80 px-2 py-0.5 font-semibold"
                      >
                        <Share2 className="h-3 w-3" /> शेअर
                      </button>
                    </div>
                  </article>
                );
              })}
              {monthPanchangList.map(renderPanchangCard)}
            </div>
          )}
        </div>
      )}

      {/* Selected Date Complete Interaction Drawer */}
      {selectedDateKey && (
        <div
          role="region"
          aria-label="निवडलेल्या तारखेचा संपूर्ण तपशील"
          className="space-y-3 rounded-xl border-2 border-[#C85A17] bg-white p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-[#7A231D] sm:text-base">
                {formatMarathiDisplayDate(selectedDateKey)} ({selectedDateKey})
              </h4>
              <p className="text-[11px] text-[#8B6239]">
                {selectedDayBooking?.isSaturday ? 'शनिवार · मंदिर पाठ दिवस' : 'इतर दिवस · घरी / इतर ठिकाण पाठ'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDateKey(null)}
              aria-label="तपशील बंद करा"
              className="rounded-lg border border-amber-200 p-1 text-[#7A231D] hover:bg-amber-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {selectedDayPrograms.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#7A231D]">मंडळ कार्यक्रम ({selectedDayPrograms.length})</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {selectedDayPrograms.map((p) => {
                  const statusMeta = PROGRAM_STATUS_META[p.status];
                  return (
                    <div key={p.id} className="rounded-lg border border-amber-200 bg-[#FFFBF2] p-3 text-xs space-y-1">
                      {p.imageUrl && (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="h-24 w-full rounded border border-amber-200 object-cover"
                        />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-[#7A231D]">{p.name}</p>
                        <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${statusMeta.badgeClass}`}>
                          {statusMeta.shortLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B4E3B]">
                        {formatEventDateRangeMarathi(p.date, p.endDate)}
                      </p>
                      {(p.eventTime || p.location) && (
                        <div className="flex flex-wrap gap-2 text-[11px] text-[#6B4E3B]">
                          {p.eventTime && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 text-[#C85A17]" /> {p.eventTime}
                            </span>
                          )}
                          {p.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-[#C85A17]" /> {p.location}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onSelectProgram(p)}
                          className="rounded bg-[#7A231D] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          पूर्ण तपशील
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareProgram(p)}
                          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A231D]"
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

          {selectedDayPanchang.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#7A231D]">मराठी पंचांग व सण</p>
              <div className="grid gap-2 sm:grid-cols-2">{selectedDayPanchang.map(renderPanchangCard)}</div>
            </div>
          )}

          {selectedDayBooking && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                selectedDayBooking.isAvailable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <p className="font-bold">
                पाठ बुकिंग उपलब्धता:{' '}
                {selectedDayBooking.isAvailable ? 'उपलब्ध आहे' : 'मंजूर बुकिंग अस्तित्वात आहे'}
              </p>
              {!selectedDayBooking.isAvailable && (
                <p className="mt-0.5 tabular-nums">
                  बुक वेळ:{' '}
                  {selectedDayBooking.slots
                    .filter((s) => s.status === 'APPROVED')
                    .map((s) => `${s.startTime}–${s.endTime}`)
                    .join(', ')}
                </p>
              )}
            </div>
          )}

          {selectedDayPrograms.length === 0 && selectedDayPanchang.length === 0 && (
            <p className="text-xs text-stone-500">या तारखेसाठी विशेष कार्यक्रम किंवा पंचांग नोंद नाही.</p>
          )}
        </div>
      )}
    </section>
  );
};
