import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Settings as SettingsIcon,
  Save,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  DatabaseBackup,
  ClipboardCheck,
  Users,
  ShieldAlert,
  FileText,
  Sliders,
  User,
  Sparkles,
  Languages,
  KeyRound,
  Wifi,
  WifiOff,
  MapPin,
  Moon,
  Sun,
  LockKeyhole,
  LogOut,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AccountingScope, MandalSettings, PaymentMode } from '../types/Transaction';
import { getCloudSettings, saveCloudSettings, CLOUD_DEFAULT_SETTINGS } from '../services/cloudSettingsService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { clearAllAppData } from '../services/clearDataService';
import { supabase } from '../lib/supabase';
import { clearOfflineCache } from '../utils/offlineCache';
import { ProfileSettingsSection, type ProfileSubtabKey } from '../components/settings/ProfileSettingsSection';
import { AppUpdateNoticeSection } from '../components/settings/AppUpdateNoticeSection';
import { OfflineModeSettingsSection } from '../components/settings/OfflineModeSettingsSection';
import { ThemeSettingsSection } from '../components/settings/ThemeSettingsSection';
import { MandirMapPreview } from '../components/settings/MandirMapPreview';
import { LanguageSelector } from '../components/common/LanguageSelector';
import AdminPinPreflight from '../components/AdminPinPreflight';
import { usePinVerification } from '../contexts/PinVerificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { getThemeCopy } from '../utils/theme';
import { useOfflineAutoSavePreference, useOnlineStatus } from '../hooks/useOnlineStatus';
import { APP_LANGUAGE_OPTIONS } from '../utils/i18n';
import { getRolePermissions, type AppRole } from '../utils/rolePermissions';
import {
  DEFAULT_MANDIR_MAP_URL,
  isValidGoogleMapsUrl,
  loadSavedMapUrl,
  saveMapUrl,
} from '../utils/mandalMap';

type SettingsSectionKey = 'language' | 'theme' | 'offline' | 'profile' | 'updates' | 'admin' | 'mandal' | 'reset';

const isSettingsSectionKey = (v: string | null): v is SettingsSectionKey =>
  v === 'language' ||
  v === 'theme' ||
  v === 'offline' ||
  v === 'profile' ||
  v === 'updates' ||
  v === 'admin' ||
  v === 'mandal' ||
  v === 'reset';

interface SettingsRowButtonProps {
  id?: string;
  icon: React.ReactNode;
  label: string;
  meta?: string;
  onClick: () => void;
}

