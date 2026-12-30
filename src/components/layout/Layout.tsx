import React, { useCallback, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { OfflineIndicator } from '../common/OfflineIndicator';
import { PullToRefresh } from '../common/PullToRefresh';
import { useAutoOfflineSync } from '../../hooks/useOnlineStatus';
import { useMandalRole } from '../../hooks/useMandalRole';
import { MobileBottomNavigation } from './MobileBottomNavigation';
import {
  emitOfflineQueueChanged,
  flushOfflineQueue,
  syncOfflineSnapshot,
} from '../../services/offlineSyncService';
import { isBrowserOffline } from '../../utils/offlineCache';
import { emitMandalEventsChanged } from '../../utils/eventCalendarSync';
import { emitNotificationsChanged } from '../../utils/notifications';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  useAutoOfflineSync();
  const { role } = useMandalRole();
  const [refreshKey, setRefreshKey] = useState(0);

  const handleLiveRefresh = useCallback(async () => {
    if (isBrowserOffline()) {
      emitMandalEventsChanged();
      emitNotificationsChanged();
      emitOfflineQueueChanged();
      setRefreshKey((k) => k + 1);
      return { online: false };
    }

    let syncedCount = 0;
    try {
      const flushResult = await flushOfflineQueue({
        role,
        includeAttention: false,
        refreshSnapshotAfter: false,
      });
      syncedCount = flushResult.syncedCount;
      await syncOfflineSnapshot({ role, force: true });
    } catch {
      // Allow live page reload to proceed even if one snapshot task fails
    }

    emitMandalEventsChanged();
    emitNotificationsChanged();
    emitOfflineQueueChanged();
    setRefreshKey((k) => k + 1);
    return { online: true, syncedCount };
  }, [role]);

  return (
    <div className="flex min-h-screen bg-cream">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <Header />
        <PullToRefresh
          onRefresh={handleLiveRefresh}
          className="flex-1 p-3 pb-24 sm:p-5 sm:pb-24 lg:p-7 lg:pb-7 overflow-x-hidden overflow-y-auto bg-[#FAF6EC]"
        >
          <React.Fragment key={refreshKey}>{children}</React.Fragment>
        </PullToRefresh>
      </div>
      <MobileBottomNavigation />
      <OfflineIndicator />
    </div>
  );
};
