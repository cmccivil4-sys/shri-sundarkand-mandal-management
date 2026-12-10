// src/utils/idb.ts
/**
 * IndexedDB wrapper for storing ZIP Blob archives per month.
 * Object store: "regularArchives" keyed by month string ("YYYY-MM").
 * Provides async get, put, delete operations with graceful error handling.
 */

const DB_NAME = 'ShriSundarkandArchiveDB';
const STORE_NAME = 'regularArchives';
const DB_VERSION = 1;

type IDBResult<T> = { ok: true; value: T } | { ok: false; error: any };

function openDatabase(): Promise<IDBResult<IDBDatabase>> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve({ ok: false, error: new Error('IndexedDB not supported') });
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      resolve({ ok: true, value: request.result });
    };
    request.onerror = () => {
      resolve({ ok: false, error: request.error });
    };
  });
}

/** Retrieve a stored ZIP Blob for a given month key. */
export async function getArchive(monthKey: string): Promise<Blob | null> {
  const dbRes = await openDatabase();
  if (!dbRes.ok) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return null;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(monthKey);
    getReq.onsuccess = () => {
      resolve(getReq.result ?? null);
    };
    getReq.onerror = () => {
      console.warn('IndexedDB get failed for', monthKey, getReq.error);
      resolve(null);
    };
  });
}

/** Store a ZIP Blob for a month key. Overwrites any existing entry. */
export async function putArchive(monthKey: string, blob: Blob): Promise<boolean> {
  const dbRes = await openDatabase();
  if (!dbRes.ok) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return false;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const putReq = store.put(blob, monthKey);
    putReq.onsuccess = () => resolve(true);
    putReq.onerror = () => {
      console.warn('IndexedDB put failed for', monthKey, putReq.error);
      // QuotaExceededError handling – browsers expose it via error.name
      if (putReq.error && (putReq.error.name === 'QuotaExceededError' || putReq.error.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        console.error('IndexedDB quota exceeded while storing archive for', monthKey);
      }
      resolve(false);
    };
  });
}

/** Retrieve all stored archives (read-only). */
export async function getAllArchives(): Promise<{ monthKey: string; blob: Blob }[]> {
  const dbRes = await openDatabase();
  if (!dbRes.ok) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return [];
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const results: { monthKey: string; blob: Blob }[] = [];

    // Use openCursor to safely iterate keys and blobs in readonly mode
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        results.push({
          monthKey: String(cursor.key),
          blob: cursor.value as Blob,
        });
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    cursorReq.onerror = () => {
      console.warn('IndexedDB cursor read failed:', cursorReq.error);
      resolve([]);
    };
  });
}

/** Delete a stored archive for a month key. */
export async function deleteArchive(monthKey: string): Promise<boolean> {
  const dbRes = await openDatabase();
  if (!dbRes.ok) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return false;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const delReq = store.delete(monthKey);
    delReq.onsuccess = () => resolve(true);
    delReq.onerror = () => {
      console.warn('IndexedDB delete failed for', monthKey, delReq.error);
      resolve(false);
    };
  });
}

/** Clear all archives – useful for testing/maintenance. */
export async function clearAllArchives(): Promise<boolean> {
  const dbRes = await openDatabase();
  if (!dbRes.ok) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return false;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const clearReq = store.clear();
    clearReq.onsuccess = () => resolve(true);
    clearReq.onerror = () => {
      console.warn('IndexedDB clear failed:', clearReq.error);
      resolve(false);
    };
  });
}
