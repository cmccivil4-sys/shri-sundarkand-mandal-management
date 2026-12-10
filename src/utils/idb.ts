// src/utils/idb.ts
/**
 * IndexedDB wrapper for storing ZIP Blob archives per month.
 * Object store: "regularArchives" keyed by month string ("YYYY-MM").
 * Provides async get, put, delete operations with graceful error handling
 * and safe connection lifecycle management.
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
      const db = request.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {}
      };
      resolve({ ok: true, value: db });
    };
    request.onerror = () => {
      resolve({ ok: false, error: request.error });
    };
  });
}

function safeClose(db: IDBDatabase): void {
  try {
    db.close();
  } catch {}
}

/** Retrieve a stored ZIP Blob for a given month key. */
export async function getArchive(monthKey: string): Promise<Blob | null> {
  const dbRes = await openDatabase();
  if (dbRes.ok === false) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return null;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    let settled = false;
    let result: Blob | null = null;
    const finish = (val: Blob | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(monthKey);
      getReq.onsuccess = () => {
        result = getReq.result ?? null;
      };
      getReq.onerror = () => {
        console.warn('IndexedDB get failed for', monthKey, getReq.error);
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(result);
      };
      tx.onerror = () => {
        console.warn('IndexedDB get transaction failed for', monthKey, tx.error);
        safeClose(db);
        finish(null);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(null);
      };
    } catch (e) {
      console.warn('IndexedDB get threw for', monthKey, e);
      safeClose(db);
      finish(null);
    }
  });
}

/** Store a ZIP Blob for a month key. Overwrites any existing entry. */
export async function putArchive(monthKey: string, blob: Blob): Promise<boolean> {
  const dbRes = await openDatabase();
  if (dbRes.ok === false) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return false;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: boolean) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(blob, monthKey);
      putReq.onerror = () => {
        console.warn('IndexedDB put failed for', monthKey, putReq.error);
        if (
          putReq.error &&
          (putReq.error.name === 'QuotaExceededError' ||
            putReq.error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
        ) {
          console.error('IndexedDB quota exceeded while storing archive for', monthKey);
        }
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        console.warn('IndexedDB put transaction failed for', monthKey, tx.error);
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch (e) {
      console.warn('IndexedDB put threw for', monthKey, e);
      safeClose(db);
      finish(false);
    }
  });
}

/** Retrieve all stored archives (read-only). */
export async function getAllArchives(): Promise<{ monthKey: string; blob: Blob }[]> {
  const dbRes = await openDatabase();
  if (dbRes.ok === false) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return [];
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    let settled = false;
    const results: { monthKey: string; blob: Blob }[] = [];
    const finish = (val: { monthKey: string; blob: Blob }[]) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);

      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          results.push({
            monthKey: String(cursor.key),
            blob: cursor.value as Blob,
          });
          cursor.continue();
        }
      };
      cursorReq.onerror = () => {
        console.warn('IndexedDB cursor read failed:', cursorReq.error);
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(results);
      };
      tx.onerror = () => {
        console.warn('IndexedDB cursor transaction failed:', tx.error);
        safeClose(db);
        finish([]);
      };
      tx.onabort = () => {
        safeClose(db);
        finish([]);
      };
    } catch (e) {
      console.warn('IndexedDB getAllArchives threw:', e);
      safeClose(db);
      finish([]);
    }
  });
}

/** Delete a stored archive for a month key. */
export async function deleteArchive(monthKey: string): Promise<boolean> {
  const dbRes = await openDatabase();
  if (dbRes.ok === false) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return false;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: boolean) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const delReq = store.delete(monthKey);
      delReq.onerror = () => {
        console.warn('IndexedDB delete failed for', monthKey, delReq.error);
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        console.warn('IndexedDB delete transaction failed for', monthKey, tx.error);
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch (e) {
      console.warn('IndexedDB delete threw for', monthKey, e);
      safeClose(db);
      finish(false);
    }
  });
}

/** Clear all archives – useful for testing/maintenance. */
export async function clearAllArchives(): Promise<boolean> {
  const dbRes = await openDatabase();
  if (dbRes.ok === false) {
    console.warn('IndexedDB open failed:', dbRes.error);
    return false;
  }
  const db = dbRes.value;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: boolean) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const clearReq = store.clear();
      clearReq.onerror = () => {
        console.warn('IndexedDB clear failed:', clearReq.error);
      };
      tx.oncomplete = () => {
        safeClose(db);
        finish(true);
      };
      tx.onerror = () => {
        console.warn('IndexedDB clear transaction failed:', tx.error);
        safeClose(db);
        finish(false);
      };
      tx.onabort = () => {
        safeClose(db);
        finish(false);
      };
    } catch (e) {
      console.warn('IndexedDB clear threw:', e);
      safeClose(db);
      finish(false);
    }
  });
}