const SettingsRowButton: React.FC<SettingsRowButtonProps> = ({ id, icon, label, meta, onClick }) => (
  <button
    id={id}
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-5 px-4 py-3.5 text-left transition-colors hover:bg-[#F7F1E5] active:bg-[#EFE6D4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-maroon sm:px-6"
  >
    <span className="flex h-6 w-6 shrink-0 items-center justify-center text-[#3D2E25]">
      {icon}
    </span>
    <span className="flex-1 text-[15px] font-normal leading-snug text-[#241914] sm:text-base">
      {label}
    </span>
    {meta && (
      <span className="shrink-0 text-xs font-medium text-[#7A6352] sm:text-sm">{meta}</span>
    )}
  </button>
);

interface SettingsRowLinkProps {
  to: string;
  icon: React.ReactNode;
  label: string;
}

const SettingsRowLink: React.FC<SettingsRowLinkProps> = ({ to, icon, label }) => (
  <Link
    to={to}
    className="flex w-full items-center gap-5 px-4 py-3.5 text-left transition-colors hover:bg-[#F7F1E5] active:bg-[#EFE6D4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-maroon sm:px-6"
  >
    <span className="flex h-6 w-6 shrink-0 items-center justify-center text-[#3D2E25]">
      {icon}
    </span>
    <span className="flex-1 text-[15px] font-normal leading-snug text-[#241914] sm:text-base">
      {label}
    </span>
  </Link>
);

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [role, setRole] = useState<AppRole | null>(null);
  const perms = getRolePermissions(role);
  const isAdmin = perms.canEditMandalSettings;
  const isManager = perms.canManagePrograms;
  const [form, setForm] = useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const [mapUrl, setMapUrl] = useState<string>(() => loadSavedMapUrl());
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const { requirePin, openManagePinModal } = usePinVerification();
  const { language, strings: langStrings } = useLanguage();
  const signOut = async () => {
    clearOfflineCache();
    if (supabase) await supabase.auth.signOut();
  };
  const { isDark, toggleTheme } = useTheme();
  const themeCopy = getThemeCopy(language);
  const isOnline = useOnlineStatus();
  const [autoOfflineSave] = useOfflineAutoSavePreference();
  const currentLangLabel =
    APP_LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.nativeLabel ?? 'मराठी';

  const rawSection = searchParams.get('section');
  const activeSection: SettingsSectionKey | null = isSettingsSectionKey(rawSection) ? rawSection : null;
  const [activeResetSubtab, setActiveResetSubtab] = useState<'pin' | 'cache' | null>(null);
  const [activeProfileSubtab, setActiveProfileSubtab] = useState<ProfileSubtabKey | null>(null);

  const openSection = (key: SettingsSectionKey | null) => {
    if (key !== 'reset') setActiveResetSubtab(null);
    if (key !== 'profile') setActiveProfileSubtab(null);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (key) next.set('section', key);
      else next.delete('section');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Option A Settings + Local Browser Cache Reset state
  const [resetAck, setResetAck] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    getActiveMandalContext()
      .then((ctx) => {
        if (!active) return;
        setRole(ctx.role);
        if (ctx.role === 'admin' || ctx.role === 'sub_admin') {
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
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setRole(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavedMsg(null);
    const trimmedMapUrl = mapUrl.trim();
    if (trimmedMapUrl && !isValidGoogleMapsUrl(trimmedMapUrl)) {
      setErrors(['कृपया वैध Google Maps लोकेशन लिंक प्रविष्ट करा (उदा. https://maps.app.goo.gl/...).']);
      return;
    }
    const pinOk = await requirePin({ actionLabel: 'मंडळ व अहवाल सेटिंग्ज जतन करा' });
    if (!pinOk) return;
    try {
      const res = await saveCloudSettings(form);
      const savedLink = saveMapUrl(trimmedMapUrl || DEFAULT_MANDIR_MAP_URL);
      setMapUrl(savedLink);
      setErrors([]);
      setForm(res);
      setSavedMsg('मंडळ सेटिंग्ज व मंदिर लोकेशन यशस्वीरीत्या जतन केले.');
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
      setMapUrl(DEFAULT_MANDIR_MAP_URL);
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

  const resolvedSection: SettingsSectionKey | null =
    (activeSection === 'admin' || activeSection === 'mandal') && !isManager
      ? null
      : activeSection === 'reset' && !isAdmin
      ? null
      : activeSection;

  const pageTitle =
    resolvedSection === 'language'
      ? langStrings.sectionTitle
      : resolvedSection === 'theme'
      ? themeCopy.sectionTitle
      : resolvedSection === 'offline'
      ? 'ऑफलाइन मोड व ॲप इंस्टॉल'
      : resolvedSection === 'profile'
      ? activeProfileSubtab === 'identity'
        ? 'वैयक्तिक माहिती (नाव व मोबाईल)'
        : activeProfileSubtab === 'email'
        ? 'ईमेल बदला'
        : activeProfileSubtab === 'password'
        ? 'पासवर्ड बदला'
        : 'माझे प्रोफाइल'
      : resolvedSection === 'updates'
      ? 'ॲप आवृत्ती व अपडेट सूचना'
      : resolvedSection === 'admin'
      ? isAdmin
        ? 'Admin Data Management'
        : 'व्यवस्थापन दुवे (Co-Admin)'
      : resolvedSection === 'mandal'
      ? 'मंडळ व अहवाल सेटिंग्ज'
      : resolvedSection === 'reset'
      ? activeResetSubtab === 'pin'
        ? 'Factory Reset सुरक्षा PIN'
        : activeResetSubtab === 'cache'
        ? 'सेटिंग्ज व स्थानिक कॅशे रीसेट'
        : 'फॅक्टरी डेटा रीसेट व सुरक्षा PIN'
      : 'सेटिंग्ज';

  const handleBack = () => {
    if (resolvedSection === 'profile' && activeProfileSubtab) {
      setActiveProfileSubtab(null);
    } else if (resolvedSection === 'reset' && activeResetSubtab) {
      setActiveResetSubtab(null);
    } else if (resolvedSection) {
      openSection(null);
    } else {
      navigate('/');
    }
  };

  return (
    <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-gold-light/70 bg-white shadow-sm">
      {/* Minimal mobile-app style top bar with back arrow */}
      <header className="flex items-center gap-4 border-b border-stone-200/80 px-3 py-3.5 sm:px-5 sm:py-4">
        <button
          type="button"
          onClick={handleBack}
          aria-label={resolvedSection ? 'सेटिंग्जवर परत जा' : 'डॅशबोर्डवर परत जा'}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#241914] transition hover:bg-[#F4EDE0] active:bg-[#EAE0CC]"
        >
          <ArrowLeft className="h-6 w-6 stroke-[1.8]" aria-hidden="true" />
        </button>
        <h2 className="truncate text-xl font-bold tracking-tight text-[#241914]">{pageTitle}</h2>
      </header>

      {/* ── Root Settings List (clean icon + single label rows grouped by category) ── */}
      {resolvedSection === null ? (
        <nav aria-label="सेटिंग्ज सूची" className="pb-4">
          {/* Group 1: खाते (Account) */}
          <div className="pt-4">
            <h3 className="px-4 pb-2 text-base font-bold text-[#241914] sm:px-6 sm:text-lg">
              खाते
            </h3>
            <div className="space-y-0.5">
              <SettingsRowButton
                id="profile-settings"
                icon={<User className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label="माझे प्रोफाइल"
                onClick={() => openSection('profile')}
              />
              <SettingsRowButton
                id="language-settings"
                icon={<Languages className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label={langStrings.sectionTitle}
                meta={currentLangLabel}
                onClick={() => openSection('language')}
              />
              <div className="flex w-full items-center gap-3 px-4 py-2 transition-colors hover:bg-[#F7F1E5] sm:px-6">
                <button
                  id="theme-settings"
                  type="button"
                  onClick={() => openSection('theme')}
                  className="flex min-w-0 flex-1 items-center gap-5 py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center text-[#3D2E25]">
                    {isDark ? (
                      <Moon className="h-6 w-6 stroke-[1.6] text-[#F4CC6A]" aria-hidden="true" />
                    ) : (
                      <Sun className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />
                    )}
                  </span>
                  <span className="flex-1 truncate text-[15px] font-normal leading-snug text-[#241914] sm:text-base">
                    {themeCopy.rowLabel}
                  </span>
                  <span className="shrink-0 text-xs font-medium text-[#7A6352] sm:text-sm">
                    {isDark ? themeCopy.modeOn : themeCopy.modeOff}
                  </span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isDark}
                  aria-label={themeCopy.quickToggleLabel}
                  data-testid="settings-dark-theme-toggle"
                  onClick={toggleTheme}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon ${
                    isDark
                      ? 'border-[#F4CC6A] bg-[#F4CC6A]'
                      : 'border-[#C9BA9E] bg-[#E8DFCE]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full shadow-sm transition-transform ${
                      isDark
                        ? 'translate-x-6 bg-[#14100D]'
                        : 'translate-x-1 bg-white'
                    }`}
                  />
                </button>
              </div>
              <SettingsRowButton
                id="offline-mode-settings"
                icon={
                  isOnline ? (
                    <Wifi className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-6 w-6 stroke-[1.6] text-amber-700" aria-hidden="true" />
                  )
                }
                label="ऑफलाइन मोड व ॲप इंस्टॉल"
                meta={
                  !isOnline
                    ? 'ऑफलाइन'
                    : autoOfflineSave
                    ? language === 'en'
                      ? 'Online • Auto'
                      : language === 'hi'
                      ? 'ऑनलाइन • ऑटो'
                      : 'ऑनलाइन • ऑटो'
                    : 'ऑनलाइन'
                }
                onClick={() => openSection('offline')}
              />
              <SettingsRowButton
                id="app-update-notice"
                icon={<Sparkles className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label="ॲप आवृत्ती व अपडेट सूचना"
                onClick={() => openSection('updates')}
              />
            </div>
          </div>

          {/* Group 2: मंडळ व्यवस्थापन (Managers & Admins) */}
          {isManager && (
            <div className="mt-3 border-t border-stone-200/70 pt-4">
              <h3 className="px-4 pb-2 text-base font-bold text-[#241914] sm:px-6 sm:text-lg">
                मंडळ व्यवस्थापन
              </h3>
              <div className="space-y-0.5">
                <SettingsRowButton
                  id="mandal-report-settings"
                  icon={<SettingsIcon className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                  label="मंडळ व अहवाल सेटिंग्ज"
                  onClick={() => openSection('mandal')}
                />
                <SettingsRowButton
                  id="admin-data-management"
                  icon={<Sliders className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                  label={isAdmin ? 'Admin Data Management' : 'व्यवस्थापन दुवे (Co-Admin)'}
                  onClick={() => openSection('admin')}
                />
                <SettingsRowLink
                  to="/transactions"
                  icon={<ClipboardCheck className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                  label="जमा-खर्च व्यवस्थापन"
                />
                <SettingsRowLink
                  to="/members#user-accounts"
                  icon={<Users className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                  label="User Accounts व सभासद व्यवस्थापन"
                />
              </div>
            </div>
          )}

          {/* Group 3: सुरक्षा व डेटा (Admin Only) */}
          {isAdmin && (
            <div className="mt-3 border-t border-stone-200/70 pt-4">
              <h3 className="px-4 pb-2 text-base font-bold text-[#241914] sm:px-6 sm:text-lg">
                सुरक्षा व डेटा
              </h3>
              <div className="space-y-0.5">
                <SettingsRowLink
                  to="/backup"
                  icon={<DatabaseBackup className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                  label="Cloud Backup व Export"
                />
                <SettingsRowButton
                  id="factory-reset"
                  icon={<ShieldAlert className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                  label="फॅक्टरी डेटा रीसेट व सुरक्षा PIN"
                  onClick={() => openSection('reset')}
                />
              </div>
            </div>
          )}
          {/* Group 4: खाते व सुरक्षा (All Users) */}
          <div className="mt-3 border-t border-stone-200/70 pt-4">
            <h3 className="px-4 pb-2 text-base font-bold text-[#241914] sm:px-6 sm:text-lg">
              {language === 'en' ? 'Account & Security' : language === 'hi' ? 'खाता और सुरक्षा' : 'खाते व सुरक्षा'}
            </h3>
            <div className="space-y-0.5">
              <SettingsRowButton
                id="settings-manage-pin"
                icon={<LockKeyhole className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label={langStrings.pinButton}
                onClick={openManagePinModal}
              />
              <button
                id="settings-sign-out"
                type="button"
                onClick={signOut}
                className="flex w-full items-center gap-5 px-4 py-3.5 text-left transition-colors hover:bg-red-50/70 active:bg-red-100/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-maroon sm:px-6"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center text-maroon">
                  <LogOut className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />
                </span>
                <span className="flex-1 text-[15px] font-semibold leading-snug text-maroon sm:text-base">
                  {langStrings.signOut}
                </span>
              </button>
            </div>
          </div>
        </nav>
      ) : resolvedSection === 'language' ? (
        <section id="language-settings-page" className="space-y-4 p-4 sm:p-6">
          <p className="text-sm text-[#6B4F39]">{langStrings.sectionSubtitle}</p>
          <LanguageSelector variant="settings" />
        </section>
      ) : resolvedSection === 'theme' ? (
        <section id="theme-settings-page">
          <ThemeSettingsSection />
        </section>
      ) : resolvedSection === 'offline' ? (
        <section id="offline-mode-settings-page">
          <OfflineModeSettingsSection isManager={isManager} />
        </section>
      ) : resolvedSection === 'profile' ? (
        <section id="profile-settings-page">
          <ProfileSettingsSection
            isOpen
            onToggle={() => {}}
            embedded
            activeSubtab={activeProfileSubtab}
            onSelectSubtab={setActiveProfileSubtab}
          />
        </section>
      ) : resolvedSection === 'updates' ? (
        <section id="app-update-notice-page" className="space-y-4 p-4 sm:p-6">
          <p className="text-sm text-[#6B4F39]">सध्याची आवृत्ती व नवीनतम बदलांची माहिती.</p>
          <AppUpdateNoticeSection isOpen onToggle={() => {}} embedded />
        </section>
      ) : resolvedSection === 'admin' && isManager ? (
        <section id="admin-data-management-panel" className="pb-4">
          <div className="space-y-0.5 pt-2">
            {isAdmin && (
              <SettingsRowLink
                to="/backup"
                icon={<DatabaseBackup className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label="Cloud Backup व Export"
              />
            )}
            <SettingsRowLink
              to="/transactions"
              icon={<ClipboardCheck className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
              label="जमा-खर्च व्यवस्थापन"
            />
            <SettingsRowLink
              to="/members#user-accounts"
              icon={<Users className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
              label="User Accounts व सभासद व्यवस्थापन"
            />
          </div>
          <p className="px-4 pt-4 text-xs text-amber-800 sm:px-6">
            {isAdmin
              ? 'Cloud Backup, Factory Reset आणि आमंत्रण लिंक अधिकार फक्त मुख्य प्रशासकाकडे (Admin) आहेत.'
              : 'Cloud Backup व Factory Reset फक्त मुख्य प्रशासकासाठी (Admin) राखीव आहेत.'}
          </p>
        </section>
      ) : resolvedSection === 'mandal' && isManager ? (
        <section id="mandal-report-settings" className="p-4 sm:p-6">
          <form id="mandal-report-settings-panel" onSubmit={handleSave} className="space-y-5">
            <p className="text-sm text-[#6B4F39]">
              मंडळाची माहिती, डीफॉल्ट पेमेंट मोड/खाते प्रकार आणि PDF/Excel अहवाल पर्याय.
            </p>
            {loading && <p className="text-sm text-gray-500">सेटिंग्ज लोड होत आहेत…</p>}
            {!isAdmin && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                ही मंडळ सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.
              </p>
            )}

            {errors.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <ul className="list-inside list-disc">
                  {errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {savedMsg && (
              <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                <CheckCircle className="h-4 w-4 shrink-0 text-green-600" />
                <span>{savedMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  मंडळाचे नाव (PDF व Excel अहवाल शीर्षकासाठी) *
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  required
                  value={form.mandalName}
                  onChange={(e) => setForm({ ...form, mandalName: e.target.value })}
                  className="w-full rounded-lg border px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder="श्री सुंदरकांड मंडळ"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  नोंदणी क्रमांक (ऐच्छिक)
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.registrationNumber ?? ''}
                  onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                  className="w-full rounded-lg border px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder="उदा. MH/1234/2024"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  पत्ता / ठिकाण (ऐच्छिक)
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.address ?? ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-lg border px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder="शहर / गाव"
                />
              </div>
              <div className="sm:col-span-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="mandal-map-url-input"
                    className="flex items-center gap-1.5 text-sm font-medium text-gray-700"
                  >
                    <MapPin className="h-4 w-4 text-maroon" aria-hidden="true" />
                    <span>मंदिर Google Maps लोकेशन लिंक</span>
                  </label>
                  {isAdmin && mapUrl !== DEFAULT_MANDIR_MAP_URL && (
                    <button
                      type="button"
                      onClick={() => setMapUrl(DEFAULT_MANDIR_MAP_URL)}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-gold-light bg-cream px-2.5 py-1 text-xs font-medium text-maroon hover:bg-cream-deep transition"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>मूळ लिंक वापरा</span>
                    </button>
                  )}
                </div>
                <input
                  id="mandal-map-url-input"
                  type="url"
                  inputMode="url"
                  disabled={!isAdmin}
                  value={mapUrl}
                  onChange={(e) => setMapUrl(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border px-3 py-2 text-sm disabled:bg-gray-50"
                  placeholder={DEFAULT_MANDIR_MAP_URL}
                />
                <MandirMapPreview
                  mapUrl={mapUrl}
                  title={form.address?.trim() || form.mandalName || 'Hanuman Mandir'}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  डीफॉल्ट पेमेंट मोड (नवीन नोंदींसाठी)
                </label>
                <select
                  disabled={!isAdmin}
                  value={form.defaultPaymentMode}
                  onChange={(e) => setForm({ ...form, defaultPaymentMode: e.target.value as PaymentMode })}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm disabled:bg-gray-50"
                >
                  <option value="CASH">रोख (CASH)</option>
                  <option value="BANK">बँक (BANK)</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  डीफॉल्ट खाते प्रकार (नवीन नोंदींसाठी)
                </label>
                <select
                  disabled={!isAdmin}
                  value={form.defaultScope}
                  onChange={(e) => setForm({ ...form, defaultScope: e.target.value as AccountingScope })}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm disabled:bg-gray-50"
                >
                  <option value="REGULAR">नियमित मंडळ (REGULAR)</option>
                  <option value="PROGRAM">कार्यक्रम (PROGRAM)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 border-t pt-3">
              <p className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                <FileText className="h-4 w-4 text-forest" />
                <span>अहवाल व Export पर्याय</span>
              </p>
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
                className="inline-flex items-center space-x-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>सेटिंग्ज जतन करा</span>
              </button>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={handleResetDefaults}
                className="inline-flex items-center space-x-2 rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-200 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                <span>डीफॉल्ट पुनर्संचयित करा</span>
              </button>
            </div>
          </form>
        </section>
      ) : resolvedSection === 'reset' && isAdmin ? (
        <section id="factory-reset">
          {activeResetSubtab === 'pin' ? (
            <div id="factory-reset-subtab-pin" className="p-4 sm:p-6">
              <AdminPinPreflight />
            </div>
          ) : activeResetSubtab === 'cache' ? (
            <div id="factory-reset-subtab-cache" className="space-y-4 p-4 sm:p-6">
              <p className="text-sm text-gray-600">
                हा पर्याय फक्त <strong>मंडळ सेटिंग्ज डीफॉल्टवर</strong> (नाव, नोंदणी क्र., पत्ता, पेमेंट मोड, खाते प्रकार व अहवाल पर्याय) आणि{' '}
                <strong>स्थानिक ब्राउझर कॅशे</strong> साफ करतो. Supabase cloud मधील कोणतेही व्यवहार, कार्यक्रम, सभासद यादी किंवा Audit Log delete केले जात नाहीत.
              </p>

              {resetNotice && (
                <div
                  role={resetNotice.type === 'err' ? 'alert' : 'status'}
                  className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
                    resetNotice.type === 'ok'
                      ? 'border-green-200 bg-green-50 text-green-800'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {resetNotice.type === 'ok' ? (
                    <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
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
                  <label htmlFor="factory-reset-phrase" className="mb-1 block text-sm font-medium text-gray-700">
                    पुष्टीसाठी खाली <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-semibold">RESET</code> टाइप करा
                  </label>
                  <input
                    id="factory-reset-phrase"
                    type="text"
                    value={resetPhrase}
                    onChange={(e) => setResetPhrase(e.target.value)}
                    placeholder="RESET"
                    className="w-full max-w-xs rounded-lg border px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!canRunFactoryReset || resetBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-800 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>{resetBusy ? 'रीसेट होत आहे…' : 'सेटिंग्ज व स्थानिक कॅशे रीसेट करा'}</span>
                </button>
              </form>
            </div>
          ) : (
            <div id="factory-reset-panel" className="space-y-0.5 pb-4 pt-2">
              <SettingsRowButton
                icon={<KeyRound className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label="Factory Reset सुरक्षा PIN"
                onClick={() => setActiveResetSubtab('pin')}
              />
              <SettingsRowButton
                icon={<RotateCcw className="h-6 w-6 stroke-[1.6]" aria-hidden="true" />}
                label="सेटिंग्ज व स्थानिक कॅशे रीसेट"
                onClick={() => setActiveResetSubtab('cache')}
              />
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
};

export default Settings;
