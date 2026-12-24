export type DashboardRole = 'admin' | 'sub_admin' | 'member' | 'user';

export interface DashboardEventItem {
  id: string;
  name: string;
  titleEn?: string | null;
  date: string;
  endDate?: string | null;
  eventTime?: string | null;
  location?: string | null;
  description?: string | null;
  abstract?: string | null;
  imageUrl?: string | null;
  status: 'PLANNED' | 'ONGOING';
  category?: 'MANDAL_PROGRAM' | 'SUNDARKAND_PATH' | 'SPECIAL_RELIGIOUS' | 'IMPORTANT_DAY';
  visibility?: 'PUBLIC' | 'INTERNAL';
  recurrenceRule?: 'NONE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  notifyEnabled?: boolean;
  notifyVersion?: number;
}

export interface DashboardTotals {
  income: number;
  expense: number;
}

export interface DashboardOverview {
  mandalId: string;
  role: DashboardRole;
  mandalName: string;
  currencySymbol: string;
  month: DashboardTotals;
  lifetime: DashboardTotals;
  monthRegular: DashboardTotals;
  monthProgram: DashboardTotals;
  lifetimeRegular: DashboardTotals;
  lifetimeProgram: DashboardTotals;
  upcomingEvents: DashboardEventItem[];
}

const VALID_ROLES = new Set<DashboardRole>(['admin', 'sub_admin', 'member', 'user']);

export const DASHBOARD_ROLE_LABELS: Record<DashboardRole, string> = {
  admin: 'Admin',
  sub_admin: 'Co-Admin',
  member: 'सभासद',
  user: 'User',
};

export function getDashboardRoleLabel(role: DashboardRole): string {
  return DASHBOARD_ROLE_LABELS[role] ?? 'User';
}

export function canAccessManagementModules(role: DashboardRole | null | undefined): boolean {
  return role === 'admin' || role === 'sub_admin';
}

export function isSafeEventImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeTotals(value: unknown): DashboardTotals {
  const totals = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
  return { income: toSafeNumber(totals.income), expense: toSafeNumber(totals.expense) };
}

function toSafeNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function calculateDashboardBalance(totals: DashboardTotals): number {
  return toSafeNumber(totals.income) - toSafeNumber(totals.expense);
}

/**
 * Normalizes the aggregate-only payload returned by get_dashboard_overview().
 * Explicitly whitelists summary fields and upcoming event metadata so
 * individual transaction rows can never leak into the Dashboard view.
 */
export function normalizeDashboardOverview(raw: unknown): DashboardOverview | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const rawRole = typeof record.role === 'string' ? (record.role as DashboardRole) : 'user';
  const role: DashboardRole = VALID_ROLES.has(rawRole) ? rawRole : 'user';

  const monthObj =
    record.month && typeof record.month === 'object' && !Array.isArray(record.month)
      ? (record.month as Record<string, unknown>)
      : {};
  const lifetimeObj =
    record.lifetime && typeof record.lifetime === 'object' && !Array.isArray(record.lifetime)
      ? (record.lifetime as Record<string, unknown>)
      : {};

  const rawEvents = Array.isArray(record.upcomingEvents) ? record.upcomingEvents : [];
  const upcomingEvents: DashboardEventItem[] = rawEvents
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item): DashboardEventItem => {
      const status: DashboardEventItem['status'] = item.status === 'ONGOING' ? 'ONGOING' : 'PLANNED';
      const rawCat = item.category;
      const category: DashboardEventItem['category'] =
        rawCat === 'SUNDARKAND_PATH' ||
        rawCat === 'SPECIAL_RELIGIOUS' ||
        rawCat === 'IMPORTANT_DAY'
          ? rawCat
          : 'MANDAL_PROGRAM';
      const visibility: DashboardEventItem['visibility'] =
        item.visibility === 'INTERNAL' ? 'INTERNAL' : 'PUBLIC';
      const rawRec = item.recurrenceRule;
      const recurrenceRule: DashboardEventItem['recurrenceRule'] =
        rawRec === 'WEEKLY' || rawRec === 'MONTHLY' || rawRec === 'YEARLY' ? rawRec : 'NONE';
      return {
        id: typeof item.id === 'string' ? item.id : '',
        name: typeof item.name === 'string' ? item.name : '',
        titleEn: typeof item.titleEn === 'string' ? item.titleEn : null,
        date: typeof item.date === 'string' ? item.date : '',
        endDate: typeof item.endDate === 'string' ? item.endDate : null,
        eventTime: typeof item.eventTime === 'string' ? item.eventTime : null,
        location: typeof item.location === 'string' ? item.location : null,
        description: typeof item.description === 'string' ? item.description : null,
        abstract: typeof item.abstract === 'string' ? item.abstract : null,
        imageUrl: isSafeEventImageUrl(item.imageUrl) ? item.imageUrl.trim() : null,
        status,
        category,
        visibility,
        recurrenceRule,
        notifyEnabled: Boolean(item.notifyEnabled),
        notifyVersion: typeof item.notifyVersion === 'number' ? item.notifyVersion : 1,
      };
    })
    .filter((item) => Boolean(item.id && item.name && item.date));

  return {
    mandalId: typeof record.mandalId === 'string' ? record.mandalId : '',
    role,
    mandalName:
      typeof record.mandalName === 'string' && record.mandalName.trim()
        ? record.mandalName.trim()
        : 'श्री सुंदरकांड मंडळ',
    currencySymbol:
      typeof record.currencySymbol === 'string' && record.currencySymbol.trim()
        ? record.currencySymbol.trim()
        : '₹',
    month: {
      income: toSafeNumber(monthObj.income),
      expense: toSafeNumber(monthObj.expense),
    },
    lifetime: {
      income: toSafeNumber(lifetimeObj.income),
      expense: toSafeNumber(lifetimeObj.expense),
    },
    monthRegular: normalizeTotals(record.monthRegular),
    monthProgram: normalizeTotals(record.monthProgram),
    lifetimeRegular: normalizeTotals(record.lifetimeRegular),
    lifetimeProgram: normalizeTotals(record.lifetimeProgram),
    upcomingEvents,
  };
}

export function formatDashboardEventDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('mr-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
