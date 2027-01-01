import type { Program } from '../types/Transaction';
import {
  MARATHI_PANCHANG_ENTRIES,
  formatMarathiDisplayDate,
  type PanchangEntry,
} from './marathiCalendar';

export type ProgramEventCategory =
  | 'MANDAL_PROGRAM'
  | 'SUNDARKAND_PATH'
  | 'SPECIAL_RELIGIOUS'
  | 'IMPORTANT_DAY';

export type ProgramVisibility = 'PUBLIC' | 'INTERNAL';
export type ProgramRecurrenceRule = 'NONE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export type UnifiedCalendarCategory =
  | 'FESTIVAL'
  | 'PANCHANG'
  | 'MANDAL_PROGRAM'
  | 'SUNDARKAND_PATH'
  | 'SPECIAL_RELIGIOUS'
  | 'HOLIDAY'
  | 'IMPORTANT_DAY'
  | 'BOOKING_SATURDAY'
  | 'BOOKING_OTHER';

export interface UnifiedCalendarCategoryMeta {
  key: UnifiedCalendarCategory;
  label: string;
  dotClass: string;
  pillClass: string;
  badgeClass: string;
}

/** All 9 distinct, visually consistent calendar event & booking indicators. */
export const UNIFIED_CALENDAR_CATEGORIES: UnifiedCalendarCategoryMeta[] = [
  {
    key: 'FESTIVAL',
    label: 'धार्मिक सण व उत्सव',
    dotClass: 'bg-rose-600',
    pillClass: 'border-rose-200 bg-rose-50 text-rose-900',
    badgeClass: 'border-rose-300 bg-rose-100 text-rose-900',
  },
  {
    key: 'PANCHANG',
    label: 'मराठी पंचांग व तिथी',
    dotClass: 'bg-emerald-600',
    pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    badgeClass: 'border-emerald-300 bg-emerald-100 text-emerald-900',
  },
  {
    key: 'MANDAL_PROGRAM',
    label: 'मंडळाचे आगामी कार्यक्रम',
    dotClass: 'bg-[#C85A17]',
    pillClass: 'border-orange-200 bg-orange-50 text-orange-950',
    badgeClass: 'border-orange-300 bg-orange-100 text-orange-950',
  },
  {
    key: 'SUNDARKAND_PATH',
    label: 'सुंदरकांड पाठ कार्यक्रम',
    dotClass: 'bg-[#7A231D]',
    pillClass: 'border-red-200 bg-red-50/90 text-[#7A231D]',
    badgeClass: 'border-red-300 bg-red-100 text-[#7A231D]',
  },
  {
    key: 'SPECIAL_RELIGIOUS',
    label: 'विशेष धार्मिक कार्यक्रम',
    dotClass: 'bg-amber-600',
    pillClass: 'border-amber-300 bg-amber-50 text-[#70430D]',
    badgeClass: 'border-amber-400 bg-amber-100 text-[#70430D]',
  },
  {
    key: 'HOLIDAY',
    label: 'सार्वजनिक सुट्ट्या',
    dotClass: 'bg-indigo-600',
    pillClass: 'border-indigo-200 bg-indigo-50 text-indigo-900',
    badgeClass: 'border-indigo-300 bg-indigo-100 text-indigo-900',
  },
  {
    key: 'IMPORTANT_DAY',
    label: 'विशेष महत्त्वाचे दिवस',
    dotClass: 'bg-purple-600',
    pillClass: 'border-purple-200 bg-purple-50 text-purple-900',
    badgeClass: 'border-purple-300 bg-purple-100 text-purple-900',
  },
  {
    key: 'BOOKING_SATURDAY',
    label: 'शनिवार मंदिर बुकिंग',
    dotClass: 'bg-teal-600',
    pillClass: 'border-teal-200 bg-teal-50 text-teal-900',
    badgeClass: 'border-teal-300 bg-teal-100 text-teal-900',
  },
  {
    key: 'BOOKING_OTHER',
    label: 'इतर दिवशी पाठ बुकिंग',
    dotClass: 'bg-sky-600',
    pillClass: 'border-sky-200 bg-sky-50 text-sky-900',
    badgeClass: 'border-sky-300 bg-sky-100 text-sky-900',
  },
];

export const UNIFIED_CATEGORY_META_MAP: Record<UnifiedCalendarCategory, UnifiedCalendarCategoryMeta> =
  Object.fromEntries(UNIFIED_CALENDAR_CATEGORIES.map((c) => [c.key, c])) as Record<
    UnifiedCalendarCategory,
    UnifiedCalendarCategoryMeta
  >;

