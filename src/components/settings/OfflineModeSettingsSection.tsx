import React, { useState } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  HardDriveDownload,
  Smartphone,
} from 'lucide-react';
import {
  useOfflineAutoSavePreference,
  useOfflineCacheSummary,
  useOnlineStatus,
} from '../../hooks/useOnlineStatus';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  clearOfflineCache,
  formatOfflineBytes,
  formatOfflineTimestamp,
  type OfflineCacheKey,
} from '../../utils/offlineCache';
import { syncOfflineSnapshot } from '../../services/offlineSyncService';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface OfflineModeSettingsSectionProps {
  isManager: boolean;
}

export const OfflineModeSettingsSection: React.FC<OfflineModeSettingsSectionProps> = ({
  isManager,
}) => {
  const isOnline = useOnlineStatus();
  const summary = useOfflineCacheSummary();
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
        ? 'Connected to the internet. Saved data is updated automatically when you open pages.'
        : language === 'hi'
          ? 'इंटरनेट से जुड़ा है। पेज खोलने पर डेटा स्वतः ऑफ़लाइन उपयोग के लिए सहेजा जाता है।'
          : 'इंटरनेट जोडलेले आहे. पृष्ठे उघडताना माहिती आपोआप ऑफलाइन वापरासाठी जतन होते.',
    offlineDesc:
      language === 'en'
        ? 'No internet connection right now. You can browse saved pages, reports, calendar, and Bhajan/Sundarkand Reader.'
        : language === 'hi'
          ? 'अभी इंटरनेट नहीं है। आप सहेजे गए पेज, रिपोर्ट, कैलेंडर और भजन/सुंदरकांड रीडर देख सकते हैं।'
          : 'सध्या इंटरनेट नाही. तुम्ही जतन केलेली पृष्ठे, अहवाल, पंचांग आणि भजन/सुंदरकांड वाचक पाहू शकता.',
    howTitle:
      language === 'en'
        ? 'What works offline?'
        : language === 'hi'
          ? 'ऑफ़लाइन में क्या काम करता है?'
          : 'ऑफलाइनमध्ये काय चालते?',
    canDo:
      language === 'en'
        ? 'View Dashboard, Income/Expense ledger, Reports, PDF/Excel exports, Programs, Panchang Calendar, Path Bookings, Members, and Bhajan/Sundarkand Reader.'
        : language === 'hi'
          ? 'डैशबोर्ड, आय-व्यय खाता, रिपोर्ट, PDF/Excel निर्यात, कार्यक्रम, पंचांग कैलेंडर, पाठ बुकिंग, सदस्य और भजन/सुंदरकांड रीडर देखें।'
          : 'डॅशबोर्ड, जमा-खर्च यादी, अहवाल, PDF/Excel निर्यात, कार्यक्रम, पंचांग दिनदर्शिका, पाठ बुकिंग, सभासद आणि भजन/सुंदरकांड वाचक पाहणे.',
    requiresNet:
      language === 'en'
        ? 'Internet is required to add, edit, approve, or cancel financial records and bookings so audit logs stay accurate.'
        : language === 'hi'
          ? 'ऑडिट लॉग की सटीकता बनाए रखने के लिए नई प्रविष्टि, संपादन, स्वीकृति या रद्दीकरण के लिए इंटरनेट आवश्यक है।'
          : 'लेखा नोंदी व ऑडिट लॉग अचूक राहण्यासाठी नवीन नोंद, संपादन, मंजुरी किंवा रद्दीकरणासाठी इंटरनेट आवश्यक आहे.',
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
    syncBtn:
      language === 'en'
        ? 'Save Latest Data for Offline'
        : language === 'hi'
          ? 'नवीनतम डेटा ऑफ़लाइन सहेजें'
          : 'सध्याची माहिती ऑफलाइनसाठी जतन करा',
    syncingBtn:
      language === 'en' ? 'Saving data…' : language === 'hi' ? 'डेटा सहेजा जा रहा है…' : 'माहिती जतन होत आहे…',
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
        ? 'Latest data saved on this device for offline viewing.'
        : language === 'hi'
          ? 'नवीनतम डेटा ऑफ़लाइन देखने के लिए इस डिवाइस पर सहेजा गया।'
          : 'नवीनतम माहिती ऑफलाइन पाहण्यासाठी या डिव्हाइसवर यशस्वीरीत्या जतन झाली.',
    clearedOk:
      language === 'en'
        ? 'Offline cache cleared on this device. Cloud records are untouched.'
        : language === 'hi'
          ? 'इस डिवाइस का ऑफ़लाइन कैश साफ़ कर दिया गया। क्लाउड रिकॉर्ड सुरक्षित हैं।'
          : 'या डिव्हाइसवरील ऑफलाइन कॅशे साफ झाला. सर्व cloud नोंदी सुरक्षित आहेत.',
    needOnlineErr:
      language === 'en'
        ? 'Connect to the internet first to refresh saved offline data.'
        : language === 'hi'
          ? 'ऑफ़लाइन डेटा अपडेट करने के लिए पहले इंटरनेट से कनेक्ट करें।'
          : 'ऑफलाइन माहिती अपडेट करण्यासाठी कृपया आधी इंटरनेट जोडा.',
    autoSaveTitle:
      language === 'en'
        ? 'Automatic Offline Info Saving'
        : language === 'hi'
          ? 'स्वचालित ऑफ़लाइन डेटा बचत'
          : 'स्वयंचलित ऑफलाइन माहिती जतन',
    autoSaveDesc:
      language === 'en'
        ? 'Automatically saves the latest data on this device when online, after reconnecting, and every 15 minutes in the background.'
        : language === 'hi'
          ? 'ऑनलाइन होने पर, इंटरनेट दोबारा जुड़ने पर और हर 15 मिनट में पृष्ठभूमि में नवीनतम डेटा स्वतः सहेजता है।'
          : 'इंटरनेट जोडलेले असताना, पुन्हा कनेक्ट झाल्यावर आणि दर 15 मिनिटांनी पार्श्वभूमीत नवीनतम माहिती आपोआप जतन करते.',
    autoSaveOn: language === 'en' ? 'Auto-save ON' : language === 'hi' ? 'चालू' : 'सुरू',
    autoSaveOff: language === 'en' ? 'Auto-save OFF' : language === 'hi' ? 'बंद' : 'बंद',
    autoSaveTurnedOff:
      language === 'en'
        ? 'Automatic offline saving turned off. Existing saved data remains until you clear it.'
        : language === 'hi'
          ? 'स्वचालित ऑफ़लाइन बचत बंद कर दी गई है। पहले से सहेजा गया डेटा तब तक सुरक्षित रहेगा जब तक आप उसे साफ़ न करें।'
          : 'स्वयंचलित ऑफलाइन जतन बंद केले आहे. तुम्ही साफ करेपर्यंत आधी जतन केलेली माहिती सुरक्षित राहील.',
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
      const result = await syncOfflineSnapshot({
        role: isManager ? 'admin' : 'member',
        force: true,
      });
      if (!result.ok) {
        throw new Error(result.error || labels.needOnlineErr);
      }
      setNotice({ type: 'ok', text: labels.syncedOk });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : labels.needOnlineErr,
      });
    } finally {
      setSyncing(false);
    }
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
            disabled={syncing || !isOnline}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white transition hover:bg-saffron-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? labels.syncingBtn : labels.syncBtn}</span>
          </button>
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

      {/* What works offline guidance */}
      <div className="space-y-1.5 border-t border-stone-200/70 pt-3 text-xs leading-relaxed text-[#5C4030]">
        <p className="font-semibold text-[#241914]">{labels.howTitle}</p>
        <p>{labels.canDo}</p>
        <p className="text-[#7A5638]">{labels.requiresNet}</p>
      </div>
    </div>
  );
};
