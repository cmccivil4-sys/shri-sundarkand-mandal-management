import React, { useEffect, useState } from 'react';
import { LockKeyhole, ShieldCheck, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  getAdminPinStatus,
  resetMandalTransactions,
  setAdminPin,
  type TransactionFactoryResetResult,
} from '../services/adminSecurityPinService';

const RESET_PHRASE = 'RESET TRANSACTIONS';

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
  const [resetting, setResetting] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [resetResult, setResetResult] = useState<TransactionFactoryResetResult | null>(null);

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
    setError('');
    setMessage('');
    if (configured && !/^[0-9]{6}$/.test(currentPin)) {
      setError('सध्याचा PIN नेमका ६ अंकी टाका.');
      return;
    }
    if (!/^[0-9]{6}$/.test(newPin)) {
      setError('नवीन PIN नेमका ६ अंकी असावा.');
      return;
    }
    if (!/^[0-9]{6}$/.test(confirmPin)) {
      setError('पुष्टी PIN नेमका ६ अंकी टाका.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('नवीन PIN आणि पुष्टी PIN जुळत नाहीत.');
      return;
    }

    setSaving(true);
    try {
      const ok = await setAdminPin(newPin, configured ? currentPin : undefined);
      if (!ok) throw new Error('सध्याचा PIN चुकीचा असू शकतो किंवा प्रयत्नांची मर्यादा लागू झाली आहे. १५ मिनिटांनी पुन्हा प्रयत्न करा.');
      setConfigured(true);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setMessage(configured ? 'Admin PIN यशस्वीरीत्या बदलला.' : 'या Admin साठी PIN सेट झाला.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PIN जतन करता आला नाही.');
    } finally {
      setSaving(false);
    }
  };

  const handleFactoryReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setResetResult(null);

    if (!/^[0-9]{6}$/.test(resetPin)) {
      setError('Reset करण्यासाठी Admin PIN नेमका ६ अंकी टाका.');
      return;
    }
    if (!backupConfirmed) {
      setError('Staging डेटाच्या backup / disposable स्वरूपाबाबत पुष्टी आवश्यक आहे.');
      return;
    }
    if (confirmationPhrase !== RESET_PHRASE) {
      setError(`पुष्टीसाठी "${RESET_PHRASE}" हे शब्द जसेच्या तसे टाका.`);
      return;
    }

    setResetting(true);
    try {
      // The RPC re-checks active Admin membership and verifies this Admin's PIN
      // in the same database transaction that performs the destructive reset.
      const result = await resetMandalTransactions(resetPin, backupConfirmed, confirmationPhrase);
      if (!result.success) {
        if (result.code === 'PIN_LOCKED') {
          throw new Error('पाच चुकीच्या प्रयत्नांमुळे PIN १५ मिनिटांसाठी लॉक झाला आहे.');
        }
        if (result.code === 'PIN_NOT_CONFIGURED') {
          throw new Error('या Admin साठी PIN सेट केलेला नाही. प्रथम PIN सेट करा.');
        }
        throw new Error('Admin PIN चुकीचा आहे. कृपया पुन्हा प्रयत्न करा.');
      }

      setResetResult(result);
      setResetPin('');
      setConfirmationPhrase('');
      setBackupConfirmed(false);
      setMessage('जमा व खर्च व्यवहार यशस्वीरीत्या हटविले. पावती क्रमांक पुन्हा 1 पासून सुरू होतील.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Factory Reset पूर्ण करता आला नाही. कोणताही अंशतः Reset स्वीकारलेला नाही.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <section className="rounded-xl border border-amber-200 bg-white p-5 space-y-4">
      <div className="flex items-center gap-2">
        <LockKeyhole className="h-5 w-5 text-amber-700" />
        <h3 className="font-semibold text-gray-900">Factory Reset सुरक्षा PIN</h3>
      </div>
      <p className="text-sm text-gray-600">
        प्रत्येक Admin साठी स्वतंत्र ६ अंकी PIN. मराठी (०–९) किंवा इंग्रजी (0–9) अंक वापरू शकता.
        PIN चा फक्त सुरक्षित hash Supabase मध्ये साठवला जातो; PIN browser storage मध्ये ठेवला जात नाही.
      </p>

      {loading ? <p className="text-sm text-gray-500">PIN स्थिती तपासत आहे…</p> : (
        <form noValidate onSubmit={handleSave} className="space-y-3">
          {configured && (
            <div>
              <label className="mb-1 block text-sm font-medium">सध्याचा PIN</label>
              <input
                type="password" inputMode="numeric" autoComplete="off" value={currentPin}
                onChange={e => setCurrentPin(normalizePinInput(e.target.value))}
                className="w-full rounded-lg border px-3 py-2"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium">{configured ? 'नवीन PIN' : 'नवीन ६ अंकी PIN'}</label>
            <input
              type="password" inputMode="numeric" autoComplete="new-password" value={newPin}
              onChange={e => setNewPin(normalizePinInput(e.target.value))}
              className="w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">नवीन PIN पुन्हा टाका</label>
            <input
              type="password" inputMode="numeric" autoComplete="new-password" value={confirmPin}
              onChange={e => setConfirmPin(normalizePinInput(e.target.value))}
              className="w-full rounded-lg border px-3 py-2"
            />
          </div>
          <button type="submit" disabled={saving} className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {saving ? 'जतन होत आहे…' : configured ? 'PIN बदला' : 'PIN सेट करा'}
          </button>
        </form>
      )}

      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {configured && (
        <div className="rounded-xl border border-red-200 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-700" />
            <h4 className="font-semibold text-red-900">फॅक्टरी डेटा रीसेट — जमा व खर्च व्यवहार</h4>
          </div>
          <p className="text-sm text-gray-700">
            हा पर्याय फक्त सक्रिय Admin साठी आहे. Reset करताना PIN ची पडताळणी डेटाबेसमध्ये प्रत्यक्ष Delete प्रक्रियेसोबतच केली जाते.
          </p>

          {!resetOpen ? (
            <button
              type="button"
              onClick={() => {
                setResetOpen(true);
                setResetResult(null);
                setResetPin('');
                setBackupConfirmed(false);
                setConfirmationPhrase('');
                setError('');
                setMessage('');
              }}
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
            >
              व्यवहार Reset उघडा
            </button>
          ) : (
            <form noValidate onSubmit={handleFactoryReset} className="space-y-3">
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2 text-sm text-red-950">
                <p className="font-semibold">कायमस्वरूपी हटविले जाणार</p>
                <p>या मंडळातील सर्व जमा (INCOME) व खर्च (EXPENSE) व्यवहार — रद्द केलेल्या नोंदींसह.</p>
                <p className="font-semibold pt-1">Reset होणार</p>
                <p>पावती क्रमांकाचा काउंटर 1 वरून पुन्हा सुरू होईल.</p>
                <p className="font-semibold pt-1">सुरक्षित राहणार</p>
                <p>कार्यक्रम (Programs), Monthly Archives, सभासद, Login Accounts, मंडळ सेटिंग्ज, PIN आणि जुना Audit History.</p>
              </div>

              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={backupConfirmed}
                  onChange={e => setBackupConfirmed(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  मी पुष्टी करतो/करते की हा Staging प्रकल्प आहे आणि आवश्यक backup घेतला आहे किंवा हा disposable Staging डेटा कायमचा हटविण्यास माझी स्पष्ट संमती आहे.
                </span>
              </label>

              <div>
                <label className="mb-1 block text-sm font-medium">पुष्टीसाठी RESET TRANSACTIONS टाइप करा</label>
                <input
                  type="text"
                  autoComplete="off"
                  value={confirmationPhrase}
                  onChange={e => setConfirmationPhrase(e.target.value)}
                  placeholder="RESET TRANSACTIONS"
                  className="w-full rounded-lg border px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Admin चा ६ अंकी PIN टाका</label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={resetPin}
                  onChange={e => setResetPin(normalizePinInput(e.target.value))}
                  className="w-full rounded-lg border px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={resetting || !backupConfirmed || confirmationPhrase !== RESET_PHRASE || resetPin.length !== 6}
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {resetting ? 'व्यवहार हटविले जात आहेत…' : 'जमा व खर्च व्यवहार कायमचे हटवा'}
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => {
                    setResetOpen(false);
                    setResetPin('');
                    setConfirmationPhrase('');
                    setBackupConfirmed(false);
                    setError('');
                  }}
                  className="rounded-lg border px-4 py-2 text-sm"
                >
                  रद्द करा
                </button>
              </div>
            </form>
          )}

          {resetResult?.success && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900 space-y-1">
              <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" />Reset पूर्ण</p>
              <p>एकूण हटविलेले व्यवहार: {resetResult.deleted_transactions ?? 0}</p>
              <p>जमा: {resetResult.deleted_income_transactions ?? 0} | खर्च: {resetResult.deleted_expense_transactions ?? 0}</p>
              <p>पुढील पावती क्रमांक: 1</p>
            </div>
          )}
        </div>
      )}

      <p className="flex items-center gap-2 text-xs text-gray-500">
        <ShieldCheck className="h-4 w-4" />
        पाच चुकीच्या PIN प्रयत्नांनंतर १५ मिनिटांचा लॉक लागू होतो. PIN व Admin अधिकारांची अंतिम पडताळणी सर्व्हरवर होते.
      </p>
    </section>
  );
};

export default AdminPinPreflight;
