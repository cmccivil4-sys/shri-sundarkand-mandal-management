import * as XLSX from 'xlsx';
import { formatMonthName } from '../utils/date';

/**
 * Generate Excel (.xlsx) report for the selected month.
 * The workbook contains three sheets: Summary, Programs, Transactions.
 */
export function exportReportExcel(selectedMonthKey: string, monthData: any, programs: any[]) {
  const wb = XLSX.utils.book_new();

  // Summary sheet
  const summaryData = [
    ['मंडळाचे नाव', ''],
    ['महिना/वर्ष', formatMonthName(selectedMonthKey)],
    ['निर्मिती दिनांक', new Date().toLocaleDateString('mr-IN')],
    [],
    ['नियमित जमा-खर्च'],
    ['एकूण जमा', monthData.regular.totalIncome],
    ['एकूण खर्च', monthData.regular.totalExpense],
    ['शिल्लक', monthData.regular.balance],
  ];
  if (monthData.program.transactionCount > 0) {
    summaryData.push([], ['कार्यक्रम विभाग']);
    summaryData.push(['एकूण जमा', monthData.program.totalIncome]);
    summaryData.push(['एकूण खर्च', monthData.program.totalExpense]);
    summaryData.push(['शिल्लक', monthData.program.balance]);
  }
  const overallBalance = monthData.regular.balance + monthData.program.balance;
  summaryData.push([], ['एकूण शिल्लक'], ['रक्कम', overallBalance]);
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // Programs sheet (per program totals for the month)
  const programRows: any[] = [];
  const programMap = new Map<string, { name: string; income: number; expense: number }>();
  monthData.transactions.forEach((tx: any) => {
    if (tx.scope === 'PROGRAM' && !(tx as any).cancelled) {
      const prog = programs.find((p) => p.id === tx.programId);
      const name = prog?.name ?? 'कार्यक्रम';
      const entry = programMap.get(name) ?? { name, income: 0, expense: 0 };
      if ((tx as any).receiptRequired !== undefined) {
        entry.income += tx.amount;
      } else {
        entry.expense += tx.amount;
      }
      programMap.set(name, entry);
    }
  });
  programRows.push(['कार्यक्रम', 'एकूण जमा', 'एकूण खर्च', 'शिल्लक']);
  programMap.forEach((v) => {
    programRows.push([v.name, v.income, v.expense, v.income - v.expense]);
  });
  const wsPrograms = XLSX.utils.aoa_to_sheet(programRows);
  XLSX.utils.book_append_sheet(wb, wsPrograms, 'Programs');

  // Transactions sheet
  const txRows = [
    ['तारीख', 'प्रकार', 'विभाग', 'कार्यक्रम', 'वर्णन', 'रक्कम', 'स्थिति'],
  ];
  monthData.transactions.forEach((tx: any) => {
    const isIncome = (tx as any).receiptRequired !== undefined;
    const programName = tx.scope === 'PROGRAM'
      ? programs.find((p) => p.id === tx.programId)?.name ?? 'कार्यक्रम'
      : 'नियमित';
    const status = (tx as any).cancelled ? `रद्द (${(tx as any).cancelReason})` : 'सक्रिय';
    txRows.push([
      tx.date,
      isIncome ? 'जमा' : 'खर्च',
      tx.scope === 'PROGRAM' ? 'कार्यक्रम' : 'नियमित',
      programName,
      tx.description,
      tx.amount,
      status,
    ]);
  });
  const wsTx = XLSX.utils.aoa_to_sheet(txRows);
  XLSX.utils.book_append_sheet(wb, wsTx, 'Transactions');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'binary' });
  // Convert binary string to ArrayBuffer
  function s2ab(s: string) {
    const buf = new ArrayBuffer(s.length);
    const view = new Uint8Array(buf);
    for (let i = 0; i < s.length; i++) view[i] = s.charCodeAt(i) & 0xff;
    return buf;
  }
  const blob = new Blob([s2ab(wbout)], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Report_${selectedMonthKey}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
