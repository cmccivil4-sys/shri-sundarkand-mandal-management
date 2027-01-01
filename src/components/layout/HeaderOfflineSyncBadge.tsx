import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useOfflineQueue, useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useMandalRole } from '../../hooks/useMandalRole';
import { useLanguage } from '../../contexts/LanguageContext';
import { flushOfflineQueue } from '../../services/offlineSyncService';
import { toDevanagariDigits } from '../../utils/marathiCalendar';
import { getRolePermissions } from '../../utils/rolePermissions';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';

export const HeaderOfflineSyncBadge: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { summary, refresh } = useOfflineQueue();
  const { role } = useMandalRole();
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const { shouldRender: shouldRenderPopover, dataState: popoverState } =
    useAnimatedPresence(open, 170);
  const [syncing, setSyncing] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isEn = language === 'en';
  const isHi = language === 'hi';
  const fmtNum = (n: number) => (isEn ? String(n) : toDevanagariDigits(n));
  const isManager = role ? getRolePermissions(role).canManageDashboard : false;
  const isBusy = syncing || summary.syncingCount > 0;
  const hasQueueWork = summary.total > 0;

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSyncNow = async () => {
    if (!isOnline || isBusy) return;
    setSyncing(true);
    try {
      await flushOfflineQueue({
        role,
        includeAttention: false,
        refreshSnapshotAfter: true,
      });
      await refresh();
    } finally {
      setSyncing(false);
    }
  };

  const t = {
    online: isEn ? 'Online' : isHi ? 'ऑनलाइन' : 'ऑनलाइन',
    synced: isEn ? 'All synced' : isHi ? 'सब सिंक है' : 'सर्व जतन',
    offline: isEn ? 'Offline' : isHi ? 'ऑफ़लाइन' : 'ऑफलाइन',
    syncing: isEn ? 'Syncing…' : isHi ? 'सिंक हो रहा है…' : 'Sync होत आहे…',
    pendingShort: isEn ? 'Pending' : isHi ? 'लंबित' : 'प्रलंबित',
    attentionShort: isEn ? 'Attention' : isHi ? 'ध्यान दें' : 'लक्ष आवश्यक',
    pendingUploads: isEn ? 'Pending uploads' : isHi ? 'लंबित अपलोड' : 'प्रलंबित अपलोड',
    syncingNow: isEn ? 'Syncing now' : isHi ? 'अभी सिंक में' : 'सध्या Sync सुरू',
    needsAttention: isEn ? 'Needs attention' : isHi ? 'ध्यान आवश्यक' : 'लक्ष आवश्यक',
    statusTitle: isEn ? 'Sync Status' : isHi ? 'सिंक स्थिति' : 'Sync स्थिती',
    offlineHint: isEn
      ? 'Changes are safely queued on this device and will upload when internet returns.'
      : isHi
        ? 'परिवर्तन इस डिवाइस पर सुरक्षित हैं और इंटरनेट आने पर अपने आप अपलोड होंगे।'
        : 'बदल या डिव्हाइसवर सुरक्षित ठेवले आहेत; इंटरनेट येताच आपोआप अपलोड होतील.',
    allClearHint: isEn
      ? 'All database updates are synchronized.'
      : isHi
        ? 'सभी डेटाबेस अपडेट सिंक हो चुके हैं।'
        : 'सर्व माहिती सर्व्हरवर अद्ययावत आहे.',
    syncNowBtn: isEn ? 'Sync Now' : isHi ? 'अभी Sync करें' : 'आता Sync करा',
    openQueueBtn: isEn ? 'Manage Queue' : isHi ? 'कतार देखें' : 'Sync तपशील पहा',
  };

  const state: 'offline' | 'attention' | 'syncing' | 'pending' | 'synced' = !isOnline
    ? 'offline'
    : summary.hasAttention
      ? 'attention'
      : isBusy
        ? 'syncing'
        : summary.pendingCount > 0
          ? 'pending'
          : 'synced';

  const badgeTone =
    state === 'offline'
      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
      : state === 'attention'
        ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
        : state === 'syncing' || state === 'pending'
          ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100';

  const countPillValue =
    state === 'attention'
      ? summary.needsAttentionCount
      : summary.pendingCount + summary.syncingCount;

  const badgeLabel =
    state === 'offline'
      ? t.offline
      : state === 'attention'
        ? t.attentionShort
        : state === 'syncing'
          ? t.syncing
          : state === 'pending'
            ? t.pendingShort
            : t.online;

  const ariaSummary = `${t.statusTitle}: ${badgeLabel}${
    countPillValue > 0 ? ` (${countPillValue})` : ''
  }`;

  return (
    <div ref={containerRef} className="relative shrink-0" data-no-translate>
      <button
        type="button"
        data-testid="header-offline-sync-badge"
        aria-label={ariaSummary}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={ariaSummary}
        onClick={() => {
          void refresh();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs sm:text-[13px] font-semibold transition whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon ${badgeTone}`}
      >
        {state === 'offline' ? (
          <WifiOff className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
        ) : state === 'attention' ? (
          <AlertTriangle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
        ) : state === 'syncing' ? (
          <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : state === 'pending' ? (
          <CloudUpload className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
        )}

        <span className={state === 'synced' ? 'hidden lg:inline' : 'hidden sm:inline'}>
          {badgeLabel}
        </span>

        {countPillValue > 0 && (
          <span
            data-testid="header-sync-queue-count"
            className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-maroon px-1 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums"
          >
            {fmtNum(countPillValue)}
          </span>
        )}
      </button>

      {shouldRenderPopover && (
        <div
          role="dialog"
          aria-label={t.statusTitle}
          data-testid="header-offline-sync-popover"
          data-state={popoverState}
          className="mandal-popover-panel fixed right-3 top-14 z-50 w-[min(92vw,300px)] sm:absolute sm:right-0 sm:top-full sm:mt-2 rounded-2xl border border-[#EAE2D3] bg-white p-3.5 text-[#241914] shadow-xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#EFE4CE] pb-2">
            <span className="text-sm font-bold text-maroon">{t.statusTitle}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-amber-50 text-amber-900 border border-amber-300'
              }`}
            >
              {isOnline ? (
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{isOnline ? t.online : t.offline}</span>
            </span>
          </div>

          <p className="text-xs leading-relaxed text-[#6B4E3B]">
            {!isOnline
              ? t.offlineHint
              : hasQueueWork
                ? `${t.pendingUploads}: ${fmtNum(summary.pendingCount + summary.syncingCount)}`
                : t.allClearHint}
          </p>

          {(isManager || hasQueueWork) && (
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-1.5 py-2">
                <p className="text-sm font-extrabold text-amber-900 tabular-nums">
                  {fmtNum(summary.pendingCount)}
                </p>
                <p className="text-[10px] font-semibold text-amber-800 leading-tight">
                  {t.pendingUploads}
                </p>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-1.5 py-2">
                <p className="text-sm font-extrabold text-blue-900 tabular-nums">
                  {fmtNum(summary.syncingCount)}
                </p>
                <p className="text-[10px] font-semibold text-blue-800 leading-tight">
                  {t.syncingNow}
                </p>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/70 px-1.5 py-2">
                <p className="text-sm font-extrabold text-red-900 tabular-nums">
                  {fmtNum(summary.needsAttentionCount)}
                </p>
                <p className="text-[10px] font-semibold text-red-800 leading-tight">
                  {t.needsAttention}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-0.5">
            {isOnline && summary.pendingCount > 0 && (
              <button
                type="button"
                data-testid="header-sync-now-btn"
                disabled={isBusy}
                onClick={() => void handleSyncNow()}
                className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-maroon px-2.5 py-1.5 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{t.syncNowBtn}</span>
              </button>
            )}
            <Link
              to="/settings?section=offline"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-2.5 py-1.5 text-xs font-semibold text-maroon transition hover:bg-amber-50"
            >
              <span>{t.openQueueBtn}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
