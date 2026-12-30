// src/utils/offlineDb.ts
/**
 * Dedicated IndexedDB database for reliable offline snapshots and pending sync queue.
 * Avoids the ~5 MB localStorage quota limit while keeping all writes durable across
 * reloads and app restarts.
 */

import type { OfflineCacheEntry, OfflineCacheKey } from './offlineCache';

export const OFFLINE_DB_NAME = 'ShriSundarkandOfflineDB';
export const OFFLINE_DB_VERSION = 1;
export const OFFLINE_SNAPSHOT_STORE = 'snapshots';
export const OFFLINE_QUEUE_STORE = 'sync_queue';

export type OfflineQueueEntity =
  | 'path_booking'
  | 'transaction'
  | 'program'
  | 'member'
  | 'settings'
  | 'notification';

export type OfflineQueueStatus = 'PENDING' | 'SYNCING' | 'NEEDS_ATTENTION';

export type OfflineQueueRole = 'admin' | 'sub_admin' | 'member' | 'user';

export interface OfflineQueueItem {
  id: string;
  dedupeKey: string;
  entity: OfflineQueueEntity;
  operation: string;
  payload: Record<string, unknown>;
  targetId?: string;
  tempId?: string;
  mandalId: string;
  userId: string;
  role: OfflineQueueRole;
  label: string;
  status: OfflineQueueStatus;
  attempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

type IDBOpenResult = { ok: true; db: IDBDatabase } | { ok: false; error: unknown };

// Safe in-memory fallback for environments where IndexedDB is unavailable (e.g., Node tests or strict private mode)
const memorySnapshots = new Map<string, OfflineCacheEntry<unknown>>();
const memoryQueue = new Map<string, OfflineQueueItem>();

function hasIndexedDB(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openOfflineDb(): Promise<IDBOpenResult> {
  return new Promise((resolve) => {
    if (!hasIndexedDB()) {
      resolve({ ok: false, error: new Error('IndexedDB not supported') });
      return;
    }
    try {
      const request = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OFFLINE_SNAPSHOT_STORE)) {
          db.createObjectStore(OFFLINE_SNAPSHOT_STORE);
        }
        if (!db.objectStoreNames.contains(OFFLINE_QUEUE_STORE)) {
          const queueStore = db.createObjectStore(OFFLINE_QUEUE_STORE, { keyPath: 'id' });
          queueStore.createIndex('by_createdAt', 'createdAt', { unique: false });
          queueStore.createIndex('by_dedupeKey', 'dedupeKey', { unique: false });
          queueStore.createIndex('by_mandalId', 'mandalId', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore close error
          }
        };
        resolve({ ok: true, db });
      };
      request.onerror = () => {
        resolve({ ok: false, error: request.error });
      };
    } catch (error) {
      resolve({ ok: false, error });
    }
  });
}

function safeClose(db: IDBDatabase): void {
  try {
    db.close();
  } catch {
    // ignore
  }
}

function makeSnapshotKey(key: OfflineCacheKey, mandalId?: string): string {
  return mandalId ? `${mandalId}::${key}` : key;
}

export async function idbPutSnapshot<T>(
  key: OfflineCacheKey,
  entry: OfflineCacheEntry<T>
): Promise<boolean> {
  const storageKey = makeSnapshotKey(key, entry.mandalId);
  memorySnapshots.set(storageKey, entry as OfflineCacheEntry<unknown>);

  const opened = await openOfflineDb();
  if (opened.ok === false) return true;

  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const tx = db.transaction(OFFLINE_SNAPSHOT_STORE, 'readwrite');
      const store = tx.objectStore(OFFLINE_SNAPSHOT_STORE);
      store.put(entry, storageKey);
      // Also store latest unscoped pointer for quick lookup when offline before context finishes loading
      store.put(entry, key);
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch {
      safeClose(db);
      finish(false);
    }
  });
}

