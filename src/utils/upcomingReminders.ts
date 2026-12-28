import type { DashboardEventItem } from './dashboard';
import type { AppLanguage } from './i18n';
import {
  MARATHI_PANCHANG_ENTRIES,
  PANCHANG_CATEGORY_META,
  formatMarathiDisplayDate,
  toDevanagariDigits,
  type PanchangEntry,
} from './marathiCalendar';
import {
  UNIFIED_CATEGORY_META_MAP,
  expandProgramOccurrencesInRange,
  getProgramEndDate,
  mapPanchangToUnifiedCategory,
  selectUpcomingActiveEvents,
  type UnifiedCalendarCategory,
} from './eventCalendarSync';

export const EVENT_REMINDERS_STORAGE_KEY = 'shri_sundarkand_v1_event_reminders';
export const EVENT_NOTIFIED_STORAGE_KEY = 'shri_sundarkand_v1_event_notified_keys';

export type ReminderLeadDays = 0 | 1 | 3;
export type UpcomingItemKind = 'event' | 'festival' | 'panchang' | 'holiday';
export type UpcomingFilterTab = 'all' | 'events' | 'festivals';
export type UpcomingSortOrder = 'soonest' | 'newest';

export interface ReminderPreference {
  id: string;
  enabled: boolean;
  leadDays: ReminderLeadDays;
  dismissedDateKey?: string;
}

export type ReminderPreferencesMap = Record<string, ReminderPreference>;

export interface UpcomingWidgetItem {
  id: string;
  kind: UpcomingItemKind;
  unifiedCategory: UnifiedCalendarCategory;
  categoryLabel: string;
  badgeClass: string;
  dotClass: string;
  date: string; // YYYY-MM-DD
  endDate?: string | null;
  title: string;
  titleEn?: string | null;
  shortLabel?: string;
  eventTime?: string | null;
  location?: string | null;
  abstract?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  status?: DashboardEventItem['status'];
  marathiMonth?: string;
  tithi?: string;
  tithiWindow?: string;
  moonriseIst?: string;
  note?: string;
  rawEvent?: DashboardEventItem;
  rawPanchang?: PanchangEntry;
}

export interface MiniCalendarDayCell {
  dateKey: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  weekday: number;
}

export interface DueReminderItem {
  item: UpcomingWidgetItem;
  preference: ReminderPreference;
  daysUntil: number;
}

export const REMINDER_LEAD_OPTIONS: Array<{
  value: ReminderLeadDays;
  labels: Record<AppLanguage, string>;
}> = [
  {
    value: 0,
    labels: { mr: 'त्याच दिवशी', hi: 'उसी दिन', en: 'Same day' },
  },
  {
    value: 1,
    labels: { mr: '१ दिवस आधी', hi: '1 दिन पहले', en: '1 day before' },
  },
  {
    value: 3,
    labels: { mr: '३ दिवस आधी', hi: '3 दिन पहले', en: '3 days before' },
  },
];

