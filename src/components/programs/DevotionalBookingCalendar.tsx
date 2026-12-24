import React, { useMemo, useState } from 'react';
import { TraditionalPanchangCalendar } from './TraditionalPanchangCalendar';
import {
  CALENDAR_LANG_STORAGE_KEY,
  CALENDAR_UI_STRINGS,
  getDailyPanchangInfo,
  type CalendarLanguage,
} from '../../utils/dailyPanchang';
import type { Program } from '../../types/Transaction';
import {
  MARATHI_PANCHANG_ENTRIES,
  getMarathiMonthsForGregorianMonth,
  getPanchangForMonth,
  groupPanchangByDate,
} from '../../utils/marathiCalendar';
import {
  buildMonthCalendarGrid,
  type BookingAvailabilitySlot,
  type PathBookingRequest,
  type PathBookingType,
} from '../../utils/pathBooking';
import {
  buildEventShareText,
  buildProgramsByDateMap,
  matchesEventSearch,
  type UnifiedCalendarCategory,
} from '../../utils/eventCalendarSync';

interface DevotionalBookingCalendarProps {
  mode: PathBookingType;
  todayKey: string;
  selectedDate: string;
  bookings: PathBookingRequest[];
  availability: BookingAvailabilitySlot[];
  programs: Program[];
  onSelectAvailableDate: (dateKey: string) => void;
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

  const cells = useMemo(
    () => buildMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const rangeStart = cells[0]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
  const rangeEnd =
    cells[cells.length - 1]?.dateKey ?? `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-31`;

  // Filter synchronized public.programs (single source of truth)
  const filteredPrograms = useMemo(() => {
    if (activeCategory === 'BOOKING_SATURDAY' || activeCategory === 'BOOKING_OTHER') {
      return [];
    }
    return programs.filter((p) => matchesEventSearch(p, searchQuery));
  }, [programs, searchQuery, activeCategory]);

  // Expand single-day, multi-day, and recurring events cleanly with zero duplicates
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
    setViewYear(initialDate.getFullYear());
    setViewMonth(initialDate.getMonth());
  };

  const jumpToYear = (yr: number) => {
    setViewYear(yr);
    if (yr === 2026) setViewMonth(11);
    else if (viewYear !== yr) setViewMonth(0);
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
      // User cancelled share
    }
  };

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
        language={language}
        onLanguageChange={handleLanguageChange}
        onPrevMonth={goPrevMonth}
        onNextMonth={goNextMonth}
        onToday={goToday}
        onJumpYear={jumpToYear}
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
};
