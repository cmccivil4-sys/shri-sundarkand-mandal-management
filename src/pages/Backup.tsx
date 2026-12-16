import React, { useEffect, useState } from 'react';
import { Download, ShieldCheck, AlertTriangle, RefreshCw, CloudUpload, History } from 'lucide-react';
import { createVerifiedCloudBackup, downloadCloudBackup, downloadVerifiedCloudBackup, listVerifiedCloudBackups } from '../services/cloudBackupService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { usePinVerification } from '../contexts/PinVerificationContext';

type BackupRun = { id: string; file_name: string; sha256: string; file_size_bytes: number; created_at: string; record_counts: Record<string, number> };
const Backup: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [history, setHistory] = useState<BackupRun[]>([]);
  const [loading, setLoading] = useState(true);
  const { requirePin } = usePinVerification();

  const refresh = async () => {
    try { const ctx = await getActiveMandalContext(); setIsAdmin(ctx.role === 'admin'); if(ctx.role === 'admin') setHistory(await listVerifiedCloudBackups() as BackupRun[]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Backup history लोड झाली नाही.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);

  const download = async () => {
    setBusy(true); setError(''); setMessage(''); setCounts(null);
    try { const result = await downloadCloudBackup(); setCounts(result.recordCounts); setMessage(`Backup डाउनलोड झाला: ${result.fileName}`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Backup डाउनलोड करता आला नाही.'); }
    finally { setBusy(false); }
  };
  const cloudBackup = async () => {
    const pinOk = await requirePin({ actionLabel: 'Verified Cloud Backup तयार करा' });
    if (!pinOk) return;
    setBusy(true); setError(''); setMessage(''); setCounts(null);
    try {
      const result = await createVerifiedCloudBackup();
      setCounts(result.recordCounts); setMessage(`Cloud backup अपलोड व checksum पडताळणी यशस्वी: ${result.fileName}`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Cloud backup तयार करता आला नाही.'); }
    finally { setBusy(false); }
  };
  const downloadHistoryItem = async (item: BackupRun) => {
    setDownloadingId(item.id); setError(''); setMessage(''); setCounts(null);
    try {
      const result = await downloadVerifiedCloudBackup(item.id);
      setCounts(result.recordCounts);
      setMessage(`जुना cloud backup checksum पडताळून डाउनलोड झाला: ${result.fileName}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cloud backup डाउनलोड किंवा पडताळता आला नाही.');
    } finally {
      setDownloadingId(null);
    }
  };

  return <div className="mx-auto max-w-3xl space-y-6">
    <div><h2 className="text-2xl font-bold text-gray-900">Cloud Backup व Export</h2><p className="mt-1 text-sm text-gray-500">Supabase मधील प्रत्यक्ष मंडळ डेटा सुरक्षित JSON फाइलमध्ये निर्यात करा.</p></div>
    {isAdmin && <section className="rounded-xl border bg-white p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-3"><CloudUpload className="h-7 w-7 text-amber-700"/><div><h3 className="font-semibold">Verified Cloud Backup</h3><p className="text-sm text-gray-500">Private Supabase Storage मध्ये अपलोड; डाउनलोड करून SHA-256 checksum व byte-for-byte पडताळणी.</p></div></div>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || loading || !!downloadingId} onClick={cloudBackup} className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2.5 text-white hover:bg-amber-800 transition disabled:opacity-50">{busy?<RefreshCw className="h-4 w-4 animate-spin"/>:<ShieldCheck className="h-4 w-4"/>}{busy?'Backup पडताळत आहे…':'Cloud मध्ये Backup तयार करा'}</button>
        <button disabled={busy || !!downloadingId} onClick={download} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 hover:bg-gray-50 transition disabled:opacity-50"><Download className="h-4 w-4"/>सध्याचा डेटा डाउनलोड करा</button>
      </div>
      {message&&<p role="status" className="rounded bg-green-50 p-3 text-sm text-green-800">{message}</p>}
      {error&&<p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {counts&&<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Object.entries(counts).map(([k,v])=><div key={k} className="rounded-lg bg-gray-50 p-3"><p className="text-xs text-gray-500">{k}</p><p className="text-xl font-bold">{v}</p></div>)}</div>}
    </section>}
    {isAdmin && <section className="rounded-xl border bg-white p-6 space-y-3"><h3 className="font-semibold flex items-center gap-2"><History className="h-5 w-5"/>Verified Backup History</h3>
      {history.length===0?<p className="text-sm text-gray-500">{loading?'लोड होत आहे…':'अजून कोणताही verified cloud backup उपलब्ध नाही.'}</p>:history.map(item=><div key={item.id} className="border-t py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1"><div className="font-medium break-all">{item.file_name}</div><div className="text-gray-500">{new Date(item.created_at).toLocaleString()} · {(item.file_size_bytes/1024).toFixed(1)} KB</div></div>
          <button type="button" disabled={busy || !!downloadingId} onClick={()=>void downloadHistoryItem(item)} className="inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
            {downloadingId===item.id?<RefreshCw className="h-4 w-4 animate-spin"/>:<Download className="h-4 w-4"/>}
            {downloadingId===item.id?'पडताळणी व डाउनलोड…':'हा Backup डाउनलोड करा'}
          </button>
        </div>
        <div className="mt-2 break-all text-xs text-gray-500">SHA-256: {item.sha256}</div>
      </div>)}
    </section>}
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-2"><div className="flex items-center gap-2 font-semibold text-amber-900"><AlertTriangle className="h-5 w-5"/>Restore / Import बाबत सूचना</div>
      <p className="text-sm text-amber-900">Backup डाउनलोड करताना Mandal ओळख, file size, JSON रचना व SHA-256 checksum तपासले जातात. ही restore चाचणी नाही. Restore सुविधा स्वतंत्र isolated restore test नंतरच उपलब्ध केली जाईल. सध्या Mandal deletion बंद आहे.</p>
      <p className="text-sm text-amber-900">Supabase database recovery / point-in-time recovery ची उपलब्धता आपल्या plan वर अवलंबून आहे.</p>
    </section>
  </div>;
};
export default Backup;
