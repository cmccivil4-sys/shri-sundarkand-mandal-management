import React, { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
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
    setMembership(data);
  }, []);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!alive) return;
      if (error) setNotice({ type: 'err', text: error.message });
      setSession(data.session);
      if (data.session) {
        const holdRecovery = shouldHoldInRecoveryMode({
          isRecoveryActive: isPasswordRecoveryRef.current,
          otpInFlight: recoveryOtpInFlightRef.current,
          persistedFlag: hasPersistedRecoveryFlag(),
          recoveryUrl: isRecoveryUrl(window.location.search, window.location.hash),
        });
        if (holdRecovery) {
          activateRecoveryState();
        } else {
          await loadMembership(data.session.user.id);
        }
      } else {
        clearRecoveryState();
      }
      if (alive) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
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
          options: { data: { full_name: fullName.trim() }, emailRedirectTo: window.location.href }
        });
        if (error) throw error;
        if (!data.session) {
          setOtp('');
          setOtpPurpose('signup');
          setAuthView('verify-otp');
          setMessage('नोंदणी यशस्वी. तुमच्या ईमेलवर पाठवलेला 6 अंकी OTP येथे टाका.', 'ok');
        }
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
    if (!trimmedEmail || !trimmedOtp) {
      setMessage('कृपया ईमेल आणि ईमेलमध्ये आलेला OTP कोड प्रविष्ट करा.', 'err');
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
      <div className="min-h-screen bg-gray-50 grid place-items-center p-4">
        <form onSubmit={onSubmitHandler} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-gray-200 space-y-4">
          <div>
            <p className="text-sm text-amber-700 font-semibold">श्री सुंदरकांड मंडळ</p>
            <h1 className="text-2xl font-bold text-gray-900">हिशोब व्यवस्थापन</h1>
            <p className="text-sm text-gray-600 mt-1">{subtitle}</p>
          </div>

          {activeView === 'login' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl bg-amber-50 p-2" role="tablist" aria-label="मंडळ प्रवेश पर्याय">
              <button type="button" role="tab" aria-selected={startTab === 'login'} onClick={() => { setStartTab('login'); setMode('signin'); setMessage(''); }} className={`rounded-lg px-3 py-3 text-sm font-semibold border ${startTab === 'login' ? 'bg-amber-700 text-white border-amber-700' : 'bg-white text-amber-900 border-amber-200'}`}>मंडळात लॉग इन</button>
              <button type="button" role="tab" aria-selected={startTab === 'register'} onClick={() => { setStartTab('register'); setMode('signup'); setMessage(''); }} className={`rounded-lg px-3 py-3 text-sm font-semibold border ${startTab === 'register' ? 'bg-amber-700 text-white border-amber-700' : 'bg-white text-amber-900 border-amber-200'}`}>मंडळात नोंदणी</button>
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
                className="mt-1 w-full rounded-lg border p-3"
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
                className="mt-1 w-full rounded-lg border p-3"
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
                value={otp}
                onChange={e => setOtp(e.target.value)}
                placeholder="ईमेलमधील OTP कोड प्रविष्ट करा"
                className="mt-1 w-full rounded-lg border p-3 tracking-widest"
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

          <button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 font-semibold disabled:opacity-50">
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
              className="w-full text-sm text-amber-800"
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
        </form>
      </div>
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

