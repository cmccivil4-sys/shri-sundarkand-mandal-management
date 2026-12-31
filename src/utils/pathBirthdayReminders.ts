import type { AppLanguage } from './i18n';
import type { PathBookingRequest } from './pathBooking';
import {
  formatBirthdayDayMonth,
  getUpcomingBirthdays,
  type MemberWithBirthdayLike,
} from './birthdays';
import { formatWhatsAppHref } from './mandalContact';
import { formatMarathiDisplayDate, toDevanagariDigits } from './marathiCalendar';
import { getDaysUntilDate } from './upcomingReminders';

export const BIRTHDAY_REMINDERS_STORAGE_KEY = 'shri_sundarkand_v1_birthday_reminders';
export const DISMISSED_REMINDERS_STORAGE_KEY = 'shri_sundarkand_v1_dismissed_daily_reminders';
export const MAX_SAVED_BIRTHDAYS = 200;

export type ReminderItemKind = 'path_pending' | 'path_upcoming' | 'birthday';
export type ReminderFilterTab = 'all' | 'pending' | 'path' | 'birthday';

export interface SavedBirthdayReminder {
  id: string;
  name: string;
  month: number; // 1-12
  day: number; // 1-31
  phone?: string;
  memberId?: string;
  updatedAt: string;
}

export interface ActionableReminder {
  id: string;
  kind: ReminderItemKind;
  title: string;
  subtitle: string;
  dateKey: string; // YYYY-MM-DD (next occurrence for birthdays)
  daysUntil: number;
  isToday: boolean;
  timeLabel?: string;
  location?: string;
  phone?: string;
  whatsAppText?: string;
  actionTo?: string;
  bookingId?: string;
  savedBirthdayId?: string;
  participantsCount?: number;
}

interface DismissedRemindersPayload {
  dateKey: string;
  ids: string[];
}

function generateId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `bday_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(month: number): number {
  if (month === 2) return 29;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

export function isValidMonthDay(month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(month);
}

export function getNextBirthdayDateKey(
  month: number,
  day: number,
  todayKey: string,
): { dateKey: string; daysUntil: number } | null {
  if (!isValidMonthDay(month, day)) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey);
  if (!match) return null;
  const year = Number(match[1]);

  const buildForYear = (y: number) => {
    const safeDay = month === 2 && day === 29 && !isLeapYear(y) ? 28 : day;
    return `${y}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  };

  let candidate = buildForYear(year);
  let diff = getDaysUntilDate(candidate, todayKey);
  if (diff === null) return null;
  if (diff < 0) {
    candidate = buildForYear(year + 1);
    diff = getDaysUntilDate(candidate, todayKey);
    if (diff === null) return null;
  }
  return { dateKey: candidate, daysUntil: diff };
}

export function formatReminderCountdown(
  daysUntil: number,
  language: AppLanguage,
  isPending = false,
): string {
  if (isPending) {
    return language === 'en' ? 'Pending' : language === 'hi' ? 'लंबित' : 'प्रलंबित';
  }
  if (daysUntil <= 0) {
    return language === 'en' ? 'Today' : language === 'hi' ? 'आज' : 'आज';
  }
  if (daysUntil === 1) {
    return language === 'en' ? 'Tomorrow' : language === 'hi' ? 'कल' : 'उद्या';
  }
  if (language === 'en') return `In ${daysUntil}d`;
  if (language === 'hi') return `${daysUntil} दिन में`;
  return `${toDevanagariDigits(daysUntil)} दिवसांत`;
}

export function buildWhatsAppMessageHref(phone: string | undefined, message: string): string | null {
  if (!phone) return null;
  const base = formatWhatsAppHref(phone);
  if (!base) return null;
  const trimmed = message.trim();
  if (!trimmed) return base;
  return `${base}?text=${encodeURIComponent(trimmed)}`;
}

/**
 * Builds a one-tap WhatsApp link targeted to the member's phone when valid,
 * or falls back to a group/contact-picker share URL when no phone is saved.
 */
