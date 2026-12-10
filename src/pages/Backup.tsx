import React, { useState, useEffect } from 'react';
import { createFullBackupZip, BackupManifest } from '../services/backupService';
import { getItem } from '../services/storage';
import { getAllArchives } from '../utils/idb';
import { getMonthSummary } from '../services/calculationService';
import { getPrograms } from '../services/programService';
import { exportReportExcel } from '../services/exportService';
import { Download, CheckCircle, AlertCircle, RefreshCw, FileArchive, ShieldCheck } from 'lucide-react';
import { getMonthKey } from '../utils/date';


const Backup: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Existing imports already include needed ones above
// Add timeline selector and export buttons state and handlers
  const [selectedMonthKey, setSelectedMonthKey] = React.useState<string>(getMonthKey(new Date()));
  const monthData = React.useMemo(() => getMonthSummary(selectedMonthKey), [selectedMonthKey]);
  const programs = React.useMemo(() => getPrograms(), []);

  const handleExportExcel = () => {
    exportReportExcel(selectedMonthKey, monthData, programs);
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
  }, []);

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

  return (
    <div className="space-y-6 p-4 max-w-5xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">डेटा बॅकअप व सुरक्षा</h2>
          <p className="text-sm text-gray-500 mt-1">
            क्लाउड एकत्रीकरण किंवा अद्यतनापूर्वी संपूर्ण डेटाची सुरक्षित ZIP प्रत जतन करा.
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
              यामध्ये मंडळाचे <strong>सर्व सक्रिय व रद्द केलेले व्यवहार, रद्दीकरणाची कारणे, कार्यक्रम, सभासद, पावती काउंटर, आणि IndexedDB मासिक आर्काइव्ह्ज</strong> एकाच ZIP फाइलमध्ये कूटबद्ध (SHA-256 Checksum) करून जतन केले जातात.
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

        {/* Action Button */}
        <div>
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
            {/* Export Buttons for PDF & Excel */}
            <div className="flex items-center space-x-2 mt-4">
              <select
                value={selectedMonthKey}
                onChange={handleMonthChange}
                className="border rounded p-1 text-sm"
              >
                {stats.archiveMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                <option key="current" value={getMonthKey(new Date())}>
                  वर्तमान
                </option>
              </select>
              <button
                onClick={handleExportExcel}
                className="flex items-center px-3 py-1.5 bg-green-700 text-white rounded hover:bg-green-800 text-sm"
              >
                Excel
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
            <li>फक्त वाचन (Read-Only) प्रक्रिया; मूळ डेटा बदलला किंवा हटवला जात नाही.</li>
            <li>रद्द केलेले व्यवहार व त्यांची कारणे जशीच्या तशी सुरक्षित राहतात.</li>
            <li>प्रत्येक फाइलची SHA-256 हॅश सह ZIP मध्ये पडताळणी केली जाते.</li>
            <li>अपूर्ण किंवा अयशस्वी झाल्यास अर्धवट बॅकअप डाउनलोड रोखला जातो.</li>
          </ul>
        </section>
      </div>
    </div>
  );
};

export default Backup;
