import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings as SettingsIcon, Save, RotateCcw, CheckCircle, AlertCircle } from 'lucide-react';
import { AccountingScope, MandalSettings, PaymentMode } from '../types/Transaction';
import { getCloudSettings, saveCloudSettings, CLOUD_DEFAULT_SETTINGS } from '../services/cloudSettingsService';

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  useEffect(() => { let active=true; getCloudSettings().then(v=>{if(active)setForm(v);})
    .catch(e=>{if(active)setErrors([e instanceof Error?e.message:'सेटिंग्ज लोड करता आल्या नाहीत.']);})
    .finally(()=>{if(active)setLoading(false);}); return ()=>{active=false;}; }, []);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    try {
      const res = await saveCloudSettings(form);
      setErrors([]); setForm(res);
      setSavedMsg('मंडळ सेटिंग्ज Supabase मध्ये जतन केल्या गेल्या.');
    } catch (error) { setErrors([error instanceof Error ? error.message : 'सेटिंग्ज जतन करता आल्या नाहीत.']); }
  };

  const handleResetDefaults = async () => {
    const defaults = { ...CLOUD_DEFAULT_SETTINGS, mandalName: form.mandalName, registrationNumber: form.registrationNumber, address: form.address };
    setForm(defaults); setErrors([]);
    try { const saved = await saveCloudSettings(defaults); setForm(saved); setSavedMsg('डीफॉल्ट प्राधान्ये Supabase मध्ये जतन केली.'); }
    catch (error) { setErrors([error instanceof Error ? error.message : 'डीफॉल्ट सेटिंग्ज जतन करता आल्या नाहीत.']); }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-3 border-b">
        <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-forest" />
          <span>सेटिंग्ज</span>
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          मंडळाची मूलभूत माहिती, अहवाल व Export प्रदर्शन प्राधान्ये आणि डीफॉल्ट व्यवहार पर्याय (Supabase cloud).
        </p>
      </div>

      {/* Mandal & Export Settings Form */}
      {loading && <p className="text-sm text-gray-500">सेटिंग्ज लोड होत आहेत…</p>}
      <form onSubmit={handleSave} className="bg-white p-6 rounded-xl border shadow-xs space-y-5">
        <h3 className="text-lg font-semibold text-gray-800">मंडळ व अहवाल सेटिंग्ज</h3>

        {errors.length > 0 && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
            <ul className="list-disc list-inside">
              {errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {savedMsg && (
          <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800 flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 text-green-600" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              मंडळाचे नाव (PDF व Excel अहवाल शीर्षकासाठी) *
            </label>
            <input
              type="text"
              required
              value={form.mandalName}
              onChange={(e) => setForm({ ...form, mandalName: e.target.value })}
              className="w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="श्री सुंदरकांड मंडळ"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              नोंदणी क्रमांक (ऐच्छिक)
            </label>
            <input
              type="text"
              value={form.registrationNumber ?? ''}
              onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              className="w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="उदा. MH/1234/2024"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              पत्ता / ठिकाण (ऐच्छिक)
            </label>
            <input
              type="text"
              value={form.address ?? ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="शहर / गाव"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              डीफॉल्ट पेमेंट मोड (नवीन नोंदींसाठी)
            </label>
            <select
              value={form.defaultPaymentMode}
              onChange={(e) => setForm({ ...form, defaultPaymentMode: e.target.value as PaymentMode })}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
            >
              <option value="CASH">रोख (CASH)</option>
              <option value="BANK">बँक (BANK)</option>
              <option value="UPI">UPI</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              डीफॉल्ट खाते प्रकार (नवीन नोंदींसाठी)
            </label>
            <select
              value={form.defaultScope}
              onChange={(e) => setForm({ ...form, defaultScope: e.target.value as AccountingScope })}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
            >
              <option value="REGULAR">नियमित मंडळ (REGULAR)</option>
              <option value="PROGRAM">कार्यक्रम (PROGRAM)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t">
          <p className="text-sm font-medium text-gray-700">अहवाल व Export पर्याय</p>
          <label className="flex items-center text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.showCancelledInReports}
              onChange={(e) => setForm({ ...form, showCancelledInReports: e.target.checked })}
              className="mr-2"
            />
            PDF व Excel व्यवहार तपशीलात रद्द केलेल्या नोंदी (रद्द कारणासह) दर्शवा (एकूण रकमेतून वगळून)
          </label>
          <label className="flex items-center text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.includePaymentBreakdownInExport}
              onChange={(e) => setForm({ ...form, includePaymentBreakdownInExport: e.target.checked })}
              className="mr-2"
            />
            PDF व Excel सारांशात पेमेंट मोडनुसार (रोख / बँक / UPI) विभागणी समाविष्ट करा
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            className="inline-flex items-center space-x-2 px-4 py-2 bg-forest text-white rounded-lg hover:bg-green-800 text-sm font-medium transition"
          >
            <Save className="w-4 h-4" />
            <span>सेटिंग्ज जतन करा</span>
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center space-x-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-sm font-medium transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>डीफॉल्ट पुनर्संचयित करा</span>
          </button>
        </div>
      </form>

      {/* Data Management Section */}
      <section className="p-5 bg-white border border-red-200 rounded-xl shadow-xs">
        <h3 className="text-lg font-medium text-red-700">डेटा व्यवस्थापन (Data Management)</h3>
        <p className="mt-2 text-sm text-gray-600">
          ही क्रिया केल्यास App मधील सर्व हिशोब आणि नोंदी कायमस्वरूपी हटवेल. त्यापूर्वी Backup पानावरून पूर्ण ZIP बॅकअप डाउनलोड करणे आवश्यक आहे.
        </p>
        <button
          className="mt-3 inline-flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none text-sm font-medium"
          onClick={() => navigate('/delete-all')}
        >
          सर्व डेटा हटवा (Delete All Data)
        </button>
      </section>
    </div>
  );
};

export default Settings;
