import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Ban,
  Trash2,
  CheckSquare,
  Calendar,
  List,
} from 'lucide-react';
import { CollapsibleSection } from '../components/common/CollapsibleSection';
import {
  loadCloudFinancialSnapshot,
  buildCloudMonthSummary,
  type CloudFinancialSnapshot,
  type CloudTransaction,
} from '../services/cloudReportingService';
import { deleteCancelledTransactions } from '../services/supabaseLedgerService';
import { usePinVerification } from '../contexts/PinVerificationContext';
import { getMonthKey, getPreviousMonthKey, getNextMonthKey } from '../utils/date';
import { DEPARTMENTS, getDepartmentLabel } from '../utils/departments';

export const monthNamesMarathi = [
  'जानेवारी',
  'फेब्रुवारी',
  'मार्च',
  'एप्रिल',
  'मे',
  'जून',
  'जुलै',
  'ऑगस्ट',
  'सप्टेंबर',
  'ऑक्टोबर',
  'नोव्हेंबर',
  'डिसेंबर',
];

export function formatMonthName(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const index = Number(month) - 1;
  return monthNamesMarathi[index] ? `${monthNamesMarathi[index]} ${year}` : monthKey;
}

const money = (n: number, symbol = '₹') =>
  `${symbol}${n.toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;
const months = monthNamesMarathi;
const title = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${months[m - 1]} ${y}`;
};

type CancelledTab = 'jama' | 'kharch' | 'custom_delete' | 'delete_all';

async function exportMonth(
  key: string,
  rows: CloudTransaction[],
  summary: ReturnType<typeof buildCloudMonthSummary>,
  snapshot: CloudFinancialSnapshot
): Promise<void> {
  const settings = snapshot.settings;
  const summaryRows: any[][] = [
    ['मंडळाचे नाव', settings.mandalName],
    ['नोंदणी क्रमांक', settings.registrationNumber || ''],
    ['पत्ता', settings.address || ''],
    ['महिना', title(key)],
    ['अहवाल निर्मिती', new Date().toLocaleDateString('mr-IN')],
    [],
    ['विभाग', 'एकूण जमा', 'एकूण खर्च', 'शिल्लक', 'प्रलंबित खर्च', 'नामंजूर खर्च'],
    [
      'नियमित मंडळ',
      summary.regular.totalIncome,
      summary.regular.totalExpense,
      summary.regular.balance,
      summary.regular.pendingCount,
      summary.regular.rejectedCount,
    ],
    [
      'कार्यक्रम',
      summary.program.totalIncome,
      summary.program.totalExpense,
      summary.program.balance,
      summary.program.pendingCount,
      summary.program.rejectedCount,
    ],
    [
      'एकत्रित',
      summary.consolidated.totalIncome,
      summary.consolidated.totalExpense,
      summary.consolidated.balance,
      summary.consolidated.pendingCount,
      summary.consolidated.rejectedCount,
    ],
    [],
    ['विभागनिहाय सारांश', 'जमा', 'खर्च', 'शिल्लक', 'प्रलंबित', 'नामंजूर'],
    ...DEPARTMENTS.map((department) => [
      department.label,
      summary.departments[department.key].totalIncome,
      summary.departments[department.key].totalExpense,
      summary.departments[department.key].balance,
      summary.departments[department.key].pendingCount,
      summary.departments[department.key].rejectedCount,
    ]),
  ];
  if (settings.includePaymentBreakdownInExport) {
    summaryRows.push([], ['पेमेंट मोड', 'जमा', 'खर्च']);
    for (const mode of ['CASH', 'BANK', 'UPI'] as const) {
      summaryRows.push([
        mode,
        summary.consolidated.byPaymentMode[mode].income,
        summary.consolidated.byPaymentMode[mode].expense,
      ]);
    }
  }
  // Transactions sheet prepared below

  const txRows: any[][] = [
    [
      'तारीख',
      'प्रकार',
      'विभाग',
      'वर्ग',
      'वर्णन',
      'रक्कम',
      'पेमेंट मोड',
      'खाते',
      'मंजुरी स्थिती',
      'देणगीदार / विक्रेता',
      'पावती / व्हाउचर',
    ],
  ];
  rows
    .filter((tx) => !tx.cancelled)
    .forEach((tx) =>
      txRows.push([
        tx.date,
        tx.txType === 'INCOME' ? 'जमा' : 'खर्च',
        getDepartmentLabel(tx.scope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : tx.department),
        tx.category,
        tx.description,
        tx.amount,
        tx.paymentMode,
        tx.scope,
        tx.approvalStatus,
        tx.txType === 'INCOME' ? (tx as any).payer || '' : (tx as any).vendor || '',
        tx.txType === 'INCOME' ? (tx as any).receiptNumber || '' : (tx as any).voucherNumber || '',
      ])
    );
  // Programs sheet prepared below

  const programRows: any[][] = [['कार्यक्रम', 'तारीख', 'जमा', 'खर्च', 'शिल्लक']];
  snapshot.programs.forEach((p) => {
    const s = buildCloudMonthSummary(
      rows.filter((tx) => !tx.cancelled && tx.scope === 'PROGRAM' && tx.programId === p.id),
      key
    ).program;
    programRows.push([p.name, p.date, s.totalIncome, s.totalExpense, s.balance]);
  });
  const { downloadXlsxWorkbook } = await import('../utils/xlsxExport');
  await downloadXlsxWorkbook(
    [
      { name: 'Summary', rows: summaryRows },
      { name: 'Transactions', rows: txRows },
      { name: 'Programs', rows: programRows },
    ],
    `Mandal_Report_${key}.xlsx`
  );
}

