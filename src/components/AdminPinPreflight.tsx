import React, { useEffect, useState } from 'react';
import { LockKeyhole, ShieldCheck, AlertTriangle } from 'lucide-react';
import { getAdminPinStatus, setAdminPin, verifyAdminPin } from '../services/adminSecurityPinService';

// Convert Marathi/Arabic-Indic numerals to ASCII digits and ignore non-digit input.
const normalizePinInput = (value: string) => value
  .replace(/[०-९]/g, digit => String('०१२३४५६७८९'.indexOf(digit)))
  .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[^0-9]/g, '')
  .slice(0, 6);

const AdminPinPreflight: React.FC = () => {
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [testPin, setTestPin] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getAdminPinStatus()
      .then(value => { if (active) setConfigured(value); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'PIN स्थिती तपासता आली नाही.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setMessage('');
    if (configured && !/^[0-9]{6}$/.test(currentPin)) { setError('सध्याचा PIN नेमका ६ अंकी टाका.'); return; }
    if (!/^[0-9]{6}$/.test(newPin)) { setError('नवीन PIN नेमका ६ अंकी असावा.'); return; }
    if (!/^[0-9]{6}$/.test(confirmPin)) { setError('पुष्टी PIN नेमका ६ अंकी टाका.'); return; }
    if (newPin !== confirmPin) { setError('नवीन PIN आणि पुष्टी PIN जुळत नाहीत.'); return; }
    setSaving(true);
    try {
      const ok = await setAdminPin(newPin, configured ? currentPin : undefined);
      if (!ok) throw new Error('सध्याचा PIN चुकीचा असू शकतो किंवा प्रयत्नांची मर्यादा लागू झाली आहे. १५ मिनिटांनी पुन्हा प्रयत्न करा.');
      setConfigured(true); setCurrentPin(''); setNewPin(''); setConfirmPin('');
      setMessage(configured ? 'Admin PIN यशस्वीरीत्या बदलला.' : 'या Admin साठी PIN सेट झाला.');
    } catch (e) { setError(e instanceof Error ? e.message : 'PIN जतन करता आला नाही.'); }
    finally { setSaving(false); }
  };

  const handleVerify = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setMessage('');
    if (!/^[0-9]{6}$/.test(testPin)) { setError('PIN नेमका ६ अंकी टाका.'); return; }
    setChecking(true);
    try {
      const ok = await verifyAdminPin(testPin);
      setMessage(ok ? 'PIN पडताळणी यशस्वी. Factory Reset मात्र सध्या निष्क्रिय आहे.' : 'PIN चुकीचा आहे किंवा प्रयत्नांची मर्यादा लागू झाली आहे.');
      setTestPin('');
    } catch (e) { setError(e instanceof Error ? e.message : 'PIN पडताळता आला नाही.'); }
    finally { setChecking(false); }
  };

  return <section className="rounded-xl border border-amber-200 bg-white p-5 space-y-4">
    <div className="flex items-center gap-2"><LockKeyhole className="h-5 w-5 text-amber-700"/><h3 className="font-semibold text-gray-900">Factory Reset सुरक्षा PIN</h3></div>
    <p className="text-sm text-gray-600">प्रत्येक Admin साठी स्वतंत्र ६ अंकी PIN. मराठी (०–९) किंवा इंग्रजी (0–9) अंक वापरू शकता. PIN चा फक्त सुरक्षित hash Supabase मध्ये साठवला जातो; PIN browser storage मध्ये ठेवला जात नाही.</p>
    {loading ? <p className="text-sm text-gray-500">PIN स्थिती तपासत आहे…</p> : <>
      <form noValidate onSubmit={handleSave} className="space-y-3">
        {configured && <div><label className="mb-1 block text-sm font-medium">सध्याचा PIN</label><input type="password" inputMode="numeric" autoComplete="off" value={currentPin} onChange={e=>setCurrentPin(normalizePinInput(e.target.value))} className="w-full rounded-lg border px-3 py-2" /></div>}
        <div><label className="mb-1 block text-sm font-medium">{configured ? 'नवीन PIN' : 'नवीन ६ अंकी PIN'}</label><input type="password" inputMode="numeric" autoComplete="new-password" value={newPin} onChange={e=>setNewPin(normalizePinInput(e.target.value))} className="w-full rounded-lg border px-3 py-2" /></div>
        <div><label className="mb-1 block text-sm font-medium">नवीन PIN पुन्हा टाका</label><input required type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="new-password" value={confirmPin} onChange={e=>setConfirmPin(normalizePinInput(e.target.value))} className="w-full rounded-lg border px-3 py-2" /></div>
        <button type="submit" disabled={saving} className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? 'जतन होत आहे…' : configured ? 'PIN बदला' : 'PIN सेट करा'}</button>
      </form>
      {configured && <form noValidate onSubmit={handleVerify} className="space-y-2 border-t pt-4">
        <h4 className="text-sm font-semibold">PIN पडताळणी चाचणी</h4>
        <div><label className="mb-1 block text-sm">तुमचा PIN टाका</label><input required type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={testPin} onChange={e=>setTestPin(normalizePinInput(e.target.value))} className="w-full rounded-lg border px-3 py-2" /></div>
        <button type="submit" disabled={checking} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">{checking ? 'तपासत आहे…' : 'PIN तपासा'}</button>
      </form>}
    </>}
    {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="rounded-lg bg-amber-50 p-3 space-y-1">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900"><AlertTriangle className="h-4 w-4"/>Factory Reset अद्याप बंद आहे</p>
      <p className="text-sm text-amber-900">PIN सेट व पडताळणी करता येते; यामुळे कोणताही डेटा हटवला जाणार नाही. Backup Restore प्रक्रिया स्वतंत्र चाचणी वातावरणात यशस्वीरीत्या तपासल्यानंतरच Reset सुविधा विकसित व सक्रिय केली जाईल.</p>
    </div>
    <p className="flex items-center gap-2 text-xs text-gray-500"><ShieldCheck className="h-4 w-4"/>५ चुकीच्या प्रयत्नांनंतर १५ मिनिटांचा लॉक लागू होतो.</p>
  </section>;
};

export default AdminPinPreflight;
