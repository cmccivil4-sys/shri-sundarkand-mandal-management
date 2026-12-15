import React, { useState, useMemo } from 'react';
import {
  getMonthSummary,
  getAllHistoricalMonthlyRecords,
  getDistinctYears,
} from '../services/calculationService';
import { cancelTransaction } from '../services/transactionService';
import { getItem } from '../services/storage';
import { getPrograms } from '../services/programService';
import { getMonthKey, getPreviousMonthKey, getNextMonthKey } from '../utils/date';
import { Modal } from '../components/common/Modal';
import { IncomeForm } from '../components/income/IncomeForm';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { IncomeTransaction, ExpenseTransaction } from '../types/Transaction';
import {
  exportReportExcel,
  exportMonthlyReportPdf,
  exportConsolidatedExcel,
  exportConsolidatedReportPdf,
} from '../services/exportService';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Clock,
  PlusCircle,
  ListFilter,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';

export const monthNamesMarathi = [
  'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
  'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'
];

export function formatMonthName(mKey: string): string {
  const parts = mKey.split('-');
  const y = parts[0];
  const m = parts[1];
  const idx = parseInt(m, 10) - 1;
  const monthName = monthNamesMarathi[idx];
  if (!monthName || isNaN(idx)) return mKey;
  return `${monthName} ${y}`;
}

