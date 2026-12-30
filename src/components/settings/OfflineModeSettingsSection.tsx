import React, { useState } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  HardDriveDownload,
  Smartphone,
  Clock,
  RotateCcw,
} from 'lucide-react';
import {
  useOfflineAutoSavePreference,
  useOfflineCacheSummary,
  useOfflineQueue,
  useOnlineStatus,
} from '../../hooks/useOnlineStatus';
import { useMandalRole } from '../../hooks/useMandalRole';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  clearOfflineCache,
  formatOfflineBytes,
  formatOfflineTimestamp,
  type OfflineCacheKey,
} from '../../utils/offlineCache';
import {
  dismissOfflineQueueItem,
  flushOfflineQueue,
  retryOfflineQueueItem,
  syncOfflineSnapshot,
} from '../../services/offlineSyncService';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface OfflineModeSettingsSectionProps {
  isManager: boolean;
}

export const OfflineModeSettingsSection: React.FC<OfflineModeSettingsSectionProps> = ({
  isManager,
}) => {
  const isOnline = useOnlineStatus();
  const { role } = useMandalRole();
  const summary = useOfflineCacheSummary();
  const { items: queueItems, summary: queueSummary, refresh: refreshQueue } = useOfflineQueue();
  const [autoSaveEnabled, setAutoSaveEnabled] = useOfflineAutoSavePreference();
  const { language } = useLanguage();
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const labels = {
    onlineTitle: language === 'en' ? 'Online' : language === 'hi' ? 'ऑनलाइन' : 'ऑनलाइन',
    offlineTitle:
      language === 'en'
        ? 'Offline Mode Active'
        : language === 'hi'
          ? 'ऑफ़लाइन मोड सक्रिय'
          : 'ऑफलाइन मोड सक्रिय',
    onlineDesc:
      language === 'en'
        ? 'Connected to the internet. Pending offline changes sync automatically and snapshots stay updated.'
        : language === 'hi'
          ? 'इंटरनेट से जुड़ा है। लंबित ऑफ़लाइन परिवर्तन स्वतः सिंक होते हैं और सहेजा गया डेटा अपडेट रहता है।'
          : 'इंटरनेट जोडलेले आहे. प्रलंबित ऑफलाइन नोंदी आपोआप Sync होतात व जतन केलेली माहिती अद्ययावत राहते.',
    offlineDesc:
      language === 'en'
        ? 'No internet right now. You can view saved data and submit allowed changes — they stay safely queued in IndexedDB until internet returns.'
        : language === 'hi'
          ? 'अभी इंटरनेट नहीं है। आप सहेजा गया डेटा देख सकते हैं और अनुमत बदलाव कर सकते हैं — वे सुरक्षित रूप से कतार में रहेंगे और इंटरनेट आते ही सिंक होंगे।'
          : 'सध्या इंटरनेट नाही. तुम्ही जतन केलेली माहिती पाहू शकता आणि परवानगीनुसार नोंदी करू शकता — त्या IndexedDB मध्ये सुरक्षित राहून इंटरनेट आल्यावर आपोआप Sync होतील.',
    queueTitle:
      language === 'en'
        ? 'Sync Queue (Pending & Needs Attention)'
        : language === 'hi'
          ? 'सिंक कतार (लंबित व ध्यान आवश्यक)'
          : 'Sync रांग (प्रलंबित Sync व लक्ष आवश्यक)',
    queueEmpty:
      language === 'en'
        ? 'All changes are synced with the server. Nothing pending.'
        : language === 'hi'
          ? 'सभी परिवर्तन सर्वर के साथ सिंक हैं। कोई लंबित कार्य नहीं है।'
          : 'सर्व नोंदी सर्व्हरशी Sync झालेल्या आहेत. कोणतीही प्रलंबित नोंद नाही.',
    pendingBadge:
      language === 'en' ? 'Pending Sync' : language === 'hi' ? 'लंबित Sync' : 'प्रलंबित Sync',
    syncingBadge:
      language === 'en' ? 'Syncing…' : language === 'hi' ? 'Sync हो रहा है…' : 'Sync होत आहे…',
    attentionBadge:
      language === 'en' ? 'Needs Attention' : language === 'hi' ? 'ध्यान आवश्यक' : 'लक्ष आवश्यक',
    syncNowBtn:
      language === 'en' ? 'Sync Now' : language === 'hi' ? 'अभी Sync करें' : 'आता Sync करा',
    syncingBtn:
      language === 'en' ? 'Syncing…' : language === 'hi' ? 'Sync हो रहा है…' : 'Sync होत आहे…',
    retryBtn: language === 'en' ? 'Retry' : language === 'hi' ? 'पुनः प्रयास' : 'पुन्हा प्रयत्न',
    removeBtn: language === 'en' ? 'Remove' : language === 'hi' ? 'हटाएँ' : 'काढून टाका',
    howTitle:
      language === 'en'
        ? 'Offline & Online Permissions'
        : language === 'hi'
          ? 'ऑफ़लाइन व ऑनलाइन अनुमतियाँ'
          : 'ऑफलाइन व ऑनलाइन परवानग्या',
    canDo:
      language === 'en'
        ? 'All roles can view saved data offline, manage personal preferences, and submit path booking requests (kept Pending until server approval). Admin and Co-Admin can also queue Hisab, Program, Member, and booking approval/cancellation actions offline.'
        : language === 'hi'
          ? 'सभी उपयोगकर्ता ऑफ़लाइन सहेजा गया डेटा देख सकते हैं, व्यक्तिगत प्राथमिकताएँ बदल सकते हैं और पाठ बुकिंग अनुरोध भेज सकते हैं (सर्वर स्वीकृति तक लंबित रहेगा)। Admin और Co-Admin ऑफ़लाइन हिसाब, कार्यक्रम, सदस्य व बुकिंग स्वीकृति/रद्दीकरण भी कतार में जोड़ सकते हैं।'
          : 'सर्व वापरकर्ते ऑफलाइन जतन केलेली माहिती पाहू शकतात, वैयक्तिक पसंती बदलू शकतात व पाठ बुकिंग विनंत्या नोंदवू शकतात (सर्व्हर मंजुरीपर्यंत प्रलंबित राहतात). Admin व Co-Admin ऑफलाइन हिशेब, कार्यक्रम, सभासद आणि बुकिंग मंजुरी/रद्द करू शकतात.',
    requiresNet:
      language === 'en'
        ? 'Supabase remains the final authority for data, approvals, date conflicts, and permissions. If any queued entry conflicts when reconnecting, it is safely marked Needs Attention instead of being lost or overwritten.'
        : language === 'hi'
          ? 'डेटा, स्वीकृति, तिथि टकराव और अनुमतियों के लिए Supabase अंतिम प्राधिकारी है। यदि कोई कतारबद्ध प्रविष्टि टकराती है, तो उसे खोने या ओवरराइट करने के बजाय "ध्यान आवश्यक" के रूप में चिह्नित किया जाता है।'
          : 'माहिती, मंजुरी, तारखेचा संघर्ष व परवानग्यांसाठी Supabase हा अंतिम अधिकार आहे. इंटरनेट आल्यावर एखाद्या नोंदीत संघर्ष किंवा त्रुटी आल्यास ती गमावली किंवा ओव्हरराइट न करता "लक्ष आवश्यक" म्हणून दाखवली जाते.',
    cacheTitle:
      language === 'en'
        ? 'Saved Offline Data'
        : language === 'hi'
          ? 'सहेजा गया ऑफ़लाइन डेटा'
          : 'ऑफलाइनसाठी जतन केलेली माहिती',
    lastSynced:
      language === 'en' ? 'Last synced' : language === 'hi' ? 'अंतिम सिंक' : 'शेवटचे जतन',
    storageUsed:
      language === 'en' ? 'Local storage' : language === 'hi' ? 'स्थानीय स्टोरेज' : 'स्थानिक स्टोरेज',
    clearBtn:
      language === 'en'
        ? 'Clear Offline Cache'
        : language === 'hi'
          ? 'ऑफ़लाइन कैश साफ़ करें'
          : 'ऑफलाइन कॅशे साफ करा',
    installTitle:
      language === 'en'
        ? 'Install on Device'
        : language === 'hi'
          ? 'डिवाइस पर इंस्टॉल करें'
          : 'डिव्हाइसवर ॲप इंस्टॉल करा',
    installDesc:
      language === 'en'
        ? 'Install the app on your phone or computer home screen for quick offline launch.'
        : language === 'hi'
          ? 'तेज़ ऑफ़लाइन उपयोग के लिए ऐप को अपने फ़ोन या कंप्यूटर की होम स्क्रीन पर इंस्टॉल करें।'
          : 'इंटरनेटशिवाय जलद उघडण्यासाठी हे ॲप तुमच्या मोबाईल किंवा संगणकाच्या होम स्क्रीनवर इंस्टॉल करा.',
    syncedOk:
      language === 'en'
        ? 'Sync complete and latest data saved on this device.'
        : language === 'hi'
          ? 'सिंक पूर्ण हुआ और नवीनतम डेटा इस डिवाइस पर सहेजा गया।'
          : 'Sync पूर्ण झाले आणि नवीनतम माहिती या डिव्हाइसवर यशस्वीरीत्या जतन झाली.',
    clearedOk:
      language === 'en'
        ? 'Offline cache cleared on this device. Cloud records and pending sync queue are untouched.'
        : language === 'hi'
          ? 'इस डिवाइस का ऑफ़लाइन कैश साफ़ कर दिया गया। क्लाउड रिकॉर्ड और लंबित सिंक कतार सुरक्षित हैं।'
          : 'या डिव्हाइसवरील ऑफलाइन कॅशे साफ झाला. सर्व cloud नोंदी व प्रलंबित Sync रांग सुरक्षित आहेत.',
    needOnlineErr:
      language === 'en'
        ? 'Connect to the internet first to sync now.'
        : language === 'hi'
          ? 'अभी सिंक करने के लिए पहले इंटरनेट से कनेक्ट करें।'
          : 'आता Sync करण्यासाठी कृपया आधी इंटरनेट जोडा.',
    autoSaveTitle:
      language === 'en'
        ? 'Automatic Offline Info Saving'
        : language === 'hi'
          ? 'स्वचालित ऑफ़लाइन डेटा बचत'
          : 'स्वयंचलित ऑफलाइन माहिती जतन',
    autoSaveDesc:
      language === 'en'
        ? 'Automatically saves the latest data on this device when online, after reconnecting, and every 15 minutes in the background. Pending offline changes always sync automatically when internet returns.'
        : language === 'hi'
          ? 'ऑनलाइन होने पर, इंटरनेट दोबारा जुड़ने पर और हर 15 मिनट में पृष्ठभूमि में नवीनतम डेटा स्वतः सहेजता है। लंबित परिवर्तन इंटरनेट आने पर हमेशा स्वतः सिंक होते हैं।'
          : 'इंटरनेट जोडलेले असताना, पुन्हा कनेक्ट झाल्यावर आणि दर 15 मिनिटांनी पार्श्वभूमीत नवीनतम माहिती आपोआप जतन करते. प्रलंबित बदल इंटरनेट आल्यावर नेहमी आपोआप Sync होतात.',
    autoSaveOn: language === 'en' ? 'Auto-save ON' : language === 'hi' ? 'चालू' : 'सुरू',
    autoSaveOff: language === 'en' ? 'Auto-save OFF' : language === 'hi' ? 'बंद' : 'बंद',
    autoSaveTurnedOff:
      language === 'en'
        ? 'Automatic offline saving turned off. Existing saved data and pending sync queue remain safe.'
        : language === 'hi'
          ? 'स्वचालित ऑफ़लाइन बचत बंद कर दी गई है। सहेजा गया डेटा और लंबित कतार सुरक्षित हैं।'
          : 'स्वयंचलित ऑफलाइन जतन बंद केले आहे. आधी जतन केलेली माहिती व प्रलंबित रांग सुरक्षित राहील.',
  };

  const datasetLabels: Record<OfflineCacheKey, string> = {
    transactions:
      language === 'en' ? 'Transactions' : language === 'hi' ? 'लेनदेन' : 'जमा-खर्च व्यवहार',
    programs: language === 'en' ? 'Programs' : language === 'hi' ? 'कार्यक्रम' : 'कार्यक्रम',
    members:
      language === 'en' ? 'Members' : language === 'hi' ? 'सदस्य सूची' : 'सभासद यादी',
    path_bookings:
      language === 'en' ? 'Path Bookings' : language === 'hi' ? 'पाठ बुकिंग' : 'पाठ बुकिंग',
    notifications:
      language === 'en' ? 'Notifications' : language === 'hi' ? 'सूचनाएँ' : 'सूचना',
    settings:
      language === 'en' ? 'Mandal Settings' : language === 'hi' ? 'मंडल सेटिंग्स' : 'मंडळ सेटिंग्ज',
    mandal_context:
      language === 'en' ? 'Account Role' : language === 'hi' ? 'खाता भूमिका' : 'खाते प्रवेश',
  };

  const visibleKeys: OfflineCacheKey[] = isManager
    ? ['transactions', 'programs', 'members', 'path_bookings', 'notifications', 'settings']
    : ['programs', 'path_bookings', 'notifications', 'settings'];

  const handleSyncNow = async () => {
    if (!isOnline) {
      setNotice({ type: 'err', text: labels.needOnlineErr });
      return;
    }
    setSyncing(true);
    setNotice(null);
    try {
      const effectiveRole = role ?? (isManager ? 'admin' : 'member');
      const flushResult = await flushOfflineQueue({
        role: effectiveRole,
        includeAttention: false,
        refreshSnapshotAfter: false,
      });
      const snapshotResult = await syncOfflineSnapshot({
        role: effectiveRole,
        force: true,
      });
      await refreshQueue();

      if (flushResult.attentionCount > 0) {
        setNotice({
          type: 'err',
          text: `${flushResult.syncedCount} Sync झाले, परंतु ${flushResult.attentionCount} नोंदींसाठी "लक्ष आवश्यक" आहे.`,
        });
      } else if (!snapshotResult.ok && flushResult.syncedCount === 0) {
        throw new Error(snapshotResult.error || flushResult.error || labels.needOnlineErr);
      } else {
        const prefix = flushResult.syncedCount > 0 ? `${flushResult.syncedCount} प्रलंबित नोंदी Sync झाल्या. ` : '';
        setNotice({ type: 'ok', text: `${prefix}${labels.syncedOk}` });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : labels.needOnlineErr,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRetryItem = async (id: string) => {
    await retryOfflineQueueItem(id);
    if (isOnline) {
      setSyncing(true);
      try {
        await flushOfflineQueue({ role: role ?? (isManager ? 'admin' : 'member') });
        await refreshQueue();
      } finally {
        setSyncing(false);
      }
    }
  };

  const handleRemoveItem = async (id: string) => {
    const confirmed = window.confirm(
      language === 'en'
        ? 'Remove this unsynced entry from the local queue?'
        : 'ही न Sync झालेली नोंद स्थानिक रांगेतून कायमची काढायची आहे का?'
    );
    if (!confirmed) return;
    await dismissOfflineQueueItem(id);
    await refreshQueue();
  };

  const handleToggleAutoSave = () => {
    const next = !autoSaveEnabled;
    setAutoSaveEnabled(next);
    if (!next) {
      setNotice({ type: 'ok', text: labels.autoSaveTurnedOff });
      return;
    }
    if (isOnline) {
      void handleSyncNow();
    }
  };

  const handleClear = () => {
    clearOfflineCache();
    setNotice({ type: 'ok', text: labels.clearedOk });
  };

  return (
    <div data-no-translate className="space-y-5 p-4 sm:p-6">
      {/* Live status summary */}
      <div
        className={`flex items-start gap-3 rounded-xl border p-4 ${
          isOnline
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-amber-300 bg-amber-50 text-amber-950'
        }`}
      >
        {isOnline ? (
          <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
        ) : (
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
        )}
        <div className="space-y-1">
          <p className="text-sm font-bold">{isOnline ? labels.onlineTitle : labels.offlineTitle}</p>
          <p className="text-xs leading-relaxed opacity-90">
            {isOnline ? labels.onlineDesc : labels.offlineDesc}
          </p>
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Pending Sync Queue & Needs Attention */}
      <div className="rounded-xl border border-gold-light/80 bg-[#FFFDF8] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-maroon">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold">{labels.queueTitle}</h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            {queueSummary.pendingCount > 0 && (
              <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900">
                {labels.pendingBadge}: {queueSummary.pendingCount}
              </span>
            )}
            {queueSummary.needsAttentionCount > 0 && (
              <span className="rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-red-900">
                {labels.attentionBadge}: {queueSummary.needsAttentionCount}
              </span>
            )}
          </div>
        </div>

        {queueItems.length === 0 ? (
          <p className="rounded-lg border border-dashed border-stone-200 bg-white px-3 py-3 text-xs text-[#6B4F39]">
            {labels.queueEmpty}
          </p>
        ) : (
          <div className="space-y-2">
            {queueItems.map((item) => {
              const isAttention = item.status === 'NEEDS_ATTENTION';
              const isItemSyncing = item.status === 'SYNCING';
              return (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 text-xs ${
                    isAttention
                      ? 'border-red-300 bg-red-50/70'
                      : 'border-amber-200 bg-amber-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="font-bold text-[#2C1810]">{item.label}</p>
                      <p className="text-[11px] text-[#6B4F39]">
                        {formatOfflineTimestamp(item.createdAt, language)} · प्रयत्न: {item.attempts}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${
                        isAttention
                          ? 'border-red-300 bg-red-100 text-red-900'
                          : 'border-amber-300 bg-amber-100 text-amber-900'
                      }`}
                    >
                      {isAttention ? (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <RefreshCw
                          className={`h-3 w-3 ${isItemSyncing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                      )}
                      {isAttention
                        ? labels.attentionBadge
                        : isItemSyncing
                          ? labels.syncingBadge
                          : labels.pendingBadge}
                    </span>
                  </div>
                  {item.lastError && (
                    <p className="mt-1.5 rounded bg-white/80 px-2 py-1 text-[11px] text-red-800">
                      {item.lastError}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    {isAttention && (
                      <button
                        type="button"
                        onClick={() => void handleRetryItem(item.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>{labels.retryBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRemoveItem(item.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>{labels.removeBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={syncing || !isOnline}
            onClick={() => void handleSyncNow()}
            data-testid="manual-sync-now-btn"
            className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white transition hover:bg-saffron-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? labels.syncingBtn : labels.syncNowBtn}</span>
          </button>
        </div>
      </div>

      {/* Automatic Offline Saving Option */}
      <div className="flex items-start justify-between gap-4 rounded-xl border border-gold-light/80 bg-[#FFFDF8] p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[#241914]">{labels.autoSaveTitle}</h3>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                autoSaveEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-stone-200 text-stone-700'
              }`}
            >
              {autoSaveEnabled ? labels.autoSaveOn : labels.autoSaveOff}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#6B4F39]">{labels.autoSaveDesc}</p>
        </div>
        <button
          id="auto-offline-save-toggle"
          type="button"
          role="switch"
          aria-checked={autoSaveEnabled}
          aria-label={labels.autoSaveTitle}
          onClick={handleToggleAutoSave}
          className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon ${
            autoSaveEnabled
              ? 'border-forest bg-forest'
              : 'border-stone-300 bg-stone-300'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              autoSaveEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Offline Data Snapshot */}
      <div className="rounded-xl border border-gold-light/80 bg-[#FFFDF8] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-maroon">
            <HardDriveDownload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold">{labels.cacheTitle}</h3>
          </div>
          <span className="text-xs text-[#6B4F39]">
            {labels.storageUsed}: {formatOfflineBytes(summary.totalBytes)}
          </span>
        </div>

        <p className="text-xs text-[#6B4F39]">
          {labels.lastSynced}:{' '}
          <strong className="text-[#3D2518]">
            {formatOfflineTimestamp(summary.lastSyncedAt, language)}
          </strong>
        </p>

        <div className="divide-y divide-stone-200/70 rounded-lg border border-stone-200/80 bg-white">
          {visibleKeys.map((key) => {
            const ds = summary.datasets[key];
            return (
              <div key={key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="font-medium text-[#2C1810]">{datasetLabels[key]}</span>
                <span className="text-xs text-[#6B4F39]">
                  {ds.available
                    ? ds.count !== null && key !== 'settings'
                      ? `${ds.count}`
                      : '✓'
                    : '—'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={!summary.hasAnyData}
            onClick={handleClear}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#4A2616] transition hover:bg-cream disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{labels.clearBtn}</span>
          </button>
        </div>
      </div>

      {/* Install as App */}
      <div className="rounded-xl border border-gold-light/80 bg-[#FFFDF8] p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-maroon">
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-bold">{labels.installTitle}</h3>
        </div>
        <p className="text-xs leading-relaxed text-[#6B4F39]">{labels.installDesc}</p>
        <div className="pt-1">
          <PWAInstallButton variant="settings" />
        </div>
      </div>

      {/* Offline & Online Permissions Guidance */}
      <div className="space-y-1.5 border-t border-stone-200/70 pt-3 text-xs leading-relaxed text-[#5C4030]">
        <p className="font-semibold text-[#241914]">{labels.howTitle}</p>
        <p>{labels.canDo}</p>
        <p className="text-[#7A5638]">{labels.requiresNet}</p>
      </div>
    </div>
  );
};
