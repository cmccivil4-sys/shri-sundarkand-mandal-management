import React, { useState } from 'react';
import { Download, ShieldCheck, AlertTriangle, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { downloadCloudBackup } from '../services/cloudBackupService';

const Backup:React.FC=()=>{
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [counts,setCounts]=useState<Record<string,number>|null>(null);
 const handle=async()=>{
  setBusy(true);setError('');setMessage('');setCounts(null);
  try{const result=await downloadCloudBackup();setCounts(result.recordCounts);setMessage(`Cloud backup तयार झाला: ${result.fileName}`);}
  catch(e){setError(e instanceof Error?e.message:'Cloud backup तयार करता आला नाही.');}
  finally{setBusy(false);}
 };
 return <div className="mx-auto max-w-3xl space-y-6">
  <div><h2 className="text-2xl font-bold text-gray-900">Cloud Backup व Export</h2><p className="mt-1 text-sm text-gray-500">Supabase मधील प्रत्यक्ष मंडळ डेटा सुरक्षित JSON फाइलमध्ये निर्यात करा.</p></div>
  <section className="rounded-xl border bg-white p-6 shadow-sm space-y-4">
   <div className="flex items-center gap-3"><ShieldCheck className="h-7 w-7 text-green-700"/><div><h3 className="font-semibold">पूर्ण Cloud Data Export</h3><p className="text-sm text-gray-500">व्यवहार, कार्यक्रम, सभासद निर्देशिका, सेटिंग्ज आणि मासिक archive snapshots.</p></div></div>
   <button disabled={busy} onClick={handle} className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-white disabled:opacity-50">{busy?<RefreshCw className="h-4 w-4 animate-spin"/>:<Download className="h-4 w-4"/>}{busy?'Backup तयार होत आहे…':'Cloud Backup डाउनलोड करा'}</button>
   {message&&<p role="status" className="rounded bg-green-50 p-3 text-sm text-green-800">{message}</p>}
   {error&&<p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
   {counts&&<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Object.entries(counts).filter(([k])=>k!=='sha256').map(([k,v])=><div key={k} className="rounded-lg bg-gray-50 p-3"><p className="text-xs text-gray-500">{k}</p><p className="text-xl font-bold">{v}</p></div>)}</div>}
  </section>
  <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-2">
   <div className="flex items-center gap-2 font-semibold text-amber-900"><AlertTriangle className="h-5 w-5"/>Restore / Import बाबत महत्त्वाची सूचना</div>
   <p className="text-sm text-amber-900">ही आवृत्ती cloud backup export करते; जुन्या LocalStorage ZIP मधून थेट Supabase restore करत नाही. चुकीचा किंवा duplicate आर्थिक डेटा आयात होऊ नये म्हणून restore सुविधा सुरक्षित, तपासलेल्या server-side प्रक्रिया आणि स्वतंत्र staging चाचणीनंतरच उपलब्ध केली जाईल.</p>
   <p className="text-sm text-amber-900">मासिक Excel अहवालासाठी Reports पृष्ठ वापरा. Supabase database recovery साठी project-level backup / point-in-time recovery उपलब्धता आपल्या Supabase plan वर अवलंबून असते.</p>
  </section>
 </div>;
};
export default Backup;
