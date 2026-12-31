import type { AppLanguage } from './i18n';
import type { AppRole } from './rolePermissions';

export type NotificationCategory = 'GENERAL' | 'PROGRAM' | 'URGENT' | 'PATH';

export interface MandalNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  pinned: boolean;
  createdByUserId?: string;
  createdByName?: string;
  createdByRole?: AppRole;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationInput {
  title: string;
  message: string;
  category: NotificationCategory;
  pinned?: boolean;
}

export const MANDAL_NOTIFICATIONS_CHANGED_EVENT = 'mandal:notifications-changed';
export const NOTIFICATION_SEEN_STORAGE_KEY = 'shri_sundarkand_v1_notif_seen_ids';

export const NOTIFICATION_CATEGORIES: ReadonlyArray<NotificationCategory> = [
  'GENERAL',
  'PROGRAM',
  'PATH',
  'URGENT',
];

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return value === 'GENERAL' || value === 'PROGRAM' || value === 'PATH' || value === 'URGENT';
}

/**
 * Only Admin and Co-Admin (sub_admin) may create, edit, pin, or delete notifications.
 * Members and Users are strictly read-only.
 */
export function canManageNotifications(role: AppRole | null | undefined): boolean {
  return role === 'admin' || role === 'sub_admin';
}

export function validateNotificationInput(input: NotificationInput): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const title = (input.title ?? '').trim();
  const message = (input.message ?? '').trim();

  if (title.length < 2) {
    errors.push('सूचनेचे शीर्षक किमान २ अक्षरांचे असावे.');
  } else if (title.length > 120) {
    errors.push('सूचनेचे शीर्षक १२० अक्षरांपेक्षा मोठे असू शकत नाही.');
  }

  if (message.length < 2) {
    errors.push('सूचनेचा संदेश आवश्यक आहे.');
  } else if (message.length > 2000) {
    errors.push('सूचनेचा संदेश २००० अक्षरांपेक्षा मोठा असू शकत नाही.');
  }

  if (!isNotificationCategory(input.category)) {
    errors.push('वैध सूचना प्रकार निवडा.');
  }

  return { valid: errors.length === 0, errors };
}

export type NotificationSortOrder = 'newest' | 'oldest';

export function sortNotifications(
  items: ReadonlyArray<MandalNotification>,
  sortOrder: NotificationSortOrder = 'newest'
): MandalNotification[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return sortOrder === 'oldest'
      ? a.createdAt.localeCompare(b.createdAt)
      : b.createdAt.localeCompare(a.createdAt);
  });
}

export function filterNotificationsByCategory(
  items: ReadonlyArray<MandalNotification>,
  category: NotificationCategory | 'ALL',
  query = '',
  sortOrder: NotificationSortOrder = 'newest'
): MandalNotification[] {
  const normQuery = query.trim().toLocaleLowerCase();
  return sortNotifications(items, sortOrder).filter((item) => {
    if (category !== 'ALL' && item.category !== category) return false;
    if (!normQuery) return true;
    return (
      item.title.toLocaleLowerCase().includes(normQuery) ||
      item.message.toLocaleLowerCase().includes(normQuery) ||
      (item.createdByName ?? '').toLocaleLowerCase().includes(normQuery)
    );
  });
}

export function getNotificationCategoryMeta(
  category: NotificationCategory,
  lang: AppLanguage = 'mr'
): { label: string; badgeClass: string } {
  switch (category) {
    case 'URGENT':
      return {
        label: lang === 'en' ? 'Urgent' : lang === 'hi' ? 'अत्यावश्यक' : 'तातडीची',
        badgeClass: 'border-rose-300 bg-rose-50 text-rose-800',
      };
    case 'PROGRAM':
      return {
        label: lang === 'en' ? 'Program' : lang === 'hi' ? 'कार्यक्रम' : 'कार्यक्रम',
        badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
      };
    case 'PATH':
      return {
        label: lang === 'en' ? 'Path Booking' : lang === 'hi' ? 'पाठ बुकिंग' : 'पाठ बुकिंग',
        badgeClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
      };
    default:
      return {
        label: lang === 'en' ? 'General' : lang === 'hi' ? 'सामान्य' : 'सामान्य',
        badgeClass: 'border-gold-light bg-cream text-maroon',
      };
  }
}

export function formatNotificationDate(iso: string, lang: AppLanguage = 'mr'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = lang === 'en' ? 'en-IN' : lang === 'hi' ? 'hi-IN' : 'mr-IN';
  try {
    return d.toLocaleString(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** Formats an ISO date or YYYY-MM-DD key strictly as DD/MM/YYYY for compact notice-board rows. */
export function formatShortNoticeDate(iso: string): string {
  const dateOnly = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function getSeenNotificationIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(NOTIFICATION_SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function markNotificationsSeen(ids: ReadonlyArray<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const merged = [...new Set([...getSeenNotificationIds(), ...ids])].slice(-300);
    localStorage.setItem(NOTIFICATION_SEEN_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors
  }
}

export function countUnreadNotifications(
  items: ReadonlyArray<Pick<MandalNotification, 'id'>>,
  seenIds: ReadonlyArray<string>
): number {
  const seen = new Set(seenIds);
  let unread = 0;
  for (const item of items) {
    if (!seen.has(item.id)) unread += 1;
  }
  return unread;
}

export function emitNotificationsChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(MANDAL_NOTIFICATIONS_CHANGED_EVENT));
    }
  } catch {
    // Ignore non-browser environments
  }
}

/**
 * Formats a Mandal notice for clean one-tap WhatsApp sharing.
 */
export function formatNotificationWhatsAppText(
  item: Pick<MandalNotification, 'title' | 'message' | 'category' | 'pinned' | 'createdAt'>,
  lang: AppLanguage = 'mr'
): string {
  const catMeta = getNotificationCategoryMeta(item.category, lang);
  const dateText = formatShortNoticeDate(item.createdAt);
  const header =
    lang === 'en'
      ? '*Shri Sundarkand Mandal*'
      : '*श्री सुंदरकांड मंडळ*';
  const pinnedTag = item.pinned
    ? lang === 'en'
      ? ' [Pinned]'
      : lang === 'hi'
        ? ' [पिन]'
        : ' [पिन]'
    : '';
  const dateLabel = lang === 'en' ? 'Date' : lang === 'hi' ? 'तिथि' : 'दिनांक';

  return [
    header,
    `${catMeta.label}${pinnedTag} · ${dateLabel}: ${dateText}`,
    '────────────────────',
    `*${item.title.trim()}*`,
    item.message.trim(),
    '────────────────────',
    lang === 'en' ? '— Shri Sundarkand Mandal, Urjanagar' : '— श्री सुंदरकांड मंडळ, ऊर्जानगर',
  ].join('\n');
}

/**
 * Builds a phone-free WhatsApp URL so any member or admin can share a notice
 * directly to a Mandal WhatsApp group or contact in one tap.
 */
export function buildNotificationWhatsAppShareUrl(
  item: Pick<MandalNotification, 'title' | 'message' | 'category' | 'pinned' | 'createdAt'>,
  lang: AppLanguage = 'mr'
): string {
  const text = formatNotificationWhatsAppText(item, lang);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

