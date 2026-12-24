import React, { useEffect, useMemo, useState } from 'react';
import { TraditionalPanchangCalendar } from './TraditionalPanchangCalendar';
import {
  CALENDAR_LANG_STORAGE_KEY,
  CALENDAR_UI_STRINGS,
  getDailyPanchangInfo,
  type CalendarLanguage,
} from '../../utils/dailyPanchang';
import type { Program } from '../../types/Transaction';
import {
  buildMonthCalendarGrid,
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
}

export const EventCalendar: React.FC<EventCalendarProps> = ({ programs, onSelectProgram }) => {
  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getLocalTodayDateKey(now), [now]);

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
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
  const [shareNote, setShareNote] = useState('');

  const handleLanguageChange = (next: CalendarLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(CALENDAR_LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const ui = CALENDAR_UI_STRINGS[language];

  // Shared bookings & approved availability (read-only view without starting a booking)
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
    if (activeCategory !== 'ALL' && activeCategory !== 'BOOKING_SATURDAY' && activeCategory !== 'BOOKING_OTHER') {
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
    />
  );
};