export function parseIsoDateKey(dateKey: string): Date | null {
  const clean = (dateKey || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const dt = parseIsoDateKey(dateKey);
  if (!dt) return dateKey;
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getDaysUntilDate(targetDateKey: string, todayKey: string): number | null {
  const target = parseIsoDateKey(targetDateKey);
  const today = parseIsoDateKey(todayKey);
  if (!target || !today) return null;
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function getEffectiveDaysUntil(item: Pick<UpcomingWidgetItem, 'date' | 'endDate' | 'status'>, todayKey: string): number | null {
  const startDiff = getDaysUntilDate(item.date, todayKey);
  if (startDiff === null) return null;
  if (startDiff >= 0) return startDiff;
  const endKey = getProgramEndDate({ date: item.date, endDate: item.endDate });
  const endDiff = getDaysUntilDate(endKey, todayKey);
  if (endDiff !== null && endDiff >= 0) return 0;
  return startDiff;
}

export function formatCountdownLabel(
  daysUntil: number | null,
  language: AppLanguage,
  isOngoing = false
): string {
  if (isOngoing) {
    return language === 'en' ? 'Ongoing' : language === 'hi' ? 'जारी' : 'सध्या सुरू';
  }
  if (daysUntil === null) return '';
  if (daysUntil < 0) {
    return language === 'en' ? 'Past' : language === 'hi' ? 'समाप्त' : 'झालेला';
  }
  if (daysUntil === 0) {
    return language === 'en' ? 'Today' : language === 'hi' ? 'आज' : 'आज';
  }
  if (daysUntil === 1) {
    return language === 'en' ? 'Tomorrow' : language === 'hi' ? 'कल' : 'उद्या';
  }
  if (language === 'en') return `In ${daysUntil}d`;
  if (language === 'hi') return `${daysUntil} दिन में`;
  return `${toDevanagariDigits(daysUntil)} दिवसांत`;
}

export function mapDashboardEventToWidgetItem(ev: DashboardEventItem): UpcomingWidgetItem {
  const unifiedCategory: UnifiedCalendarCategory = ev.category ?? 'MANDAL_PROGRAM';
  const meta =
    UNIFIED_CATEGORY_META_MAP[unifiedCategory] ?? UNIFIED_CATEGORY_META_MAP.MANDAL_PROGRAM;
  return {
    id: `event:${ev.id}`,
    kind: 'event',
    unifiedCategory,
    categoryLabel: ev.status === 'ONGOING' ? 'सध्या सुरू' : meta.label,
    badgeClass: meta.badgeClass,
    dotClass: meta.dotClass,
    date: ev.date.slice(0, 10),
    endDate: ev.endDate ? ev.endDate.slice(0, 10) : null,
    title: ev.name,
    titleEn: ev.titleEn ?? null,
    eventTime: ev.eventTime ?? null,
    location: ev.location ?? null,
    abstract: ev.abstract ?? null,
    description: ev.description ?? null,
    imageUrl: ev.imageUrl ?? null,
    status: ev.status,
    rawEvent: ev,
  };
}

export function mapPanchangEntryToWidgetItem(entry: PanchangEntry): UpcomingWidgetItem {
  const unifiedCategory = mapPanchangToUnifiedCategory(entry);
  const pMeta = PANCHANG_CATEGORY_META[entry.category];
  const kind: UpcomingItemKind =
    entry.category === 'festival'
      ? 'festival'
      : entry.category === 'holiday'
        ? 'holiday'
        : 'panchang';
  return {
    id: `panchang:${entry.id}`,
    kind,
    unifiedCategory,
    categoryLabel: pMeta.label,
    badgeClass: pMeta.badgeClass,
    dotClass: pMeta.dotClass,
    date: entry.date.slice(0, 10),
    title: entry.title,
    shortLabel: entry.shortLabel,
    marathiMonth: entry.marathiMonth,
    tithi: entry.tithi,
    tithiWindow: entry.tithiWindow,
    moonriseIst: entry.moonriseIst,
    note: entry.note,
    rawPanchang: entry,
  };
}

/**
 * Builds the unified upcoming feed merging active Mandal events and upcoming Marathi festivals/panchang.
 * All active Mandal events are kept; Panchang entries are limited to [todayKey, todayKey + horizonDays].
 */
export function buildUpcomingListItems(
  events: DashboardEventItem[],
  panchangEntries: PanchangEntry[] = MARATHI_PANCHANG_ENTRIES,
  todayKey: string,
  horizonDays = 180
): UpcomingWidgetItem[] {
  const activeEvents = selectUpcomingActiveEvents(events, todayKey).map(
    mapDashboardEventToWidgetItem
  );
  const horizonEnd = addDaysToDateKey(todayKey, Math.max(0, horizonDays));
  const upcomingPanchang = panchangEntries
    .filter((entry) => entry.date >= todayKey && entry.date <= horizonEnd)
    .map(mapPanchangEntryToWidgetItem);

  const merged = [...activeEvents, ...upcomingPanchang];
  merged.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    // Mandal events first on the same day, then festivals, then holidays/panchang
    const order: Record<UpcomingItemKind, number> = {
      event: 0,
      festival: 1,
      holiday: 2,
      panchang: 3,
    };
    if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
    return a.title.localeCompare(b.title, 'mr');
  });
  return merged;
}

/**
 * Returns all items mapped by dateKey for a specific calendar month, expanding multi-day Mandal events.
 */
export function buildMonthItemsMap(
  events: DashboardEventItem[],
  panchangEntries: PanchangEntry[] = MARATHI_PANCHANG_ENTRIES,
  year: number,
  monthIndex: number
): Map<string, UpcomingWidgetItem[]> {
  const monthStart = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const monthEnd = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(lastDay).padStart(
    2,
    '0'
  )}`;

  const map = new Map<string, UpcomingWidgetItem[]>();
  const seen = new Map<string, Set<string>>();

  const push = (dateKey: string, item: UpcomingWidgetItem) => {
    let ids = seen.get(dateKey);
    if (!ids) {
      ids = new Set<string>();
      seen.set(dateKey, ids);
    }
    if (ids.has(item.id)) return;
    ids.add(item.id);
    const list = map.get(dateKey) ?? [];
    list.push(item);
    map.set(dateKey, list);
  };

  for (const ev of events) {
    if (String(ev.status) === 'COMPLETED') continue;
    const item = mapDashboardEventToWidgetItem(ev);
    const dates = expandProgramOccurrencesInRange(
      { date: ev.date, endDate: ev.endDate ?? undefined, recurrenceRule: 'NONE' },
      monthStart,
      monthEnd
    );
    for (const dk of dates) push(dk, item);
  }

  for (const entry of panchangEntries) {
    if (entry.date >= monthStart && entry.date <= monthEnd) {
      push(entry.date, mapPanchangEntryToWidgetItem(entry));
    }
  }

  const order: Record<UpcomingItemKind, number> = {
    event: 0,
    festival: 1,
    holiday: 2,
    panchang: 3,
  };
  for (const [, list] of map) {
    list.sort((a, b) => {
      if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
      return a.title.localeCompare(b.title, 'mr');
    });
  }

  return map;
}

export function filterAndSortUpcomingItems(
  items: UpcomingWidgetItem[],
  filter: UpcomingFilterTab,
  query: string,
  sortOrder: UpcomingSortOrder
): UpcomingWidgetItem[] {
  const q = query.trim().toLocaleLowerCase();
  const filtered = items.filter((item) => {
    if (filter === 'events' && item.kind !== 'event') return false;
    if (filter === 'festivals' && item.kind === 'event') return false;
    if (!q) return true;
    return (
      item.title.toLocaleLowerCase().includes(q) ||
      (item.titleEn ?? '').toLocaleLowerCase().includes(q) ||
      (item.shortLabel ?? '').toLocaleLowerCase().includes(q) ||
      (item.location ?? '').toLocaleLowerCase().includes(q) ||
      (item.abstract ?? '').toLocaleLowerCase().includes(q) ||
      (item.description ?? '').toLocaleLowerCase().includes(q) ||
      (item.marathiMonth ?? '').toLocaleLowerCase().includes(q) ||
      (item.tithi ?? '').toLocaleLowerCase().includes(q) ||
      (item.note ?? '').toLocaleLowerCase().includes(q) ||
      item.categoryLabel.toLocaleLowerCase().includes(q)
    );
  });

  const order: Record<UpcomingItemKind, number> = {
    event: 0,
    festival: 1,
    holiday: 2,
    panchang: 3,
  };
  return [...filtered].sort((a, b) => {
    const cmp =
      sortOrder === 'newest'
        ? b.date.localeCompare(a.date)
        : a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
    return a.title.localeCompare(b.title, 'mr');
  });
}

export function shiftCalendarMonth(
  year: number,
  monthIndex: number,
  delta: number
): { year: number; monthIndex: number } {
  const dt = new Date(Date.UTC(year, monthIndex + delta, 1));
  return { year: dt.getUTCFullYear(), monthIndex: dt.getUTCMonth() };
}

export function buildMiniMonthGrid(
  year: number,
  monthIndex: number,
  todayKey: string
): MiniCalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstOfMonth.getUTCDay(); // 0 = Sun
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells: MiniCalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const offset = i - startWeekday;
    const dt = new Date(Date.UTC(year, monthIndex, 1 + offset));
    const dateKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
    cells.push({
      dateKey,
      day: dt.getUTCDate(),
      inMonth: dt.getUTCMonth() === monthIndex && dt.getUTCFullYear() === year,
      isToday: dateKey === todayKey,
      weekday: dt.getUTCDay(),
    });
  }
  return cells;
}

export function buildPanchangShareText(entry: PanchangEntry): string {
  const lines = [
    '🙏 श्री सुंदरकांड मंडळ, ऊर्जानगर',
    `✨ ${entry.title}`,
    `📅 तारीख: ${formatMarathiDisplayDate(entry.date)}`,
  ];
  if (entry.marathiMonth) lines.push(`🌙 मराठी महिना: ${entry.marathiMonth}`);
  if (entry.tithi) lines.push(`🪔 तिथी: ${entry.tithi}`);
  if (entry.tithiWindow) lines.push(`⏰ वेळ: ${entry.tithiWindow}`);
  if (entry.moonriseIst) lines.push(`🌕 चंद्रोदय: ${entry.moonriseIst}`);
  if (entry.note) lines.push(`ℹ️ ${entry.note}`);
  return lines.join('\n');
}

export function isValidLeadDays(value: unknown): value is ReminderLeadDays {
  return value === 0 || value === 1 || value === 3;
}

export function toggleReminderPreference(
  prefs: ReminderPreferencesMap,
  id: string,
  defaultLeadDays: ReminderLeadDays = 1
): ReminderPreferencesMap {
  const existing = prefs[id];
  if (existing?.enabled) {
    return {
      ...prefs,
      [id]: {
        ...existing,
        enabled: false,
      },
    };
  }
  return {
    ...prefs,
    [id]: {
      id,
      enabled: true,
      leadDays: existing && isValidLeadDays(existing.leadDays) ? existing.leadDays : defaultLeadDays,
    },
  };
}

export function setReminderLeadDays(
  prefs: ReminderPreferencesMap,
  id: string,
  leadDays: ReminderLeadDays
): ReminderPreferencesMap {
  return {
    ...prefs,
    [id]: {
      id,
      enabled: true,
      leadDays,
    },
  };
}

export function dismissReminderForDate(
  prefs: ReminderPreferencesMap,
  id: string,
  todayKey: string
): ReminderPreferencesMap {
  const existing = prefs[id];
  if (!existing) return prefs;
  return {
    ...prefs,
    [id]: {
      ...existing,
      dismissedDateKey: todayKey,
    },
  };
}

export function dismissAllDueReminders(
  prefs: ReminderPreferencesMap,
  dueIds: string[],
  todayKey: string
): ReminderPreferencesMap {
  if (dueIds.length === 0) return prefs;
  const next: ReminderPreferencesMap = { ...prefs };
  for (const id of dueIds) {
    const existing = next[id];
    if (existing) {
      next[id] = { ...existing, dismissedDateKey: todayKey };
    }
  }
  return next;
}

export function getDueReminders(
  items: UpcomingWidgetItem[],
  prefs: ReminderPreferencesMap,
  todayKey: string
): DueReminderItem[] {
  const due: DueReminderItem[] = [];
  for (const item of items) {
    const pref = prefs[item.id];
    if (!pref || !pref.enabled) continue;
    if (pref.dismissedDateKey === todayKey) continue;
    const daysUntil = getEffectiveDaysUntil(item, todayKey);
    if (daysUntil === null || daysUntil < 0) continue;
    if (daysUntil <= pref.leadDays) {
      due.push({ item, preference: pref, daysUntil });
    }
  }
  due.sort((a, b) => a.daysUntil - b.daysUntil || a.item.date.localeCompare(b.item.date));
  return due;
}

export function sanitizeReminderPreferences(raw: unknown): ReminderPreferencesMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: ReminderPreferencesMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !value || typeof value !== 'object') continue;
    const obj = value as Record<string, unknown>;
    const leadDays: ReminderLeadDays = isValidLeadDays(obj.leadDays) ? obj.leadDays : 1;
    const dismissedDateKey =
      typeof obj.dismissedDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dismissedDateKey)
        ? obj.dismissedDateKey
        : undefined;
    result[key] = {
      id: key,
      enabled: Boolean(obj.enabled),
      leadDays,
      ...(dismissedDateKey ? { dismissedDateKey } : {}),
    };
  }
  return result;
}

export function readReminderPreferences(): ReminderPreferencesMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(EVENT_REMINDERS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeReminderPreferences(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writeReminderPreferences(prefs: ReminderPreferencesMap): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(EVENT_REMINDERS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

export function readNotifiedKeys(): Set<string> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return new Set();
    const raw = window.localStorage.getItem(EVENT_NOTIFIED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function writeNotifiedKeys(keys: Set<string>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Keep only the latest 120 keys so storage stays tiny
    const trimmed = Array.from(keys).slice(-120);
    window.localStorage.setItem(EVENT_NOTIFIED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

export function buildNotificationDedupeKeyForReminder(itemId: string, todayKey: string): string {
  return `${itemId}@${todayKey}`;
}

export type BrowserNotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}
