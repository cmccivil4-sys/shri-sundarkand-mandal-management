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
export async function clearAllAppData(): Promise<{
  localStorageRemoved: string[];
  indexedDbDeleted: boolean;
  error?: string;
}> {
  // 1️⃣ LocalStorage cleanup – only keys with the exact prefix.
  const prefix = 'shri_sundarkand_v1_';
  const removedKeys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        localStorage.removeItem(key);
        removedKeys.push(key);
      }
    }
  } catch (e) {
    return { localStorageRemoved: removedKeys, indexedDbDeleted: false, error: (e as Error).message };
  }

  // 2️⃣ IndexedDB deletion – wrap the request into a Promise that respects blocked and adds a timeout.
  const dbName = 'ShriSundarkandArchiveDB';
  const timeoutMs = 8000; // reasonable timeout for blocked deletion
  const deletePromise = new Promise<boolean>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(new Error('IndexedDB deletion error'));
    request.onblocked = () => reject(new Error('IndexedDB deletion blocked'));
  });

  // Race the delete request against a timeout to avoid hanging forever.
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('IndexedDB deletion timed out – possible blocked transaction')), timeoutMs);
  });

  try {
    const dbDeleted = await Promise.race([deletePromise, timeoutPromise]);
    return { localStorageRemoved: removedKeys, indexedDbDeleted: dbDeleted };
  } catch (e) {
    return { localStorageRemoved: removedKeys, indexedDbDeleted: false, error: (e as Error).message };
  }
}
