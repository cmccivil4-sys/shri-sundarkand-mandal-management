import React, { FormEvent, useEffect, useState } from 'react';
import { User, Mail, KeyRound, Save, CheckCircle, AlertCircle, ChevronDown } from 'lucide-react';
import {
  changeProfilePassword,
  getCurrentUserProfile,
  requestProfileEmailChange,
  updateProfileIdentity,
} from '../../services/cloudProfileService';
import { usePinVerification } from '../../contexts/PinVerificationContext';

type SectionNotice = { type: 'ok' | 'err'; text: string } | null;
type ProfileSubtabKey = 'identity' | 'email' | 'password';

interface ProfileSettingsSectionProps {
  isOpen: boolean;
  onToggle: () => void;
  embedded?: boolean;
}

export const ProfileSettingsSection: React.FC<ProfileSettingsSectionProps> = ({
  isOpen,
  onToggle,
  embedded = false,
}) => {
  const [activeSubtab, setActiveSubtab] = useState<ProfileSubtabKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<'admin' | 'sub_admin' | 'member' | 'user' | null>(null);
  const [currentEmail, setCurrentEmail] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');

  // Profile name & mobile
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [identityBusy, setIdentityBusy] = useState(false);
  const [identityNotice, setIdentityNotice] = useState<SectionNotice>(null);

  // Email change
  const [newEmail, setNewEmail] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailNotice, setEmailNotice] = useState<SectionNotice>(null);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<SectionNotice>(null);
  const { requirePin } = usePinVerification();

  useEffect(() => {
    let active = true;
    getCurrentUserProfile()
      .then((profile) => {
        if (!active) return;
        setFullName(profile.fullName);
        setPhone(profile.phone);
        setCurrentEmail(profile.email);
        setPendingEmail(profile.pendingEmail);
        setRole(profile.role);
      })
      .catch((error) => {
        if (!active) return;
        setIdentityNotice({
          type: 'err',
          text: error instanceof Error ? error.message : 'प्रोफाइल माहिती लोड करता आली नाही.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) setActiveSubtab(null);
  }, [isOpen]);

  const toggleSubtab = (key: ProfileSubtabKey) => {
    setActiveSubtab((prev) => (prev === key ? null : key));
  };

  const handleIdentitySave = async (e: FormEvent) => {
    e.preventDefault();
    setIdentityNotice(null);
    const pinOk = await requirePin({ actionLabel: 'प्रोफाइल नाव व मोबाईल बदला' });
    if (!pinOk) return;
    setIdentityBusy(true);
    try {
      const updated = await updateProfileIdentity({ fullName, phone });
      setFullName(updated.fullName);
      setPhone(updated.phone);
      setIdentityNotice({
        type: 'ok',
        text: 'प्रोफाइल नाव आणि मोबाईल क्रमांक यशस्वीरीत्या जतन केले.',
      });
    } catch (error) {
      setIdentityNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'प्रोफाइल माहिती जतन करता आली नाही.',
      });
    } finally {
      setIdentityBusy(false);
    }
  };

  const handleEmailChange = async (e: FormEvent) => {
    e.preventDefault();
    setEmailNotice(null);
    const pinOk = await requirePin({ actionLabel: 'लॉगिन ईमेल बदला' });
    if (!pinOk) return;
    setEmailBusy(true);
    try {
      const res = await requestProfileEmailChange(newEmail);
      setCurrentEmail(res.email);
      setPendingEmail(res.pendingEmail);
      setNewEmail('');
      setEmailNotice({
        type: 'ok',
        text: `ईमेल बदलण्याची विनंती पाठवली आहे (${res.pendingEmail}). नवीन ईमेल (आणि आवश्यक असल्यास सध्याच्या ईमेल) मधील verification link वर क्लिक केल्यानंतर ईमेल बदलेल.`,
      });
    } catch (error) {
      setEmailNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'ईमेल बदलता आला नाही.',
      });
    } finally {
      setEmailBusy(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordNotice(null);
    const pinOk = await requirePin({ actionLabel: 'लॉगिन पासवर्ड बदला' });
    if (!pinOk) return;
    setPasswordBusy(true);
    try {
      await changeProfilePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice({
        type: 'ok',
        text: 'पासवर्ड यशस्वीरीत्या बदलला गेला.',
      });
    } catch (error) {
      setPasswordNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'पासवर्ड बदलता आला नाही.',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const renderNotice = (notice: SectionNotice) => {
    if (!notice) return null;
    return (
      <div
        role={notice.type === 'err' ? 'alert' : 'status'}
        className={`p-3 rounded-lg border text-sm flex items-start gap-2 ${
          notice.type === 'ok'
            ? 'bg-green-50 border-green-200 text-green-800'
            : 'bg-red-50 border-red-200 text-red-800'
        }`}
      >
        {notice.type === 'ok' ? (
          <CheckCircle className="w-4 h-4 mt-0.5 shrink-0 text-green-600" />
        ) : (
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
        )}
        <span className="break-words">{notice.text}</span>
      </div>
    );
  };

  const panelContent = (
    <div id="profile-edit-panel" className={embedded ? 'space-y-3' : 'px-6 pb-6 pt-4 border-t space-y-3'}>
      {embedded && role && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-900">
            प्रवेश स्तर:{' '}
            {role === 'admin'
              ? 'प्रशासक (Admin)'
              : role === 'sub_admin'
              ? 'सह-प्रशासक (Co-Admin)'
              : role === 'member'
              ? 'सभासद (Member)'
              : 'वापरकर्ता (User)'}
          </span>
        </div>
      )}
      {loading ? (
        <p className="text-sm text-gray-500">प्रोफाइल माहिती लोड होत आहे…</p>
          ) : (
            <div className="space-y-3">
              {/* Subtab 1: Name & Mobile */}
              <div className="rounded-lg border bg-gray-50/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSubtab('identity')}
                  aria-expanded={activeSubtab === 'identity'}
                  aria-controls="profile-subtab-identity"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 transition"
                >
                  <span className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                    <User className="w-4 h-4 text-forest shrink-0" />
                    <span>वैयक्तिक माहिती (नाव व मोबाईल)</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                      activeSubtab === 'identity' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {activeSubtab === 'identity' && (
                  <form id="profile-subtab-identity" onSubmit={handleIdentitySave} className="space-y-4 border-t bg-white p-4">
                    {renderNotice(identityNotice)}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="profile-full-name" className="block text-sm font-medium text-gray-700 mb-1">
                          पूर्ण नाव *
                        </label>
                        <input
                          id="profile-full-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="आपले पूर्ण नाव"
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-phone" className="block text-sm font-medium text-gray-700 mb-1">
                          मोबाईल क्रमांक (ऐच्छिक)
                        </label>
                        <input
                          id="profile-phone"
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="उदा. 9876543210 किंवा +919876543210"
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                        <p className="mt-1 text-xs text-gray-500">
                          १०-अंकी भारतीय (6–9) किंवा E.164 क्रमांक. Auth user_metadata मध्ये सुरक्षित जतन होतो.
                        </p>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={identityBusy}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-forest text-white rounded-lg hover:bg-amber-800 text-sm font-medium transition disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{identityBusy ? 'जतन होत आहे…' : 'नाव व मोबाईल जतन करा'}</span>
                    </button>
                  </form>
                )}
              </div>

              {/* Subtab 2: Email Change */}
              <div className="rounded-lg border bg-gray-50/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSubtab('email')}
                  aria-expanded={activeSubtab === 'email'}
                  aria-controls="profile-subtab-email"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 transition"
                >
                  <span className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                    <Mail className="w-4 h-4 text-gray-600 shrink-0" />
                    <span>ईमेल बदला</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                      activeSubtab === 'email' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {activeSubtab === 'email' && (
                  <form id="profile-subtab-email" onSubmit={handleEmailChange} className="space-y-4 border-t bg-white p-4">
                    {renderNotice(emailNotice)}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="profile-current-email" className="block text-sm font-medium text-gray-700 mb-1">
                          सध्याचा ईमेल
                        </label>
                        <input
                          id="profile-current-email"
                          type="email"
                          readOnly
                          value={currentEmail}
                          className="w-full border rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-600"
                        />
                        {pendingEmail && pendingEmail !== currentEmail && (
                          <p className="mt-1 text-xs text-amber-800">
                            प्रलंबित ईमेल पडताळणी: {pendingEmail}
                          </p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="profile-new-email" className="block text-sm font-medium text-gray-700 mb-1">
                          नवीन ईमेल पत्ता *
                        </label>
                        <input
                          id="profile-new-email"
                          type="email"
                          required
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder="new-email@example.com"
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={emailBusy}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-amber-700 text-white rounded-lg hover:bg-amber-800 text-sm font-medium transition disabled:opacity-50"
                    >
                      <Mail className="w-4 h-4" />
                      <span>{emailBusy ? 'पाठवत आहे…' : 'ईमेल बदल विनंती पाठवा'}</span>
                    </button>
                  </form>
                )}
              </div>

              {/* Subtab 3: Password Change */}
              <div className="rounded-lg border bg-gray-50/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSubtab('password')}
                  aria-expanded={activeSubtab === 'password'}
                  aria-controls="profile-subtab-password"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 transition"
                >
                  <span className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-gray-600 shrink-0" />
                    <span>पासवर्ड बदला</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                      activeSubtab === 'password' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {activeSubtab === 'password' && (
                  <form id="profile-subtab-password" onSubmit={handlePasswordChange} className="space-y-4 border-t bg-white p-4">
                    {renderNotice(passwordNotice)}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="profile-current-password" className="block text-sm font-medium text-gray-700 mb-1">
                          सध्याचा पासवर्ड *
                        </label>
                        <input
                          id="profile-current-password"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-new-password" className="block text-sm font-medium text-gray-700 mb-1">
                          नवीन पासवर्ड *
                        </label>
                        <input
                          id="profile-new-password"
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-confirm-password" className="block text-sm font-medium text-gray-700 mb-1">
                          पासवर्ड पुष्टी करा *
                        </label>
                        <input
                          id="profile-confirm-password"
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={passwordBusy}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-forest text-white rounded-lg hover:bg-amber-800 text-sm font-medium transition disabled:opacity-50"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>{passwordBusy ? 'बदलत आहे…' : 'पासवर्ड बदला'}</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
    </div>
  );

  if (embedded) {
    return (
      <div id="profile-edit" className="space-y-3">
        {panelContent}
      </div>
    );
  }

  return (
    <section id="profile-edit" className="bg-white rounded-xl border shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls="profile-edit-panel"
        className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-gray-50 transition"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <User className="w-5 h-5 text-forest shrink-0" />
              <span>प्रोफाइल संपादन</span>
            </h3>
            {role && (
              <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                {role === 'admin'
                  ? 'प्रशासक (Admin)'
                  : role === 'sub_admin'
                  ? 'सह-प्रशासक (Co-Admin)'
                  : role === 'member'
                  ? 'सभासद (Member)'
                  : 'वापरकर्ता (User)'}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 mt-0.5">
            नाव, मोबाईल क्रमांक, लॉगिन ईमेल आणि पासवर्ड बदला.
          </p>
        </div>
        <ChevronDown
          className={`w-5 h-5 text-gray-500 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && panelContent}
    </section>
  );
};