export const PROGRAM_EVENT_CATEGORY_OPTIONS: Array<{ value: ProgramEventCategory; label: string }> = [
  { value: 'MANDAL_PROGRAM', label: 'मंडळाचे आगामी कार्यक्रम' },
  { value: 'SUNDARKAND_PATH', label: 'सुंदरकांड पाठ कार्यक्रम' },
  { value: 'SPECIAL_RELIGIOUS', label: 'विशेष धार्मिक कार्यक्रम' },
  { value: 'IMPORTANT_DAY', label: 'विशेष महत्त्वाचे दिवस' },
];

export const PROGRAM_RECURRENCE_OPTIONS: Array<{ value: ProgramRecurrenceRule; label: string }> = [
  { value: 'NONE', label: 'एकदाच (One-time)' },
  { value: 'WEEKLY', label: 'साप्ताहिक (Weekly)' },
  { value: 'MONTHLY', label: 'मासिक (Monthly)' },
  { value: 'YEARLY', label: 'वार्षिक (Yearly)' },
];

function parseIsoDate(dateKey: string): Date | null {
  const clean = dateKey.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function toIsoDate(dt: Date): string {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getProgramEndDate(program: { date: string; endDate?: string | null }): string {
  const start = program.date.slice(0, 10);
  const end = program.endDate ? program.endDate.slice(0, 10) : '';
  return end && end >= start ? end : start;
}

export function mapPanchangToUnifiedCategory(entry: PanchangEntry): UnifiedCalendarCategory {
  if (entry.category === 'festival') return 'FESTIVAL';
  if (entry.category === 'holiday') return 'HOLIDAY';
  return 'PANCHANG';
}

export function resolveProgramCategory(program: Pick<Program, 'category'>): ProgramEventCategory {
  const raw = program.category;
  if (
    raw === 'MANDAL_PROGRAM' ||
    raw === 'SUNDARKAND_PATH' ||
    raw === 'SPECIAL_RELIGIOUS' ||
    raw === 'IMPORTANT_DAY'
  ) {
    return raw;
  }
  return 'MANDAL_PROGRAM';
}

/**
 * Returns every unique dateKey within [rangeStart, rangeEnd] where the program occurs,
 * expanding single-day, multi-day (date..endDate), and recurring (WEEKLY/MONTHLY/YEARLY)
 * schedules without duplicates.
 */
export function expandProgramOccurrencesInRange(
  program: Pick<Program, 'date' | 'endDate' | 'recurrenceRule'>,
  rangeStart: string,
  rangeEnd: string
): string[] {
  const startDt = parseIsoDate(program.date);
  const endDt = parseIsoDate(getProgramEndDate(program));
  const winStart = parseIsoDate(rangeStart);
  const winEnd = parseIsoDate(rangeEnd);
  if (!startDt || !endDt || !winStart || !winEnd || winEnd < winStart) return [];

  // Preserve the complete configured date..endDate span. The previous
  // 31-day cap silently truncated longer festivals and multi-day programs.
  const durationDays = Math.max(
    0,
    Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000)
  );
  const rule: ProgramRecurrenceRule = program.recurrenceRule ?? 'NONE';
  const result = new Set<string>();

  const pushSpan = (base: Date) => {
    for (let offset = 0; offset <= durationDays; offset += 1) {
      const occ = new Date(base.getTime() + offset * 86_400_000);
      if (occ >= winStart && occ <= winEnd) {
        result.add(toIsoDate(occ));
      }
    }
  };

  if (rule === 'NONE') {
    pushSpan(startDt);
    return Array.from(result).sort();
  }

  if (rule === 'WEEKLY') {
    let cursor = new Date(startDt.getTime());
    if (cursor < winStart) {
      const diffWeeks = Math.floor((winStart.getTime() - cursor.getTime()) / (7 * 86_400_000));
      cursor = new Date(cursor.getTime() + Math.max(0, diffWeeks - 1) * 7 * 86_400_000);
    }
    let guard = 0;
    while (cursor <= winEnd && guard < 100) {
      if (cursor >= startDt) pushSpan(cursor);
      cursor = new Date(cursor.getTime() + 7 * 86_400_000);
      guard += 1;
    }
    return Array.from(result).sort();
  }

  if (rule === 'MONTHLY') {
    const startYear = startDt.getUTCFullYear();
    const startMonth = startDt.getUTCMonth();
    const startDay = startDt.getUTCDate();
    for (let y = winStart.getUTCFullYear(); y <= winEnd.getUTCFullYear(); y += 1) {
      for (let m = 0; m < 12; m += 1) {
        if (y < startYear || (y === startYear && m < startMonth)) continue;
        const maxDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        const occ = new Date(Date.UTC(y, m, Math.min(startDay, maxDay)));
        if (occ >= startDt && occ <= winEnd) pushSpan(occ);
      }
    }
    return Array.from(result).sort();
  }

  // YEARLY
  const baseMonth = startDt.getUTCMonth();
  const baseDay = startDt.getUTCDate();
  for (let y = winStart.getUTCFullYear(); y <= winEnd.getUTCFullYear(); y += 1) {
    if (y < startDt.getUTCFullYear()) continue;
    const maxDay = new Date(Date.UTC(y, baseMonth + 1, 0)).getUTCDate();
    const occ = new Date(Date.UTC(y, baseMonth, Math.min(baseDay, maxDay)));
    if (occ >= startDt && occ <= winEnd) pushSpan(occ);
  }
  return Array.from(result).sort();
}

/**
 * Groups programs by dateKey for a given calendar range while preventing duplicate entries
 * for the same program on the same date.
 */
export function buildProgramsByDateMap(
  programs: Program[],
  rangeStart: string,
  rangeEnd: string
): Map<string, Program[]> {
  const map = new Map<string, Program[]>();
  const seenPerDate = new Map<string, Set<string>>();

  for (const program of programs) {
    const dates = expandProgramOccurrencesInRange(program, rangeStart, rangeEnd);
    for (const dateKey of dates) {
      let seen = seenPerDate.get(dateKey);
      if (!seen) {
        seen = new Set<string>();
        seenPerDate.set(dateKey, seen);
      }
      if (seen.has(program.id)) continue;
      seen.add(program.id);

      const list = map.get(dateKey) ?? [];
      list.push(program);
      map.set(dateKey, list);
    }
  }

  return map;
}

/**
 * Filters out expired and COMPLETED events for Dashboard Upcoming Events,
 * sorted so the next upcoming / ongoing event appears first.
 * Historical events remain untouched in `programs` for calendar history.
 */
export function selectUpcomingActiveEvents<
  T extends { date: string; endDate?: string | null; status: string; name: string }
>(events: T[], todayKey: string): T[] {
  return [...events]
    .filter((ev) => {
      if (ev.status === 'COMPLETED') return false;
      const effectiveEnd = getProgramEndDate(ev);
      return effectiveEnd >= todayKey;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'mr'));
}

export function matchesEventSearch(
  program: Pick<Program, 'name' | 'titleEn' | 'description' | 'location'>,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    program.name.toLowerCase().includes(q) ||
    (program.titleEn ?? '').toLowerCase().includes(q) ||
    (program.location ?? '').toLowerCase().includes(q) ||
    (program.description ?? '').toLowerCase().includes(q)
  );
}

