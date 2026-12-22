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
import {
  resolvePostAuthGateState,
  type AccessStatusResponse,
} from '../../utils/authAccessState';
import {
  BRAND_BANNER_SRC,
  BRAND_BANNER_WEBP_SRC,
  BRAND_TEXT,
  MandalLogo,
} from '../common/BrandAssets';

type Membership = { mandal_id: string; role: string; is_active: boolean };
type AuthView = 'login' | 'forgot' | 'verify-otp' | 'verify-signup-otp' | 'reset';
type AuthNotice = { type: 'ok' | 'err'; text: string } | null;

export const AuthGate: React.FC<{ children: ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [mandalInitialized, setMandalInitialized] = useState<boolean | null>(null);
  const [checkingAccessStatus, setCheckingAccessStatus] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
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
  const authFormRef = useRef<HTMLFormElement | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  const openAuthMode = (targetMode: 'signin' | 'signup') => {
    setAuthView('login');
    setMode(targetMode);
    setMessage('');
    window.requestAnimationFrame(() => {
      authFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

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
      setMandalInitialized(null);
      return;
    }

    if (data) {
      setMandalInitialized(true);
      setMembership(data);
      return;
    }

    setMembership(null);
    setCheckingAccessStatus(true);
    try {
      const { data: statusData, error: statusError } = await supabase.functions.invoke<AccessStatusResponse>(
        'manage-user-accounts',
        { body: { action: 'my_access_status' } }
      );
      if (!statusError && statusData) {
        setMandalInitialized(Boolean(statusData.hasMandal));
        if (statusData.isActive && statusData.mandalId && statusData.role !== 'user') {
          setMembership({
            mandal_id: statusData.mandalId,
            role: statusData.role,
            is_active: true,
          });
        }
      } else {
        setMandalInitialized(null);
      }
    } catch {
      setMandalInitialized(null);
    } finally {
      setCheckingAccessStatus(false);
    }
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
        setMembership(null);
        setMandalInitialized(null);
      }
      if (alive) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (!nextSession || event === 'SIGNED_OUT') {
        clearRecoveryState();
        setMembership(null);
        setMandalInitialized(null);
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

  useEffect(() => {
    if (!session || membership || isPasswordRecovery) return;
    const handleFocus = () => {
      void loadMembership(session.user.id);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [isPasswordRecovery, loadMembership, membership, session]);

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
        if (!data.session) {
          // Supabase intentionally returns a generic success for an email that
          // already has an account. Resend explicitly so an unconfirmed account
          // can receive its signup OTP; confirmed accounts should sign in instead.
          if (data.user?.identities?.length === 0) {
            const { error: resendError } = await supabase.auth.resend({
              type: 'signup',
              email: email.trim(),
            });
            if (resendError) {
              setMode('signin');
              setAuthView('login');
              setMessage(
                resendError.message.toLowerCase().includes('already confirmed')
                  ? 'या ईमेलवर खाते आधीपासून पडताळलेले आहे. कृपया Sign in करा किंवा पासवर्ड विसरलात? हा पर्याय वापरा.'
                  : `या ईमेलवर खाते आधीपासून आहे; OTP पाठवता आला नाही: ${resendError.message}`,
                'err'
              );
              return;
            }
          }
          setOtp('');
          setAuthView('verify-signup-otp');
          setMessage('नोंदणी OTP ईमेलवर पाठवला आहे. कृपया 6 अंकी OTP प्रविष्ट करून ईमेल पडताळा.', 'ok');
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Authentication failed.', 'err');
    } finally { setBusy(false); }
  };

  const verifySignupOtp = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const trimmedEmail = email.trim();
    const trimmedOtp = otp.trim();
    if (!trimmedEmail || !/^\d{6}$/.test(trimmedOtp)) {
      setMessage('कृपया ईमेलमध्ये आलेला 6 अंकी OTP प्रविष्ट करा.', 'err');
      return;
    }
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: trimmedOtp,
        type: 'signup',
      });
      if (error || !data.session) throw error ?? new Error('अवैध किंवा कालबाह्य OTP. पुन्हा प्रयत्न करा.');
      setOtp('');
      setMode('signin');
      setAuthView('login');
      setPassword('');
      setMessage('ईमेल पडताळणी यशस्वी झाली. आता आपल्या ईमेल व पासवर्डने Sign in करा.', 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'OTP पडताळणी अयशस्वी झाली.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const resendSignupOtp = async () => {
    if (!supabase) return;
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
      if (error) throw error;
      setMessage('नवीन OTP ईमेलवर पाठवला आहे.', 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'OTP पुन्हा पाठवता आला नाही.', 'err');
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
        type: 'recovery',
      });
      if (error || !data.session) {
        throw error ?? new Error('अवैध किंवा कालबाह्य OTP. कृपया पुन्हा तपासा.');
      }
      activateRecoveryState();
      setSession(data.session);
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('OTP पडताळणी यशस्वी झाली. आता नवीन पासवर्ड सेट करा.', 'ok');
    } catch (error) {
      clearRecoveryState();
      setMessage(error instanceof Error ? error.message : 'OTP पडताळणी अयशस्वी झाली.', 'err');
    } finally {
      recoveryOtpInFlightRef.current = false;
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

  const handleSignOut = async () => {
    setBusy(true);
    setMessage('');
    try {
      if (supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      }
      clearRecoveryState();
      setSession(null);
      setMembership(null);
      setMandalInitialized(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign out करता आले नाही.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const bootstrap = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !session) return;
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.rpc('bootstrap_mandal', {
        p_mandal_name: mandalName.trim(),
        p_registration_number: null,
        p_address: address.trim() || null,
        p_max_members: 5
      });
      if (error) throw error;
      await loadMembership(session.user.id);
      setMessage(data ? 'मंडळाची प्राथमिक नोंदणी पूर्ण झाली.' : 'Mandal setup completed.', 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Mandal setup failed.', 'err');
    } finally { setBusy(false); }
  };

  if (!supabase) return (
    <div className="min-h-screen devotional-hero-bg grid place-items-center p-6">
      <div className="max-w-lg rounded-2xl bg-[#FFFDF8] p-6 shadow-sm border border-gold-light space-y-3">
        <div className="flex items-center gap-3">
          <MandalLogo size="md" />
          <h1 className="text-xl font-bold text-maroon">Supabase configuration missing</h1>
        </div>
        <p className="text-sm text-[#5C4030]">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the app environment. Local-only mode is disabled to protect financial records.</p>
      </div>
    </div>
  );
  if (loading) return (
    <div className="min-h-screen devotional-hero-bg flex flex-col items-center justify-center gap-3 text-maroon">
      <MandalLogo size="lg" />
      <p className="text-sm font-medium">लोड होत आहे…</p>
    </div>
  );

  const activeView: AuthView =
    isPasswordRecovery && session ? 'reset' : authView === 'reset' ? 'forgot' : authView;

  if (!session || isPasswordRecovery) {
    const subtitle =
      activeView === 'forgot'
        ? 'नोंदणीकृत ईमेलवर पासवर्ड रीसेट OTP कोड पाठवू.'
        : activeView === 'verify-signup-otp'
        ? 'नोंदणी पूर्ण करण्यासाठी ईमेलवर आलेला 6 अंकी OTP प्रविष्ट करा.'
        : activeView === 'verify-otp'
        ? 'ईमेलमध्ये आलेला OTP कोड प्रविष्ट करून पडताळणी करा.'
        : activeView === 'reset'
        ? 'OTP पडताळणी पूर्ण झाली आहे. कृपया नवीन पासवर्ड सेट करा.'
        : mode === 'signin'
        ? 'आपल्या खात्यात प्रवेश करा.'
        : 'नवीन खाते तयार करा.';

    const onSubmitHandler =
      activeView === 'forgot'
        ? requestPasswordReset
        : activeView === 'verify-signup-otp'
        ? verifySignupOtp
        : activeView === 'verify-otp'
        ? verifyRecoveryOtp
        : activeView === 'reset'
        ? submitNewPassword
        : submitAuth;

    return (
      <div className="min-h-screen devotional-hero-bg flex flex-col text-[#2C1810]">
        {/* Clean single-row devotional Header */}
        <header className="sticky top-0 z-20 bg-maroon text-[#FFF9EC] border-b-2 border-gold shadow-sm">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <MandalLogo size="sm" />
              <span className="text-lg sm:text-xl font-bold tracking-tight text-[#FFF9EC] whitespace-nowrap truncate">
                {BRAND_TEXT.name}
              </span>
            </div>

            <nav aria-label="मुख्य पर्याय" className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => openAuthMode('signin')}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                  activeView === 'login' && mode === 'signin'
                    ? 'bg-gold text-maroon-dark'
                    : 'border border-gold-light/60 text-[#FFF9EC] hover:bg-maroon-dark'
                }`}
              >
                लॉगिन
              </button>
              <button
                type="button"
                onClick={() => openAuthMode('signup')}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                  activeView === 'login' && mode === 'signup'
                    ? 'bg-gold text-maroon-dark'
                    : 'bg-forest text-white border border-gold-light/40 hover:bg-saffron-deep'
                }`}
              >
                नोंदणी
              </button>
            </nav>
          </div>
        </header>

        {/* Main Hero: Full Shri Ram Darbar Banner + Auth Form */}
        <main className="flex-1 w-full mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-10 flex items-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
            {/* Left Column: Full Uncropped Devotional Banner */}
            <section
              aria-label="सुंदरकांड मंडळ, ऊर्जानगर अधिकृत बॅनर"
              className="lg:col-span-6 flex flex-col justify-center rounded-2xl border border-gold-light bg-[#FDF8E4] p-4 sm:p-6 shadow-sm"
            >
              <div className="w-full max-w-[420px] mx-auto overflow-hidden rounded-xl border border-gold/50 bg-[#F5F4BC] shadow-sm">
                {bannerFailed ? (
                  <div className="w-full aspect-square grid place-items-center bg-[#FBF6E9] p-6 text-center">
                    <div className="space-y-3">
                      <MandalLogo size="xl" className="mx-auto" />
                      <p className="text-lg font-bold text-maroon">{BRAND_TEXT.name}</p>
                      <p className="text-sm text-forest">{BRAND_TEXT.location}</p>
                    </div>
                  </div>
                ) : (
                  <picture className="block w-full">
                    <source srcSet={BRAND_BANNER_WEBP_SRC} type="image/webp" />
                    <img
                      src={BRAND_BANNER_SRC}
                      alt="श्रीराम दरबार — सुंदरकांड मंडळ, ऊर्जानगर, ॥ जय श्री राम ॥, भक्ती • सेवा • समर्पण"
                      width={840}
                      height={840}
                      decoding="async"
                      {...({ fetchpriority: 'high' } as Record<string, string>)}
                      referrerPolicy="no-referrer"
                      onError={() => setBannerFailed(true)}
                      className="block w-full h-auto aspect-square object-contain select-none"
                    />
                  </picture>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-gold-light/80 text-center space-y-1">
                <p className="text-xs sm:text-sm font-semibold tracking-wide text-forest">
                  {BRAND_TEXT.greeting}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-maroon leading-tight text-balance">
                  {BRAND_TEXT.name}
                </h1>
                <p className="text-base sm:text-lg font-semibold text-[#5C2C14]">
                  {BRAND_TEXT.location}
                </p>
                <p className="text-xs sm:text-sm text-[#7A5638] pt-0.5">
                  {BRAND_TEXT.motto}
                </p>
              </div>
            </section>

            {/* Right Column: Login / Registration / OTP Form */}
            <div className="lg:col-span-6 flex items-center">
              <form
                ref={authFormRef}
                onSubmit={onSubmitHandler}
                className="w-full rounded-2xl bg-[#FFFDF8] p-6 sm:p-8 shadow-sm border border-gold-light space-y-4"
              >
                <div className="flex items-center gap-3.5 pb-3 border-b border-gold-light/70">
                  <MandalLogo size="lg" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-forest">
                      {BRAND_TEXT.name} · {BRAND_TEXT.location}
                    </p>
                    <h2 className="text-xl sm:text-2xl font-bold text-maroon leading-snug">
                      हिशोब व्यवस्थापन
                    </h2>
                    <p className="text-xs sm:text-sm text-[#6B4E3B] mt-0.5">{subtitle}</p>
                  </div>
                </div>

                {activeView === 'login' && (
                  <div
                    role="tablist"
                    aria-label="खाते प्रवेश पर्याय"
                    className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-cream-deep border border-gold-light/60"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signin'}
                      onClick={() => {
                        setMode('signin');
                        setMessage('');
                      }}
                      className={`py-2 px-3 rounded-md text-sm font-semibold transition ${
                        mode === 'signin'
                          ? 'bg-maroon text-[#FFF9EC] shadow-sm'
                          : 'text-maroon hover:bg-[#FFFDF8]/70'
                      }`}
                    >
                      प्रवेश (Sign In)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signup'}
                      onClick={() => {
                        setMode('signup');
                        setMessage('');
                      }}
                      className={`py-2 px-3 rounded-md text-sm font-semibold transition ${
                        mode === 'signup'
                          ? 'bg-maroon text-[#FFF9EC] shadow-sm'
                          : 'text-maroon hover:bg-[#FFFDF8]/70'
                      }`}
                    >
                      नोंदणी (Register)
                    </button>
                  </div>
                )}

                {activeView === 'login' && mode === 'signup' && (
                  <label className="block text-sm font-medium text-[#3D2518]">
                    पूर्ण नाव
                    <input
                      required
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-gold"
                      autoComplete="name"
                    />
                  </label>
                )}

                {activeView !== 'reset' && (
                  <label className="block text-sm font-medium text-[#3D2518]">
                    ईमेल
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-gold"
                      autoComplete="email"
                    />
                  </label>
                )}

                {activeView === 'login' && (
                  <label className="block text-sm font-medium text-[#3D2518]">
                    पासवर्ड
                    <input
                      required
                      minLength={8}
                      type="password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-gold"
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    />
                  </label>
                )}

                {(activeView === 'verify-otp' || activeView === 'verify-signup-otp') && (
                  <label className="block text-sm font-medium text-[#3D2518]">
                    OTP कोड
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={e => setOtp(e.target.value)}
                      placeholder="ईमेलमधील OTP कोड प्रविष्ट करा"
                      className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 tracking-widest text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-gold"
                    />
                  </label>
                )}

                {activeView === 'reset' && (
                  <>
                    <label className="block text-sm font-medium text-[#3D2518]">
                      नवीन पासवर्ड
                      <input
                        required
                        minLength={8}
                        type="password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-gold"
                      />
                    </label>
                    <label className="block text-sm font-medium text-[#3D2518]">
                      नवीन पासवर्ड पुन्हा टाका (Confirm Password)
                      <input
                        required
                        minLength={8}
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={e => setConfirmPassword(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-gold"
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

                <button
                  disabled={busy}
                  className="w-full rounded-lg bg-forest hover:bg-saffron-deep text-white py-3 font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {busy
                    ? 'कृपया थांबा…'
                    : activeView === 'forgot'
                    ? 'OTP पाठवा'
                    : activeView === 'verify-signup-otp'
                    ? 'ईमेल OTP Verify करा'
                    : activeView === 'verify-otp'
                    ? 'OTP पडताळणी करा'
                    : activeView === 'reset'
                    ? 'नवीन पासवर्ड जतन करा'
                    : mode === 'signin'
                    ? 'Sign in'
                    : 'Create account'}
                </button>

                <div className="space-y-2 pt-1">
                  {activeView === 'login' && mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView('forgot');
                        setMessage('');
                      }}
                      className="w-full text-sm font-medium text-maroon hover:text-forest transition"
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
                      className="w-full text-sm font-medium text-maroon hover:text-forest transition"
                    >
                      आधीच OTP मिळाला आहे? येथे प्रविष्ट करा
                    </button>
                  )}

                  {activeView === 'verify-signup-otp' && (
                    <button type="button" disabled={busy} onClick={() => void resendSignupOtp()} className="w-full text-sm font-medium text-maroon hover:text-forest transition disabled:opacity-50">
                      पुन्हा OTP पाठवा
                    </button>
                  )}

                  {activeView === 'verify-otp' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void requestPasswordReset()}
                      className="w-full text-sm font-medium text-maroon hover:text-forest transition disabled:opacity-50"
                    >
                      पुन्हा OTP पाठवा
                    </button>
                  )}

                  {activeView === 'reset' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void cancelRecoveryToLogin()}
                      className="w-full text-sm font-medium text-maroon hover:text-forest transition disabled:opacity-50"
                    >
                      Sign in कडे परत जा
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (activeView === 'forgot' || activeView === 'verify-otp' || activeView === 'verify-signup-otp') {
                          setAuthView('login');
                          setMode('signin');
                        } else {
                          setMode(mode === 'signin' ? 'signup' : 'signin');
                        }
                        setMessage('');
                      }}
                      className="w-full text-sm font-medium text-maroon hover:text-forest transition"
                    >
                      {activeView === 'forgot' || activeView === 'verify-otp' || activeView === 'verify-signup-otp'
                        ? 'Sign in कडे परत जा'
                        : mode === 'signin'
                        ? 'नवीन खाते तयार करा'
                        : 'आधीच खाते आहे? Sign in'}
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>
        </main>

        {/* Quiet devotional footer */}
        <footer className="border-t border-gold-light/70 bg-[#F7EED6]/80 py-3 px-4 text-center text-xs text-[#6B4E3B]">
          <span>{BRAND_TEXT.greeting}</span>
          <span className="mx-2 text-gold">·</span>
          <span>{BRAND_TEXT.name}, {BRAND_TEXT.location}</span>
          <span className="mx-2 text-gold">·</span>
          <span>{BRAND_TEXT.motto}</span>
        </footer>
      </div>
    );
  }

  const postAuthState = resolvePostAuthGateState({
    hasMembership: Boolean(membership),
    checkingAccessStatus,
    mandalInitialized,
  });

  if (postAuthState === 'loading') {
    return (
      <div className="min-h-screen devotional-hero-bg flex flex-col items-center justify-center gap-3 text-maroon">
        <MandalLogo size="lg" />
        <p className="text-sm font-medium">प्रवेश स्थिती तपासत आहे…</p>
      </div>
    );
  }

  if (postAuthState === 'pending_approval') {
    return (
      <div className="min-h-screen devotional-hero-bg grid place-items-center p-4">
        <div className="w-full max-w-lg rounded-2xl bg-[#FFFDF8] p-6 sm:p-8 shadow-sm border border-gold-light space-y-4">
          <div className="flex items-center gap-3.5 pb-3 border-b border-gold-light/70">
            <MandalLogo size="lg" />
            <div>
              <p className="text-xs text-forest font-semibold">{BRAND_TEXT.name}, {BRAND_TEXT.location}</p>
              <h1 className="text-2xl font-bold text-maroon mt-0.5">पदनाम मंजुरी प्रलंबित</h1>
            </div>
          </div>
          <p className="rounded-lg border border-gold-light bg-cream p-4 text-sm text-[#4A2616] leading-relaxed">
            आपली नोंदणी यशस्वी झाली आहे. सध्या आपल्या खात्याची पदनाम मंजुरी प्रलंबित आहे. कृपया Admin किंवा Sub-Admin यांच्याशी संपर्क साधा.
          </p>
          {session.user.email && (
            <p className="text-xs text-[#6B4E3B]">
              नोंदणीकृत खाते: <span className="font-medium text-maroon">{session.user.email}</span>
            </p>
          )}
          {notice && (
            <p role={notice.type === 'err' ? 'alert' : 'status'} className={`text-sm break-words ${notice.type === 'ok' ? 'text-green-700' : 'text-rose-700'}`}>
              {notice.text}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadMembership(session.user.id)}
              className="flex-1 rounded-lg bg-forest text-white py-2.5 px-4 text-sm font-semibold hover:bg-saffron-deep transition disabled:opacity-50"
            >
              मंजुरी स्थिती तपासा
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSignOut()}
              className="flex-1 rounded-lg border border-gold-light bg-white text-maroon py-2.5 px-4 text-sm font-semibold hover:bg-cream transition disabled:opacity-50"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (postAuthState === 'bootstrap') return (
    <div className="min-h-screen devotional-hero-bg grid place-items-center p-4">
      <form onSubmit={bootstrap} className="w-full max-w-lg rounded-2xl bg-[#FFFDF8] p-6 sm:p-8 shadow-sm border border-gold-light space-y-4">
        <div className="flex items-center gap-3.5 pb-3 border-b border-gold-light/70">
          <MandalLogo size="lg" />
          <div>
            <p className="text-xs text-forest font-semibold">{BRAND_TEXT.greeting}</p>
            <h1 className="text-2xl font-bold text-maroon">मंडळाची प्राथमिक नोंदणी</h1>
          </div>
        </div>
        <p className="text-sm text-[#5C4030]">{new URLSearchParams(window.location.search).has('invite') ? 'आमंत्रण स्वीकारण्यासाठी आमंत्रित ईमेलने sign in करा. ईमेल verification आवश्यक आहे.' : 'या खात्यासाठी सक्रिय मंडळ सदस्यत्व आढळले नाही. फक्त नवीन मंडळाचा पहिला administrator येथे प्राथमिक नोंदणी करू शकतो.'}</p>
        <label className="block text-sm font-medium text-[#3D2518]">मंडळाचे नाव<input required value={mandalName} onChange={e=>setMandalName(e.target.value)} className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 focus:outline-none focus:ring-2 focus:ring-gold"/></label>
        <label className="block text-sm font-medium text-[#3D2518]">पत्ता (ऐच्छिक)<textarea value={address} onChange={e=>setAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-gold-light bg-white p-3 focus:outline-none focus:ring-2 focus:ring-gold" rows={2}/></label>
        {notice && <p role="alert" className="text-sm text-rose-700 break-words">{notice.text}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-forest hover:bg-saffron-deep text-white py-3 font-semibold transition disabled:opacity-50">{busy ? 'नोंदणी सुरू आहे…' : 'मंडळ नोंदणी करा'}</button>
        <button type="button" disabled={busy} onClick={() => void handleSignOut()} className="w-full text-sm font-medium text-maroon hover:text-forest transition disabled:opacity-50">Sign out</button>
      </form>
    </div>
  );

  return <>{children}</>;
};

