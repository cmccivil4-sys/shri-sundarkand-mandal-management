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
  resolveSignupApprovalNotice,
  shouldIgnoreSignupAuthEvent,
  type AccessStatusResponse,
} from '../../utils/authAccessState';
import { extractEdgeFunctionErrorMessage } from '../../utils/edgeFunctionError';
import { sha256 } from '../../utils/hash';
import { formatInvitationError } from '../../utils/invitations';
import {
  clearOfflineCache,
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  writeOfflineCache,
  type CachedMandalContext,
} from '../../utils/offlineCache';
import { clearInMemoryMandalContextCache } from '../../services/supabaseLedgerService';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import {
  BRAND_TEXT,
  MandalLogo,
} from '../common/BrandAssets';

const GoldDivider: React.FC<{ tone?: 'dark' | 'light'; className?: string }> = ({
  tone = 'light',
  className = '',
}) => {
  const lineClass = tone === 'dark' ? 'from-transparent via-[#E8CC84]/55 to-[#E8CC84]/70' : 'from-transparent via-[#C89B3C]/45 to-[#C89B3C]/65';
  const diamondStroke = tone === 'dark' ? '#E8CC84' : '#B8892B';
  return (
    <div className={`flex items-center justify-center gap-3 ${className}`} aria-hidden="true">
      <span className={`h-px flex-1 bg-gradient-to-r ${lineClass}`} />
      <svg width="16" height="10" viewBox="0 0 16 10" fill="none" className="shrink-0">
        <path d="M8 0.8L11.8 5L8 9.2L4.2 5L8 0.8Z" stroke={diamondStroke} strokeWidth="1.2" />
        <circle cx="8" cy="5" r="1.2" fill={diamondStroke} />
      </svg>
      <span className={`h-px flex-1 bg-gradient-to-l ${lineClass}`} />
    </div>
  );
};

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
  const signupOtpInFlightRef = useRef(false);
  const activeAuthUserIdRef = useRef<string | null>(null);
  const isPasswordRecoveryRef = useRef(isPasswordRecovery);
  const authFormRef = useRef<HTMLFormElement | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formResetKey, setFormResetKey] = useState(0);

  const clearAuthInputs = useCallback(() => {
    setFullName('');
    setEmail('');
    setPassword('');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setFormResetKey(prev => prev + 1);
    authFormRef.current?.reset();
  }, []);

  useEffect(() => {
    clearAuthInputs();
    const handlePageShow = () => {
      clearAuthInputs();
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [clearAuthInputs]);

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

  const invalidateOfflineIdentityIfChanged = useCallback((next: {
    userId: string | null;
    mandalId?: string;
    role?: string;
    force?: boolean;
  }) => {
    const cached = readOfflineCache<CachedMandalContext>('mandal_context');
    const changed = next.force || !next.userId || !cached ||
      cached.data.userId !== next.userId ||
      (next.mandalId !== undefined && cached.data.mandalId !== next.mandalId) ||
      (next.role !== undefined && cached.data.role !== next.role);
    if (changed) {
      clearOfflineCache();
      clearInMemoryMandalContextCache();
    }
  }, []);

  const loadMembership = useCallback(async (userId: string) => {
    if (!supabase) return;
    const inviteToken = new URLSearchParams(window.location.search).get('invite');
    if (inviteToken) {
      if (inviteProcessing.current) return;
      inviteProcessing.current = true;
      try {
        const tokenHash = await sha256(inviteToken);
        const { error: inviteError } = await supabase.rpc('accept_invitation', { p_token_hash: tokenHash });
        if (inviteError) throw inviteError;
        window.history.replaceState({}, document.title, window.location.pathname);
        setNotice({ type: 'ok', text: 'मंडळाचे सदस्यत्व यशस्वीरीत्या स्वीकारले.' });
      } catch (inviteError) {
        setNotice({
          type: 'err',
          text: formatInvitationError(inviteError, 'Invitation स्वीकारता आले नाही.'),
        });
      } finally {
        inviteProcessing.current = false;
      }
    }
    if (isBrowserOffline()) {
      const cached = readOfflineCache<CachedMandalContext>('mandal_context', { userId });
      if (cached) {
        setMandalInitialized(true);
        setMembership({
          mandal_id: cached.data.mandalId,
          role: cached.data.role,
          is_active: true,
        });
        return;
      }
    }
    const { data, error } = await supabase
      .from('mandal_members')
      .select('mandal_id, role, is_active')
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle();
    if (error) {
      if (isLikelyNetworkError(error)) {
        const cached = readOfflineCache<CachedMandalContext>('mandal_context', { userId });
        if (cached) {
          setMandalInitialized(true);
          setMembership({
            mandal_id: cached.data.mandalId,
            role: cached.data.role,
            is_active: true,
          });
          return;
        }
      }
      setNotice({ type: 'err', text: error.message });
      setMembership(null);
      setMandalInitialized(null);
      return;
    }

    if (data) {
      const role =
        data.role === 'admin'
          ? 'admin'
          : data.role === 'sub_admin'
          ? 'sub_admin'
          : data.role === 'member'
          ? 'member'
          : 'user';
      invalidateOfflineIdentityIfChanged({ userId, mandalId: data.mandal_id, role });
      writeOfflineCache<CachedMandalContext>(
        'mandal_context',
        { mandalId: data.mandal_id, role, userId },
        { userId, mandalId: data.mandal_id }
      );
      setMandalInitialized(true);
      setMembership(data);
      return;
    }

    setMembership(null);
    setCheckingAccessStatus(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      const { data: statusData, error: statusError } = await supabase.functions.invoke<AccessStatusResponse>(
        'manage-user-accounts',
        {
          body: { action: 'my_access_status' },
          ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
        }
      );
      if (!statusError && statusData) {
        setMandalInitialized(Boolean(statusData.hasMandal));
        if (statusData.isActive && statusData.mandalId) {
          const resolvedRole =
            statusData.role === 'admin' ||
            statusData.role === 'sub_admin' ||
            statusData.role === 'member' ||
            statusData.role === 'user'
              ? statusData.role
              : 'user';
          invalidateOfflineIdentityIfChanged({ userId, mandalId: statusData.mandalId, role: resolvedRole });
          writeOfflineCache<CachedMandalContext>(
            'mandal_context',
            { mandalId: statusData.mandalId, role: resolvedRole, userId },
            { userId, mandalId: statusData.mandalId }
          );
          setMembership({
            mandal_id: statusData.mandalId,
            role: resolvedRole,
            is_active: true,
          });
        } else {
          clearOfflineCache();
        }
      } else {
        setMandalInitialized(null);
        if (statusError) {
          const readableError = await extractEdgeFunctionErrorMessage(
            statusError,
            statusData,
            'खाते प्रवेश स्थिती तपासता आली नाही.'
          );
          console.warn('[AuthGate] Could not verify access status via Edge Function.', readableError);
        }
      }
    } catch {
      setMandalInitialized(null);
    } finally {
      setCheckingAccessStatus(false);
    }
  }, [invalidateOfflineIdentityIfChanged]);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!alive) return;
      if (error) setNotice({ type: 'err', text: error.message });
      setSession(data.session);
      if (data.session) {
        invalidateOfflineIdentityIfChanged({ userId: data.session.user.id });
        activeAuthUserIdRef.current = data.session.user.id;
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
        invalidateOfflineIdentityIfChanged({ userId: null, force: true });
        activeAuthUserIdRef.current = null;
        clearRecoveryState();
        setMembership(null);
        setMandalInitialized(null);
      }
      if (alive) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (shouldIgnoreSignupAuthEvent(signupOtpInFlightRef.current)) {
        return;
      }
      setSession(nextSession);
      const nextUserId = nextSession?.user.id ?? null;
      const previousUserId = activeAuthUserIdRef.current;
      if (nextUserId !== previousUserId) {
        invalidateOfflineIdentityIfChanged({
          userId: nextUserId,
          force: previousUserId !== null || nextUserId === null,
        });
        activeAuthUserIdRef.current = nextUserId;
      }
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
  }, [activateRecoveryState, clearRecoveryState, invalidateOfflineIdentityIfChanged, loadMembership]);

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
    signupOtpInFlightRef.current = true;
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: trimmedOtp,
        type: 'signup',
      });
      if (error || !data.session) throw error ?? new Error('अवैध किंवा कालबाह्य OTP. पुन्हा प्रयत्न करा.');
      const { data: approvalData, error: approvalError } = await supabase.functions.invoke<{ success?: boolean; status?: string; error?: string }>(
        'manage-user-accounts',
        {
          body: { action: 'request_registration_approval' },
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        }
      );
      if (approvalError || approvalData?.error || !approvalData?.success) {
        const readableError = await extractEdgeFunctionErrorMessage(
          approvalError,
          approvalData,
          'मंजुरी विनंती पाठवता आली नाही. कृपया पुन्हा Sign in करून प्रयत्न करा.'
        );
        await supabase.auth.signOut().catch(() => undefined);
        setSession(null);
        setMembership(null);
        setMandalInitialized(null);
        clearAuthInputs();
        setMode('signin');
        setAuthView('login');
        setMessage(readableError, 'err');
        return;
      }

      // Sign out cleanly after registering the approval request so the user returns
      // to the login screen with the pending-approval confirmation instead of flashing the gate.
      await supabase.auth.signOut().catch(() => undefined);
      setSession(null);
      setMembership(null);
      setMandalInitialized(null);
      clearAuthInputs();
      setMode('signin');
      setAuthView('login');
      setMessage(resolveSignupApprovalNotice(approvalData.status), 'ok');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'OTP पडताळणी अयशस्वी झाली.', 'err');
    } finally {
      signupOtpInFlightRef.current = false;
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
      clearAuthInputs();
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
      clearOfflineCache();
      clearInMemoryMandalContextCache();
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
    <div className="min-h-screen devotional-parchment-bg grid place-items-center p-6">
      <div className="max-w-lg rounded-2xl bg-[#FFFDF8] p-7 auth-card-shadow border border-gold-light/80 space-y-3">
        <div className="flex items-center gap-3.5 pb-3 border-b border-gold-light/60">
          <MandalLogo size="md" />
          <h1 className="text-xl font-bold text-maroon">Supabase configuration missing</h1>
        </div>
        <p className="text-sm text-[#5C4030] leading-relaxed">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the app environment. Local-only mode is disabled to protect financial records.</p>
      </div>
    </div>
  );
  if (loading) return (
    <div className="min-h-screen devotional-parchment-bg flex flex-col items-center justify-center gap-4 text-maroon">
      <div className="relative flex items-center justify-center">
        <div className="absolute h-24 w-24 rounded-full bg-gold-light/35 blur-xl" aria-hidden="true" />
        <MandalLogo size="xl" className="relative" />
      </div>
      <div className="text-center space-y-1">
        <p className="text-xs font-semibold tracking-wide text-forest">{BRAND_TEXT.greeting}</p>
        <p className="text-sm font-medium text-maroon">लोड होत आहे…</p>
      </div>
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
        ? 'आपल्या खात्यात सुरक्षितपणे प्रवेश करा.'
        : 'मंडळाचे नवीन खाते तयार करा.';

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

    const inputBaseClass =
      'w-full rounded-xl border border-[#DFC78B] bg-[#FFFDF9] py-3 text-base sm:text-[15px] text-[#2C1810] placeholder:text-[#9C8269] transition focus:border-[#B8892B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E8CC84]/55';

    return (
      <div className="min-h-screen devotional-parchment-bg text-[#2C1810] flex flex-col">
        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
          <div className="w-full max-w-[448px] mx-auto">
            <form
              key={formResetKey}
              ref={authFormRef}
              onSubmit={onSubmitHandler}
              autoComplete="off"
              className="w-full rounded-2xl bg-[#FFFDF8] px-6 py-7 sm:px-9 sm:py-9 auth-card-shadow border border-[#E8CC84]/80 space-y-5"
            >
              {/* Form Brand Lockup */}
              <div className="flex flex-col items-center text-center space-y-2.5">
                <p className="text-xs font-semibold tracking-[0.08em] text-forest">
                  {BRAND_TEXT.greeting}
                </p>
                <div className="relative flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="absolute h-24 w-24 rounded-full bg-[#E8CC84]/28 blur-lg"
                  />
                  <MandalLogo size="xl" className="relative" />
                </div>
                <div className="space-y-1">
                  <p className="text-[13.5px] sm:text-sm lg:text-[15px] font-semibold text-maroon tracking-wide">
                    {BRAND_TEXT.name}
                    <span className="mx-1.5 text-gold" aria-hidden="true">·</span>
                    {BRAND_TEXT.location}
                  </p>
                  <h1 className="text-[21px] sm:text-2xl lg:text-[26px] font-bold text-maroon leading-snug tracking-[-0.01em]">
                    हिशोब व्यवस्थापन
                  </h1>
                  <p className="text-[13.5px] sm:text-sm lg:text-[14.5px] leading-relaxed text-[#6B4E3B]">{subtitle}</p>
                </div>
                <GoldDivider tone="light" className="w-36 pt-1" />
              </div>

              {/* Segmented Sign In / Register Switch */}
              {activeView === 'login' && (
                <div
                  role="tablist"
                  aria-label="खाते प्रवेश पर्याय"
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4EAD2] border border-[#E5CE95]/70"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signin'}
                    onClick={() => {
                      setMode('signin');
                      clearAuthInputs();
                      setMessage('');
                    }}
                    className={`py-2.5 px-3 rounded-lg text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
                      mode === 'signin'
                        ? 'bg-maroon text-[#FFF9EC] shadow-sm'
                        : 'text-[#5C2B22] hover:text-maroon hover:bg-[#FFFDF8]/65'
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
                      clearAuthInputs();
                      setMessage('');
                    }}
                    className={`py-2.5 px-3 rounded-lg text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
                      mode === 'signup'
                        ? 'bg-maroon text-[#FFF9EC] shadow-sm'
                        : 'text-[#5C2B22] hover:text-maroon hover:bg-[#FFFDF8]/65'
                    }`}
                  >
                    नोंदणी (Register)
                  </button>
                </div>
              )}

              <div className="space-y-4">
                {activeView === 'login' && mode === 'signup' && (
                  <label className="block space-y-1.5">
                    <span className="block text-sm font-medium text-[#3D2518]">पूर्ण नाव</span>
                    <div className="relative">
                      <User
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9B7242]"
                        aria-hidden="true"
                      />
                      <input
                        required
                        value={fullName}
                        onChange={e => setFullName(e.target.value)}
                        placeholder="आपले पूर्ण नाव प्रविष्ट करा"
                        className={`${inputBaseClass} pl-10 pr-3.5`}
                        autoComplete="off"
                      />
                    </div>
                  </label>
                )}

                {activeView !== 'reset' && (
                  <label className="block space-y-1.5">
                    <span className="block text-sm font-medium text-[#3D2518]">ईमेल</span>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9B7242]"
                        aria-hidden="true"
                      />
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className={`${inputBaseClass} pl-10 pr-3.5`}
                        autoComplete="off"
                      />
                    </div>
                  </label>
                )}

                {activeView === 'login' && (
                  <label className="block space-y-1.5">
                    <span className="block text-sm font-medium text-[#3D2518]">पासवर्ड</span>
                    <div className="relative">
                      <Lock
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9B7242]"
                        aria-hidden="true"
                      />
                      <input
                        required
                        minLength={8}
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="किमान 8 अक्षरांचा पासवर्ड"
                        className={`${inputBaseClass} pl-10 pr-11`}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(v => !v)}
                        aria-label={showPassword ? 'पासवर्ड लपवा' : 'पासवर्ड दाखवा'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#7A5638] hover:text-maroon hover:bg-cream transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </label>
                )}

                {(activeView === 'verify-otp' || activeView === 'verify-signup-otp') && (
                  <label className="block space-y-1.5">
                    <span className="block text-sm font-medium text-[#3D2518]">OTP कोड</span>
                    <div className="relative">
                      <KeyRound
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9B7242]"
                        aria-hidden="true"
                      />
                      <input
                        required
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={otp}
                        onChange={e => setOtp(e.target.value)}
                        placeholder="6 अंकी OTP कोड प्रविष्ट करा"
                        className={`${inputBaseClass} pl-10 pr-3.5 tracking-[0.22em] font-semibold tabular-nums`}
                      />
                    </div>
                  </label>
                )}

                {activeView === 'reset' && (
                  <>
                    <label className="block space-y-1.5">
                      <span className="block text-sm font-medium text-[#3D2518]">नवीन पासवर्ड</span>
                      <div className="relative">
                        <Lock
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9B7242]"
                          aria-hidden="true"
                        />
                        <input
                          required
                          minLength={8}
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={e => setNewPassword(e.target.value)}
                          placeholder="किमान 8 अक्षरांचा नवीन पासवर्ड"
                          className={`${inputBaseClass} pl-10 pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(v => !v)}
                          aria-label={showNewPassword ? 'नवीन पासवर्ड लपवा' : 'नवीन पासवर्ड दाखवा'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#7A5638] hover:text-maroon hover:bg-cream transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="block text-sm font-medium text-[#3D2518]">
                        नवीन पासवर्ड पुन्हा टाका (Confirm Password)
                      </span>
                      <div className="relative">
                        <Lock
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9B7242]"
                          aria-hidden="true"
                        />
                        <input
                          required
                          minLength={8}
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={e => setConfirmPassword(e.target.value)}
                          placeholder="तोच पासवर्ड पुन्हा प्रविष्ट करा"
                          className={`${inputBaseClass} pl-10 pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(v => !v)}
                          aria-label={showConfirmPassword ? 'पुष्टी पासवर्ड लपवा' : 'पुष्टी पासवर्ड दाखवा'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#7A5638] hover:text-maroon hover:bg-cream transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                        >
                          {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>
                  </>
                )}
              </div>

              {notice && (
                <div
                  role={notice.type === 'err' ? 'alert' : 'status'}
                  className={`flex items-start gap-2.5 text-sm break-words rounded-xl border px-3.5 py-2.5 leading-snug ${
                    notice.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {notice.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
                  )}
                  <span>{notice.text}</span>
                </div>
              )}

              <button
                disabled={busy}
                className="devotional-cta-btn w-full min-h-[48px] rounded-xl text-[#FFFBF2] py-3 px-5 text-[15px] sm:text-[15.5px] font-semibold flex items-center justify-center gap-2 shadow-sm disabled:opacity-55 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gold"
              >
                <span>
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
                </span>
                {!busy && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>

              <div className="pt-2 border-t border-[#F0DFB6] flex flex-col items-center gap-2 text-sm">
                {activeView === 'login' && mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthInputs();
                      setAuthView('forgot');
                      setMessage('');
                    }}
                    className="font-medium text-maroon hover:text-forest transition underline-offset-4 hover:underline"
                  >
                    पासवर्ड विसरलात?
                  </button>
                )}

                {activeView === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => {
                      setOtp('');
                      setAuthView('verify-otp');
                      setMessage('');
                    }}
                    className="font-medium text-maroon hover:text-forest transition underline-offset-4 hover:underline"
                  >
                    आधीच OTP मिळाला आहे? येथे प्रविष्ट करा
                  </button>
                )}

                {activeView === 'verify-signup-otp' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void resendSignupOtp()}
                    className="font-medium text-maroon hover:text-forest transition disabled:opacity-50 underline-offset-4 hover:underline"
                  >
                    पुन्हा OTP पाठवा
                  </button>
                )}

                {activeView === 'verify-otp' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void requestPasswordReset()}
                    className="font-medium text-maroon hover:text-forest transition disabled:opacity-50 underline-offset-4 hover:underline"
                  >
                    पुन्हा OTP पाठवा
                  </button>
                )}

                {activeView === 'reset' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void cancelRecoveryToLogin()}
                    className="font-medium text-[#6B4E3B] hover:text-maroon transition disabled:opacity-50"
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
                      clearAuthInputs();
                      setMessage('');
                    }}
                    className="font-medium text-[#6B4E3B] hover:text-maroon transition"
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

          {/* Quiet unboxed footer metadata */}
        </main>

        <footer className="pb-6 pt-2 px-4 text-center text-xs sm:text-[13px] text-[#73573E] flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
          <span>{BRAND_TEXT.greeting}</span>
          <span aria-hidden="true" className="text-gold">·</span>
          <span>{BRAND_TEXT.name}, {BRAND_TEXT.location}</span>
          <span aria-hidden="true" className="text-gold">·</span>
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
      <div className="min-h-screen devotional-parchment-bg flex flex-col items-center justify-center gap-4 text-maroon">
        <MandalLogo size="lg" />
        <p className="text-sm font-medium">प्रवेश स्थिती तपासत आहे…</p>
      </div>
    );
  }

  if (postAuthState === 'pending_approval') {
    return (
      <div className="min-h-screen devotional-parchment-bg grid place-items-center p-4">
        <div className="w-full max-w-lg rounded-2xl bg-[#FFFDF8] p-7 sm:p-9 auth-card-shadow border border-[#E8CC84]/80 space-y-5">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <MandalLogo size="lg" />
            <div>
              <p className="text-xs text-forest font-semibold">{BRAND_TEXT.name} · {BRAND_TEXT.location}</p>
              <h1 className="text-[21px] sm:text-2xl lg:text-[26px] font-bold text-maroon mt-1 leading-snug">पदनाम मंजुरी प्रलंबित</h1>
            </div>
            <GoldDivider tone="light" className="w-32 pt-1" />
          </div>
          <p className="rounded-xl border border-gold-light bg-cream p-4 text-sm text-[#4A2616] leading-relaxed text-center">
            आपली नोंदणी यशस्वी झाली आहे. सध्या आपल्या खात्याची पदनाम मंजुरी प्रलंबित आहे. कृपया Admin किंवा Sub-Admin यांच्याशी संपर्क साधा.
          </p>
          {session.user.email && (
            <p className="text-xs text-[#6B4E3B] text-center">
              नोंदणीकृत खाते: <span className="font-semibold text-maroon">{session.user.email}</span>
            </p>
          )}
          {notice && (
            <p role={notice.type === 'err' ? 'alert' : 'status'} className={`text-sm break-words text-center ${notice.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`}>
              {notice.text}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadMembership(session.user.id)}
              className="devotional-cta-btn flex-1 rounded-xl text-white py-2.5 px-4 text-sm font-semibold disabled:opacity-50"
            >
              मंजुरी स्थिती तपासा
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSignOut()}
              className="flex-1 rounded-xl border border-gold-light bg-white text-maroon py-2.5 px-4 text-sm font-semibold hover:bg-cream transition disabled:opacity-50"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (postAuthState === 'bootstrap') return (
    <div className="min-h-screen devotional-parchment-bg grid place-items-center p-4">
      <form onSubmit={bootstrap} className="w-full max-w-lg rounded-2xl bg-[#FFFDF8] p-7 sm:p-9 auth-card-shadow border border-[#E8CC84]/80 space-y-4">
        <div className="flex flex-col items-center text-center space-y-2 pb-2">
          <MandalLogo size="lg" />
          <div>
            <p className="text-xs text-forest font-semibold">{BRAND_TEXT.greeting}</p>
            <h1 className="text-[21px] sm:text-2xl lg:text-[26px] font-bold text-maroon leading-snug">मंडळाची प्राथमिक नोंदणी</h1>
          </div>
          <GoldDivider tone="light" className="w-32 pt-1" />
        </div>
        <p className="text-sm text-[#5C4030] leading-relaxed">{new URLSearchParams(window.location.search).has('invite') ? 'आमंत्रण स्वीकारण्यासाठी आमंत्रित ईमेलने sign in करा. ईमेल verification आवश्यक आहे.' : 'या खात्यासाठी सक्रिय मंडळ सदस्यत्व आढळले नाही. फक्त नवीन मंडळाचा पहिला administrator येथे प्राथमिक नोंदणी करू शकतो.'}</p>
        <label className="block text-sm font-medium text-[#3D2518]">मंडळाचे नाव<input required value={mandalName} onChange={e=>setMandalName(e.target.value)} className="mt-1 w-full rounded-xl border border-[#DFC78B] bg-[#FFFDF9] p-3 focus:outline-none focus:ring-2 focus:ring-gold"/></label>
        <label className="block text-sm font-medium text-[#3D2518]">पत्ता (ऐच्छिक)<textarea value={address} onChange={e=>setAddress(e.target.value)} className="mt-1 w-full rounded-xl border border-[#DFC78B] bg-[#FFFDF9] p-3 focus:outline-none focus:ring-2 focus:ring-gold" rows={2}/></label>
        {notice && <p role="alert" className="text-sm text-rose-700 break-words">{notice.text}</p>}
        <button disabled={busy} className="devotional-cta-btn w-full rounded-xl text-white py-3 font-semibold disabled:opacity-50">{busy ? 'नोंदणी सुरू आहे…' : 'मंडळ नोंदणी करा'}</button>
        <button type="button" disabled={busy} onClick={() => void handleSignOut()} className="w-full text-sm font-medium text-maroon hover:text-forest transition disabled:opacity-50">Sign out</button>
      </form>
    </div>
  );

  return <>{children}</>;
};

