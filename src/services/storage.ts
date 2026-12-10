// src/services/storage.ts
/**
 * Simple wrapper around localStorage with versioned keys and safe JSON parsing.
 * All keys are prefixed with the application version to avoid collisions.
 */

export const STORAGE_VERSION = 'shri_sundarkand_v1';

function makeKey(key: string): string {
  return `${STORAGE_VERSION}_${key}`;
}

// In‑memory fallback for environments where localStorage is unavailable (e.g., SSR, tests)
const memoryStore: Record<string, string> = {};

export function getItem<T>(key: string): T | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(makeKey(key));
      if (!raw) return null;
      return JSON.parse(raw) as T;
    }
  } catch (e) {
    console.warn(`localStorage getItem failed for ${key}:`, e);
  }
  // fallback to memory store
  const mem = memoryStore[makeKey(key)];
  if (!mem) return null;
  try {
    return JSON.parse(mem) as T;
  } catch {
    console.warn(`Memory store parse failed for ${key}`);
    return null;
  }
}

export function setItem<T>(key: string, value: T): void {
  const json = JSON.stringify(value);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(makeKey(key), json);
      return;
    }
  } catch (e) {
    console.warn(`localStorage setItem failed for ${key}:`, e);
  }
  // fallback to memory store
  memoryStore[makeKey(key)] = json;
}

export function removeItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(makeKey(key));
      return;
    }
  } catch (e) {
    console.warn(`localStorage removeItem failed for ${key}:`, e);
  }
  delete memoryStore[makeKey(key)];
}

export function clearVersionedData(): void {
  // Remove only keys that start with the versioned prefix.
  const prefix = `${STORAGE_VERSION}_`;
  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      return;
    }
  } catch (e) {
    console.warn('localStorage clearVersionedData failed:', e);
  }
  // fallback clear memory store keys
  for (const k of Object.keys(memoryStore)) {
    if (k.startsWith(prefix)) delete memoryStore[k];
  }
}
