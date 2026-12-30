import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useOfflineQueue, useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useMandalRole } from '../../hooks/useMandalRole';
import { useLanguage } from '../../contexts/LanguageContext';
import { flushOfflineQueue } from '../../services/offlineSyncService';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { summary } = useOfflineQueue();
  const { role } = useMandalRole();
  const { language } = useLanguage();
  const [syncing, setSyncing] = useState(false);

  const hasQueueWork = summary.total > 0;
  if (isOnline && !hasQueueWork) return null;

  const isBusy = syncing || summary.syncingCount > 0;

  const handleQuickSync = async () => {
    if (!isOnline || isBusy) return;
    setSyncing(true);
    try {
      await flushOfflineQueue({ role, includeAttention: false, refreshSnapshotAfter: true });
    } finally {
      setSyncing(false);
    }
  };

  const pendingLabel =
    language === 'en'
      ? `Pending Sync: ${summary.pendingCount}`
      : language === 'hi'
        ? `लंबित Sync: ${summary.pendingCount}`
        : `प्रलंबित Sync: ${summary.pendingCount}`;

  const attentionLabel =
    language === 'en'
      ? `Needs Attention: ${summary.needsAttentionCount}`
      : language === 'hi'
        ? `ध्यान आवश्यक: ${summary.needsAttentionCount}`
        : `लक्ष आवश्यक: ${summary.needsAttentionCount}`;

  const syncNowLabel =
    language === 'en' ? 'Sync Now' : language === 'hi' ? 'अभी Sync करें' : 'आता Sync करा';

  const offlineLabel =
    language === 'en'
      ? 'Offline mode'
      : language === 'hi'
        ? 'ऑफ़लाइन मोड'
        : 'ऑफलाइन मोड';

  const toneClass = !isOnline
    ? 'border-gold-light/70 bg-maroon text-[#FFF9EC]'
    : summary.hasAttention
      ? 'border-red-300 bg-red-900 text-red-50'
      : 'border-amber-300 bg-amber-900 text-amber-50';

  return (
    <div
      role="status"
      aria-live="polite"
      data-no-translate
      data-testid="offline-indicator"
      className={`fixed bottom-4 left-4 z-40 inline-flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium shadow-lg ${toneClass}`}
    >
      <Link
        to="/settings?section=offline"
        className="inline-flex items-center gap-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        {!isOnline ? (
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-gold-light" aria-hidden="true" />
        ) : summary.hasAttention ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-200" aria-hidden="true" />
        ) : (
          <RefreshCw
            className={`h-3.5 w-3.5 shrink-0 text-amber-200 ${isBusy ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
        )}
        <span>
          {!isOnline ? offlineLabel : isBusy ? (language === 'en' ? 'Syncing…' : 'Sync होत आहे…') : ''}
          {!isOnline && hasQueueWork ? ' · ' : ''}
          {summary.hasAttention ? attentionLabel : summary.pendingCount > 0 ? pendingLabel : ''}
          {isOnline && !summary.hasAttention && summary.pendingCount === 0 && isBusy ? '' : ''}
        </span>
      </Link>

      {isOnline && summary.pendingCount > 0 && (
        <button
          type="button"
          onClick={() => void handleQuickSync()}
          disabled={isBusy}
          className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/25 disabled:opacity-60"
        >
          <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{syncNowLabel}</span>
        </button>
      )}
    </div>
  );
};
