import React, { useEffect, useState } from 'react';
import {
  Settings as SettingsIcon,
  Save,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  DatabaseBackup,
  ClipboardCheck,
  Users,
  ShieldAlert,
  ChevronDown,
  FileText,
  Sliders,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AccountingScope, MandalSettings, PaymentMode } from '../types/Transaction';
import { getCloudSettings, saveCloudSettings, CLOUD_DEFAULT_SETTINGS } from '../services/cloudSettingsService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { clearAllAppData } from '../services/clearDataService';
import { ProfileSettingsSection } from '../components/settings/ProfileSettingsSection';
import AdminPinPreflight from '../components/AdminPinPreflight';
import { usePinVerification } from '../contexts/PinVerificationContext';

type SettingsSectionKey = 'profile' | 'admin' | 'mandal' | 'reset';

const Settings: React.FC = () => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [form, setForm] = useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const { requirePin } = usePinVerification();

  const [activeSection, setActiveSection] = useState<SettingsSectionKey | null>(null);
  const [activeResetSubtab, setActiveResetSubtab] = useState<'pin' | 'cache' | null>(null);

  const toggleSection = (key: SettingsSectionKey) => {
    setActiveSection((prev) => {
      const next = prev === key ? null : key;
      if (next !== 'reset') setActiveResetSubtab(null);
      return next;
    });
  };

  const toggleResetSubtab = (subtab: 'pin' | 'cache') => {
    setActiveResetSubtab((prev) => (prev === subtab ? null : subtab));
  };

  // Option A Settings + Local Browser Cache Reset state
  const [resetAck, setResetAck] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    getCloudSettings()
      .then((v) => {
        if (active) setForm(v);
      })
      .catch((e) => {
        if (active) setErrors([e instanceof Error ? e.message : 'सेटिंग्ज लोड करता आल्या नाहीत.']);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getActiveMandalContext()
      .then((ctx) => {
        if (active) setIsAdmin(ctx.role === 'admin');
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavedMsg(null);
    const pinOk = await requirePin({ actionLabel: 'मंडळ व अहवाल सेटिंग्ज जतन करा' });
    if (!pinOk) return;
    try {
      const res = await saveCloudSettings(form);
      setErrors([]);
      setForm(res);
      setSavedMsg('मंडळ सेटिंग्ज Supabase मध्ये जतन केल्या गेल्या.');
    } catch (error) {
      setErrors([error instanceof Error ? error.message : 'सेटिंग्ज जतन करता आल्या नाहीत.']);
    }
  };

  const handleResetDefaults = async () => {
    if (!isAdmin) return;
    const pinOk = await requirePin({ actionLabel: 'डीफॉल्ट मंडळ सेटिंग्ज पुनर्संचयित करा' });
    if (!pinOk) return;
    const defaults = {
      ...CLOUD_DEFAULT_SETTINGS,
      mandalName: form.mandalName,
      registrationNumber: form.registrationNumber,
      address: form.address,
    };
    setForm(defaults);
    setErrors([]);
    try {
      const saved = await saveCloudSettings(defaults);
      setForm(saved);
      setSavedMsg('डीफॉल्ट प्राधान्ये Supabase मध्ये जतन केली.');
    } catch (error) {
      setErrors([error instanceof Error ? error.message : 'डीफॉल्ट सेटिंग्ज जतन करता आल्या नाहीत.']);
    }
  };

  const canRunFactoryReset = isAdmin && resetAck && resetPhrase.trim().toUpperCase() === 'RESET';

  const handleFactoryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRunFactoryReset) return;
    const pinOk = await requirePin({ actionLabel: 'सेटिंग्ज व स्थानिक कॅशे रीसेट करा' });
    if (!pinOk) return;
    setResetBusy(true);
    setResetNotice(null);
    try {
      const ctx = await getActiveMandalContext();
      if (ctx.role !== 'admin') {
        throw new Error('फक्त सक्रिय प्रशासक फॅक्टरी रीसेट करू शकतात.');
      }

      const savedDefaults = await saveCloudSettings({ ...CLOUD_DEFAULT_SETTINGS });
      const localResult = await clearAllAppData();
      if (localResult.error) {
        throw new Error(`सेटिंग्ज रीसेट झाल्या, परंतु स्थानिक कॅशे साफ करताना त्रुटी आली: ${localResult.error}`);
      }

      setForm(savedDefaults);
      setResetAck(false);
      setResetPhrase('');
      setResetNotice({
        type: 'ok',
        text: 'फॅक्टरी सेटिंग्ज रीसेट पूर्ण झाले: मंडळ सेटिंग्ज डीफॉल्टवर पुनर्संचयित केल्या आणि स्थानिक ब्राउझर कॅशे साफ केले (सर्व cloud जमा-खर्च, कार्यक्रम व सभासद नोंदी सुरक्षित आहेत).',
      });
    } catch (error) {
      setResetNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'फॅक्टरी रीसेट करता आले नाही.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="pb-3 border-b">
        <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-forest" />
          <span>सेटिंग्ज</span>
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          खालीलपैकी आवश्यक विभागावर क्लिक करून सेटिंग्ज उघडा.
        </p>
      </div>

      {/* Section 1: Profile Edit (Admin & Member) */}
      <ProfileSettingsSection
        isOpen={activeSection === 'profile'}
        onToggle={() => toggleSection('profile')}
      />

      {/* Section 2: Admin Data Management (Admin Only) */}
      {isAdmin && (
        <section id="admin-data-management" className="rounded-xl border bg-white shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('admin')}
            aria-expanded={activeSection === 'admin'}
            aria-controls="admin-data-management-panel"
            className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-gray-50 transition"
          >
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <Sliders className="w-5 h-5 text-amber-700 shrink-0" />
                <span>Admin Data Management</span>
              </h3>
              <p className="text-sm text-gray-500 mt-0.5">
                Cloud backup, प्रलंबित खर्च मंजुरी आणि सभासद प्रवेश व्यवस्थापन.
              </p>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-gray-500 shrink-0 transition-transform duration-200 ${
                activeSection === 'admin' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {activeSection === 'admin' && (
            <div id="admin-data-management-panel" className="px-6 pb-6 pt-4 border-t space-y-3">
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/backup"
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 transition"
                >
                  <DatabaseBackup className="h-4 w-4" />
                  <span>Cloud Backup व इतिहास</span>
                </Link>
                <Link
                  to="/expenses"
                  className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  <span>प्रलंबित खर्च मंजुरी</span>
                </Link>
                <Link
                  to="/members#access-control"
                  className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
                >
                  <Users className="h-4 w-4" />
                  <span>सभासद व प्रवेश नियंत्रण</span>
                </Link>
              </div>
              <p className="text-xs text-amber-800">
                मुख्य प्रशासक (Main Admin) यांना &quot;सभासद व प्रवेश नियंत्रण&quot; आणि &quot;सभासद व्यवस्थापन&quot; मधून कोणताही सभासद हटवण्याची पूर्ण परवानगी आहे. संपूर्ण cloud व्यवहार डेटा हटविणे सुरक्षेसाठी बंद आहे.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Section 3: मंडळ व अहवाल सेटिंग्ज */}
      <section id="mandal-report-settings" className="bg-white rounded-xl border shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('mandal')}
          aria-expanded={activeSection === 'mandal'}
          aria-controls="mandal-report-settings-panel"
          className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-gray-50 transition"
        >
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <FileText className="w-5 h-5 text-forest shrink-0" />
              <span>मंडळ व अहवाल सेटिंग्ज</span>
            </h3>
            <p className="text-sm text-gray-500 mt-0.5">
              मंडळाची माहिती, डीफॉल्ट पेमेंट मोड/खाते प्रकार आणि PDF/Excel अहवाल पर्याय.
            </p>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-gray-500 shrink-0 transition-transform duration-200 ${
              activeSection === 'mandal' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {activeSection === 'mandal' && (
          <form id="mandal-report-settings-panel" onSubmit={handleSave} className="px-6 pb-6 pt-4 border-t space-y-5">
            {loading && <p className="text-sm text-gray-500">सेटिंग्ज लोड होत आहेत…</p>}
            {!isAdmin && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                ही मंडळ सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.
              </p>
            )}

            {errors.length > 0 && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                <ul className="list-disc list-inside">
                  {errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {savedMsg && (
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800 flex items-center gap-2">
                <CheckCircle className="w-4 h-4 shrink-0 text-green-600" />
                <span>{savedMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  मंडळाचे नाव (PDF व Excel अहवाल शीर्षकासाठी) *
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  required
                  value={form.mandalName}
                  onChange={(e) => setForm({ ...form, mandalName: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder="श्री सुंदरकांड मंडळ"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">नोंदणी क्रमांक (ऐच्छिक)</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.registrationNumber ?? ''}
                  onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder="उदा. MH/1234/2024"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">पत्ता / ठिकाण (ऐच्छिक)</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.address ?? ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder="शहर / गाव"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  डीफॉल्ट पेमेंट मोड (नवीन नोंदींसाठी)
                </label>
                <select
                  disabled={!isAdmin}
                  value={form.defaultPaymentMode}
                  onChange={(e) => setForm({ ...form, defaultPaymentMode: e.target.value as PaymentMode })}
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
                >
                  <option value="CASH">रोख (CASH)</option>
                  <option value="BANK">बँक (BANK)</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  डीफॉल्ट खाते प्रकार (नवीन नोंदींसाठी)
                </label>
                <select
                  disabled={!isAdmin}
                  value={form.defaultScope}
                  onChange={(e) => setForm({ ...form, defaultScope: e.target.value as AccountingScope })}
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
                >
                  <option value="REGULAR">नियमित मंडळ (REGULAR)</option>
                  <option value="PROGRAM">कार्यक्रम (PROGRAM)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <p className="text-sm font-medium text-gray-700">अहवाल व Export पर्याय</p>
              <label className="flex items-center text-sm text-gray-700">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={form.showCancelledInReports}
                  onChange={(e) => setForm({ ...form, showCancelledInReports: e.target.checked })}
                  className="mr-2"
                />
                PDF व Excel व्यवहार तपशीलात रद्द केलेल्या नोंदी (रद्द कारणासह) दर्शवा (एकूण रकमेतून वगळून)
              </label>
              <label className="flex items-center text-sm text-gray-700">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={form.includePaymentBreakdownInExport}
                  onChange={(e) => setForm({ ...form, includePaymentBreakdownInExport: e.target.checked })}
                  className="mr-2"
                />
                PDF व Excel सारांशात पेमेंट मोडनुसार (रोख / बँक / UPI) विभागणी समाविष्ट करा
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={!isAdmin}
                className="inline-flex items-center space-x-2 px-4 py-2 bg-forest text-white rounded-lg hover:bg-amber-800 text-sm font-medium transition disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>सेटिंग्ज जतन करा</span>
              </button>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={handleResetDefaults}
                className="inline-flex items-center space-x-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-sm font-medium transition disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>डीफॉल्ट पुनर्संचयित करा</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Section 4: फॅक्टरी डेटा रीसेट (Admin Only — Collapsible: PIN Preflight + Option A Settings/Cache Reset) */}
      {isAdmin && (
        <section id="factory-reset" className="bg-white rounded-xl border border-amber-200 shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('reset')}
            aria-expanded={activeSection === 'reset'}
            aria-controls="factory-reset-panel"
            className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-amber-50/40 transition"
          >
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" />
                <span>फॅक्टरी डेटा रीसेट व सुरक्षा PIN</span>
              </h3>
              <p className="text-sm text-gray-500 mt-0.5">
                Admin सुरक्षा PIN व्यवस्थापित करा किंवा मंडळ सेटिंग्ज व स्थानिक कॅशे डीफॉल्टवर आणा.
              </p>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-gray-500 shrink-0 transition-transform duration-200 ${
                activeSection === 'reset' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {activeSection === 'reset' && (
            <div id="factory-reset-panel" className="px-6 pb-6 pt-4 border-t border-amber-100 space-y-3">
              {/* Subtab 1: Admin Security PIN */}
              <div className="rounded-lg border border-amber-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleResetSubtab('pin')}
                  aria-expanded={activeResetSubtab === 'pin'}
                  aria-controls="factory-reset-subtab-pin"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-amber-50/30 hover:bg-amber-50/60 transition"
                >
                  <span className="text-sm font-semibold text-gray-900">Factory Reset सुरक्षा PIN</span>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                      activeResetSubtab === 'pin' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {activeResetSubtab === 'pin' && (
                  <div id="factory-reset-subtab-pin" className="border-t border-amber-100 p-4 bg-white">
                    <AdminPinPreflight />
                  </div>
                )}
              </div>

              {/* Subtab 2: Option A Settings & Local Cache Reset */}
              <div className="rounded-lg border border-amber-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleResetSubtab('cache')}
                  aria-expanded={activeResetSubtab === 'cache'}
                  aria-controls="factory-reset-subtab-cache"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-amber-50/30 hover:bg-amber-50/60 transition"
                >
                  <span className="text-sm font-semibold text-gray-900">सेटिंग्ज व स्थानिक कॅशे रीसेट</span>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                      activeResetSubtab === 'cache' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {activeResetSubtab === 'cache' && (
                  <div id="factory-reset-subtab-cache" className="border-t border-amber-100 bg-white p-5 space-y-4">
                    <p className="text-sm text-gray-600">
                      हा पर्याय फक्त <strong>मंडळ सेटिंग्ज डीफॉल्टवर</strong> (नाव, नोंदणी क्र., पत्ता, पेमेंट मोड, खाते प्रकार व अहवाल पर्याय) आणि{' '}
                      <strong>स्थानिक ब्राउझर कॅशे</strong> साफ करतो. Supabase cloud मधील कोणतेही व्यवहार, कार्यक्रम, सभासद यादी किंवा Audit Log delete केले जात नाहीत.
                    </p>

                    {resetNotice && (
                      <div
                        role={resetNotice.type === 'err' ? 'alert' : 'status'}
                        className={`p-3 rounded-lg border text-sm flex items-start gap-2 ${
                          resetNotice.type === 'ok'
                            ? 'bg-green-50 border-green-200 text-green-800'
                            : 'bg-red-50 border-red-200 text-red-800'
                        }`}
                      >
                        {resetNotice.type === 'ok' ? (
                          <CheckCircle className="w-4 h-4 mt-0.5 shrink-0 text-green-600" />
                        ) : (
                          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                        )}
                        <span>{resetNotice.text}</span>
                      </div>
                    )}

                    <form onSubmit={handleFactoryReset} className="space-y-4">
                      <label className="flex items-start gap-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={resetAck}
                          onChange={(e) => setResetAck(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          मला समजले आहे की हे फक्त मंडळ सेटिंग्ज आणि स्थानिक ब्राउझर कॅशे डीफॉल्टवर रीसेट करेल (cloud व्यवहार सुरक्षित राहतील).
                        </span>
                      </label>

                      <div>
                        <label htmlFor="factory-reset-phrase" className="block text-sm font-medium text-gray-700 mb-1">
                          पुष्टीसाठी खाली <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-semibold">RESET</code> टाइप करा
                        </label>
                        <input
                          id="factory-reset-phrase"
                          type="text"
                          value={resetPhrase}
                          onChange={(e) => setResetPhrase(e.target.value)}
                          placeholder="RESET"
                          className="w-full max-w-xs border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={!canRunFactoryReset || resetBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 transition disabled:opacity-50"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{resetBusy ? 'रीसेट होत आहे…' : 'सेटिंग्ज व स्थानिक कॅशे रीसेट करा'}</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default Settings;