export function buildWhatsAppShareHref(phone: string | undefined, message: string): string | null {
  const direct = buildWhatsAppMessageHref(phone, message);
  if (direct) return direct;
  const trimmed = message.trim();
  if (!trimmed) return null;
  return `https://wa.me/?text=${encodeURIComponent(trimmed)}`;
}

export function buildPathReminderWhatsAppText(
  booking: Pick<PathBookingRequest, 'familyName' | 'preferredDate' | 'startTime' | 'endTime' | 'address' | 'venueType'>,
  language: AppLanguage,
): string {
  const venueLabel =
    booking.venueType === 'MANDIR'
      ? language === 'en'
        ? 'Mandir'
        : 'मंदिर'
      : booking.address?.trim() || (language === 'en' ? 'Home / Venue' : 'घर / इतर ठिकाण');
  const timeRange = booking.startTime
    ? booking.endTime
      ? `${booking.startTime}–${booking.endTime}`
      : booking.startTime
    : '';
  const dateDisplay =
    language === 'en' ? booking.preferredDate : formatMarathiDisplayDate(booking.preferredDate);

  if (language === 'en') {
    return [
      'Jay Shri Ram',
      `Reminder for Sundarkand Path (${booking.familyName}).`,
      `Date: ${dateDisplay}`,
      timeRange ? `Time: ${timeRange}` : '',
      `Location: ${venueLabel}`,
      '- Shri Sundarkand Mandal, Urjanagar',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (language === 'hi') {
    return [
      'जय श्री राम',
      `${booking.familyName} जी, सुंदरकांड पाठ का स्मरणपत्र।`,
      `दिनांक: ${dateDisplay}`,
      timeRange ? `समय: ${timeRange}` : '',
      `स्थान: ${venueLabel}`,
      '- श्री सुंदरकांड मंडल, ऊर्जानगर',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    'जय श्रीराम',
    `${booking.familyName} जी, सुंदरकांड पाठाचे स्मरणपत्र.`,
    `तारीख: ${dateDisplay}`,
    timeRange ? `वेळ: ${timeRange}` : '',
    `ठिकाण: ${venueLabel}`,
    '- श्री सुंदरकांड मंडळ, ऊर्जानगर',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildBirthdayWishText(name: string, language: AppLanguage): string {
  if (language === 'en') {
    return `Jay Shri Ram ${name}! Warm birthday wishes from Shri Sundarkand Mandal, Urjanagar. Wishing you health, peace, and happiness.`;
  }
  if (language === 'hi') {
    return `जय श्री राम ${name} जी! श्री सुंदरकांड मंडल, ऊर्जानगर की ओर से जन्मदिन की हार्दिक शुभकामनाएँ।`;
  }
  return `जय श्रीराम ${name} जी! श्री सुंदरकांड मंडळ, ऊर्जानगर तर्फे आपणास वाढदिवसाच्या मनःपूर्वक शुभेच्छा.`;
}

export function buildPathReminderItems(
  bookings: PathBookingRequest[],
  todayKey: string,
  options: {
    includePending: boolean;
    windowDays?: number;
    language?: AppLanguage;
  },
): ActionableReminder[] {
  const windowDays = options.windowDays ?? 7;
  const language = options.language ?? 'mr';
  const items: ActionableReminder[] = [];

  for (const booking of bookings) {
    const dateKey = (booking.preferredDate || '').slice(0, 10);
    const daysUntil = getDaysUntilDate(dateKey, todayKey);
    if (daysUntil === null) continue;

    const timeLabel = booking.startTime
      ? booking.endTime
        ? `${booking.startTime}–${booking.endTime}`
        : booking.startTime
      : undefined;
    const location =
      booking.venueType === 'MANDIR'
        ? language === 'en'
          ? 'Mandir'
          : 'मंदिर'
        : booking.address?.trim() || undefined;
    const dateLabel = language === 'en' ? dateKey : formatMarathiDisplayDate(dateKey);

    if (booking.status === 'PENDING' && options.includePending && daysUntil >= 0) {
      const details = [dateLabel, timeLabel, location].filter(Boolean).join(' · ');
      items.push({
        id: `path_pending:${booking.id}`,
        kind: 'path_pending',
        title: booking.familyName || (language === 'en' ? 'Path Request' : 'पाठ विनंती'),
        subtitle: details,
        dateKey,
        daysUntil,
        isToday: daysUntil === 0,
        timeLabel,
        location,
        phone: booking.mobile || undefined,
        whatsAppText: buildPathReminderWhatsAppText(booking, language),
        actionTo: '/programs#path-booking',
        bookingId: booking.id,
        participantsCount: booking.participantsCount,
      });
      continue;
    }

    if (booking.status === 'APPROVED' && daysUntil >= 0 && daysUntil <= windowDays) {
      const details = [dateLabel, timeLabel, location].filter(Boolean).join(' · ');
      items.push({
        id: `path_upcoming:${booking.id}`,
        kind: 'path_upcoming',
        title: booking.familyName || (language === 'en' ? 'Sundarkand Path' : 'सुंदरकांड पाठ'),
        subtitle: details,
        dateKey,
        daysUntil,
        isToday: daysUntil === 0,
        timeLabel,
        location,
        phone: booking.mobile || undefined,
        whatsAppText: buildPathReminderWhatsAppText(booking, language),
        actionTo: '/programs#path-booking',
        bookingId: booking.id,
        participantsCount: booking.participantsCount,
      });
    }
  }

  return items;
}

export function buildBirthdayReminderItems(
  members: MemberWithBirthdayLike[],
  savedBirthdays: SavedBirthdayReminder[],
  todayKey: string,
  options: {
    windowDays?: number;
    language?: AppLanguage;
  } = {},
): ActionableReminder[] {
  const windowDays = options.windowDays ?? 14;
  const language = options.language ?? 'mr';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey);
  if (!match) return [];
  const refDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));

  const items: ActionableReminder[] = [];
  const seenMemberIds = new Set<string>();
  const seenNameDates = new Set<string>();

  const fromMembers = getUpcomingBirthdays(members, refDate);
  for (const b of fromMembers) {
    if (b.daysUntil > windowDays) continue;
    const nextInfo = getNextBirthdayDateKey(b.month, b.day, todayKey);
    if (!nextInfo) continue;
    seenMemberIds.add(b.id);
    seenNameDates.add(`${b.name.trim().toLowerCase()}|${b.month}|${b.day}`);
    const dateLabel = formatBirthdayDayMonth(b.month, b.day);
    items.push({
      id: `birthday:member:${b.id}`,
      kind: 'birthday',
      title: b.name,
      subtitle: [dateLabel, b.role].filter(Boolean).join(' · '),
      dateKey: nextInfo.dateKey,
      daysUntil: nextInfo.daysUntil,
      isToday: nextInfo.daysUntil === 0,
      phone: b.phone || undefined,
      whatsAppText: buildBirthdayWishText(b.name, language),
    });
  }

  for (const saved of savedBirthdays) {
    if (saved.memberId && seenMemberIds.has(saved.memberId)) continue;
    const nameKey = `${saved.name.trim().toLowerCase()}|${saved.month}|${saved.day}`;
    if (seenNameDates.has(nameKey)) continue;
    const nextInfo = getNextBirthdayDateKey(saved.month, saved.day, todayKey);
    if (!nextInfo || nextInfo.daysUntil > windowDays) continue;
    seenNameDates.add(nameKey);
    items.push({
      id: `birthday:saved:${saved.id}`,
      kind: 'birthday',
      title: saved.name,
      subtitle: formatBirthdayDayMonth(saved.month, saved.day),
      dateKey: nextInfo.dateKey,
      daysUntil: nextInfo.daysUntil,
      isToday: nextInfo.daysUntil === 0,
      phone: saved.phone || undefined,
      whatsAppText: buildBirthdayWishText(saved.name, language),
      savedBirthdayId: saved.id,
    });
  }

  return items;
}

export function filterAndSortReminders(
  items: ActionableReminder[],
  tab: ReminderFilterTab,
  dismissedIds: Set<string>,
): ActionableReminder[] {
  const priority: Record<ReminderItemKind, number> = {
    path_pending: 0,
    path_upcoming: 1,
    birthday: 2,
  };

  return items
    .filter((item) => {
      if (dismissedIds.has(item.id)) return false;
      if (tab === 'pending') return item.kind === 'path_pending';
      if (tab === 'path') return item.kind === 'path_upcoming';
      if (tab === 'birthday') return item.kind === 'birthday';
      return true;
    })
    .sort((a, b) => {
      if (tab === 'all') {
        if (a.kind === 'path_pending' && b.kind !== 'path_pending') return -1;
        if (b.kind === 'path_pending' && a.kind !== 'path_pending') return 1;
        if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
        if (priority[a.kind] !== priority[b.kind]) return priority[a.kind] - priority[b.kind];
        return a.title.localeCompare(b.title, 'mr');
      }
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return a.title.localeCompare(b.title, 'mr');
    });
}

export function sanitizeSavedBirthdays(raw: unknown): SavedBirthdayReminder[] {
  if (!Array.isArray(raw)) return [];
  const result: SavedBirthdayReminder[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (result.length >= MAX_SAVED_BIRTHDAYS) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
    const month = Number(obj.month);
    const day = Number(obj.day);
    if (!name || !isValidMonthDay(month, day)) continue;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : generateId();
    let id = rawId;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${rawId}_${suffix}`;
      suffix += 1;
    }
    seenIds.add(id);
    const phone =
      typeof obj.phone === 'string' && obj.phone.trim() ? obj.phone.trim().slice(0, 24) : undefined;
    const memberId =
      typeof obj.memberId === 'string' && obj.memberId.trim() ? obj.memberId.trim() : undefined;
    const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : '';
    result.push({
      id,
      name,
      month,
      day,
      ...(phone ? { phone } : {}),
      ...(memberId ? { memberId } : {}),
      updatedAt,
    });
  }
  return result;
}

export function loadSavedBirthdays(): SavedBirthdayReminder[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(BIRTHDAY_REMINDERS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeSavedBirthdays(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveSavedBirthdays(list: SavedBirthdayReminder[]): SavedBirthdayReminder[] {
  const clean = sanitizeSavedBirthdays(list);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BIRTHDAY_REMINDERS_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota / sandbox errors
  }
  return clean;
}

export function addSavedBirthday(input: {
  name: string;
  month: number;
  day: number;
  phone?: string;
}): SavedBirthdayReminder[] {
  const current = loadSavedBirthdays();
  const name = input.name.trim().slice(0, 80);
  if (!name || !isValidMonthDay(input.month, input.day)) return current;
  const entry: SavedBirthdayReminder = {
    id: generateId(),
    name,
    month: input.month,
    day: input.day,
    ...(input.phone?.trim() ? { phone: input.phone.trim().slice(0, 24) } : {}),
    updatedAt: new Date().toISOString(),
  };
  return saveSavedBirthdays([...current, entry]);
}

export function removeSavedBirthday(id: string): SavedBirthdayReminder[] {
  const current = loadSavedBirthdays();
  return saveSavedBirthdays(current.filter((item) => item.id !== id));
}

export function loadDismissedReminderIds(todayKey: string): Set<string> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return new Set();
    const raw = window.localStorage.getItem(DISMISSED_REMINDERS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Partial<DismissedRemindersPayload>;
    if (!parsed || parsed.dateKey !== todayKey || !Array.isArray(parsed.ids)) {
      return new Set();
    }
    return new Set(parsed.ids.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function dismissReminderToday(id: string, todayKey: string): Set<string> {
  const next = loadDismissedReminderIds(todayKey);
  next.add(id);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const payload: DismissedRemindersPayload = {
        dateKey: todayKey,
        ids: Array.from(next),
      };
      window.localStorage.setItem(DISMISSED_REMINDERS_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function restoreDismissedReminders(todayKey: string): Set<string> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const payload: DismissedRemindersPayload = { dateKey: todayKey, ids: [] };
      window.localStorage.setItem(DISMISSED_REMINDERS_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage errors
  }
  return new Set();
}