export function getNextUpcomingFestival(
  todayKey: string,
  entries: PanchangEntry[] = MARATHI_PANCHANG_ENTRIES
): PanchangEntry | null {
  return (
    [...entries]
      .filter((e) => e.category === 'festival' && e.date >= todayKey)
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  );
}

export function formatEventDateRangeMarathi(
  date: string,
  endDate?: string | null
): string {
  const startLabel = formatMarathiDisplayDate(date.slice(0, 10));
  const end = endDate ? endDate.slice(0, 10) : '';
  if (!end || end <= date.slice(0, 10)) return startLabel;
  return `${startLabel} ते ${formatMarathiDisplayDate(end)}`;
}

export function buildEventShareText(
  program: Pick<Program, 'name' | 'titleEn' | 'date' | 'endDate' | 'eventTime' | 'location' | 'description' | 'abstract'>
): string {
  const lines = [
    `🙏 श्री सुंदरकांड मंडळ, ऊर्जानगर`,
    `📌 ${program.name}${program.titleEn ? ` (${program.titleEn})` : ''}`,
    `📅 तारीख: ${formatEventDateRangeMarathi(program.date, program.endDate)}`,
  ];
  if (program.eventTime) lines.push(`⏰ वेळ: ${program.eventTime}`);
  if (program.location) lines.push(`📍 ठिकाण: ${program.location}`);
  if (program.abstract || program.description) {
    lines.push(`ℹ️ ${program.abstract || program.description}`);
  }
  return lines.join('\n');
}

export function buildNotificationDedupeKey(
  programId: string,
  type: 'REMINDER' | 'SCHEDULE_CHANGED' | 'CANCELLED',
  version: number
): string {
  return `${programId}:${type}:${Math.max(1, Math.trunc(version))}`;
}

export const MANDAL_EVENTS_CHANGED_EVENT = 'mandal-events-changed';

export function emitMandalEventsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MANDAL_EVENTS_CHANGED_EVENT));
  }
}