const Reports: React.FC = () => {
  const [refreshKey, setRefreshKey] = useState(0);

  // Compute current year and month in Asia/Kolkata timezone
  const { initialYear, initialMonthNum } = useMemo(() => {
    const curKey = getMonthKey(new Date());
    const [y, m] = curKey.split('-').map(Number);
    return { initialYear: y, initialMonthNum: m };
  }, []);

  // Independent editable states for Year and Month
  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [yearInput, setYearInput] = useState<string>(String(initialYear));
  const [selectedMonthNum, setSelectedMonthNum] = useState<number>(initialMonthNum);

  React.useEffect(() => {
    setYearInput(String(selectedYear));
  }, [selectedYear]);

  // Derived selected YYYY-MM key (always reflects current user selection)
  const selectedMonthKey = useMemo(() => {
    const mStr = String(selectedMonthNum).padStart(2, '0');
    return `${selectedYear}-${mStr}`;
  }, [selectedYear, selectedMonthNum]);

  // Distinct recorded years from central ledger to offer quick year shortcuts
  const recordedYears = useMemo(() => getDistinctYears(), [refreshKey]);
  const availableYearOptions = useMemo(() => {
    const yearSet = new Set<number>(recordedYears);
    yearSet.add(initialYear);
    yearSet.add(selectedYear);
    // Provide a reasonable surrounding window if needed
    yearSet.add(initialYear - 1);
    yearSet.add(initialYear + 1);
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [recordedYears, initialYear, selectedYear]);

  // Load ready metadata to check verified archive status
  const readyMeta = useMemo(() => {
    return getItem<Record<string, boolean>>('regularArchivesMeta') ?? {};
  }, [refreshKey]);

  // All historical summaries list (only months with recorded transactions)
  const historicalRecords = useMemo(() => {
    return getAllHistoricalMonthlyRecords(readyMeta);
  }, [readyMeta, refreshKey]);

  // Selected month detail data (safely returns 0 totals for empty months)
  const monthData = useMemo(() => {
    return getMonthSummary(selectedMonthKey);
  }, [selectedMonthKey, refreshKey]);

  const programs = useMemo(() => getPrograms(), [refreshKey]);

  // Modal States for Add / Edit / Cancel in Historical Month
  const [showAddIncome, setShowAddIncome] = useState(false);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [editTx, setEditTx] = useState<IncomeTransaction | ExpenseTransaction | null>(null);
  const [cancelTx, setCancelTx] = useState<IncomeTransaction | ExpenseTransaction | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Calendar Navigation: Move exactly 1 calendar month
  const handlePrevMonth = () => {
    const prevKey = getPreviousMonthKey(selectedMonthKey);
    const [y, m] = prevKey.split('-').map(Number);
    setSelectedYear(y);
    setSelectedMonthNum(m);
  };

  const handleNextMonth = () => {
    const nextKey = getNextMonthKey(selectedMonthKey);
    const [y, m] = nextKey.split('-').map(Number);
    setSelectedYear(y);
    setSelectedMonthNum(m);
  };

  // Jump directly to a month from the historical table
  const handleSelectFromTable = (mKey: string) => {
    const [y, m] = mKey.split('-').map(Number);
    setSelectedYear(y);
    setSelectedMonthNum(m);
  };

  const handleRefresh = () => {
    setRefreshKey((k) => k + 1);
  };

  const handleConfirmCancel = () => {
    if (!cancelTx) return;
    if (!cancelReason.trim()) {
      setCancelError('रद्दीकरण कारण आवश्यक आहे.');
      return;
    }
    const success = cancelTransaction(cancelTx.id, cancelReason.trim());
    if (success) {
      setCancelTx(null);
      setCancelReason('');
      setCancelError('');
      handleRefresh();
    } else {
      setCancelError('रद्दीकरण अयशस्वी झाले.');
    }
  };

  const handleExportMonthlyExcel = () => {
    exportReportExcel(selectedMonthKey, monthData, programs);
    setExportNotice({
      type: 'ok',
      text: `${formatMonthName(selectedMonthKey)} चा Excel अहवाल (Report_${selectedMonthKey}.xlsx) डाउनलोड झाला.`,
    });
  };

  const handleExportMonthlyPdf = async () => {
    setExportBusy(true);
    setExportNotice(null);
    const res = await exportMonthlyReportPdf(selectedMonthKey, monthData, programs);
    setExportBusy(false);
    if (res.success && res.fileName) {
      setExportNotice({
        type: 'ok',
        text: `मासिक PDF अहवाल तयार झाला: ${res.fileName} (${res.pageCount ?? 1} पृष्ठे)`,
      });
    } else {
      setExportNotice({
        type: 'err',
        text: res.error || 'PDF अहवाल तयार करताना त्रुटी आली.',
      });
    }
  };

  const handleExportConsolidatedExcel = () => {
    exportConsolidatedExcel();
    setExportNotice({
      type: 'ok',
      text: 'सर्वकालीन एकत्रित व कार्यक्रमनिहाय Excel अहवाल डाउनलोड झाला.',
    });
  };

  const handleExportConsolidatedPdf = async () => {
    setExportBusy(true);
    setExportNotice(null);
    const res = await exportConsolidatedReportPdf();
    setExportBusy(false);
    if (res.success && res.fileName) {
      setExportNotice({
        type: 'ok',
        text: `सर्वकालीन एकत्रित PDF अहवाल तयार झाला: ${res.fileName} (${res.pageCount ?? 1} पृष्ठे)`,
      });
    } else {
      setExportNotice({
        type: 'err',
        text: res.error || 'एकत्रित PDF अहवाल तयार करताना त्रुटी आली.',
      });
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Title & Report Exports */}
      <div className="pb-3 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">मासिक नोंदी व अहवाल (Monthly Timeline)</h2>
          <p className="text-sm text-gray-500 mt-1">
            प्रत्येक महिन्याचा जमा-खर्च हिशोब, तपशीलवार नोंदी व सुरक्षित संग्रहण स्थिती.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportMonthlyExcel}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-green-700 hover:bg-green-800 text-white rounded-lg text-xs font-medium transition"
            title="निवडलेल्या महिन्याचा Excel अहवाल"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>मासिक Excel</span>
          </button>
          <button
            onClick={handleExportMonthlyPdf}
            disabled={exportBusy}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white rounded-lg text-xs font-medium transition"
            title="निवडलेल्या महिन्याचा मराठी PDF अहवाल"
          >
            <FileText className="w-4 h-4" />
            <span>मासिक PDF</span>
          </button>
          <button
            onClick={handleExportConsolidatedExcel}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-medium transition"
            title="सर्वकालीन एकत्रित व कार्यक्रमनिहाय Excel अहवाल"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>एकत्रित Excel</span>
          </button>
          <button
            onClick={handleExportConsolidatedPdf}
            disabled={exportBusy}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white rounded-lg text-xs font-medium transition"
            title="सर्वकालीन एकत्रित व कार्यक्रमनिहाय मराठी PDF अहवाल"
          >
            <FileText className="w-4 h-4" />
            <span>एकत्रित PDF</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div
          role="status"
          className={`p-3 rounded-lg border text-sm ${
            exportNotice.type === 'ok'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {exportNotice.text}
        </div>
      )}

      {/* SECTION 1: TIMELINE SELECTOR & CURRENTLY SELECTED MONTH */}
      <div className="bg-white rounded-xl border shadow-xs p-6 space-y-6">
        {/* Month & Year Independent Editable Selector Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gray-50 p-4 rounded-xl border">
          <div className="flex items-center space-x-3">
            <Calendar className="w-6 h-6 text-blue-600 shrink-0" />
            <div>
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">निवडलेला महिना व वर्ष</span>
              <h3 className="text-xl font-bold text-gray-900">{formatMonthName(selectedMonthKey)}</h3>
            </div>
            {readyMeta[selectedMonthKey] ? (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                <ShieldCheck className="w-3.5 h-3.5 mr-1 text-green-600" />
                आर्काइव्ह पडताळलेले
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                <Clock className="w-3.5 h-3.5 mr-1 text-amber-600" />
                थेट (Live / चालू)
              </span>
            )}
          </div>

          {/* Steppers & Independent Editable Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Previous 1 Month Stepper */}
            <button
              onClick={handlePrevMonth}
              className="flex items-center px-3 py-2 border rounded-lg bg-white text-gray-700 hover:bg-gray-100 shadow-xs transition text-xs font-medium"
              title="मागील महिना"
            >
              <ChevronLeft className="w-4 h-4 mr-0.5" />
              <span>मागील महिना</span>
            </button>

            {/* Independent Month Selector Dropdown (January to December) */}
            <div className="flex items-center space-x-1">
              <label htmlFor="month-select" className="sr-only">महिना निवडा</label>
              <select
                id="month-select"
                value={selectedMonthNum}
                onChange={(e) => setSelectedMonthNum(Number(e.target.value))}
                className="border rounded-lg px-3 py-2 bg-white text-sm font-semibold text-gray-800 shadow-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                {monthNamesMarathi.map((name, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            {/* Independent Year Selector (Editable input + quick dropdown) */}
            <div className="flex items-center space-x-1">
              <label htmlFor="year-select" className="sr-only">वर्ष निवडा</label>
              <select
                id="year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="border rounded-lg px-3 py-2 bg-white text-sm font-semibold text-gray-800 shadow-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                {availableYearOptions.map((y) => (
                  <option key={y} value={y}>
                    वर्ष {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Manual Year Number Input for typing any custom year */}
            <div className="flex items-center">
              <input
                type="number"
                min="1900"
                max="2100"
                value={yearInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setYearInput(raw);
                  const val = Number(raw);
                  if (raw.length === 4 && !isNaN(val) && val >= 1900 && val <= 2100) {
                    setSelectedYear(val);
                  }
                }}
                onBlur={() => setYearInput(String(selectedYear))}
                className="w-20 border rounded-lg px-2 py-2 text-sm text-center font-medium bg-white text-gray-800 shadow-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                placeholder="वर्ष टाइप करा"
                title="वर्ष टाइप करा"
              />
            </div>

            {/* Next 1 Month Stepper */}
            <button
              onClick={handleNextMonth}
              className="flex items-center px-3 py-2 border rounded-lg bg-white text-gray-700 hover:bg-gray-100 shadow-xs transition text-xs font-medium"
              title="पुढील महिना"
            >
              <span>पुढील महिना</span>
              <ChevronRight className="w-4 h-4 ml-0.5" />
            </button>
          </div>
        </div>

        {/* Selected Month Key Metrics */}
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-green-50/50 rounded-xl border border-green-200">
              <span className="text-xs font-semibold text-green-800">नियमित जमा (Income)</span>
              <p className="mt-2 text-2xl font-bold text-green-900">
                ₹{monthData.regular.totalIncome.toLocaleString('mr-IN')}
              </p>
              <span className="text-xs text-green-700">रद्द नोंदी वगळून</span>
            </div>

            <div className="p-4 bg-red-50/50 rounded-xl border border-red-200">
              <span className="text-xs font-semibold text-red-800">नियमित खर्च (Expenses)</span>
              <p className="mt-2 text-2xl font-bold text-red-900">
                ₹{monthData.regular.totalExpense.toLocaleString('mr-IN')}
              </p>
              <span className="text-xs text-red-700">रद्द नोंदी वगळून</span>
            </div>

            <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-200">
              <span className="text-xs font-semibold text-blue-800">नियमित शिल्लक (Balance)</span>
              <p className={`mt-2 text-2xl font-bold ${monthData.regular.balance >= 0 ? 'text-blue-900' : 'text-red-600'}`}>
                ₹{monthData.regular.balance.toLocaleString('mr-IN')}
              </p>
              <span className="text-xs text-blue-700">जमा − खर्च</span>
            </div>

            <div className="p-4 bg-gray-50 rounded-xl border">
              <span className="text-xs font-semibold text-gray-600">व्यवहार स्थिती</span>
              <p className="mt-2 text-xl font-bold text-gray-800">
                {monthData.regular.transactionCount} एकूण
              </p>
              <div className="text-xs text-gray-500 mt-1 flex space-x-2">
                <span className="text-green-700 font-medium">{monthData.regular.activeCount} सक्रिय</span>
                <span>•</span>
                <span className="text-red-600 font-medium">{monthData.regular.cancelledCount} रद्द</span>
              </div>
            </div>
          </div>

          {/* Program Sub-section if any program transactions exist in this month */}
          {monthData.program.transactionCount > 0 && (
            <div className="mt-4 p-4 bg-purple-50/50 rounded-xl border border-purple-200">
              <div className="text-xs font-bold text-purple-900 mb-2 uppercase tracking-wider">
                कार्यक्रम व उत्सव हिशोब ({formatMonthName(selectedMonthKey)})
              </div>
              <div className="grid grid-cols-3 gap-4 text-center sm:text-left">
                <div>
                  <span className="text-xs text-purple-700">कार्यक्रम जमा:</span>
                  <p className="text-lg font-bold text-purple-950">₹{monthData.program.totalIncome.toLocaleString('mr-IN')}</p>
                </div>
                <div>
                  <span className="text-xs text-purple-700">कार्यक्रम खर्च:</span>
                  <p className="text-lg font-bold text-purple-950">₹{monthData.program.totalExpense.toLocaleString('mr-IN')}</p>
                </div>
                <div>
                  <span className="text-xs text-purple-700">कार्यक्रम शिल्लक:</span>
                  <p className="text-lg font-bold text-purple-950">₹{monthData.program.balance.toLocaleString('mr-IN')}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Selected Month Action Toolbar (Add to selected month) */}
        <div className="flex items-center justify-between pt-2 border-t">
          <div className="text-sm font-semibold text-gray-700 flex items-center space-x-2">
            <ListFilter className="w-4 h-4 text-gray-500" />
            <span>{formatMonthName(selectedMonthKey)} मधील व्यवहार सूची ({monthData.transactions.length})</span>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={() => setShowAddIncome(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-medium transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>या महिन्यात जमा जोडा</span>
            </button>
            <button
              onClick={() => setShowAddExpense(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>या महिन्यात खर्च जोडा</span>
            </button>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="overflow-x-auto border rounded-xl">
          {monthData.transactions.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">
              {formatMonthName(selectedMonthKey)} मध्ये कोणतीही नोंद आढळली नाही. नवीन नोंद जोडण्यासाठी वरील बटणे वापरा.
            </div>
          ) : (
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-xs">
                <tr>
                  <th className="p-3 text-left">तारीख</th>
                  <th className="p-3 text-left">प्रकार</th>
                  <th className="p-3 text-left">खाते प्रकार</th>
                  <th className="p-3 text-left">वर्ग</th>
                  <th className="p-3 text-left">वर्णन व तपशील</th>
                  <th className="p-3 text-right">रक्कम (₹)</th>
                  <th className="p-3 text-center">स्थिती</th>
                  <th className="p-3 text-center">क्रिया</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {monthData.transactions.map((tx) => {
                  const isIncome = (tx as any).receiptRequired !== undefined;
                  const isCancelled = (tx as any).cancelled;
                  const programName =
                    tx.scope === 'PROGRAM'
                      ? programs.find((p) => p.id === tx.programId)?.name ?? 'कार्यक्रम'
                      : 'नियमित';

                  return (
                    <tr
                      key={tx.id}
                      className={isCancelled ? 'bg-red-50/30 text-gray-400' : 'hover:bg-gray-50/50'}
                    >
                      <td className="p-3 whitespace-nowrap">{tx.date}</td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            isIncome ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {isIncome ? 'जमा' : 'खर्च'}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap text-xs text-gray-600">{programName}</td>
                      <td className="p-3 whitespace-nowrap">{tx.category}</td>
                      <td className="p-3">
                        <div>{tx.description}</div>
                        {isCancelled && (tx as any).cancelReason && (
                          <div className="text-xs text-red-600 font-medium mt-0.5">
                            रद्दीकरण कारण: {(tx as any).cancelReason}
                          </div>
                        )}
                        <div className="text-xs text-gray-400 mt-0.5">ID: {tx.id.slice(0, 8)}...</div>
                      </td>
                      <td className="p-3 text-right font-medium whitespace-nowrap">
                        <span className={isCancelled ? 'line-through text-gray-400' : ''}>
                          ₹{tx.amount.toLocaleString('mr-IN')}
                        </span>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {isCancelled ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                            <XCircle className="w-3 h-3 mr-1" />
                            रद्द
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-50 text-green-700">
                            <CheckCircle2 className="w-3 h-3 mr-1" />
                            सक्रिय
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap space-x-1.5">
                        {!isCancelled && (
                          <>
                            <button
                              onClick={() => setEditTx(tx)}
                              className="px-2 py-1 text-xs bg-amber-100 text-amber-800 hover:bg-amber-200 rounded font-medium transition"
                            >
                              संपादित करा
                            </button>
                            <button
                              onClick={() => {
                                setCancelTx(tx);
                                setCancelReason('');
                                setCancelError('');
                              }}
                              className="px-2 py-1 text-xs bg-red-100 text-red-800 hover:bg-red-200 rounded font-medium transition"
                            >
                              रद्द करा
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* SECTION 2: HISTORICAL MONTHLY SUMMARY LIST (ALL RECORDED MONTHS) */}
      <div className="bg-white rounded-xl border shadow-xs p-6 space-y-4">
        <div>
          <h3 className="text-lg font-bold text-gray-800">नोंदणीकृत ऐतिहासिक महिने (Recorded Historical Months)</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            ज्या महिन्यांमध्ये व्यवहार नोंदवलेले आहेत त्यांची सूची. कोणत्याही महिन्यावर क्लिक करून तपशील पाहू शकता.
          </p>
        </div>

        <div className="overflow-x-auto border rounded-xl">
          {historicalRecords.length === 0 ? (
            <div className="p-6 text-center text-gray-500 text-sm">
              अद्याप कोणताही ऐतिहासिक महिना नोंदवलेला नाही.
            </div>
          ) : (
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-xs">
                <tr>
                  <th className="p-3 text-left">महिना आणि वर्ष</th>
                  <th className="p-3 text-right">नियमित जमा (₹)</th>
                  <th className="p-3 text-right">नियमित खर्च (₹)</th>
                  <th className="p-3 text-right">नियमित शिल्लक (₹)</th>
                  <th className="p-3 text-right">कार्यक्रम जमा (₹)</th>
                  <th className="p-3 text-right">कार्यक्रम खर्च (₹)</th>
                  <th className="p-3 text-center">सक्रिय / रद्द नोंदी</th>
                  <th className="p-3 text-center">आर्काइव्ह स्थिती</th>
                  <th className="p-3 text-center">क्रिया</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {historicalRecords.map((m) => {
                  const isSelected = m.monthKey === selectedMonthKey;
                  return (
                    <tr
                      key={m.monthKey}
                      className={`transition ${isSelected ? 'bg-blue-50/60 font-medium' : 'hover:bg-gray-50/50'}`}
                    >
                      <td className="p-3 whitespace-nowrap font-medium text-gray-900">
                        {formatMonthName(m.monthKey)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap text-green-700">
                        ₹{m.regularIncome.toLocaleString('mr-IN')}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap text-red-700">
                        ₹{m.regularExpense.toLocaleString('mr-IN')}
                      </td>
                      <td className={`p-3 text-right whitespace-nowrap font-bold ${m.regularBalance >= 0 ? 'text-blue-900' : 'text-red-600'}`}>
                        ₹{m.regularBalance.toLocaleString('mr-IN')}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap text-purple-700">
                        ₹{m.programIncome.toLocaleString('mr-IN')}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap text-purple-700">
                        ₹{m.programExpense.toLocaleString('mr-IN')}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap text-xs">
                        <span className="text-green-700 font-semibold">{m.activeCount}</span>
                        <span className="text-gray-400"> / </span>
                        <span className="text-red-600 font-semibold">{m.cancelledCount}</span>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {m.isArchived ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                            <ShieldCheck className="w-3 h-3 mr-1 text-green-600" />
                            पडताळलेले
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700">
                            थेट (Live)
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <button
                          onClick={() => handleSelectFromTable(m.monthKey)}
                          className={`px-2.5 py-1 text-xs rounded font-medium transition ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                          }`}
                        >
                          {isSelected ? 'निवडलेला' : 'पहा व व्यवस्थापित करा'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* MODAL: ADD INCOME IN SELECTED MONTH */}
      <Modal
        isOpen={showAddIncome}
        onClose={() => setShowAddIncome(false)}
        title={`जमा नोंदवा (${formatMonthName(selectedMonthKey)})`}
      >
        <IncomeForm
          defaultDate={`${selectedMonthKey}-01`}
          onSuccess={() => {
            setShowAddIncome(false);
            handleRefresh();
          }}
        />
      </Modal>

      {/* MODAL: ADD EXPENSE IN SELECTED MONTH */}
      <Modal
        isOpen={showAddExpense}
        onClose={() => setShowAddExpense(false)}
        title={`खर्च नोंदवा (${formatMonthName(selectedMonthKey)})`}
      >
        <ExpenseForm
          defaultDate={`${selectedMonthKey}-01`}
          onSuccess={() => {
            setShowAddExpense(false);
            handleRefresh();
          }}
        />
      </Modal>

      {/* MODAL: EDIT TRANSACTION */}
      <Modal
        isOpen={!!editTx}
        onClose={() => setEditTx(null)}
        title="नोंद संपादित करा"
      >
        {editTx && (
          (editTx as any).receiptRequired !== undefined ? (
            <IncomeForm
              editTransaction={editTx as IncomeTransaction}
              onCancelEdit={() => setEditTx(null)}
              onSuccess={() => {
                setEditTx(null);
                handleRefresh();
              }}
            />
          ) : (
            <ExpenseForm
              editTransaction={editTx as ExpenseTransaction}
              onCancelEdit={() => setEditTx(null)}
              onSuccess={() => {
                setEditTx(null);
                handleRefresh();
              }}
            />
          )
        )}
      </Modal>

      {/* MODAL: CANCEL TRANSACTION CONFIRMATION */}
      <Modal
        isOpen={!!cancelTx}
        onClose={() => setCancelTx(null)}
        title="नोंद रद्द करण्याची पुष्टी"
      >
        {cancelTx && (
          <div className="space-y-4">
            <p className="text-sm text-gray-700">
              तुम्ही <strong>₹{cancelTx.amount.toLocaleString('mr-IN')}</strong> ({cancelTx.category} - {cancelTx.description}) ही नोंद रद्द करू इच्छिता?
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                रद्दीकरण कारण (आवश्यक):
              </label>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="रद्द करण्याचे कारण लिहा..."
                className="w-full border rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-red-500 focus:outline-none"
                rows={3}
              />
            </div>
            {cancelError && <p className="text-xs text-red-600 font-medium">{cancelError}</p>}
            <div className="flex justify-end space-x-2 pt-2">
              <button
                onClick={() => setCancelTx(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-medium transition"
              >
                रद्द करू नका
              </button>
              <button
                onClick={handleConfirmCancel}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium transition"
              >
                रद्द करा
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Reports;
