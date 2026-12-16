import React, { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

type Membership = { mandal_id: string; role: string; is_active: boolean };

export const AuthGate: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authView, setAuthView] = useState<'login' | 'forgot'>('login');
  const [resetStep, setResetStep] = useState<'email' | 'otp' | 'password'>('email');
  const [resetOtp, setResetOtp] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [mandalName, setMandalName] = useState('श्री सुंदरकांड मंडळ');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('');
  const inviteProcessing = useRef(false);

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
        setMessage('मंडळाचे सदस्यत्व यशस्वीरीत्या स्वीकारले.');
      } catch (inviteError) {
        setMessage(inviteError instanceof Error ? inviteError.message : 'Invitation स्वीकारता आले नाही.');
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
      setMessage(error.message);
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
      if (error) setMessage(error.message);
      setSession(data.session);
      if (data.session) await loadMembership(data.session.user.id);
      if (alive) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        // Defer Supabase queries until the auth event callback has returned.
        Promise.resolve().then(() => loadMembership(nextSession.user.id));
      } else {
        setMembership(null);
      }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [loadMembership]);

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage('');
    try {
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
        if (!data.session) setMessage('नोंदणी यशस्वी. ईमेलमधील verification link उघडल्यानंतर येथे पुन्हा sign in करा.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Authentication failed.');
    } finally { setBusy(false); }
  };

  const requestPasswordReset = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (error) throw error;
      setResetStep('otp');
      setMessage('नोंदणीकृत ईमेलवर OTP पाठवला आहे. ईमेलमधील कोड येथे टाका.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Reset OTP पाठवता आला नाही.'); }
    finally { setBusy(false); }
  };

  const verifyResetOtp = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: resetOtp.trim(),
        type: 'recovery'
      });
      if (error) throw error;
      setResetStep('password');
      setMessage('ईमेल OTP पडताळला. आता नवीन पासवर्ड सेट करा.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'OTP चुकीचा किंवा कालबाह्य आहे.'); }
    finally { setBusy(false); }
  };

  const saveResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    if (resetPassword.length < 8) { setMessage('पासवर्ड किमान 8 अक्षरांचा असावा.'); return; }
    if (resetPassword !== resetConfirm) { setMessage('दोन्ही पासवर्ड जुळत नाहीत.'); return; }
    setBusy(true); setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password: resetPassword });
      if (error) throw error;
      await supabase.auth.signOut();
      setAuthView('login');
      setMode('signin');
      setResetStep('email');
      setResetOtp('');
      setResetPassword('');
      setResetConfirm('');
      setPassword('');
      setMessage('पासवर्ड यशस्वीरीत्या बदलला. नवीन पासवर्डने sign in करा.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'पासवर्ड बदलता आला नाही.'); }
    finally { setBusy(false); }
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
      setMessage(data ? 'मंडळाची प्राथमिक नोंदणी पूर्ण झाली.' : 'Mandal setup completed.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Mandal setup failed.');
    } finally { setBusy(false); }
  };

  if (!supabase) return <div className="min-h-screen grid place-items-center p-6"><div className="max-w-lg rounded-xl bg-white p-6 shadow"><h1 className="text-xl font-bold">Supabase configuration missing</h1><p className="mt-2 text-sm text-gray-600">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the app environment. Local-only mode is disabled to protect financial records.</p></div></div>;
  if (loading) return <div className="min-h-screen grid place-items-center text-gray-600">लोड होत आहे…</div>;

  if (!session) return (
    <div className="min-h-screen bg-gray-50 grid place-items-center p-4">
      <form onSubmit={authView === 'forgot' ? (resetStep === 'email' ? requestPasswordReset : resetStep === 'otp' ? verifyResetOtp : saveResetPassword) : submitAuth} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-gray-200 space-y-4">
        <div><p className="text-sm text-amber-700 font-semibold">श्री सुंदरकांड मंडळ</p><h1 className="text-2xl font-bold text-gray-900">हिशेब व्यवस्थापन</h1><p className="text-sm text-gray-600 mt-1">{authView === 'forgot' ? resetStep === 'email' ? 'नोंदणीकृत ईमेलवर OTP पाठवा.' : resetStep === 'otp' ? 'ईमेलवर आलेला OTP टाका.' : 'OTP पडताळला. नवीन पासवर्ड सेट करा.' : mode === 'signin' ? 'आपल्या खात्यात प्रवेश करा.' : 'नवीन खाते तयार करा.'}</p></div>
        {authView === 'login' && mode === 'signup' && <label className="block text-sm">पूर्ण नाव<input required value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete="name"/></label>}
        {(authView === 'login' || resetStep === 'email') && <label className="block text-sm">ईमेल<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete="email" disabled={authView === 'forgot' && resetStep !== 'email'}/></label>}
        {authView === 'login' && <label className="block text-sm">पासवर्ड<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}/></label>}
        {authView === 'forgot' && resetStep === 'otp' && <label className="block text-sm">ईमेल OTP<input required inputMode="numeric" autoComplete="one-time-code" value={resetOtp} onChange={e=>setResetOtp(e.target.value.replace(/\\D/g, '').slice(0, 8))} className="mt-1 w-full rounded-lg border p-3 tracking-widest" placeholder="ईमेलमधील OTP"/></label>}
        {authView === 'forgot' && resetStep === 'password' && <>
          <label className="block text-sm">नवीन पासवर्ड<input required minLength={8} type="password" autoComplete="new-password" value={resetPassword} onChange={e=>setResetPassword(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label>
          <label className="block text-sm">पासवर्ड पुन्हा टाका<input required minLength={8} type="password" autoComplete="new-password" value={resetConfirm} onChange={e=>setResetConfirm(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label>
        </>}
        {message && <p role="alert" className="text-sm text-rose-700 break-words">{message}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 font-semibold disabled:opacity-50">{busy ? 'कृपया थांबा…' : authView === 'forgot' ? resetStep === 'email' ? 'OTP पाठवा' : resetStep === 'otp' ? 'OTP पडताळा' : 'नवीन पासवर्ड जतन करा' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        {authView === 'forgot' && resetStep === 'otp' && <button type="button" disabled={busy} onClick={requestPasswordReset} className="w-full text-sm text-amber-800">OTP पुन्हा पाठवा</button>}
        {authView === 'login' && mode === 'signin' && <button type="button" onClick={()=>{setAuthView('forgot');setResetStep('email');setMessage('');}} className="w-full text-sm text-amber-800">पासवर्ड विसरलात?</button>}
        <button type="button" onClick={()=>{if(authView==='forgot'){setAuthView('login');setMode('signin');setResetStep('email');setResetOtp('');setResetPassword('');setResetConfirm('');}else setMode(mode === 'signin' ? 'signup' : 'signin');setMessage('');}} className="w-full text-sm text-amber-800">{authView === 'forgot' ? 'Sign in कडे परत जा' : mode === 'signin' ? 'नवीन खाते तयार करा' : 'आधीच खाते आहे? Sign in'}</button>
      </form>
    </div>
  );

  if (!membership) return (
    <div className="min-h-screen bg-gray-50 grid place-items-center p-4">
      <form onSubmit={bootstrap} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-sm border border-gray-200 space-y-4">
        <h1 className="text-2xl font-bold">मंडळाची प्राथमिक नोंदणी</h1>
        <p className="text-sm text-gray-600">{new URLSearchParams(window.location.search).has('invite') ? 'आमंत्रण स्वीकारण्यासाठी आमंत्रित ईमेलने sign in करा. ईमेल verification आवश्यक आहे.' : 'या खात्यासाठी सक्रिय मंडळ सदस्यत्व आढळले नाही. फक्त नवीन मंडळाचा पहिला administrator येथे प्राथमिक नोंदणी करू शकतो. विद्यमान मंडळात सहभागी होण्यासाठी administrator कडून invitation link घ्या.'}</p>
        <label className="block text-sm">मंडळाचे नाव<input required value={mandalName} onChange={e=>setMandalName(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label>
        <label className="block text-sm">पत्ता (ऐच्छिक)<textarea value={address} onChange={e=>setAddress(e.target.value)} className="mt-1 w-full rounded-lg border p-3" rows={2}/></label>
        {message && <p role="alert" className="text-sm text-rose-700 break-words">{message}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 font-semibold disabled:opacity-50">{busy ? 'नोंदणी सुरू आहे…' : 'मंडळ नोंदणी करा'}</button>
        <button type="button" onClick={()=>supabase.auth.signOut()} className="w-full text-sm text-gray-600">Sign out</button>
      </form>
    </div>
  );

  return <>{children}</>;
};