export async function idbGetSnapshot<T>(
  key: OfflineCacheKey,
  expect?: { userId?: string; mandalId?: string }
): Promise<OfflineCacheEntry<T> | null> {
  const scopedKey = makeSnapshotKey(key, expect?.mandalId);
  const validate = (entry: OfflineCacheEntry<unknown> | null | undefined): OfflineCacheEntry<T> | null => {
    if (!entry || typeof entry !== 'object' || typeof entry.savedAt !== 'string' || !('data' in entry)) {
      return null;
    }
    if (expect?.userId && entry.userId && entry.userId !== expect.userId) return null;
    if (expect?.mandalId && entry.mandalId && entry.mandalId !== expect.mandalId) return null;
    return entry as OfflineCacheEntry<T>;
  };

  const opened = await openOfflineDb();
  if (opened.ok === false) {
    return validate(memorySnapshots.get(scopedKey) ?? memorySnapshots.get(key));
  }

  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    let found: OfflineCacheEntry<unknown> | null = null;
    const finish = (val: OfflineCacheEntry<T> | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    try {
      const tx = db.transaction(OFFLINE_SNAPSHOT_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_SNAPSHOT_STORE);
      const req = store.get(scopedKey);
      req.onsuccess = () => {
        if (req.result) {
          found = req.result as OfflineCacheEntry<unknown>;
        } else if (scopedKey !== key) {
          const fallbackReq = store.get(key);
          fallbackReq.onsuccess = () => {
            found = (fallbackReq.result ?? null) as OfflineCacheEntry<unknown> | null;
          };
        }
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(validate(found));
      };
      tx.onerror = () => {
        safeClose(db);
        finish(validate(memorySnapshots.get(scopedKey) ?? memorySnapshots.get(key)));
      };
      tx.onabort = () => {
        safeClose(db);
        finish(validate(memorySnapshots.get(scopedKey) ?? memorySnapshots.get(key)));
      };
    } catch {
      safeClose(db);
      finish(validate(memorySnapshots.get(scopedKey) ?? memorySnapshots.get(key)));
    }
  });
}

export async function idbClearSnapshots(): Promise<boolean> {
  memorySnapshots.clear();
  const opened = await openOfflineDb();
  if (opened.ok === false) return true;
  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const tx = db.transaction(OFFLINE_SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(OFFLINE_SNAPSHOT_STORE).clear();
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch {
      safeClose(db);
      finish(false);
    }
  });
}

export async function idbGetAllQueueItems(): Promise<OfflineQueueItem[]> {
  const sortItems = (list: OfflineQueueItem[]) =>
    [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  const opened = await openOfflineDb();
  if (opened.ok === false) {
    return sortItems([...memoryQueue.values()]);
  }

  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    let items: OfflineQueueItem[] = [];
    const finish = (val: OfflineQueueItem[]) => {
      if (!settled) {
        settled = true;
        resolve(sortItems(val));
      }
    };
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE, 'readonly');
      const req = tx.objectStore(OFFLINE_QUEUE_STORE).getAll();
      req.onsuccess = () => {
        items = Array.isArray(req.result) ? (req.result as OfflineQueueItem[]) : [];
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(items);
      };
      tx.onerror = () => {
        safeClose(db);
        finish([...memoryQueue.values()]);
      };
      tx.onabort = () => {
        safeClose(db);
        finish([...memoryQueue.values()]);
      };
    } catch {
      safeClose(db);
      finish([...memoryQueue.values()]);
    }
  });
}

export async function idbPutQueueItem(item: OfflineQueueItem): Promise<boolean> {
  memoryQueue.set(item.id, item);
  const opened = await openOfflineDb();
  if (opened.ok === false) return true;
  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_QUEUE_STORE).put(item);
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch {
      safeClose(db);
      finish(false);
    }
  });
}

export async function idbDeleteQueueItem(id: string): Promise<boolean> {
  memoryQueue.delete(id);
  const opened = await openOfflineDb();
  if (opened.ok === false) return true;
  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_QUEUE_STORE).delete(id);
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch {
      safeClose(db);
      finish(false);
    }
  });
}

export async function idbClearQueue(): Promise<boolean> {
  memoryQueue.clear();
  const opened = await openOfflineDb();
  if (opened.ok === false) return true;
  const db = opened.db;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_QUEUE_STORE).clear();
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch {
      safeClose(db);
      finish(false);
    }
  });
}

export async function deleteOfflineDatabase(): Promise<{ deleted: boolean; error?: string }> {
  memorySnapshots.clear();
  memoryQueue.clear();
  if (!hasIndexedDB()) return { deleted: true };

  return new Promise((resolve) => {
    let settled = false;
    let wasBlocked = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({
          deleted: false,
          error: wasBlocked
            ? 'Offline database deletion blocked by another open tab.'
            : 'Offline database deletion timed out.',
        });
      }
    }, 8000);

    try {
      const req = indexedDB.deleteDatabase(OFFLINE_DB_NAME);
      req.onsuccess = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve({ deleted: true });
        }
      };
      req.onerror = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve({ deleted: false, error: req.error?.message || 'IndexedDB deletion failed' });
        }
      };
      req.onblocked = () => {
        wasBlocked = true;
      };
    } catch (err) {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve({ deleted: false, error: err instanceof Error ? err.message : 'IndexedDB deletion failed' });
      }
    }
  });
}

export function resetOfflineDbMemoryForTests(): void {
  memorySnapshots.clear();
  memoryQueue.clear();
}
