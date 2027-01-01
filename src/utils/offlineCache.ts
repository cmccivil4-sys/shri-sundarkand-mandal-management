import type { AppLanguage } from './i18n';
import { idbClearSnapshots, idbGetSnapshot, idbPutSnapshot } from './offlineDb';

export const OFFLINE_CACHE_PREFIX = 'shri_sundarkand_v1_offline_';
export const OFFLINE_AUTO_SAVE_PREF_KEY = 'shri_sundarkand_v1_pref_offline_auto_save';
export const OFFLINE_CACHE_EVENT = 'mandal:offline-cache-updated';
export const DEFAULT_AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
export const MIN_AUTO_SYNC_GAP_MS = 5 * 60 * 1000;

export type OfflineCacheKey =
  | 'mandal_context'
  | 'transactions'
  | 'programs'
  | 'members'
  | 'settings'
  | 'path_bookings'
  | 'notifications';

export interface OfflineCacheEntry<T> {
  data: T;
  savedAt: string;
  userId?: string;
  mandalId?: string;
  role?: CachedMandalContext['role'];
}

export interface OfflineCacheDatasetSummary {
  key: OfflineCacheKey;
  available: boolean;
  count: number | null;
  savedAt: string | null;
}

export interface OfflineCacheSummary {
  datasets: Record<OfflineCacheKey, OfflineCacheDatasetSummary>;
  lastSyncedAt: string | null;
  totalBytes: number;
  hasAnyData: boolean;
}

export interface CachedMandalContext {
  mandalId: string;
  role: 'admin' | 'sub_admin' | 'member' | 'user';
  userId: string;
}

const ALL_KEYS: ReadonlyArray<OfflineCacheKey> = [
  'mandal_context',
  'transactions',
  'programs',
  'members',
  'settings',
  'path_bookings',
  'notifications',
];

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function notifyCacheUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(OFFLINE_CACHE_EVENT));
    }
  } catch {
    // Ignore non-browser environments
  }
}

export function isBrowserOffline(): boolean {
  try {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  } catch {
    return false;
  }
}

/**
 * Returns true when an error is likely caused by losing internet connectivity,
 * DNS/socket failure, or an aborted/timed-out network request.
 * Never returns true for SQL/RLS/auth rejection errors.
 */
export function isLikelyNetworkError(error: unknown): boolean {
  if (isBrowserOffline()) return true;
  if (!error) return false;
  const msg =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : String((error as { message?: unknown }).message ?? '');
  const code = String((error as { code?: unknown }).code ?? '');
  if (/^(PGRST|22|23|42|28|P0001)/i.test(code)) return false;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet_disconnected|err_name_not_resolved|econnrefused|enotfound|etimedout|aborted|offline|unable to resolve host/i.test(
    msg
  );
}

export function writeOfflineCache<T>(
  key: OfflineCacheKey,
  data: T,
  meta?: { userId?: string; mandalId?: string; savedAt?: string }
): boolean {
  const activeContext = key === 'mandal_context' ? null : readOfflineCache<CachedMandalContext>('mandal_context');
  const userId = meta?.userId ?? activeContext?.data.userId;
  const mandalId = meta?.mandalId ?? activeContext?.data.mandalId;
  const role = key === 'mandal_context' ? (data as CachedMandalContext).role : activeContext?.data.role;
  if (!userId || !mandalId || !role) return false;
  const entry: OfflineCacheEntry<T> = { data, savedAt: meta?.savedAt ?? new Date().toISOString(), userId, mandalId, role };
  // Always persist durably to IndexedDB (handles large datasets beyond localStorage's ~5 MB limit)
  void idbPutSnapshot(key, entry).catch(() => undefined);

  const storage = getStorage();
  if (!storage) {
    notifyCacheUpdated();
    return true;
  }
  try {
    storage.setItem(OFFLINE_CACHE_PREFIX + key, JSON.stringify(entry));
    notifyCacheUpdated();
    return true;
  } catch {
    // localStorage quota exceeded — IndexedDB mirror still holds the durable snapshot
    notifyCacheUpdated();
    return false;
  }
}

export async function readOfflineSnapshotAsync<T>(
  key: OfflineCacheKey,
  expect?: { userId?: string; mandalId?: string }
): Promise<OfflineCacheEntry<T> | null> {
  const scope = resolveCacheScope(key, expect);
  if (!scope) return null;
  const idbEntry = await idbGetSnapshot<T>(key, scope).catch(() => null);
  if (idbEntry) return idbEntry;
  return readOfflineCache<T>(key, expect);
}

function resolveCacheScope(key: OfflineCacheKey, expect?: { userId?: string; mandalId?: string }): { userId: string; mandalId: string; role: CachedMandalContext['role'] } | null {
  if (key === 'mandal_context') return null;
  const context = readOfflineCache<CachedMandalContext>('mandal_context');
  const userId = expect?.userId ?? context?.data.userId;
  const mandalId = expect?.mandalId ?? context?.data.mandalId;
  if (!userId || !mandalId || !context) return null;
  if (context.data.userId !== userId || context.data.mandalId !== mandalId) return null;
  return { userId, mandalId, role: context.data.role };
}

