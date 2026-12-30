import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_AUTO_SYNC_INTERVAL_MS,
  OFFLINE_CACHE_EVENT,
  getOfflineAutoSaveEnabled,
  getOfflineCacheSummary,
  setOfflineAutoSaveEnabled,
  type OfflineCacheSummary,
} from '../utils/offlineCache';
import {
  OFFLINE_QUEUE_EVENT,
  computeQueueSummary,
  type OfflineQueueSummary,
} from '../utils/offlineQueue';
import type { OfflineQueueItem } from '../utils/offlineDb';
import { useMandalRole } from './useMandalRole';
import {
  flushOfflineQueue,
  getAllOfflineQueueItems,
  syncOfflineSnapshot,
} from '../services/offlineSyncService';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function useOfflineCacheSummary(): OfflineCacheSummary {
  const [summary, setSummary] = useState<OfflineCacheSummary>(() => getOfflineCacheSummary());

  useEffect(() => {
    const refresh = () => setSummary(getOfflineCacheSummary());
    window.addEventListener(OFFLINE_CACHE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(OFFLINE_CACHE_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return summary;
}

export function useOfflineQueue(): {
  items: OfflineQueueItem[];
  summary: OfflineQueueSummary;
  refresh: () => Promise<void>;
} {
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [summary, setSummary] = useState<OfflineQueueSummary>(() => computeQueueSummary([]));

  const refresh = useCallback(async () => {
    const next = await getAllOfflineQueueItems().catch(() => []);
    setItems(next);
    setSummary(computeQueueSummary(next));
  }, []);

  useEffect(() => {
    void refresh();
    const handler = () => void refresh();
    window.addEventListener(OFFLINE_QUEUE_EVENT, handler);
    window.addEventListener('focus', handler);
    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handler);
      window.removeEventListener('focus', handler);
    };
  }, [refresh]);

  return { items, summary, refresh };
}

export function useOfflineAutoSavePreference(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => getOfflineAutoSaveEnabled());

  useEffect(() => {
    const refresh = () => setEnabled(getOfflineAutoSaveEnabled());
    window.addEventListener(OFFLINE_CACHE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(OFFLINE_CACHE_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const update = (next: boolean) => {
    setOfflineAutoSaveEnabled(next);
    setEnabled(next);
  };

  return [enabled, update];
}

/**
 * Automatically synchronizes when online:
 * - flushes pending offline writes FIRST (even if snapshot auto-save toggle is off,
 *   so pending user transactions/bookings are NEVER stranded!)
 * - refreshes offline snapshots when auto-save is enabled
 * - triggers on launch, on network reconnection, on tab visibility, and periodically
 */
export function useAutoOfflineSync(): void {
  const isOnline = useOnlineStatus();
  const { role, loading } = useMandalRole();
  const [autoSaveEnabled] = useOfflineAutoSavePreference();

  useEffect(() => {
    if (!isOnline || loading || !role) return;

    const flushPending = () => {
      void flushOfflineQueue({ role, refreshSnapshotAfter: autoSaveEnabled }).catch(() => undefined);
    };

    const triggerAll = (minGapMs?: number) => {
      void flushOfflineQueue({ role, refreshSnapshotAfter: false })
        .catch(() => undefined)
        .finally(() => {
          if (autoSaveEnabled) {
            void syncOfflineSnapshot({ role, minGapMs }).catch(() => undefined);
          }
        });
    };

    const initialTimer = window.setTimeout(() => triggerAll(), 1500);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        flushPending();
        if (autoSaveEnabled) {
          void syncOfflineSnapshot({ role, minGapMs: DEFAULT_AUTO_SYNC_INTERVAL_MS }).catch(() => undefined);
        }
      }
    }, DEFAULT_AUTO_SYNC_INTERVAL_MS);

    const handleOnline = () => {
      window.setTimeout(() => triggerAll(0), 800);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        flushPending();
        if (autoSaveEnabled) {
          void syncOfflineSnapshot({ role, minGapMs: DEFAULT_AUTO_SYNC_INTERVAL_MS }).catch(() => undefined);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoSaveEnabled, isOnline, loading, role]);
}
