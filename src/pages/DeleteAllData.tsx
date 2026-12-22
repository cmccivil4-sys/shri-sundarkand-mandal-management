import React, { useState } from 'react';
import { Download, CheckCircle, AlertCircle, ShieldCheck } from 'lucide-react';
import { createFullBackupZip, BackupManifest } from '../services/backupService';
import { clearAllAppData } from '../services/clearDataService';
import { useNavigate } from 'react-router-dom';

const DeleteAllData: React.FC = () => {
  const navigate = useNavigate();
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<BackupManifest | null>(null);

  const handleBackup = async () => {
    setBackupLoading(true);
    setBackupError(null);
    setBackupSuccess(null);
    const res = await createFullBackupZip();
    setBackupLoading(false);
    if (res.success && res.fileName && res.manifest) {
      setBackupSuccess(`Backup created: ${res.fileName}`);
      setManifest(res.manifest);
    } else {
      setBackupError(res.error ?? 'Backup failed');
    }
  };

  // Deletion workflow
  const [checked, setChecked] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canDelete = checked && phrase.trim() === 'DELETE ALL DATA';

  const handleDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    setDeleteResult(null);
    try {
      const res = await clearAllAppData();
      if (res.error) {
        setDeleteError(res.error);
      } else {
        setDeleteResult('All app data deleted successfully.');
        setTimeout(() => navigate('/dashboard'), 1500);
      }
    } catch (e) {
      setDeleteError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-3.5 sm:p-6 space-y-6 sm:space-y-8">
      <h2 className="page-title text-gray-800">सर्व डेटा हटवा (Delete All Data)</h2>

      {/* Backup Section */}
      <section className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
              <h3 className="section-title text-gray-800">पूर्ण बॅकअप (Full Backup ZIP)</h3>
            </div>
            <p className="body-copy text-gray-600">अॅपचा सर्व डेटा, IndexedDB आणि LocalStorage चे सुरक्षित ZIP बॅकअप तयार करा.</p>
          </div>
          <button
            disabled={backupLoading}
            className="inline-flex items-center px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
            onClick={handleBackup}
          >
            <Download className="mr-2 w-4 h-4" />
            {backupLoading ? 'बॅकअप तयार होत आहे…' : 'बॅकअप डाउनलोड'}
          </button>
        </div>
        {backupSuccess && (
          <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded flex items-start space-x-3 text-green-800">
            <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
            <div className="text-sm">{backupSuccess}</div>
          </div>
        )}
        {backupError && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded flex items-start space-x-3 text-red-800">
            <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div className="text-sm">{backupError}</div>
          </div>
        )}
        {manifest && (
          <div className="mt-2 text-xs text-gray-600">{`ZIP contains ${manifest.files.length} files – SHA‑256 verified`}</div>
        )}
      </section>

      {/* Deletion Section */}
      <section className="border border-red-200 rounded-xl p-6 bg-red-50">
        <h3 className="text-lg font-medium text-red-700 mb-3">डेटा हटवण्याची पुष्टी</h3>
        <div className="flex items-center space-x-2 mb-4">
          <input
            type="checkbox"
            id="confirm"
            checked={checked}
            onChange={e => setChecked(e.target.checked)}
            className="h-4 w-4 text-red-600 border-gray-300 rounded"
          />
          <label htmlFor="confirm" className="text-sm text-gray-800">मी बॅकअप तयार केला आहे आणि सर्व डेटा हटवण्यास तयार आहे.</label>
        </div>
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-800 mb-1">पुष्टी वाक्य (बरोबर टाइप करा):</label>
          <input
            type="text"
            placeholder="DELETE ALL DATA"
            value={phrase}
            onChange={e => setPhrase(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
          />
        </div>
        <button
          disabled={!canDelete || deleting}
          className="inline-flex items-center px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
          onClick={handleDelete}
        >
          {deleting ? 'हटवत आहे…' : 'सर्व डेटा हटवा'}
        </button>
        {deleteResult && (
          <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded flex items-start space-x-3 text-green-800">
            <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
            <div className="text-sm">{deleteResult}</div>
          </div>
        )}
        {deleteError && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded flex items-start space-x-3 text-red-800">
            <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div className="text-sm">{deleteError}</div>
          </div>
        )}
      </section>
    </div>
  );
};

export default DeleteAllData;
