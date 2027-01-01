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
import { BackgroundMusicPlayer } from '../music/BackgroundMusicPlayer';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  useAutoOfflineSync();
  const { role } = useMandalRole();
  const { activeTrack } = useMusicPlayer();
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
    <div className="flex min-h-screen bg-[#FAF7F2]">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <Header />
        <PullToRefresh
          onRefresh={handleLiveRefresh}
          className={`flex-1 px-3 py-3 sm:px-5 sm:py-5 lg:px-8 lg:py-6 overflow-x-hidden overflow-y-auto bg-[#FAF7F2] ${
            activeTrack ? 'pb-44 sm:pb-44 lg:pb-24' : 'pb-28 sm:pb-28 lg:pb-8'
          }`}
        >
          <React.Fragment key={refreshKey}>{children}</React.Fragment>
        </PullToRefresh>
      </div>
      <BackgroundMusicPlayer />
      <MobileBottomNavigation />
      <OfflineIndicator />
    </div>
  );
};
