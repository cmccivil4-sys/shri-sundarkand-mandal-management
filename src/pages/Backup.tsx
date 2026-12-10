import React, { useState, useEffect, useRef } from 'react';
import {
  createFullBackupZip,
  inspectBackupZip,
  restoreFromBackupZip,
  BackupManifest,
  BackupPreview,
} from '../services/backupService';
import { getItem } from '../services/storage';
import { getAllArchives } from '../utils/idb';
import { getMonthSummary, getDistinctMonthKeys } from '../services/calculationService';
import { getPrograms } from '../services/programService';
import {
  exportReportExcel,
  exportMonthlyReportPdf,
  exportConsolidatedExcel,
  exportConsolidatedReportPdf,
} from '../services/exportService';
import {
  Download,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  FileArchive,
  ShieldCheck,
  Upload,
  FileText,
  FileSpreadsheet,
  RotateCcw,
} from 'lucide-react';
import { getMonthKey, formatMonthName } from '../utils/date';

const Backup: React.FC = () => {
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manifestData, setManifestData] = useState<BackupManifest | null>(null);

  // Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupPreview | null>(null);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const currentMonthKey = React.useMemo(() => getMonthKey(new Date()), []);
  const [selectedMonthKey, setSelectedMonthKey] = React.useState<string>(currentMonthKey);

  const monthOptions = React.useMemo(() => {
    const keys = new Set<string>(getDistinctMonthKeys());
    keys.add(currentMonthKey);
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [currentMonthKey, refreshKey]);

  const monthData = React.useMemo(
    () => getMonthSummary(selectedMonthKey),
    [selectedMonthKey, refreshKey]
  );
  const programs = React.useMemo(() => getPrograms(), [refreshKey]);

  const handleExportExcel = () => {
    setErrorMessage(null);
    exportReportExcel(selectedMonthKey, monthData, programs);
  };

  const handleExportMonthlyPdf = async () => {
    setPdfLoading(true);
    setErrorMessage(null);
    const res = await exportMonthlyReportPdf(selectedMonthKey, monthData, programs);
    setPdfLoading(false);
    if (res.success && res.fileName) {
      setSuccessMessage(`मासिक PDF अहवाल तयार झाला: ${res.fileName} (${res.pageCount ?? 1} पृष्ठे)`);
    } else if (!res.success) {
      setErrorMessage(res.error || 'PDF अहवाल तयार करताना त्रुटी आली.');
    }
  };

  const handleExportConsolidatedExcel = () => {
    setErrorMessage(null);
    exportConsolidatedExcel();
  };

  const handleExportConsolidatedPdf = async () => {
    setPdfLoading(true);
    setErrorMessage(null);
    const res = await exportConsolidatedReportPdf();
    setPdfLoading(false);
    if (res.success && res.fileName) {
      setSuccessMessage(`सर्वकालीन एकत्रित PDF अहवाल तयार झाला: ${res.fileName} (${res.pageCount ?? 1} पृष्ठे)`);
    } else if (!res.success) {
      setErrorMessage(res.error || 'एकत्रित PDF अहवाल तयार करताना त्रुटी आली.');
    }
  };

  const handleMonthChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedMonthKey(e.target.value);
  };

  // Live overview stats before downloading
  const [stats, setStats] = useState<{
    txCount: number;
    cancelledTxCount: number;
    programsCount: number;
    membersCount: number;
    archiveMonths: string[];
  }>({
    txCount: 0,
    cancelledTxCount: 0,
    programsCount: 0,
    membersCount: 0,
    archiveMonths: [],
  });

  const loadStats = async () => {
    try {
      const txs = getItem<any[]>('transactions') ?? [];
      const cancelled = txs.filter((t) => t && t.cancelled === true).length;
      const progs = getItem<any[]>('programs') ?? [];
      const mems = getItem<any[]>('members') ?? [];
      const archives = await getAllArchives();

      setStats({
        txCount: txs.length,
        cancelledTxCount: cancelled,
        programsCount: progs.length,
        membersCount: mems.length,
        archiveMonths: archives.map((a) => a.monthKey).sort(),
      });
    } catch (e) {
      console.warn('Failed to inspect backup stats:', e);
    }
  };

  useEffect(() => {
    loadStats();
  }, [refreshKey]);

  const handleFullBackup = async () => {
    setLoading(true);
    setSuccessMessage(null);
    setErrorMessage(null);

    const res = await createFullBackupZip();
    setLoading(false);

    if (res.success && res.fileName && res.manifest) {
      setSuccessMessage(`पूर्ण बॅकअप यशस्वीरित्या तयार झाला आणि डाउनलोड झाला: ${res.fileName}`);
      setManifestData(res.manifest);
    } else {
      setErrorMessage(res.error || 'बॅकअप तयार करण्यात अयशस्वी.');
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setRestorePreview(null);
    setInspectError(null);
    setRestoreConfirmed(false);
    setRestoreSuccess(null);
    setRestoreError(null);

    if (!file) return;

    setInspecting(true);
    const res = await inspectBackupZip(file);
    setInspecting(false);

    if (!res.valid || !res.preview) {
      setInspectError(res.error || 'बॅकअप फाइल अवैध आहे.');
      return;
    }

    setRestorePreview(res.preview);
  };

  const handleConfirmRestore = async () => {
    if (!selectedFile || !restorePreview || !restoreConfirmed) return;

    setRestoring(true);
    setRestoreSuccess(null);
    setRestoreError(null);

    const res = await restoreFromBackupZip(selectedFile, {
      downloadPreRestoreBackup: true,
    });
    setRestoring(false);

    if (res.success && res.restoredCounts) {
      setRestoreSuccess(
        `डेटा यशस्वीरित्या पुनर्संचयित करण्यात आला (${res.restoredCounts.totalTransactions} व्यवहार, ${res.restoredCounts.programsCount} कार्यक्रम, ${res.restoredCounts.membersCount} सभासद, ${res.restoredCounts.archivedMonths.length} आर्काइव्ह). स्वयंचलित सुरक्षा बॅकअप: ${res.preRestoreFileName || '-'}`
      );
      setSelectedFile(null);
      setRestorePreview(null);
      setRestoreConfirmed(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setRefreshKey((k) => k + 1);
    } else {
      setRestoreError(res.error || 'डेटा पुनर्संचयन अयशस्वी झाले.');
    }
  };

  return (
    <div className="space-y-6 p-4 max-w-5xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">डेटा बॅकअप, अहवाल Export व पुनर्संचयन</h2>
          <p className="text-sm text-gray-500 mt-1">
            संपूर्ण डेटाची सुरक्षित ZIP प्रत जतन करा, मराठी PDF/Excel अहवाल मिळवा किंवा पडताळलेल्या ZIP मधून डेटा पुनर्संचयित करा.
          </p>
        </div>
      </div>

      {/* Main Full Backup Action Card */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <div className="flex items-center space-x-2">
              <CheckCircle className="w-6 h-6 text-blue-600" />
              <h3 className="text-xl font-bold text-gray-800">संपूर्ण डेटा बॅकअप (Full Backup ZIP)</h3>
            </div>
            <p className="text-sm text-gray-600 leading-relaxed max-w-2xl">
              यामध्ये मंडळाचे <strong>सर्व सक्रिय व रद्द केलेले व्यवहार, रद्दीकरणाची कारणे, कार्यक्रम, सभासद, सेटिंग्ज, पावती काउंटर, आणि IndexedDB मासिक आर्काइव्ह्ज</strong> एकाच ZIP फाइलमध्ये SHA-256 Checksum सह जतन केले जातात.
            </p>
          </div>
        </div>

        {/* Current Data Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 my-6">
          <div className="bg-white p-3 rounded-lg border border-blue-100 shadow-xs">
            <span className="text-xs text-gray-500">एकूण व्यवहार</span>
            <p className="text-lg font-bold text-gray-800">{stats.txCount} (रद्द: {stats.cancelledTxCount})</p>
          </div>
          <div className="bg-white p-3 rounded-lg border border-blue-100 shadow-xs">
            <span className="text-xs text-gray-500">कार्यक्रम / सण</span>
            <p className="text-lg font-bold text-gray-800">{stats.programsCount}</p>
          </div>
          <div className="bg-white p-3 rounded-lg border border-blue-100 shadow-xs">
            <span className="text-xs text-gray-500">सभासद संख्या</span>
            <p className="text-lg font-bold text-gray-800">{stats.membersCount}</p>
          </div>
          <div className="bg-white p-3 rounded-lg border border-blue-100 shadow-xs">
            <span className="text-xs text-gray-500">मासिक आर्काइव्ह्ज</span>
            <p className="text-lg font-bold text-gray-800">{stats.archiveMonths.length} महिने</p>
          </div>
        </div>

        {/* Action Button & Reports Export */}
        <div className="space-y-4">
          <button
            onClick={handleFullBackup}
            disabled={loading}
            className={`flex items-center space-x-2 px-6 py-3 rounded-lg text-white font-medium shadow transition ${
              loading
                ? 'bg-blue-400 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800'
            }`}
          >
            {loading ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                <span>सुरक्षित ZIP तयार आणि पडताळणी होत आहे...</span>
              </>
            ) : (
              <>
                <Download className="w-5 h-5" />
                <span>संपूर्ण बॅकअप ZIP डाउनलोड करा</span>
              </>
            )}
          </button>

          {/* Monthly & Consolidated Excel / PDF Export */}
          <div className="bg-white/80 border border-blue-100 rounded-lg p-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-gray-700 mr-1">मासिक अहवाल:</span>
            <select
              value={selectedMonthKey}
              onChange={handleMonthChange}
              className="border rounded px-2.5 py-1.5 text-sm bg-white"
              aria-label="अहवाल महिना निवडा"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthName(m)}{m === currentMonthKey ? ' (वर्तमान)' : ''}
                </option>
              ))}
            </select>
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center space-x-1 px-3 py-1.5 bg-green-700 text-white rounded hover:bg-green-800 text-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>मासिक Excel</span>
            </button>
            <button
              onClick={handleExportMonthlyPdf}
              disabled={pdfLoading}
              className="inline-flex items-center space-x-1 px-3 py-1.5 bg-red-700 text-white rounded hover:bg-red-800 disabled:opacity-60 text-sm"
            >
              <FileText className="w-4 h-4" />
              <span>मासिक PDF</span>
            </button>

            <span className="text-gray-300 hidden sm:inline">|</span>

            <button
              onClick={handleExportConsolidatedExcel}
              className="inline-flex items-center space-x-1 px-3 py-1.5 bg-emerald-700 text-white rounded hover:bg-emerald-800 text-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>एकत्रित Excel</span>
            </button>
            <button
              onClick={handleExportConsolidatedPdf}
              disabled={pdfLoading}
              className="inline-flex items-center space-x-1 px-3 py-1.5 bg-rose-700 text-white rounded hover:bg-rose-800 disabled:opacity-60 text-sm"
            >
              <FileText className="w-4 h-4" />
              <span>एकत्रित PDF</span>
            </button>
          </div>
        </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-lg flex items-start space-x-3 text-green-800">
            <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
            <div className="text-sm">
              <p className="font-semibold">{successMessage}</p>
              {manifestData && (
                <p className="mt-1 text-xs text-green-700">
                  पडताळणी पूर्ण: {manifestData.files.length} फाइल्सची SHA-256 तपासणी यशस्वी.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start space-x-3 text-red-800">
            <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div className="text-sm font-semibold">{errorMessage}</div>
          </div>
        )}
      </div>

      {/* Verified Backup Restore Card */}
      <section className="bg-white border border-amber-200 rounded-xl p-6 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <RotateCcw className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-lg font-bold text-gray-800">पडताळलेले बॅकअप पुनर्संचयन (Verified Restore)</h3>
            <p className="text-sm text-gray-600 mt-1">
              फक्त या अॅपने तयार केलेली वैध बॅकअप ZIP फाइल निवडा. पुनर्संचयित करण्यापूर्वी प्रत्येक फाइलचा SHA-256 चेकसम तपासला जातो व तुमच्या सध्याच्या डेटाचा स्वयंचलित सुरक्षा बॅकअप घेतला जातो.
            </p>
          </div>
        </div>

        <div>
          <label className="inline-flex items-center space-x-2 px-4 py-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg cursor-pointer hover:bg-amber-100 text-sm font-medium">
            <Upload className="w-4 h-4" />
            <span>{selectedFile ? selectedFile.name : 'बॅकअप ZIP फाइल निवडा (.zip)'}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={handleSelectRestoreFile}
              className="hidden"
            />
          </label>
        </div>

        {inspecting && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>manifest.json आणि SHA-256 चेकसम तपासणी सुरू आहे...</span>
          </div>
        )}

        {inspectError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-start gap-2">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">बॅकअप पडताळणी अयशस्वी</p>
              <p>{inspectError}</p>
            </div>
          </div>
        )}

        {restorePreview && (
          <div className="p-4 bg-amber-50/50 border border-amber-200 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-gray-800">
                बॅकअप पूर्वदृश्य (SHA-256 पडताळणी पूर्ण — {restorePreview.verifiedFilesCount} फाइल्स वैध)
              </span>
              <span className="text-xs text-gray-600">
                आवृत्ती: v{restorePreview.version} | तारीख:{' '}
                {new Date(restorePreview.backupDate).toLocaleString('mr-IN')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
              <div className="bg-white p-2.5 rounded border">
                <span className="text-xs text-gray-500">व्यवहार</span>
                <p className="font-bold text-gray-800">
                  {restorePreview.totalTransactions} (सक्रिय: {restorePreview.activeTransactions}, रद्द:{' '}
                  {restorePreview.cancelledTransactions})
                </p>
              </div>
              <div className="bg-white p-2.5 rounded border">
                <span className="text-xs text-gray-500">कार्यक्रम</span>
                <p className="font-bold text-gray-800">{restorePreview.programsCount}</p>
              </div>
              <div className="bg-white p-2.5 rounded border">
                <span className="text-xs text-gray-500">सभासद</span>
                <p className="font-bold text-gray-800">{restorePreview.membersCount}</p>
              </div>
              <div className="bg-white p-2.5 rounded border">
                <span className="text-xs text-gray-500">पावती काउंटर</span>
                <p className="font-bold text-gray-800">{restorePreview.receiptCounter}</p>
              </div>
              <div className="bg-white p-2.5 rounded border">
                <span className="text-xs text-gray-500">मासिक आर्काइव्ह्ज</span>
                <p className="font-bold text-gray-800">
                  {restorePreview.archivedMonths.length} ({restorePreview.hasSettings ? 'सेटिंग्जसह' : 'सेटिंग्जविना'})
                </p>
              </div>
            </div>

            {restorePreview.archivedMonths.length > 0 && (
              <p className="text-xs text-gray-600">
                आर्काइव्ह महिने: {restorePreview.archivedMonths.join(', ')}
              </p>
            )}

            <label className="flex items-start gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={restoreConfirmed}
                onChange={(e) => setRestoreConfirmed(e.target.checked)}
                className="mt-1"
              />
              <span>
                सध्याचा डेटा बदलण्यापूर्वी स्वयंचलित सुरक्षा बॅकअप डाउनलोड करून वरील सत्यापित डेटा पुनर्संचयित करण्यास माझी संमती आहे.
              </span>
            </label>

            <button
              type="button"
              onClick={handleConfirmRestore}
              disabled={!restoreConfirmed || restoring}
              className="inline-flex items-center space-x-2 px-5 py-2.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium transition"
            >
              {restoring ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>सुरक्षा बॅकअप व पुनर्संचयन सुरू आहे...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>डेटा सुरक्षितपणे पुनर्संचयित करा</span>
                </>
              )}
            </button>
          </div>
        )}

        {restoreSuccess && (
          <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800 flex items-start gap-2">
            <CheckCircle className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
            <span>{restoreSuccess}</span>
          </div>
        )}

        {restoreError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-start gap-2">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <span>{restoreError}</span>
          </div>
        )}
      </section>

      {/* Breakdown Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Monthly Archive Details */}
        <section className="bg-white border rounded-xl p-5 space-y-3 shadow-xs">
          <div className="flex items-center space-x-2">
            <FileArchive className="w-5 h-5 text-amber-600" />
            <h3 className="font-semibold text-gray-800">IndexedDB मासिक आर्काइव्ह्ज (Monthly Archives)</h3>
          </div>
          <p className="text-xs text-gray-500">
            मागील बंद केलेल्या महिन्यांची स्वतंत्र संकुचित ZIP माहिती.
          </p>
          <div className="pt-2">
            {stats.archiveMonths.length === 0 ? (
              <p className="text-xs text-gray-400 italic">कोणतेही मासिक आर्काइव्ह सध्या उपलब्ध नाही.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stats.archiveMonths.map((m) => (
                  <span
                    key={m}
                    className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200"
                  >
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Data Security Guarantee */}
        <section className="bg-white border rounded-xl p-5 space-y-3 shadow-xs">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-green-600" />
            <h3 className="font-semibold text-gray-800">सुरक्षा व अखंडता हमी (Data Integrity)</h3>
          </div>
          <ul className="text-xs text-gray-600 space-y-1.5 list-disc list-inside">
            <li>पडताळणी व वापरकर्ता पुष्टीशिवाय विद्यमान डेटा कधीही बदलला जात नाही.</li>
            <li>रद्द केलेले व्यवहार व त्यांची कारणे जशीच्या तशी सुरक्षित राहतात.</li>
            <li>प्रत्येक फाइलची SHA-256 हॅश सह ZIP मध्ये पडताळणी केली जाते.</li>
            <li>पुनर्संचयनादरम्यान त्रुटी आल्यास स्वयंचलित Rollback द्वारे जुना डेटा जतन राहतो.</li>
          </ul>
        </section>
      </div>
    </div>
  );
};

export default Backup;

