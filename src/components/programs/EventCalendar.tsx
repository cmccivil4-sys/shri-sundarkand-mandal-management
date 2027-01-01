import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Info, X } from 'lucide-react';
import { TraditionalPanchangCalendar } from './TraditionalPanchangCalendar';
import { BookingReceiptBanner, PathBookingFormModals } from './PathBookingFormModals';
import {
  CALENDAR_UI_STRINGS,
  formatCalendarYearMonth,
  getDailyPanchangInfo,
  parseCalendarYearMonth,
  type CalendarLanguage,
} from '../../utils/dailyPanchang';
import { useLanguage } from '../../contexts/LanguageContext';
import { getCalendarLanguageForApp } from '../../utils/i18n';
import type { Program } from '../../types/Transaction';
import {
  buildMonthCalendarGrid,
  canGenerateBookingReceipt,
  getLocalTodayDateKey,
  type BookingAvailabilitySlot,
  type PathBookingRequest,
  type PathBookingType,
} from '../../utils/pathBooking';
import {
  MARATHI_PANCHANG_ENTRIES,
  getMarathiMonthsForGregorianMonth,
  getPanchangForMonth,
  groupPanchangByDate,
} from '../../utils/marathiCalendar';
import {
  MANDAL_EVENTS_CHANGED_EVENT,
  buildEventShareText,
  buildProgramsByDateMap,
  matchesEventSearch,
  type UnifiedCalendarCategory,
} from '../../utils/eventCalendarSync';
import { pathBookingService } from '../../services/pathBookingService';

interface EventCalendarProps {
  programs: Program[];
  onSelectProgram: (program: Program) => void;
  activeCategory?: UnifiedCalendarCategory | 'ALL';
  onActiveCategoryChange?: (category: UnifiedCalendarCategory | 'ALL') => void;
}

const parseInitialCategory = (raw: string | null): UnifiedCalendarCategory | 'ALL' => {
  if (raw === 'SATURDAY_MANDIR' || raw === 'BOOKING_SATURDAY') return 'BOOKING_SATURDAY';
  if (raw === 'OTHER_DAY' || raw === 'BOOKING_OTHER') return 'BOOKING_OTHER';
  if (raw === 'MANDAL_PROGRAM') return 'MANDAL_PROGRAM';
  return 'ALL';
};

