import React, { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'mandal_lazy_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|loading chunk \S+ failed|chunkloaderror/i.test(
    message
  );
}

function trySingleReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    const lastReload = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastReload) && lastReload > 0 && now - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retryDynamicImport<T>(
  importer: () => Promise<T>,
  retries = 2,
  delayMs = 350,
  onExhaustedChunkError: (error: unknown) => boolean = () => false
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await importer();
    } catch (error) {
      lastError = error;
      if (!isDynamicImportError(error) || attempt === retries) {
        break;
      }
      await wait(delayMs * (attempt + 1));
    }
  }

  if (isDynamicImportError(lastError) && onExhaustedChunkError(lastError)) {
    // Keep the promise pending while the page reloads so React doesn't flash an error screen.
    return new Promise<T>(() => undefined);
  }

  throw lastError;
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(() => retryDynamicImport(importer, 2, 350, () => trySingleReload()));
}

export function clearLazyReloadGuard(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}
