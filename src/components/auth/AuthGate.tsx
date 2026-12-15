import React, { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

type Membership = { mandal_id: string; role: string; is_active: boolean };

export const AuthGate: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup' | 'recovery'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordRecovery, setPasswordRecovery] = useState(false);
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
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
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
      if (mode === 'recovery') {
        const redirectTo = `${window.location.origin}/`;
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
        if (error) throw error;
        setMessage('पासवर्ड रीसेट करण्यासाठी लिंक आपल्या ईमेलवर पाठवली आहे. ईमेलमधील लिंक उघडून नवीन पासवर्ड सेट करा.');
      } else if (mode === 'signin') {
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

  if (session && passwordRecovery) return (
    <div className="min-h-screen bg-gray-50 grid place-items-center p-4"><form onSubmit={async (event) => { event.preventDefault(); setBusy(true); setMessage(''); try { const { error } = await supabase!.auth.updateUser({ password }); if (error) throw error; setPasswordRecovery(false); setPassword(''); setMessage('पासवर्ड यशस्वीरीत्या बदलला.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'पासवर्ड बदलता आला नाही.'); } finally { setBusy(false); } }} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border space-y-4"><h1 className="text-xl font-bold">नवीन पासवर्ड सेट करा</h1><label className="block text-sm">नवीन पासवर्ड<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete="new-password"/></label>{message && <p role="status" className="text-sm text-emerald-700">{message}</p>}<button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 font-semibold">{busy ? 'कृपया थांबा…' : 'पासवर्ड बदला'}</button></form></div>
  );

  if (!session) return (
    <div className="min-h-screen bg-gray-50 grid place-items-center p-4">
      <form onSubmit={submitAuth} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-gray-200 space-y-4">
        <div><p className="text-sm text-amber-700 font-semibold">श्री सुंदरकांड मंडळ</p><h1 className="text-2xl font-bold text-gray-900">हिशेब व्यवस्थापन</h1><p className="text-sm text-gray-600 mt-1">{mode === 'signin' ? 'आपल्या खात्यात प्रवेश करा.' : mode === 'recovery' ? 'पासवर्ड रीसेट लिंक मिळवण्यासाठी ईमेल द्या.' : 'नवीन खाते तयार करा.'}</p></div>
        {mode === 'signup' && <label className="block text-sm">पूर्ण नाव<input required value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete="name"/></label>}
        <label className="block text-sm">ईमेल<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete="email"/></label>
        {mode !== 'recovery' && <label className="block text-sm">पासवर्ड<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border p-3" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}/></label>}
        {message && <p role="alert" className="text-sm text-rose-700 break-words">{message}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 font-semibold disabled:opacity-50">{busy ? 'कृपया थांबा…' : mode === 'signin' ? 'Sign in' : mode === 'recovery' ? 'रीसेट लिंक पाठवा' : 'Create account'}</button>
        {mode === 'signin' && <button type="button" onClick={()=>{setMode('recovery');setMessage('');}} className="w-full text-sm text-amber-800">पासवर्ड विसरलात? Forgot password</button>}
        <button type="button" onClick={()=>{setMode(mode === 'signin' || mode === 'recovery' ? 'signup' : 'signin');setMessage('');}} className="w-full text-sm text-amber-800">{mode === 'signup' ? 'आधीच खाते आहे? Sign in' : 'नवीन खाते तयार करा'}</button>
        {mode === 'recovery' && <button type="button" onClick={()=>{setMode('signin');setMessage('');}} className="w-full text-sm text-gray-600">Sign in कडे परत जा</button>}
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
