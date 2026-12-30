// src/services/clearDataService.ts
/**
 * Service that safely clears all app‑owned data.
 *
 * - Removes every LocalStorage entry whose key starts with the versioned prefix
 *   `shri_sundarkand_v1_`.
 * - Deletes the IndexedDB database `ShriSundarkandArchiveDB`.
 *   Handles success, error and blocked events and resolves only on a true success.
 *
 * The function never touches any unrelated storage (other sites' LocalStorage,
 * other IndexedDB databases, or source code files).
 */
import { deleteOfflineDatabase } from '../utils/offlineDb';

export async function clearAllAppData(): Promise<{
  localStorageRemoved: string[];
  indexedDbDeleted: boolean;
  error?: string;
}> {
  // 1️⃣ LocalStorage cleanup – only keys with the exact prefix.
  const prefix = 'shri_sundarkand_v1_';
  const removedKeys: string[] = [];
  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        localStorage.removeItem(key);
        removedKeys.push(key);
      }
    }
  } catch (e) {
    return { localStorageRemoved: removedKeys, indexedDbDeleted: false, error: (e as Error).message };
  }

  // 2️⃣ IndexedDB deletion – wrap the request into a Promise that handles blocked events gracefully.
  if (typeof indexedDB === 'undefined') {
    return { localStorageRemoved: removedKeys, indexedDbDeleted: true };
  }

  const dbName = 'ShriSundarkandArchiveDB';
  const timeoutMs = 8000;
  let wasBlocked = false;
  let timerId: ReturnType<typeof setTimeout> | undefined;

  const deletePromise = new Promise<boolean>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => {
      if (timerId !== undefined) clearTimeout(timerId);
      resolve(true);
    };
    request.onerror = () => {
      if (timerId !== undefined) clearTimeout(timerId);
      reject(new Error(request.error?.message || 'IndexedDB deletion error'));
    };
    request.onblocked = () => {
      wasBlocked = true;
      console.warn('IndexedDB deletion blocked by open connection; waiting for connections to close...');
    };
  });

  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(
        new Error(
          wasBlocked
            ? 'IndexedDB deletion blocked by an open tab or active transaction. Please close other tabs and try again.'
            : 'IndexedDB deletion timed out'
        )
      );
    }, timeoutMs);
  });

  try {
    const dbDeleted = await Promise.race([deletePromise, timeoutPromise]);
    const offlineDb = await deleteOfflineDatabase();
    return {
      localStorageRemoved: removedKeys,
      indexedDbDeleted: dbDeleted && offlineDb.deleted,
      ...(offlineDb.error ? { error: offlineDb.error } : {}),
    };
  } catch (e) {
    return { localStorageRemoved: removedKeys, indexedDbDeleted: false, error: (e as Error).message };
  }
}
