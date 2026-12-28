import { useEffect, useState } from 'react';
import {
  DEFAULT_AUTO_SYNC_INTERVAL_MS,
  OFFLINE_CACHE_EVENT,
  getOfflineAutoSaveEnabled,
  getOfflineCacheSummary,
  setOfflineAutoSaveEnabled,
  type OfflineCacheSummary,
} from '../utils/offlineCache';
import { useMandalRole } from './useMandalRole';
import { syncOfflineSnapshot } from '../services/offlineSyncService';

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
 * Automatically refreshes offline snapshots in the background when enabled:
 * - shortly after app launch (non-blocking)
 * - on network reconnection
 * - periodically while the tab is visible and online
 */
export function useAutoOfflineSync(): void {
  const isOnline = useOnlineStatus();
  const { role, loading } = useMandalRole();
  const [autoSaveEnabled] = useOfflineAutoSavePreference();

  useEffect(() => {
    if (!autoSaveEnabled || !isOnline || loading || !role) return;

    const trigger = (minGapMs?: number) => {
      void syncOfflineSnapshot({ role, minGapMs }).catch(() => undefined);
    };

    const initialTimer = window.setTimeout(() => trigger(), 2000);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        trigger(DEFAULT_AUTO_SYNC_INTERVAL_MS);
      }
    }, DEFAULT_AUTO_SYNC_INTERVAL_MS);

    const handleOnline = () => {
      window.setTimeout(() => trigger(), 1500);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        trigger(DEFAULT_AUTO_SYNC_INTERVAL_MS);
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