export function readOfflineCache<T>(
  key: OfflineCacheKey,
  expect?: { userId?: string; mandalId?: string }
): OfflineCacheEntry<T> | null {
  const scope = key === 'mandal_context' ? null : resolveCacheScope(key, expect);
  if (key !== 'mandal_context' && !scope) return null;
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(OFFLINE_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineCacheEntry<T>>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.savedAt !== 'string' || !('data' in parsed)) {
      return null;
    }
    if (key !== 'mandal_context' && (parsed.userId !== scope?.userId || parsed.mandalId !== scope?.mandalId || parsed.role !== scope?.role)) return null;
    if (key === 'mandal_context' && (!parsed.userId || !parsed.mandalId || !parsed.role || (expect?.userId && parsed.userId !== expect.userId))) return null;
    return parsed as OfflineCacheEntry<T>;
  } catch {
    return null;
  }
}

export function removeOfflineCacheKey(key: OfflineCacheKey): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(OFFLINE_CACHE_PREFIX + key);
    notifyCacheUpdated();
  } catch {
    // Ignore storage removal failures
  }
}

export function clearOfflineCache(): string[] {
  void idbClearSnapshots().catch(() => undefined);
  const storage = getStorage();
  if (!storage) return [];
  const removed: string[] = [];
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(OFFLINE_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      storage.removeItem(k);
      removed.push(k);
    }
    notifyCacheUpdated();
  } catch {
    // Ignore storage cleanup errors
  }
  return removed;
}

function countDatasetItems(key: OfflineCacheKey, data: unknown): number | null {
  if (Array.isArray(data)) return data.length;
  if (key === 'path_bookings' && data && typeof data === 'object' && Array.isArray((data as { items?: unknown[] }).items)) {
    return (data as { items: unknown[] }).items.length;
  }
  if (data && typeof data === 'object') return 1;
  return null;
}

export function getOfflineCacheSummary(): OfflineCacheSummary {
  const storage = getStorage();
  const datasets = {} as Record<OfflineCacheKey, OfflineCacheDatasetSummary>;
  let lastSyncedAt: string | null = null;
  let totalBytes = 0;
  let hasAnyData = false;

  for (const key of ALL_KEYS) {
    let raw: string | null = null;
    try {
      raw = storage ? storage.getItem(OFFLINE_CACHE_PREFIX + key) : null;
    } catch {
      raw = null;
    }
    if (raw) {
      totalBytes += raw.length * 2; // Approximate UTF-16 byte footprint
    }
    const entry = readOfflineCache<unknown>(key);
    if (!entry) {
      datasets[key] = { key, available: false, count: null, savedAt: null };
      continue;
    }
    hasAnyData = true;
    if (!lastSyncedAt || entry.savedAt > lastSyncedAt) {
      lastSyncedAt = entry.savedAt;
    }
    datasets[key] = {
      key,
      available: true,
      count: countDatasetItems(key, entry.data),
      savedAt: entry.savedAt,
    };
  }

  return { datasets, lastSyncedAt, totalBytes, hasAnyData };
}

export function formatOfflineBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatOfflineTimestamp(iso: string | null, lang: AppLanguage): string {
  if (!iso) {
    return lang === 'en' ? 'Not synced yet' : lang === 'hi' ? 'अभी सिंक नहीं हुआ' : 'अद्याप जतन नाही';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const locale = lang === 'en' ? 'en-IN' : lang === 'hi' ? 'hi-IN' : 'mr-IN';
  try {
    return date.toLocaleString(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function offlineWriteBlockedMessage(lang: AppLanguage = 'mr'): string {
  if (lang === 'en') {
    return 'You are offline. Saved data can be viewed, but internet is required to add, edit, or approve records.';
  }
  if (lang === 'hi') {
    return 'आप ऑफ़लाइन हैं। सहेजी गई जानकारी देख सकते हैं, परंतु नई प्रविष्टि, संपादन या स्वीकृति के लिए इंटरनेट आवश्यक है।';
  }
  return 'तुम्ही सध्या ऑफलाइन आहात. जतन केलेली माहिती पाहता येईल, परंतु नवीन नोंद, संपादन किंवा मंजुरीसाठी इंटरनेट आवश्यक आहे.';
}

/**
 * Automatic offline saving preference (defaults to ON so offline data stays fresh automatically).
 * Stored separately from OFFLINE_CACHE_PREFIX so clearing cached snapshots keeps the user's choice,
 * while Factory Reset (shri_sundarkand_v1_*) still resets it cleanly.
 */
export function getOfflineAutoSaveEnabled(): boolean {
  const storage = getStorage();
  if (!storage) return true;
  try {
    const raw = storage.getItem(OFFLINE_AUTO_SAVE_PREF_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setOfflineAutoSaveEnabled(enabled: boolean): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(OFFLINE_AUTO_SAVE_PREF_KEY, enabled ? '1' : '0');
    notifyCacheUpdated();
  } catch {
    // Ignore storage write errors in restricted browsing modes
  }
}

export function shouldRunAutoOfflineSync(params: {
  enabled: boolean;
  isOnline: boolean;
  lastAttemptAt: number | null;
  now: number;
  force?: boolean;
  minGapMs?: number;
}): boolean {
  if (!params.isOnline) return false;
  if (params.force) return true;
  if (!params.enabled) return false;
  const minGap = params.minGapMs ?? MIN_AUTO_SYNC_GAP_MS;
  if (params.lastAttemptAt !== null && params.now - params.lastAttemptAt < minGap) {
    return false;
  }
  return true;
}
