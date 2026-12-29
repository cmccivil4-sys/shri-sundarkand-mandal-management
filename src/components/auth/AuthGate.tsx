import React, { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { useLanguage, type AppLanguage } from '../../contexts/LanguageContext';
import {
  hasPersistedRecoveryFlag,
  isRecoveryUrl,
  setPersistedRecoveryFlag,
  shouldHoldInRecoveryMode,
  validateNewPasswordPair,
} from '../../utils/passwordRecovery';

type Membership = { mandal_id: string; role: string; is_active: boolean };
type AuthView = 'login' | 'forgot' | 'verify-otp' | 'reset';
type OtpPurpose = 'signup' | 'recovery';
type AuthNotice = { type: 'ok' | 'err'; text: string } | null;

export const AuthGate: React.FC<{ children: ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const { language, setLanguage, t } = useLanguage();
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [startTab, setStartTab] = useState<'login' | 'register' | 'primary'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>('recovery');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authView, setAuthView] = useState<AuthView>(() =>
    hasPersistedRecoveryFlag() || isRecoveryUrl(window.location.search, window.location.hash)
      ? 'reset'
      : 'login'
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() =>
    hasPersistedRecoveryFlag() || isRecoveryUrl(window.location.search, window.location.hash)
  );
  const [fullName, setFullName] = useState('');
  const [mandalName, setMandalName] = useState('श्री सुंदरकांड मंडळ');
  const [address, setAddress] = useState('');
  const [notice, setNotice] = useState<AuthNotice>(null);
  const inviteProcessing = useRef(false);
  const recoveryOtpInFlightRef = useRef(false);
  const isPasswordRecoveryRef = useRef(isPasswordRecovery);

  const setMessage = (text: string, type: 'ok' | 'err' = 'err') => {
    setNotice(text ? { type, text } : null);
  };

  const activateRecoveryState = useCallback(() => {
    setPersistedRecoveryFlag(true);
    isPasswordRecoveryRef.current = true;
    setIsPasswordRecovery(true);
    setAuthView('reset');
    setMembership(null);
  }, []);

  const clearRecoveryState = useCallback(() => {
    setPersistedRecoveryFlag(false);
    isPasswordRecoveryRef.current = false;
    recoveryOtpInFlightRef.current = false;
    setIsPasswordRecovery(false);
  }, []);

  const loadMembership = useCallback(async (userId: string) => {
    if (!supabase) return;
    const inviteToken = new URLSearchParams(window.location.search).get('invite');
    if (inviteToken) {
      if (inviteProcessing.current) return;
      inviteProcessing.current = true;
      try {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inviteToken));
        const tokenHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
        const { error: inviteError } = await supabase.rpc('accept_invitation', { p_token_hash: tokenHash });
        if (inviteError) throw inviteError;
        window.history.replaceState({}, document.title, window.location.pathname);
        setNotice({ type: 'ok', text: 'मंडळाचे सदस्यत्व यशस्वीरीत्या स्वीकारले.' });
      } catch (inviteError) {
        setNotice({
          type: 'err',
          text: inviteError instanceof Error ? inviteError.message : 'Invitation स्वीकारता आले नाही.',
        });
      } finally {
        inviteProcessing.current = false;
      }
    }
    const { data, error } = await supabase
      .from('mandal_members')
      .select('mandal_id, role, is_active')
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle();
    if (error) {
      setNotice({ type: 'err', text: error.message });
      setMembership(null);
      return;
    }
    if (data) {
      setMembership(data);
      return;
    }
    // Approved User accounts intentionally have no mandal_members row.
    const { data: contextData, error: contextError } = await supabase.rpc('get_current_mandal_context');
    const context = Array.isArray(contextData) ? contextData[0] : contextData;
    if (!contextError && context?.mandal_id && context.role === 'user') {
      setMembership({ mandal_id: context.mandal_id, role: 'user', is_active: true });
      return;
    }
    setMembership(null);
  }, []);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!alive) return;
      if (error) setNotice({ type: 'err', text: error.message });
      if (data.session) {
        const holdRecovery = shouldHoldInRecoveryMode({
          isRecoveryActive: isPasswordRecoveryRef.current,
          otpInFlight: recoveryOtpInFlightRef.current,
          persistedFlag: hasPersistedRecoveryFlag(),
          recoveryUrl: isRecoveryUrl(window.location.search, window.location.hash),
        });
        const hasInvite = new URLSearchParams(window.location.search).has('invite');
        if (holdRecovery) {
          setSession(data.session);
          activateRecoveryState();
        } else if (hasInvite) {
          // Keep invitation links usable for an already authenticated invitee.
          setSession(data.session);
          await loadMembership(data.session.user.id);
        } else {
          // Keep the existing authenticated session until the user explicitly signs out.
          setSession(data.session);
          await loadMembership(data.session.user.id);
        }
      } else {
        setSession(null);
        clearRecoveryState();
      }
      if (alive) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // getSession() handles INITIAL_SESSION so we can decide whether to show the welcome tabs.
      if (event === 'INITIAL_SESSION') return;
      setSession(nextSession);
      if (!nextSession || event === 'SIGNED_OUT') {
        clearRecoveryState();
        setMembership(null);
        return;
      }
      const holdRecovery = shouldHoldInRecoveryMode({
        event,
        isRecoveryActive: isPasswordRecoveryRef.current,
        otpInFlight: recoveryOtpInFlightRef.current,
        persistedFlag: hasPersistedRecoveryFlag(),
        recoveryUrl: isRecoveryUrl(window.location.search, window.location.hash),
      });
      if (holdRecovery) {
        activateRecoveryState();
        return;
      }
      // Defer Supabase queries until the auth event callback has returned.
      Promise.resolve().then(() => loadMembership(nextSession.user.id));
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [activateRecoveryState, clearRecoveryState, loadMembership]);

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage('');
    try {
      clearRecoveryState();
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() } }
        });
        if (error) throw error;
        // Email confirmation must be enabled in Supabase. If signup returns a session
        // immediately, confirmation is disabled and the OTP gate would be bypassed.
        if (data.session) {
          await supabase.auth.signOut();
          throw new Error('Signup OTP सुरू करण्यासाठी Supabase Authentication मध्ये Confirm email सक्षम करा. त्यानंतर पुन्हा नोंदणी करा.');
        }
        setOtp('');
        setOtpPurpose('signup');
        setAuthView('verify-otp');
        setMessage('नोंदणीची विनंती स्वीकारली. ईमेलवर आलेला 6 अंकी OTP टाकून खाते पडताळा.', 'ok');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Authentication failed.', 'err');
    } finally { setBusy(false); }
  };

  const requestPasswordReset = async (event?: FormEvent) => {
    if (event) event.preventDefault();
    if (!supabase) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setMessage('कृपया नोंदणीकृत ईमेल पत्ता प्रविष्ट करा.', 'err');
      return;
    }
    setBusy(true); setMessage('');
    try {
      const redirectTo = `${window.location.origin}/update-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, { redirectTo });
      if (error) throw error;
      setOtp('');
      setAuthView('verify-otp');
      setMessage('ईमेलवर पासवर्ड रीसेट OTP कोड पाठवला आहे. ईमेल तपासा आणि खाली OTP प्रविष्ट करा.', 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Reset email पाठवता आला नाही.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const verifyRecoveryOtp = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const trimmedEmail = email.trim();
    const trimmedOtp = otp.trim();
    if (!trimmedEmail || !/^\\d{6}$/.test(trimmedOtp)) {
      setMessage('कृपया योग्य ईमेल आणि 6 अंकी OTP कोड प्रविष्ट करा.', 'err');
      return;
    }
    setBusy(true); setMessage('');
    recoveryOtpInFlightRef.current = true;
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: trimmedOtp,
        type: otpPurpose,
      });
      if (error || !data.session) {
        throw error ?? new Error('अवैध किंवा कालबाह्य OTP. कृपया पुन्हा तपासा.');
      }
      if (otpPurpose === 'recovery') {
        activateRecoveryState();
        setSession(data.session);
        setOtp('');
        setNewPassword('');
        setConfirmPassword('');
        setMessage('OTP पडताळणी यशस्वी झाली. आता नवीन पासवर्ड सेट करा.', 'ok');
      } else {
        setOtp('');
        setAuthView('login');
        setMode('signin');
        setPassword('');
        setMessage('ईमेल पडताळणी यशस्वी झाली. आता आपल्या ईमेल व पासवर्डने Sign in करा.', 'ok');
      }
    } catch (error) {
      if (otpPurpose === 'recovery') clearRecoveryState();
      setMessage(error instanceof Error ? error.message : 'OTP पडताळणी अयशस्वी झाली.', 'err');
    } finally {
      recoveryOtpInFlightRef.current = false;
      setBusy(false);
    }
  };

  const resendSignupOtp = async () => {
    if (!supabase) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setMessage('कृपया ईमेल पत्ता प्रविष्ट करा.', 'err');
      return;
    }
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: trimmedEmail });
      if (error) throw error;
      setMessage('नवीन OTP ईमेलवर पाठवला आहे. Inbox आणि Spam तपासा.', 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'OTP पुन्हा पाठवता आला नाही.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const submitNewPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const validationError = validateNewPasswordPair(newPassword, confirmPassword);
    if (validationError) {
      setMessage(validationError, 'err');
      return;
    }
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      await supabase.auth.signOut();
      clearRecoveryState();
      setSession(null);
      setMembership(null);
      setNewPassword('');
      setConfirmPassword('');
      setOtp('');
      setPassword('');
      setMode('signin');
      setAuthView('login');
      setMessage('पासवर्ड यशस्वीरीत्या बदलला. कृपया नवीन पासवर्डने Sign in करा.', 'ok');
      navigate('/', { replace: true });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'पासवर्ड बदलता आला नाही.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const cancelRecoveryToLogin = async () => {
    setBusy(true);
    try {
      if (supabase && session) {
        await supabase.auth.signOut();
      }
    } finally {
      clearRecoveryState();
      setSession(null);
      setMembership(null);
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setMode('signin');
      setAuthView('login');
      setMessage('');
      setBusy(false);
      navigate('/', { replace: true });
    }
  };

  const bootstrap = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.rpc('bootstrap_mandal', {
        p_mandal_name: mandalName.trim(),
        p_registration_number: null,
        p_address: address.trim() || null,
        p_max_members: 5
      });
      if (error) throw error;
      await loadMembership(session!.user.id);
      setMessage(data ? 'मंडळाची प्राथमिक नोंदणी पूर्ण झाली.' : 'Mandal setup completed.', 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Mandal setup failed.', 'err');
    } finally { setBusy(false); }
  };

  if (!supabase) return <div className="min-h-screen grid place-items-center p-6"><div className="max-w-lg rounded-xl bg-white p-6 shadow"><h1 className="text-xl font-bold">Supabase configuration missing</h1><p className="mt-2 text-sm text-gray-600">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the app environment. Local-only mode is disabled to protect financial records.</p></div></div>;
  if (loading) return <div className="min-h-screen grid place-items-center text-gray-600">लोड होत आहे…</div>;

  const activeView: AuthView =
    isPasswordRecovery && session ? 'reset' : authView === 'reset' ? 'forgot' : authView;

  if (!session || isPasswordRecovery) {
    const subtitle =
      activeView === 'forgot'
        ? 'नोंदणीकृत ईमेलवर पासवर्ड रीसेट OTP कोड पाठवू.'
        : activeView === 'verify-otp'
        ? otpPurpose === 'signup'
          ? 'नोंदणी पूर्ण करण्यासाठी ईमेलमध्ये आलेला 6 अंकी OTP प्रविष्ट करा.'
          : 'ईमेलमध्ये आलेला OTP कोड प्रविष्ट करून पडताळणी करा.'
        : activeView === 'reset'
        ? 'OTP पडताळणी पूर्ण झाली आहे. कृपया नवीन पासवर्ड सेट करा.'
        : mode === 'signin'
        ? 'आपल्या खात्यात प्रवेश करा.'
        : 'नवीन खाते तयार करा.';

    const onSubmitHandler =
      activeView === 'forgot'
        ? requestPasswordReset
        : activeView === 'verify-otp'
        ? verifyRecoveryOtp
        : activeView === 'reset'
        ? submitNewPassword
        : submitAuth;

    return (
      <div className="relative min-h-screen overflow-hidden bg-[#f6ead4] px-4 py-8 sm:px-6 lg:px-10"><div className="pointer-events-none absolute inset-0 opacity-70 bg-[radial-gradient(circle_at_10%_15%,rgba(197,119,35,0.18)_0_2px,transparent_3px),radial-gradient(circle_at_90%_80%,rgba(128,32,42,0.13)_0_2px,transparent_3px),linear-gradient(135deg,#fbf3e5,#f0dfc4)]"/><div className="pointer-events-none absolute inset-3 rounded-[2rem] border border-[#b77932]/35 sm:inset-5"/><div className="relative mx-auto grid min-h-[calc(100vh-4rem)] w-full max-w-6xl items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden lg:flex flex-col justify-center px-8 text-[#fff4df]"><div className="mb-7 flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#e7bd70] bg-[#6f1828] text-5xl text-[#ffe4a8] shadow-2xl shadow-[#4b101b]/40 ring-8 ring-[#d79a43]/15">ॐ</div><p className="mb-3 text-xs font-bold uppercase tracking-[0.35em] text-[#f2c879]">॥ श्री सुंदरकांड मंडळ ॥</p><h2 className="max-w-xl text-5xl font-bold leading-tight">भक्ती, सेवा आणि <span className="text-[#f2c879]">पारदर्शक व्यवस्थापन</span></h2><p className="mt-5 text-xl font-semibold tracking-wide text-[#f2c879]">॥ श्रीराम जय राम जय जय राम ॥</p><p className="mt-5 max-w-lg text-lg leading-8 text-[#fff0d5]/80">मंडळाचे सभासद, कार्यक्रम आणि आर्थिक नोंदी एका सुरक्षित व सोप्या डिजिटल व्यासपीठावर.</p><div className="mt-8 flex flex-wrap gap-3 text-sm text-[#ffe8bf]"><span className="rounded-full border border-[#e7bd70]/40 bg-[#6f1828]/50 px-4 py-2">सुरक्षित प्रवेश</span><span className="rounded-full border border-[#e7bd70]/40 bg-[#6f1828]/50 px-4 py-2">एकत्रित नोंदी</span><span className="rounded-full border border-[#e7bd70]/40 bg-[#6f1828]/50 px-4 py-2">भूमिकेनुसार परवानगी</span></div><div className="mt-12 flex items-center gap-3 text-[#e7bd70]"><span>✥</span><span className="h-px w-24 bg-[#e7bd70]/60"/><span>❖</span><span className="h-px w-24 bg-[#e7bd70]/60"/><span>✥</span></div></section><form onSubmit={onSubmitHandler} className="mx-auto w-full max-w-xl space-y-5 rounded-[1.6rem] border-2 border-[#c58a42] bg-[#fffaf0] p-6 shadow-[0_24px_70px_rgba(91,34,25,0.22)] ring-4 ring-[#e8c98f]/40 sm:p-9">
          <div>
            <div className="mb-2 flex justify-end">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#d9b777] bg-white px-3 py-2 text-xs text-[#6b4e3b]">
                <span>{t('भाषा')}</span>
                <select value={language} onChange={(e) => { void setLanguage(e.target.value as AppLanguage).catch(() => setMessage(t('भाषा जतन करता आली नाही.'))); }} aria-label={t('भाषा निवडा')} className="bg-transparent outline-none">
                  <option value="mr">मराठी</option><option value="hi">हिंदी</option><option value="en">English</option>
                </select>
              </label>
            </div>
            <div className="mb-3 flex items-center gap-3 lg:hidden"><div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#d4a34f] bg-[#741d2b] text-2xl text-[#ffe3a6] shadow-lg">ॐ</div><div><p className="text-xs font-bold tracking-[0.12em] text-[#7b1e2b]">॥ श्री सुंदरकांड मंडळ ॥</p><p className="text-xs text-[#9b6b38]">श्रीराम जय राम जय जय राम</p></div></div><p className="hidden text-xs font-bold uppercase tracking-[0.22em] text-[#8a2632] lg:block">॥ स्वागत आहे ॥</p>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#5f1825]">हिशोब व्यवस्थापन</h1>
            <p className="mt-2 text-sm leading-6 text-stone-500">{subtitle}</p>
          </div>

          {activeView === 'login' && (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#d9b777] bg-[#f2e4ca] p-1.5 sm:grid-cols-3" role="tablist" aria-label="मंडळ प्रवेश पर्याय">
              <button type="button" role="tab" aria-selected={startTab === 'login'} onClick={() => { setStartTab('login'); setMode('signin'); setMessage(''); }} className={`rounded-lg px-3 py-3 text-sm font-semibold border ${startTab === 'login' ? 'bg-gradient-to-r from-[#7a1f2c] to-[#a94d2c] text-[#fff3dc] border-[#7a1f2c] shadow-md shadow-amber-900/15' : 'border-transparent bg-transparent text-stone-600 hover:bg-white hover:text-[#76202c]'}`}>मंडळात लॉग इन</button>
              <button type="button" role="tab" aria-selected={startTab === 'register'} onClick={() => { setStartTab('register'); setMode('signup'); setMessage(''); }} className={`rounded-lg px-3 py-3 text-sm font-semibold border ${startTab === 'register' ? 'bg-[#7a1f2c] text-[#fff3dc] border-[#7a1f2c]' : 'bg-white text-amber-900 border-[#d9b777]'}`}>मंडळात नोंदणी</button>
              <button type="button" role="tab" aria-selected={startTab === 'primary'} onClick={() => { setStartTab('primary'); setMode('signup'); setMessage(''); }} className={`rounded-lg px-3 py-3 text-sm font-semibold border ${startTab === 'primary' ? 'bg-amber-700 text-white border-amber-700' : 'bg-white text-amber-900 border-amber-200'}`}>मंडळाची प्राथमिक नोंदणी</button>
            </div>
          )}

          {activeView === 'login' && startTab === 'primary' && mode === 'signup' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              नवीन मंडळाचा पहिला Administrator नोंदवण्यासाठी आधी आपले खाते तयार करा व ईमेल OTP पडताळा. त्यानंतर Sign in केल्यावर मंडळाचे नाव व पत्ता नोंदवण्याचा फॉर्म दिसेल.
            </div>
          )}

          {activeView === 'login' && mode === 'signup' && (
            <label className="block text-sm">
              पूर्ण नाव
              <input
                required
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-[#a64a2e] focus:ring-4 focus:ring-[#a64a2e]/10"
                autoComplete="name"
              />
            </label>
          )}

          {activeView !== 'reset' && (
            <label className="block text-sm">
              ईमेल
              <input
                required
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-amber-600 focus:ring-4 focus:ring-amber-600/10"
                autoComplete="email"
              />
            </label>
          )}

          {activeView === 'login' && (
            <label className="block text-sm">
              पासवर्ड
              <input
                required
                minLength={8}
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border p-3"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
            </label>
          )}

          {activeView === 'verify-otp' && (
            <label className="block text-sm">
              OTP कोड
              <input
                required
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\\D/g, '').slice(0, 6))}
                placeholder="6 अंकी OTP प्रविष्ट करा"
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-center text-xl tracking-[0.45em] text-stone-900 outline-none transition focus:border-amber-600 focus:ring-4 focus:ring-amber-600/10"
              />
            </label>
          )}

          {activeView === 'reset' && (
            <>
              <label className="block text-sm">
                नवीन पासवर्ड
                <input
                  required
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
              <label className="block text-sm">
                नवीन पासवर्ड पुन्हा टाका (Confirm Password)
                <input
                  required
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>
            </>
          )}

          {notice && (
            <p
              role={notice.type === 'err' ? 'alert' : 'status'}
              className={`text-sm break-words rounded-lg border p-2.5 ${
                notice.type === 'ok'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {notice.text}
            </p>
          )}

          <button disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-[#741d2b] via-[#8d2b2e] to-[#b45b2b] py-3.5 font-bold text-white shadow-lg shadow-amber-900/20 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50">
            {busy
              ? 'कृपया थांबा…'
              : activeView === 'forgot'
              ? 'OTP पाठवा'
              : activeView === 'verify-otp'
              ? 'OTP पडताळणी करा'
              : activeView === 'reset'
              ? 'नवीन पासवर्ड जतन करा'
              : mode === 'signin'
              ? 'Sign in'
              : 'Create account'}
          </button>

          {activeView === 'login' && mode === 'signin' && (
            <button
              type="button"
              onClick={() => {
                setAuthView('forgot');
                setMessage('');
              }}
              className="w-full text-sm text-[#76202c]"
            >
              पासवर्ड विसरलात?
            </button>
          )}

          {activeView === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setAuthView('verify-otp');
                setMessage('');
              }}
              className="w-full text-sm text-amber-800"
            >
              आधीच OTP मिळाला आहे? येथे प्रविष्ट करा
            </button>
          )}

          {activeView === 'verify-otp' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void (otpPurpose === 'signup' ? resendSignupOtp() : requestPasswordReset())}
              className="w-full text-sm text-amber-800 disabled:opacity-50"
            >
              पुन्हा OTP पाठवा
            </button>
          )}

          {activeView === 'reset' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void cancelRecoveryToLogin()}
              className="w-full text-sm text-amber-800 disabled:opacity-50"
            >
              Sign in कडे परत जा
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (activeView === 'forgot' || activeView === 'verify-otp') {
                  setAuthView('login');
                  setMode('signin');
                } else {
                  const nextMode = mode === 'signin' ? 'signup' : 'signin';
                  setMode(nextMode);
                  setStartTab(nextMode === 'signin' ? 'login' : 'register');
                }
                setMessage('');
              }}
              className="w-full text-sm text-amber-800"
            >
              {activeView === 'forgot' || activeView === 'verify-otp'
                ? 'Sign in कडे परत जा'
                : mode === 'signin'
                ? 'नवीन खाते तयार करा'
                : 'आधीच खाते आहे? Sign in'}
            </button>
          )}
        <p className="pt-1 text-center text-xs text-stone-400">॥ श्रीरामार्पणमस्तु ॥ • श्री सुंदरकांड मंडळ</p></form></div></div>
    );
  }

  if (!membership) return (
    <div className="min-h-screen bg-gray-50 grid place-items-center p-4">
      <form onSubmit={bootstrap} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-sm border border-gray-200 space-y-4">
        <h1 className="text-2xl font-bold">मंडळाची प्राथमिक नोंदणी</h1>
        <p className="text-sm text-gray-600">{new URLSearchParams(window.location.search).has('invite') ? 'आमंत्रण स्वीकारण्यासाठी आमंत्रित ईमेलने sign in करा. ईमेल verification आवश्यक आहे.' : 'या खात्यासाठी सक्रिय मंडळ सदस्यत्व आढळले नाही. फक्त नवीन मंडळाचा पहिला administrator येथे प्राथमिक नोंदणी करू शकतो. विद्यमान मंडळात सहभागी होण्यासाठी administrator कडून invitation link घ्या.'}</p>
        <label className="block text-sm">मंडळाचे नाव<input required value={mandalName} onChange={e=>setMandalName(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label>
        <label className="block text-sm">पत्ता (ऐच्छिक)<textarea value={address} onChange={e=>setAddress(e.target.value)} className="mt-1 w-full rounded-lg border p-3" rows={2}/></label>
        {notice && <p role="alert" className="text-sm text-rose-700 break-words">{notice.text}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 font-semibold disabled:opacity-50">{busy ? 'नोंदणी सुरू आहे…' : 'मंडळ नोंदणी करा'}</button>
        <button type="button" onClick={()=>supabase.auth.signOut()} className="w-full text-sm text-gray-600">Sign out</button>
      </form>
    </div>
  );

  return <>{children}</>;
};

