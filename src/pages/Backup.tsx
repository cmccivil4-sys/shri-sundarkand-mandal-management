import React, { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CloudUpload,
  Download,
  History,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  createVerifiedCloudBackup,
  deleteVerifiedCloudBackup,
  downloadCloudBackup,
  downloadVerifiedCloudBackup,
  listVerifiedCloudBackups,
  renameVerifiedCloudBackup,
} from '../services/cloudBackupService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { usePinVerification } from '../contexts/PinVerificationContext';
import { CollapsibleSection } from '../components/common/CollapsibleSection';
import { Modal } from '../components/common/Modal';
import { stripJsonExtension, validateAndNormalizeBackupFileName } from '../utils/backupFileName';

type BackupRun = {
  id: string;
  file_name: string;
  sha256: string;
  file_size_bytes: number;
  created_at: string;
  record_counts: Record<string, number>;
};
type BackupSectionKey = 'create' | 'history' | 'info';

const Backup: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [history, setHistory] = useState<BackupRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<BackupSectionKey | null>(null);

  const [renameTarget, setRenameTarget] = useState<BackupRun | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<BackupRun | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const { requirePin } = usePinVerification();

  const toggleSection = (section: BackupSectionKey) => {
    setActiveSection((prev) => (prev === section ? null : section));
  };

  const refresh = async () => {
    try {
      const ctx = await getActiveMandalContext();
      setIsAdmin(ctx.role === 'admin');
      if (ctx.role === 'admin') {
        setHistory((await listVerifiedCloudBackups()) as BackupRun[]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backup history लोड झाली नाही.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const download = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    setCounts(null);
    try {
      const result = await downloadCloudBackup();
      setCounts(result.recordCounts);
      setMessage(`Backup डाउनलोड झाला: ${result.fileName}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backup डाउनलोड करता आला नाही.');
    } finally {
      setBusy(false);
    }
  };

  const cloudBackup = async () => {
    const pinOk = await requirePin({ actionLabel: 'Verified Cloud Backup तयार करा' });
    if (!pinOk) return;
    setBusy(true);
    setError('');
    setMessage('');
    setCounts(null);
    try {
      const result = await createVerifiedCloudBackup();
      setCounts(result.recordCounts);
      setMessage(`Cloud backup अपलोड व checksum पडताळणी यशस्वी: ${result.fileName}`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cloud backup तयार करता आला नाही.');
    } finally {
      setBusy(false);
    }
  };

  const downloadHistoryItem = async (item: BackupRun) => {
    setDownloadingId(item.id);
    setError('');
    setMessage('');
    setCounts(null);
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

  const openRenameModal = (item: BackupRun) => {
    setRenameTarget(item);
    setRenameValue(stripJsonExtension(item.file_name));
    setRenameError('');
    setError('');
    setMessage('');
  };

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    if (!renameTarget) return;

    const validation = validateAndNormalizeBackupFileName(renameValue);
    if (!validation.valid) {
      setRenameError(validation.error);
      return;
    }

    if (validation.fileName === renameTarget.file_name) {
      setRenameTarget(null);
      return;
    }

    const pinOk = await requirePin({ actionLabel: 'Backup फाइलचे नाव बदला' });
    if (!pinOk) return;

    setMutatingId(renameTarget.id);
    setRenameError('');
    setError('');
    setMessage('');
    try {
      const result = await renameVerifiedCloudBackup(renameTarget.id, validation.fileName);
      setHistory((prev) =>
        prev.map((row) =>
          row.id === renameTarget.id ? { ...row, file_name: result.fileName } : row
        )
      );
      setMessage(`बॅकअप फाइलचे नाव यशस्वीरीत्या बदलले: ${result.fileName}`);
      setRenameTarget(null);
    } catch (e) {
      setRenameError(e instanceof Error ? e.message : 'Backup फाइलचे नाव बदलता आले नाही.');
    } finally {
      setMutatingId(null);
    }
  };

  const openDeleteModal = (item: BackupRun) => {
    setDeleteTarget(item);
    setDeleteError('');
    setError('');
    setMessage('');
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    const pinOk = await requirePin({ actionLabel: 'Verified Backup कायमचा हटवा' });
    if (!pinOk) return;

    setMutatingId(deleteTarget.id);
    setDeleteError('');
    setError('');
    setMessage('');
    try {
      const result = await deleteVerifiedCloudBackup(deleteTarget.id);
      setHistory((prev) => prev.filter((row) => row.id !== deleteTarget.id));
      if (result.storageWarning) {
        setError(result.storageWarning);
      } else {
        setMessage(`Verified backup कायमचा हटवला: ${result.fileName}`);
      }
      setDeleteTarget(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Verified backup हटवता आला नाही.');
    } finally {
      setMutatingId(null);
    }
  };

  const renamePreview = renameValue.trim()
    ? validateAndNormalizeBackupFileName(renameValue)
    : null;
  const anyActionBusy = busy || Boolean(downloadingId) || Boolean(mutatingId);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="pb-3 border-b">
        <h2 className="page-title text-gray-900">Cloud Backup व Export</h2>
        <p className="mt-1 body-copy text-gray-500">खालीलपैकी आवश्यक विभागावर क्लिक करून उघडा.</p>
      </div>

      {message && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 break-words">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 break-words">
          {error}
        </p>
      )}

      {isAdmin && (
        <CollapsibleSection
          id="backup-create"
          title="Verified Cloud Backup"
          subtitle="Private Supabase Storage मध्ये अपलोड; SHA-256 checksum पडताळणीसह JSON निर्यात."
          icon={<CloudUpload className="h-5 w-5 text-amber-700 shrink-0" />}
          isOpen={activeSection === 'create'}
          onToggle={() => toggleSection('create')}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                disabled={anyActionBusy || loading}
                onClick={cloudBackup}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-amber-800 transition disabled:opacity-50"
              >
                {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {busy ? 'Backup पडताळत आहे…' : 'Cloud मध्ये Backup तयार करा'}
              </button>
              <button
                disabled={anyActionBusy}
                onClick={download}
                className="inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium hover:bg-gray-50 transition disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                सध्याचा डेटा डाउनलोड करा
              </button>
            </div>
            {counts && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Object.entries(counts).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-gray-50 p-3">
                    <p className="meta-text text-gray-500">{k}</p>
                    <p className="kpi-value text-gray-900">{v}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {isAdmin && (
        <CollapsibleSection
          id="backup-history"
          title={`Verified Backup History (${history.length})`}
          subtitle="पूर्वी घेतलेले verified cloud backups पहा, नाव बदला, डाउनलोड करा किंवा हटवा."
          icon={<History className="h-5 w-5 text-forest shrink-0" />}
          isOpen={activeSection === 'history'}
          onToggle={() => toggleSection('history')}
        >
          <div className="space-y-3">
            {history.length === 0 ? (
              <p className="body-copy text-gray-500">
                {loading ? 'लोड होत आहे…' : 'अजून कोणताही verified cloud backup उपलब्ध नाही.'}
              </p>
            ) : (
              history.map((item) => {
                const isMutatingThis = mutatingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="border-t first:border-t-0 py-3.5 space-y-2.5 text-sm"
                    data-testid={`backup-history-row-${item.id}`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-900 break-all leading-snug">
                        {item.file_name}
                      </div>
                      <div className="meta-text text-gray-500 mt-0.5 tabular-nums">
                        {new Date(item.created_at).toLocaleString('mr-IN')} ·{' '}
                        {(item.file_size_bytes / 1024).toFixed(1)} KB
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={anyActionBusy}
                        onClick={() => void downloadHistoryItem(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs sm:text-[13px] font-medium text-gray-800 hover:bg-gray-50 transition disabled:opacity-50"
                      >
                        {downloadingId === item.id ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>{downloadingId === item.id ? 'पडताळणी व डाउनलोड…' : 'हा Backup डाउनलोड करा'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={anyActionBusy}
                        onClick={() => openRenameModal(item)}
                        aria-label={`${item.file_name} नाव बदला`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-1.5 text-xs sm:text-[13px] font-medium text-maroon hover:bg-amber-100 transition disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>नाव बदला</span>
                      </button>

                      <button
                        type="button"
                        disabled={anyActionBusy}
                        onClick={() => openDeleteModal(item)}
                        aria-label={`${item.file_name} हटवा`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs sm:text-[13px] font-medium text-red-700 hover:bg-red-100 transition disabled:opacity-50"
                      >
                        {isMutatingThis ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>हटवा</span>
                      </button>
                    </div>

                    <div className="break-all font-mono text-[11px] sm:text-xs text-gray-500">
                      SHA-256: {item.sha256}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </CollapsibleSection>
      )}

      <CollapsibleSection
        id="backup-restore-info"
        title="Restore / Import बाबत सूचना"
        subtitle="Backup पडताळणी व recovery धोरण माहिती"
        icon={<AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" />}
        borderClassName="border-amber-200"
        headerHoverClassName="hover:bg-amber-50/40"
        isOpen={activeSection === 'info'}
        onToggle={() => toggleSection('info')}
      >
        <div className="space-y-2 body-copy text-amber-900">
          <p>
            Backup डाउनलोड करताना Mandal ओळख, file size, JSON रचना व SHA-256 checksum तपासले जातात. ही restore चाचणी नाही. Restore सुविधा स्वतंत्र isolated restore test नंतरच उपलब्ध केली जाईल. सध्या Mandal deletion बंद आहे.
          </p>
          <p>
            Supabase database recovery / point-in-time recovery ची उपलब्धता आपल्या plan वर अवलंबून आहे.
          </p>
        </div>
      </CollapsibleSection>

      {/* Rename Backup Modal */}
      <Modal
        isOpen={Boolean(renameTarget)}
        onClose={() => {
          if (!mutatingId) setRenameTarget(null);
        }}
        title="बॅकअप फाइलचे नाव बदला"
      >
        {renameTarget && (
          <form onSubmit={(e) => void submitRename(e)} className="space-y-4">
            <div className="rounded-lg border border-gold-light bg-cream/60 p-3 meta-text text-[#5C4030]">
              <p className="font-medium text-maroon">सध्याचे नाव:</p>
              <p className="break-all mt-0.5">{renameTarget.file_name}</p>
            </div>

            <label className="block space-y-1.5">
              <span className="block text-sm font-medium text-gray-800">नवीन फाइलचे नाव</span>
              <input
                type="text"
                required
                autoFocus
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value);
                  setRenameError('');
                }}
                placeholder="उदा. hanuman-jayanti-2026"
                className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-base sm:text-[15px] focus:border-maroon focus:outline-none focus:ring-2 focus:ring-gold-light/60"
              />
              <span className="block meta-text text-gray-500">
                फक्त नाव बदला; <code className="font-mono">.json</code> विस्तार आपोआप जोडला जाईल. मूळ बॅकअप डेटा व SHA-256 checksum सुरक्षित राहतात.
              </span>
            </label>

            {renamePreview && renamePreview.valid && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 meta-text text-emerald-900 break-all">
                नवीन नाव: <strong className="font-semibold">{renamePreview.fileName}</strong>
              </div>
            )}

            {renameError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {renameError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(mutatingId)}
                onClick={() => setRenameTarget(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={Boolean(mutatingId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                {mutatingId === renameTarget.id ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Pencil className="h-4 w-4" />
                )}
                <span>{mutatingId === renameTarget.id ? 'बदलत आहे…' : 'नाव जतन करा'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Backup Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!mutatingId) setDeleteTarget(null);
        }}
        title="Verified Backup हटवा"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-950 space-y-1.5">
              <p className="font-semibold break-words">
                &ldquo;<span className="break-all">{deleteTarget.file_name}</span>&rdquo; हा verified backup कायमचा हटवायचा आहे का?
              </p>
              <p className="meta-text text-red-800">
                दिनांक: {new Date(deleteTarget.created_at).toLocaleString('mr-IN')} · आकार:{' '}
                {(deleteTarget.file_size_bytes / 1024).toFixed(1)} KB
              </p>
              <p className="meta-text text-red-900 pt-1">
                यामुळे इतिहासातील नोंद व Private Supabase Storage मधील JSON बॅकअप फाइल कायमची हटवली जाईल. ही क्रिया पुन्हा मागे घेता येत नाही.
              </p>
            </div>

            {deleteError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {deleteError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(mutatingId)}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                रद्द करा
              </button>
              <button
                type="button"
                disabled={Boolean(mutatingId)}
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {mutatingId === deleteTarget.id ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>{mutatingId === deleteTarget.id ? 'हटवत आहे…' : 'कायमचे हटवा'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Backup;
