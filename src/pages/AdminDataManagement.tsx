import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, ShieldCheck, LockKeyhole } from 'lucide-react';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { downloadCloudBackup } from '../services/cloudBackupService';

const AdminDataManagement: React.FC = () => {
  const [isAdmin,setIsAdmin]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [counts,setCounts]=useState<Record<string,number>|null>(null);

  useEffect(()=>{let alive=true;getActiveMandalContext().then(ctx=>{if(alive)setIsAdmin(ctx.role==='admin');}).catch(()=>{if(alive)setIsAdmin(false);}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[]);

  const handleBackup=async()=>{
    setBusy(true);setError('');setMessage('');setCounts(null);
    try{const result=await downloadCloudBackup();setCounts(result.recordCounts);setMessage(`Backup डाउनलोड सुरू झाला: ${result.fileName}. कृपया फाइल आपल्या डिव्हाइसवर उघडून तपासा.`);}
    catch(e){setError(e instanceof Error?e.message:'Backup तयार करता आला नाही.');}
    finally{setBusy(false);}
  };

  if(loading)return <div className="p-6">लोड होत आहे…</div>;
  if(!isAdmin)return <div className="max-w-3xl rounded-xl border border-red-200 bg-red-50 p-6 text-red-800"><LockKeyhole className="mb-2"/>ही सुविधा फक्त मंडळ प्रशासकांसाठी आहे.</div>;

  return <div className="max-w-4xl space-y-6">
    <header><h2 className="text-2xl font-bold text-gray-900">Admin-only Data Management</h2><p className="mt-1 text-sm text-gray-600">मंडळाच्या डेटाचे सुरक्षित व्यवस्थापन, बदलांची मंजुरी आणि बॅकअप.</p></header>
    <section className="rounded-xl border bg-white p-6 space-y-3">
      <div className="flex items-center gap-2"><ShieldCheck className="h-6 w-6 text-amber-700"/><h3 className="font-semibold">Cloud backup</h3></div>
      <p className="text-sm text-gray-600">सध्याचा cloud export व्यवहार, कार्यक्रम, सभासद निर्देशिका, सेटिंग्ज आणि मासिक archives समाविष्ट करतो.</p>
      <button disabled={busy} onClick={handleBackup} className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-white disabled:opacity-50"><Download className="h-4 w-4"/>{busy?'Backup तयार होत आहे…':'नवीन Backup डाउनलोड करा'}</button>
      {message&&<p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
      {error&&<p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {counts&&<pre className="overflow-auto rounded bg-gray-50 p-3 text-xs">{JSON.stringify(counts,null,2)}</pre>}
    </section>
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 space-y-2">
      <div className="flex items-center gap-2 text-amber-950"><AlertTriangle className="h-5 w-5"/><h3 className="font-semibold">Change approvals and audit history</h3></div>
      <p className="text-sm text-amber-950">मंजुरी-आधारित बदल विनंती, approver identity आणि before/after audit नोंदींसाठी database workflow आवश्यक आहे. हा workflow लागू व तपासेपर्यंत विद्यमान व्यवहार edit/cancel प्रक्रिया वापरा; या पृष्ठावरून मंजुरी किंवा deletion उपलब्ध नाही.</p>
    </section>
    <section className="rounded-xl border border-red-200 bg-red-50 p-6 space-y-2">
      <h3 className="font-semibold text-red-900">Entire Mandal data deletion</h3>
      <p className="text-sm text-red-900">सध्या बंद आहे. केवळ browser download सुरू होणे म्हणजे backup सुरक्षितपणे साठवला किंवा restore करता येतो याची खात्री नाही. Server-verified backup, restore चाचणी, atomic admin-only delete RPC आणि re-authentication लागू होईपर्यंत संपूर्ण मंडळ हटवण्याचा पर्याय उपलब्ध केला जाणार नाही.</p>
      <button disabled className="rounded-lg bg-red-300 px-4 py-2 text-white cursor-not-allowed">Backup verification नंतरच उपलब्ध</button>
    </section>
  </div>;
};
export default AdminDataManagement;
