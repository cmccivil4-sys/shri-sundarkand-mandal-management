import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { setPersistedRecoveryFlag, validateNewPasswordPair } from '../utils/passwordRecovery';
import { MandalLogo } from '../components/common/BrandAssets';

const UpdatePassword: React.FC = () => {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('पासवर्ड reset session तपासत आहोत…');

  useEffect(() => {
    if (!supabase) { setMessage('Supabase configuration missing.'); return; }
    let alive = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session && alive) {
        setReady(true); setMessage('नवीन पासवर्ड सेट करा.');
      }
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) setMessage(error.message);
      else if (data.session) { setReady(true); setMessage('नवीन पासवर्ड सेट करा.'); }
      else setMessage('Reset link कालबाह्य किंवा अवैध आहे. पुन्हा password reset मागवा.');
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const validationError = validateNewPasswordPair(password, confirm);
    if (validationError) {
      setMessage(validationError);
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setPersistedRecoveryFlag(false);
    setPassword('');
    setConfirm('');
    setMessage('पासवर्ड यशस्वीरीत्या बदलला. आता पुन्हा sign in करा.');
    await supabase.auth.signOut();
    navigate('/', { replace: true });
  };

  return <div className="min-h-screen bg-gray-50 grid place-items-center p-4">
    <form onSubmit={save} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-gray-200 space-y-4">
      <h1 className="page-title text-maroon">नवीन पासवर्ड सेट करा</h1>
      <p className="body-copy text-gray-600">{message}</p>
      {ready && <><label className="block text-[13.5px] sm:text-sm font-medium">नवीन पासवर्ड<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border p-3 text-base sm:text-[15px]"/></label>
      <label className="block text-[13.5px] sm:text-sm font-medium">पासवर्ड पुन्हा टाका<input required minLength={8} type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="mt-1 w-full rounded-lg border p-3 text-base sm:text-[15px]"/></label>
      <button disabled={busy} className="w-full rounded-lg bg-amber-700 text-white py-3 text-[15px] font-semibold disabled:opacity-50">{busy?'जतन होत आहे…':'पासवर्ड बदला'}</button></>}
      <button type="button" onClick={()=>navigate('/')} className="w-full text-sm text-amber-800">Login कडे परत जा</button>
    </form>
  </div>;
};
export default UpdatePassword;