export const EventCalendar: React.FC<EventCalendarProps> = ({
  programs,
  onSelectProgram,
  activeCategory: controlledCategory,
  onActiveCategoryChange,
}) => {
  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getLocalTodayDateKey(now), [now]);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPeriod = useMemo(
    () => parseCalendarYearMonth(searchParams.get('ym'), now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [viewYear, setViewYear] = useState(initialPeriod.year);
  const [viewMonth, setViewMonth] = useState(initialPeriod.month);

  useEffect(() => {
    const ym = formatCalendarYearMonth(viewYear, viewMonth);
    if (searchParams.get('ym') === ym) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ym', ym);
        return next;
      },
      { replace: true }
    );
  }, [viewYear, viewMonth, searchParams, setSearchParams]);

  const { language: appLanguage, setLanguage: setAppLanguage } = useLanguage();
  const language: CalendarLanguage = getCalendarLanguageForApp(appLanguage);
  const [searchQuery, setSearchQuery] = useState('');
  const [internalCategory, setInternalCategory] = useState<UnifiedCalendarCategory | 'ALL'>(() =>
    parseInitialCategory(searchParams.get('filter') ?? searchParams.get('calendar'))
  );
  const activeCategory = controlledCategory ?? internalCategory;
  const setCategoryValue = useCallback(
    (nextCat: UnifiedCalendarCategory | 'ALL') => {
      if (controlledCategory === undefined) {
        setInternalCategory(nextCat);
      }
      onActiveCategoryChange?.(nextCat);
    },
    [controlledCategory, onActiveCategoryChange]
  );
  const [shareNote, setShareNote] = useState('');

  // Sync category if user arrives via a deep link / PathBookingPanel button with ?filter=
  const urlFilterParam = searchParams.get('filter');
  useEffect(() => {
    if (!urlFilterParam) return;
    const mapped = parseInitialCategory(urlFilterParam);
    setCategoryValue(mapped);
  }, [urlFilterParam, setCategoryValue]);

  const handleLanguageChange = (next: CalendarLanguage) => {
    setAppLanguage(next);
  };

  const handleCategoryChange = (nextCat: UnifiedCalendarCategory | 'ALL') => {
    setCategoryValue(nextCat);
    if (searchParams.has('filter')) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextCat === 'ALL') next.delete('filter');
          else next.set('filter', nextCat);
          return next;
        },
        { replace: true }
      );
    }
  };

  const ui = CALENDAR_UI_STRINGS[language];

  // Shared bookings & approved availability (read & book directly inside the single calendar)
  const [bookings, setBookings] = useState<PathBookingRequest[]>([]);
  const [availability, setAvailability] = useState<BookingAvailabilitySlot[]>([]);
  const [backendConnected, setBackendConnected] = useState(true);
  const [bookingFormState, setBookingFormState] = useState<{
    mode: PathBookingType;
    dateKey: string;
  } | null>(null);
  const [bookingNotice, setBookingNotice] = useState<string | null>(null);
  const [latestReceiptBooking, setLatestReceiptBooking] = useState<PathBookingRequest | null>(null);

  const loadSlots = useCallback(async () => {
    try {
      const res = await pathBookingService.listBookings();
      setBookings(res.items);
      setAvailability(res.availability);
      setBackendConnected(res.backendConnected);
    } catch {
      // Keep calendar resilient even when bookings relation isn't applied yet
    }
  }, []);

  useEffect(() => {
    void loadSlots();
    const handler = () => void loadSlots();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    return () => {
      window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    };
  }, [loadSlots]);

  const cells = useMemo(() => buildMonthCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const rangeStart = cells[0]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
  const rangeEnd =
    cells[cells.length - 1]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-31`;

  // Filter programs (single source of truth from public.programs) by search & category
  const filteredPrograms = useMemo(() => {
    if (activeCategory === 'BOOKING_SATURDAY' || activeCategory === 'BOOKING_OTHER') {
      return [];
    }
    return programs.filter((p) => matchesEventSearch(p, searchQuery));
  }, [programs, searchQuery, activeCategory]);

  // Expand single-day, multi-day, and recurring events into calendar grid with zero duplicates
  const programsByDate = useMemo(
    () => buildProgramsByDateMap(filteredPrograms, rangeStart, rangeEnd),
    [filteredPrograms, rangeStart, rangeEnd]
  );

  const filteredPanchangEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MARATHI_PANCHANG_ENTRIES.filter((entry) => {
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
  }, [searchQuery]);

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

  const monthFilteredBookingSlots = useMemo(() => {
    if (
      activeCategory !== 'ALL' &&
      activeCategory !== 'BOOKING_SATURDAY' &&
      activeCategory !== 'BOOKING_OTHER'
    ) {
      return [];
    }
    const targetType: PathBookingType | null =
      activeCategory === 'BOOKING_SATURDAY'
        ? 'SATURDAY_MANDIR'
        : activeCategory === 'BOOKING_OTHER'
        ? 'OTHER_DAY'
        : null;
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
      if (b.status !== 'APPROVED' || !date.startsWith(monthPrefix)) continue;
      if (targetType && b.bookingType !== targetType) continue;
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
      if (s.status !== 'APPROVED' || !date.startsWith(monthPrefix)) continue;
      if (targetType && s.bookingType !== targetType) continue;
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

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const jumpToYear = (year: number) => {
    setViewYear(year);
    if (year === 2026) setViewMonth(11);
    else if (viewYear !== year) setViewMonth(0);
  };

  const handleShareProgram = async (program: Program) => {
    const text = buildEventShareText(program);
    try {
      if (navigator.share) {
        await navigator.share({ title: program.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareNote(ui.copiedNotice);
        window.setTimeout(() => setShareNote(''), 2500);
      }
    } catch {
      // cancelled
    }
  };

  const isBookingFilterActive =
    activeCategory === 'BOOKING_SATURDAY' || activeCategory === 'BOOKING_OTHER';

  return (
    <div id="shared-marathi-calendar" className="space-y-3.5">
      {!backendConnected && isBookingFilterActive && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>सूचना:</strong> बुकिंग सेवा सध्या उपलब्ध नाही. कृपया इंटरनेट कनेक्शन तपासून पुन्हा प्रयत्न करा.
          </p>
        </div>
      )}

      {bookingNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
        >
          <span>{bookingNotice}</span>
          <button
            type="button"
            onClick={() => setBookingNotice(null)}
            aria-label="सूचना बंद करा"
            className="shrink-0 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {latestReceiptBooking && (
        <BookingReceiptBanner
          booking={latestReceiptBooking}
          onDismiss={() => setLatestReceiptBooking(null)}
          onCopied={(text) => setBookingNotice(text)}
        />
      )}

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
        onCategoryChange={handleCategoryChange}
        language={language}
        onLanguageChange={handleLanguageChange}
        onPrevMonth={goPrevMonth}
        onNextMonth={goNextMonth}
        onToday={goToday}
        onJumpYear={jumpToYear}
        shareNote={shareNote}
        onShareProgram={(p) => void handleShareProgram(p)}
        onSelectProgramDetails={onSelectProgram}
        bookings={bookings}
        availability={availability}
        monthFilteredBookingSlots={monthFilteredBookingSlots}
        onOpenBookingCalendar={(dateKey, bookingType) => {
          setBookingNotice(null);
          setBookingFormState({ mode: bookingType, dateKey });
        }}
      />

      <PathBookingFormModals
        activeMode={bookingFormState?.mode ?? null}
        selectedDate={bookingFormState?.dateKey ?? ''}
        todayKey={todayKey}
        bookings={bookings}
        onClose={() => setBookingFormState(null)}
        onSuccess={(created, message) => {
          setLatestReceiptBooking(canGenerateBookingReceipt(created) ? created : null);
          setBookingNotice(message);
          void loadSlots();
        }}
      />
    </div>
  );
};