const Reports: React.FC = () => {
  const [snapshot, setSnapshot] = useState<CloudFinancialSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [excelBusy, setExcelBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [monthKey, setMonthKey] = useState(getMonthKey(new Date()));
  const [kind, setKind] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');

  // Top-level & nested sections (all collapsed by default)
  const [activeSection, setActiveSection] = useState<'summary' | 'active_list' | 'cancelled' | null>(null);
  const [showScopeBreakdown, setShowScopeBreakdown] = useState(false);
  const [cancelledTab, setCancelledTab] = useState<CancelledTab | null>(null);
  const [cancelledScope, setCancelledScope] = useState<'ALL' | 'MONTH'>('ALL');
  const [selectedCancelledIds, setSelectedCancelledIds] = useState<string[]>([]);
  const [deleteAllAck, setDeleteAllAck] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const toggleSection = (section: 'summary' | 'active_list' | 'cancelled') => {
    setActiveSection((prev) => {
      const next = prev === section ? null : section;
      if (next !== 'summary') setShowScopeBreakdown(false);
      if (next !== 'cancelled') setCancelledTab(null);
      return next;
    });
  };

  const { requirePin } = usePinVerification();

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setSnapshot(await loadCloudFinancialSnapshot());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'अहवाल माहिती लोड करता आली नाही.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const summary = useMemo(
    () => (snapshot ? buildCloudMonthSummary(snapshot.transactions, monthKey) : null),
    [snapshot, monthKey]
  );

  // Main report table excludes cancelled transactions completely
  const rows = useMemo(
    () =>
      summary
        ? summary.transactions.filter(
            (tx) => !tx.cancelled && (kind === 'ALL' || tx.txType === kind)
          )
        : [],
    [summary, kind]
  );

  // Cancelled transactions (classified exclusively here)
  const allCancelled = useMemo(() => {
    if (!snapshot) return [];
    return [...snapshot.transactions]
      .filter((tx) => Boolean(tx.cancelled))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [snapshot]);

  const monthCancelled = useMemo(
    () => allCancelled.filter((tx) => tx.date?.slice(0, 7) === monthKey),
    [allCancelled, monthKey]
  );

  const scopedCancelled = useMemo(
    () => (cancelledScope === 'MONTH' ? monthCancelled : allCancelled),
    [cancelledScope, monthCancelled, allCancelled]
  );

  const cancelledJama = useMemo(
    () => scopedCancelled.filter((tx) => tx.txType === 'INCOME'),
    [scopedCancelled]
  );

  const cancelledKharch = useMemo(
    () => scopedCancelled.filter((tx) => tx.txType === 'EXPENSE'),
    [scopedCancelled]
  );

  const allCancelledJamaCount = useMemo(
    () => allCancelled.filter((tx) => tx.txType === 'INCOME').length,
    [allCancelled]
  );

  const allCancelledKharchCount = useMemo(
    () => allCancelled.filter((tx) => tx.txType === 'EXPENSE').length,
    [allCancelled]
  );

  useEffect(() => {
    const validSet = new Set(allCancelled.map((tx) => tx.id));
    setSelectedCancelledIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [allCancelled]);

  const toggleSelectCancelled = (id: string) => {
    setSelectedCancelledIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectGroup = (groupRows: CloudTransaction[]) => {
    const groupIds = groupRows.map((r) => r.id);
    if (groupIds.length === 0) return;
    const allSelected = groupIds.every((id) => selectedCancelledIds.includes(id));
    if (allSelected) {
      const removeSet = new Set(groupIds);
      setSelectedCancelledIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedCancelledIds((prev) => [...new Set([...prev, ...groupIds])]);
    }
  };

  const handleCustomDelete = async () => {
    if (selectedCancelledIds.length === 0) return;
    setCancelledNotice(null);
    const pinOk = await requirePin({
      actionLabel: `निवडलेले ${selectedCancelledIds.length} रद्द व्यवहार कायमचे हटवा`,
    });
    if (!pinOk) return;

    setDeleteBusy(true);
    try {
      const res = await deleteCancelledTransactions({ transactionIds: selectedCancelledIds });
      setSelectedCancelledIds([]);
      await load();
      setCancelledNotice({
        type: 'ok',
        text: `एकूण ${res.deleted_total} रद्द व्यवहार कायमचे हटवले (रद्द जमा: ${res.deleted_income}, रद्द खर्च: ${res.deleted_expense}).`,
      });
    } catch (err) {
      setCancelledNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'निवडलेले रद्द व्यवहार हटवता आले नाहीत.',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDeleteAllCancelled = async () => {
    if (allCancelled.length === 0 || !deleteAllAck) return;
    setCancelledNotice(null);
    const pinOk = await requirePin({
      actionLabel: `सर्व ${allCancelled.length} रद्द व्यवहार कायमचे हटवा`,
    });
    if (!pinOk) return;

    setDeleteBusy(true);
    try {
      const res = await deleteCancelledTransactions({ deleteAll: true });
      setSelectedCancelledIds([]);
      setDeleteAllAck(false);
      await load();
      setCancelledNotice({
        type: 'ok',
        text: `सर्व ${res.deleted_total} रद्द व्यवहार कायमचे हटवले (रद्द जमा: ${res.deleted_income}, रद्द खर्च: ${res.deleted_expense}).`,
      });
    } catch (err) {
      setCancelledNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'सर्व रद्द व्यवहार हटवता आले नाहीत.',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleExcelExport = async () => {
    if (!snapshot || !summary) return;
    setExcelBusy(true);
    setExportMessage('');
    try {
      await exportMonth(monthKey, rows, summary, snapshot);
      setExportMessage(`Excel तयार झाली: Mandal_Report_${monthKey}.xlsx`);
    } catch (err) {
      setExportMessage(
        err instanceof Error ? err.message : 'Excel अहवाल तयार करता आला नाही.'
      );
    } finally {
      setExcelBusy(false);
    }
  };

  const handlePdfExport = async () => {
    if (!snapshot || !summary) return;
    setPdfBusy(true);
    setExportMessage('');
    try {
      const { exportCloudMonthlyReportPdf } = await import('../services/exportService');
      const result = await exportCloudMonthlyReportPdf(monthKey, summary, {
        ...snapshot.settings,
        showCancelledInReports: false,
      });
      setExportMessage(
        result.success
          ? `PDF तयार झाला: ${result.fileName}`
          : result.error || 'PDF तयार करता आला नाही.'
      );
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'PDF तयार करता आला नाही.');
    } finally {
      setPdfBusy(false);
    }
  };

  const years = useMemo(() => {
    const y = new Set([
      Number(getMonthKey(new Date()).slice(0, 4)),
      ...(snapshot?.monthKeys || []).map((k) => Number(k.slice(0, 4))),
    ]);
    return [...y].sort((a, b) => b - a);
  }, [snapshot]);

  const [year, setYear] = useState(Number(monthKey.slice(0, 4)));
  const [month, setMonth] = useState(Number(monthKey.slice(5, 7)));
  useEffect(() => setMonthKey(`${year}-${String(month).padStart(2, '0')}`), [year, month]);

  if (loading) return <p className="p-6 text-gray-500">अहवाल लोड होत आहेत…</p>;
  if (error)
    return (
      <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        <p>{error}</p>
        <button onClick={load} className="rounded bg-red-700 px-3 py-2 text-white">
          पुन्हा प्रयत्न करा
        </button>
      </div>
    );
  if (!snapshot || !summary) return null;

  const sym = snapshot.settings.currencySymbol;

  const renderCancelledTable = (
    list: CloudTransaction[],
    options: { showTypeColumn?: boolean; emptyText: string }
  ) => {
    const allChecked = list.length > 0 && list.every((tx) => selectedCancelledIds.includes(tx.id));
    if (list.length === 0) {
      return <p className="py-6 text-center text-sm text-gray-500">{options.emptyText}</p>;
    }
    return (
      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-xs">
            <tr>
              <th className="p-3 text-center w-10">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={() => toggleSelectGroup(list)}
                  aria-label="सर्व निवडा"
                />
              </th>
              <th className="p-3 text-left">तारीख</th>
              {options.showTypeColumn && <th className="p-3 text-left">प्रकार</th>}
              <th className="p-3 text-left">वर्ग</th>
              <th className="p-3 text-left">वर्णन</th>
              <th className="p-3 text-left">रद्द कारण</th>
              <th className="p-3 text-left">पावती / व्हाउचर</th>
              <th className="p-3 text-right">रक्कम</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.map((tx) => {
              const checked = selectedCancelledIds.includes(tx.id);
              const refCode =
                tx.txType === 'INCOME'
                  ? (tx as any).receiptNumber || '-'
                  : (tx as any).voucherNumber || '-';
              return (
                <tr key={tx.id} className={checked ? 'bg-red-50/50' : 'hover:bg-gray-50/50'}>
                  <td className="p-3 text-center">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelectCancelled(tx.id)}
                      aria-label={`${tx.description} निवडा`}
                    />
                  </td>
                  <td className="p-3 whitespace-nowrap">{tx.date}</td>
                  {options.showTypeColumn && (
                    <td className="p-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${
                          tx.txType === 'INCOME'
                            ? 'bg-green-100 text-green-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {tx.txType === 'INCOME' ? 'रद्द जमा' : 'रद्द खर्च'}
                      </span>
                    </td>
                  )}
                  <td className="p-3 whitespace-nowrap">{tx.category}</td>
                  <td className="p-3">{tx.description}</td>
                  <td className="p-3 text-red-700">{tx.cancelReason || '-'}</td>
                  <td className="p-3 whitespace-nowrap text-gray-600">{refCode}</td>
                  <td className="p-3 text-right whitespace-nowrap font-medium">
                    {money(tx.amount, sym)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col justify-between gap-3 border-b pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="page-title text-gray-900">मासिक व ऐतिहासिक अहवाल</h2>
          <p className="body-copy text-gray-500">{snapshot.settings.mandalName} · Cloud ledger</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={load} className="rounded border bg-white px-3 py-2 hover:bg-gray-50" title="Refresh">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            disabled={excelBusy}
            onClick={() => void handleExcelExport()}
            className="rounded bg-forest px-3 py-2 text-sm text-white hover:bg-amber-800 transition disabled:opacity-50"
          >
            <FileSpreadsheet className="mr-1 inline h-4 w-4" />
            {excelBusy ? 'Excel तयार होत आहे…' : 'Excel डाउनलोड'}
          </button>
          <button
            disabled={pdfBusy}
            onClick={handlePdfExport}
            className="rounded border bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            {pdfBusy ? 'PDF तयार होत आहे…' : 'PDF डाउनलोड'}
          </button>
        </div>
      </div>

      {exportMessage && (
        <p role="status" className="rounded bg-gray-50 p-3 text-sm text-gray-700">
          {exportMessage}
        </p>
      )}

      <CollapsibleSection
        id="reports-summary-section"
        title={`महिना निवड व आर्थिक सारांश (${title(monthKey)})`}
        subtitle="वर्ष व महिना निवडा, एकत्रित आणि विभागवार जमा-खर्च सारांश पहा."
        icon={<Calendar className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeSection === 'summary'}
        onToggle={() => toggleSection('summary')}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-gray-50/70 p-4">
            <label className="text-sm">
              वर्ष
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="mt-1 block rounded border p-2 bg-white"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              महिना
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="mt-1 block rounded border p-2 bg-white"
              >
                {months.map((m, i) => (
                  <option key={i + 1} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => {
                const p = getPreviousMonthKey(monthKey);
                setYear(Number(p.slice(0, 4)));
                setMonth(Number(p.slice(5, 7)));
              }}
              className="rounded border bg-white p-2 hover:bg-gray-50"
              aria-label="मागील महिना"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                const n = getNextMonthKey(monthKey);
                setYear(Number(n.slice(0, 4)));
                setMonth(Number(n.slice(5, 7)));
              }}
              className="rounded border bg-white p-2 hover:bg-gray-50"
              aria-label="पुढील महिना"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="pb-2 font-semibold">{title(monthKey)}</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ['एकूण जमा', summary.consolidated.totalIncome, 'text-green-700'],
              ['एकूण खर्च', summary.consolidated.totalExpense, 'text-red-700'],
              ['शिल्लक', summary.consolidated.balance, 'text-blue-800'],
            ].map(([label, value, color]) => (
              <div key={String(label)} className="rounded-xl border bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-500">{label}</p>
                <p className={`mt-2 text-2xl font-bold ${color}`}>{money(Number(value), sym)}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border bg-white p-4 space-y-3">
            <div>
              <h3 className="font-semibold text-gray-900">पाच विभागांचा मासिक जमा-खर्च</h3>
              <p className="text-xs text-gray-500">कार्यक्रम व्यवस्थापनातील व्यवहार कार्यक्रम व उत्सव विभागात समाविष्ट आहेत; Regular आणि Program scope स्वतंत्र दाखवले आहेत.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50"><tr>{['विभाग','जमा','खर्च','शिल्लक','नोंदी','प्रलंबित'].map((h)=><th key={h} className="p-2 text-left whitespace-nowrap">{h}</th>)}</tr></thead>
                <tbody>{DEPARTMENTS.map((department)=>
                  <tr key={department.key} className="border-t">
                    <td className="p-2 font-medium whitespace-nowrap">{department.label}</td>
                    <td className="p-2 whitespace-nowrap">{money(summary.departments[department.key].totalIncome,sym)}</td>
                    <td className="p-2 whitespace-nowrap">{money(summary.departments[department.key].totalExpense,sym)}</td>
                    <td className="p-2 whitespace-nowrap">{money(summary.departments[department.key].balance,sym)}</td>
                    <td className="p-2">{summary.departments[department.key].transactionCount}</td>
                    <td className="p-2">{summary.departments[department.key].pendingCount}</td>
                  </tr>
                )}</tbody>
              </table>
            </div>
          </div>

          <CollapsibleSection
            id="reports-scope-breakdown"
            title="नियमित मंडळ व कार्यक्रम विभागवार तपशील"
            subtitle="नियमित मंडळ आणि कार्यक्रम खात्याची स्वतंत्र जमा, खर्च व शिल्लक."
            isOpen={showScopeBreakdown}
            onToggle={() => setShowScopeBreakdown((prev) => !prev)}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border bg-gray-50/70 p-4">
                <h4 className="mb-2 font-semibold text-gray-900">नियमित मंडळ</h4>
                <p>जमा: {money(summary.regular.totalIncome, sym)}</p>
                <p>खर्च: {money(summary.regular.totalExpense, sym)}</p>
                <p>शिल्लक: {money(summary.regular.balance, sym)}</p>
              </div>
              <div className="rounded-xl border bg-gray-50/70 p-4">
                <h4 className="mb-2 font-semibold text-gray-900">कार्यक्रम</h4>
                <p>जमा: {money(summary.program.totalIncome, sym)}</p>
                <p>खर्च: {money(summary.program.totalExpense, sym)}</p>
                <p>शिल्लक: {money(summary.program.balance, sym)}</p>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        id="reports-active-list-section"
        title={`सक्रिय व्यवहार यादी (${rows.length})`}
        subtitle={`प्रलंबित खर्च: ${summary.consolidated.pendingCount} · निवडलेल्या महिन्यातील सक्रिय जमा-खर्च नोंदी.`}
        icon={<List className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeSection === 'active_list'}
        onToggle={() => toggleSection('active_list')}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm">
              व्यवहार प्रकार
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
                className="ml-2 rounded border p-2 bg-white"
              >
                <option value="ALL">सर्व</option>
                <option value="INCOME">जमा</option>
                <option value="EXPENSE">खर्च</option>
              </select>
            </label>
            <span className="text-sm text-gray-500">
              सक्रिय नोंदी: {rows.length} · प्रलंबित खर्च: {summary.consolidated.pendingCount}
            </span>
          </div>

          {/* Active Transactions Only (Cancelled transactions never shown here) */}
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {['तारीख', 'प्रकार', 'विभाग', 'वर्ग', 'वर्णन', 'रक्कम', 'पेमेंट', 'खाते', 'मंजुरी'].map(
                    (h) => (
                      <th key={h} className="p-3 text-left">
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-5 text-center text-gray-500">
                      या महिन्यात सक्रिय नोंदी नाहीत.
                    </td>
                  </tr>
                ) : (
                  rows.map((tx) => (
                    <tr key={tx.id} className="border-t">
                      <td className="p-3 whitespace-nowrap">{tx.date}</td>
                      <td className="p-3 whitespace-nowrap">{tx.txType === 'INCOME' ? 'जमा' : 'खर्च'}</td>
                      <td className="p-3 whitespace-nowrap">{getDepartmentLabel(tx.scope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : tx.department)}</td>
                      <td className="p-3">{tx.category}</td>
                      <td className="p-3">{tx.description}</td>
                      <td className="p-3 text-right whitespace-nowrap">{money(tx.amount, sym)}</td>
                      <td className="p-3">{tx.paymentMode}</td>
                      <td className="p-3">{tx.scope === 'REGULAR' ? 'नियमित' : 'कार्यक्रम'}</td>
                      <td className="p-3 whitespace-nowrap">
                        {tx.approvalStatus === 'APPROVED'
                          ? 'मंजूर'
                          : tx.approvalStatus === 'PENDING'
                          ? 'प्रलंबित'
                          : 'नामंजूर'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </CollapsibleSection>

      {/* Dedicated Cancelled Transactions Section (ONLY place in app showing cancelled items) */}
      <CollapsibleSection
        id="cancelled-transactions-section"
        title={`रद्द व्यवहार (${allCancelled.length})`}
        subtitle={`रद्द जमा (${allCancelledJamaCount}) आणि रद्द खर्च (${allCancelledKharchCount}) स्वतंत्र व्यवस्थापन.`}
        icon={<Ban className="w-5 h-5 text-red-700 shrink-0" />}
        borderClassName="border-red-200"
        headerHoverClassName="hover:bg-red-50/40"
        isOpen={activeSection === 'cancelled'}
        onToggle={() => toggleSection('cancelled')}
      >
        <div className="space-y-4">
            {cancelledNotice && (
              <div
                role={cancelledNotice.type === 'err' ? 'alert' : 'status'}
                className={`rounded-lg border p-3 text-sm ${
                  cancelledNotice.type === 'ok'
                    ? 'bg-green-50 border-green-200 text-green-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {cancelledNotice.text}
              </div>
            )}

            {/* Month Scope Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border bg-gray-50 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setCancelledScope('ALL')}
                  className={`rounded-md px-3 py-1.5 transition ${
                    cancelledScope === 'ALL'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  सर्व महिने ({allCancelled.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCancelledScope('MONTH')}
                  className={`rounded-md px-3 py-1.5 transition ${
                    cancelledScope === 'MONTH'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {title(monthKey)} ({monthCancelled.length})
                </button>
              </div>
            </div>

            {/* 4 Sub-tabs: रद्द जमा | रद्द खर्च | निवडून हटवा | सर्व हटवा */}
            <div className="flex flex-wrap gap-2 border-b pb-3" role="tablist" aria-label="रद्द व्यवहार विभाग">
              <button
                type="button"
                role="tab"
                aria-selected={cancelledTab === 'jama'}
                onClick={() => setCancelledTab((prev) => (prev === 'jama' ? null : 'jama'))}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  cancelledTab === 'jama'
                    ? 'bg-forest text-white'
                    : 'border bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                रद्द जमा ({cancelledJama.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={cancelledTab === 'kharch'}
                onClick={() => setCancelledTab((prev) => (prev === 'kharch' ? null : 'kharch'))}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  cancelledTab === 'kharch'
                    ? 'bg-forest text-white'
                    : 'border bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                रद्द खर्च ({cancelledKharch.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={cancelledTab === 'custom_delete'}
                onClick={() => setCancelledTab((prev) => (prev === 'custom_delete' ? null : 'custom_delete'))}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  cancelledTab === 'custom_delete'
                    ? 'bg-amber-700 text-white'
                    : 'border bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                <CheckSquare className="h-4 w-4" />
                <span>निवडून हटवा ({selectedCancelledIds.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={cancelledTab === 'delete_all'}
                onClick={() => setCancelledTab((prev) => (prev === 'delete_all' ? null : 'delete_all'))}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  cancelledTab === 'delete_all'
                    ? 'bg-red-700 text-white'
                    : 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                }`}
              >
                <Trash2 className="h-4 w-4" />
                <span>सर्व हटवा ({allCancelled.length})</span>
              </button>
            </div>

            {cancelledTab === 'jama' && (
              <div className="space-y-3">
                {selectedCancelledIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm">
                    <span className="text-red-900 font-medium">
                      निवडलेले रद्द व्यवहार: {selectedCancelledIds.length}
                    </span>
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={() => void handleCustomDelete()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{deleteBusy ? 'हटवत आहे…' : 'निवडलेले हटवा'}</span>
                    </button>
                  </div>
                )}
                {renderCancelledTable(cancelledJama, {
                  emptyText: 'कोणतेही रद्द जमा व्यवहार नाहीत.',
                })}
              </div>
            )}

            {cancelledTab === 'kharch' && (
              <div className="space-y-3">
                {selectedCancelledIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm">
                    <span className="text-red-900 font-medium">
                      निवडलेले रद्द व्यवहार: {selectedCancelledIds.length}
                    </span>
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={() => void handleCustomDelete()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{deleteBusy ? 'हटवत आहे…' : 'निवडलेले हटवा'}</span>
                    </button>
                  </div>
                )}
                {renderCancelledTable(cancelledKharch, {
                  emptyText: 'कोणतेही रद्द खर्च व्यवहार नाहीत.',
                })}
              </div>
            )}

            {cancelledTab === 'custom_delete' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                  <span className="text-amber-950">
                    चेकबॉक्स वापरून हवे असलेले रद्द जमा किंवा रद्द खर्च व्यवहार निवडा (निवडलेले:{' '}
                    <strong>{selectedCancelledIds.length}</strong>).
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {selectedCancelledIds.length > 0 && (
                      <button
                        type="button"
                        disabled={deleteBusy}
                        onClick={() => setSelectedCancelledIds([])}
                        className="rounded-lg border bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        निवड काढा
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deleteBusy || selectedCancelledIds.length === 0}
                      onClick={() => void handleCustomDelete()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>
                        {deleteBusy
                          ? 'हटवत आहे…'
                          : `निवडलेले रद्द व्यवहार हटवा (${selectedCancelledIds.length})`}
                      </span>
                    </button>
                  </div>
                </div>
                {renderCancelledTable(scopedCancelled, {
                  showTypeColumn: true,
                  emptyText: 'हटवण्यासाठी कोणतेही रद्द व्यवहार उपलब्ध नाहीत.',
                })}
              </div>
            )}

            {cancelledTab === 'delete_all' && (
              <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-lg border bg-white p-3">
                    <span className="text-xs text-gray-500">एकूण रद्द व्यवहार</span>
                    <p className="mt-1 text-xl font-bold text-gray-900">{allCancelled.length}</p>
                  </div>
                  <div className="rounded-lg border bg-white p-3">
                    <span className="text-xs text-gray-500">रद्द जमा</span>
                    <p className="mt-1 text-xl font-bold text-green-800">{allCancelledJamaCount}</p>
                  </div>
                  <div className="rounded-lg border bg-white p-3">
                    <span className="text-xs text-gray-500">रद्द खर्च</span>
                    <p className="mt-1 text-xl font-bold text-red-800">{allCancelledKharchCount}</p>
                  </div>
                </div>

                <p className="text-sm text-red-900">
                  फक्त सर्व रद्द केलेले जमा व खर्च व्यवहार कायमचे हटवले जातील. सर्व सक्रिय (Active) जमा-खर्च नोंदी सुरक्षित राहतील.
                </p>

                <label className="flex items-start gap-2 text-sm text-gray-800">
                  <input
                    type="checkbox"
                    checked={deleteAllAck}
                    disabled={allCancelled.length === 0 || deleteBusy}
                    onChange={(e) => setDeleteAllAck(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>मी पुष्टी करतो/करते की सर्व रद्द व्यवहार कायमचे हटवायचे आहेत.</span>
                </label>

                <button
                  type="button"
                  disabled={allCancelled.length === 0 || !deleteAllAck || deleteBusy}
                  onClick={() => void handleDeleteAllCancelled()}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>
                    {deleteBusy
                      ? 'सर्व रद्द व्यवहार हटवत आहे…'
                      : `सर्व रद्द व्यवहार कायमचे हटवा (${allCancelled.length})`}
                  </span>
                </button>
              </div>
            )}
        </div>
      </CollapsibleSection>
    </div>
  );
};

export default Reports;
