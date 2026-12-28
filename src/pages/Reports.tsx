import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import * as XLSX from 'xlsx';
import { exportMonthlyReportPdf } from '../services/exportService';
import { loadCloudFinancialSnapshot, buildCloudMonthSummary, type CloudFinancialSnapshot, type CloudTransaction } from '../services/cloudReportingService';
import { getMonthKey, getPreviousMonthKey, getNextMonthKey } from '../utils/date';
import { useLanguage } from '../contexts/LanguageContext';

export const monthNamesMarathi = ['जानेवारी','फेब्रुवारी','मार्च','एप्रिल','मे','जून','जुलै','ऑगस्ट','सप्टेंबर','ऑक्टोबर','नोव्हेंबर','डिसेंबर'];
const appLocale = () => document.documentElement.lang === 'hi' ? 'hi-IN' : document.documentElement.lang === 'en' ? 'en-IN' : 'mr-IN';
export function formatMonthName(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  return Number.isFinite(year) && Number.isFinite(month) ? new Date(year, month - 1, 1).toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' }) : monthKey;
}

const money=(n:number,symbol='₹')=>`${symbol}${n.toLocaleString(appLocale(),{maximumFractionDigits:2})}`;
const getMonthNames=()=>Array.from({length:12},(_,index)=>new Date(2026,index,1).toLocaleDateString(appLocale(),{month:'long'}));
const title=(key:string)=>{const [y,m]=key.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString(appLocale(),{month:'long',year:'numeric'});};
// Export labels intentionally retain the original Marathi output, independent of the on-screen language.
const exportTitle=(key:string)=>{const [y,m]=key.split('-').map(Number);return `${monthNamesMarathi[m-1] || ''} ${y}`.trim();};

function exportMonth(key:string,rows:CloudTransaction[],summary:ReturnType<typeof buildCloudMonthSummary>,snapshot:CloudFinancialSnapshot){
  const wb=XLSX.utils.book_new();
  const settings=snapshot.settings;
  const summaryRows:any[][]=[
    ['मंडळाचे नाव',settings.mandalName],['नोंदणी क्रमांक',settings.registrationNumber||''],['पत्ता',settings.address||''],
    ['महिना',exportTitle(key)],['अहवाल निर्मिती',new Date().toLocaleDateString('mr-IN')],[],
    ['विभाग','एकूण जमा','एकूण खर्च','शिल्लक','प्रलंबित खर्च','नामंजूर खर्च','रद्द व्यवहार'],
    ['नियमित मंडळ',summary.regular.totalIncome,summary.regular.totalExpense,summary.regular.balance,summary.regular.pendingCount,summary.regular.rejectedCount,summary.regular.cancelledCount],
    ['कार्यक्रम',summary.program.totalIncome,summary.program.totalExpense,summary.program.balance,summary.program.pendingCount,summary.program.rejectedCount,summary.program.cancelledCount],
    ['एकत्रित',summary.consolidated.totalIncome,summary.consolidated.totalExpense,summary.consolidated.balance,summary.consolidated.pendingCount,summary.consolidated.rejectedCount,summary.consolidated.cancelledCount],
  ];
  if(settings.includePaymentBreakdownInExport){
    summaryRows.push([],['पेमेंट मोड','जमा','खर्च']);
    for(const mode of ['CASH','BANK','UPI'] as const) summaryRows.push([mode,summary.consolidated.byPaymentMode[mode].income,summary.consolidated.byPaymentMode[mode].expense]);
  }
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(summaryRows),'Summary');
  const txRows:any[][]=[['तारीख','प्रकार','वर्ग','वर्णन','रक्कम','पेमेंट मोड','खाते','मंजुरी स्थिती','रद्द','रद्द कारण','देणगीदार / विक्रेता','पावती / व्हाउचर']];
  rows.forEach(tx=>txRows.push([tx.date,tx.txType==='INCOME'?'जमा':'खर्च',tx.category,tx.description,tx.amount,tx.paymentMode,tx.scope,tx.approvalStatus,tx.cancelled?'होय':'नाही',tx.cancelReason||'',tx.txType==='INCOME'?(tx as any).payer||'':(tx as any).vendor||'',tx.txType==='INCOME'?(tx as any).receiptNumber||'':(tx as any).voucherNumber||'']));
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(txRows),'Transactions');
  const programRows:any[][]=[['कार्यक्रम','तारीख','जमा','खर्च','शिल्लक']];
  snapshot.programs.forEach(p=>{
    const s=buildCloudMonthSummary(rows.filter(tx=>tx.scope==='PROGRAM'&&tx.programId===p.id),key).program;
    programRows.push([p.name,p.date,s.totalIncome,s.totalExpense,s.balance]);
  });
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(programRows),'Programs');
  XLSX.writeFile(wb,`Mandal_Report_${key}.xlsx`);
}

const Reports:React.FC=()=>{
 const { language } = useLanguage();
 const months=useMemo(()=>getMonthNames(),[language]);
 const [snapshot,setSnapshot]=useState<CloudFinancialSnapshot|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [pdfBusy,setPdfBusy]=useState(false);
 const [exportMessage,setExportMessage]=useState('');
 const [monthKey,setMonthKey]=useState(getMonthKey(new Date()));
 const [showCancelled,setShowCancelled]=useState(true);
 const [kind,setKind]=useState<'ALL'|'INCOME'|'EXPENSE'>('ALL');
 const load=async()=>{setLoading(true);setError('');try{setSnapshot(await loadCloudFinancialSnapshot());}catch(e){setError(e instanceof Error?e.message:'अहवाल माहिती लोड करता आली नाही.');}finally{setLoading(false);}};
 useEffect(()=>{void load();},[]);
 const summary=useMemo(()=>snapshot?buildCloudMonthSummary(snapshot.transactions,monthKey):null,[snapshot,monthKey]);
 const rows=useMemo(()=>summary?summary.transactions.filter(tx=>(showCancelled||!tx.cancelled)&&(kind==='ALL'||tx.txType===kind)):[],[summary,showCancelled,kind]);
 const handlePdfExport=async()=>{
  if(!snapshot||!summary)return;
  setPdfBusy(true);setExportMessage('');
  const result=await exportMonthlyReportPdf(monthKey,summary,snapshot.programs,snapshot.settings);
  setPdfBusy(false);
  setExportMessage(result.success?`PDF तयार झाला: ${result.fileName}`:result.error||'PDF तयार करता आला नाही.');
 };
 const years=useMemo(()=>{const y=new Set([Number(getMonthKey(new Date()).slice(0,4)),...(snapshot?.monthKeys||[]).map(k=>Number(k.slice(0,4)))]);return [...y].sort((a,b)=>b-a);},[snapshot]);
 const [year,setYear]=useState(Number(monthKey.slice(0,4)));
 const [month,setMonth]=useState(Number(monthKey.slice(5,7)));
 useEffect(()=>setMonthKey(`${year}-${String(month).padStart(2,'0')}`),[year,month]);
 if(loading)return <p className="p-6 text-gray-500">अहवाल लोड होत आहेत…</p>;
 if(error)return <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800"><p>{error}</p><button onClick={load} className="rounded bg-red-700 px-3 py-2 text-white">पुन्हा प्रयत्न करा</button></div>;
 if(!snapshot||!summary)return null;
 const sym=snapshot.settings.currencySymbol;
 return <div className="mx-auto max-w-7xl space-y-5">
  <div className="flex flex-col justify-between gap-3 border-b pb-4 sm:flex-row sm:items-center"><div><h2 className="text-2xl font-bold text-gray-900">मासिक व ऐतिहासिक अहवाल</h2><p className="text-sm text-gray-500"><span data-no-translate>{snapshot.settings.mandalName}</span> · Cloud ledger</p></div><div className="flex gap-2"><button onClick={load} className="rounded border bg-white px-3 py-2"><RefreshCw className="h-4 w-4"/></button><button onClick={()=>exportMonth(monthKey,rows,summary,snapshot)} className="rounded bg-forest px-3 py-2 text-sm text-white"><FileSpreadsheet className="mr-1 inline h-4 w-4"/>Excel डाउनलोड</button><button disabled={pdfBusy} onClick={handlePdfExport} className="rounded border bg-white px-3 py-2 text-sm disabled:opacity-50">{pdfBusy?'PDF तयार होत आहे…':'PDF डाउनलोड'}</button></div></div>
  {exportMessage&&<p role="status" className="rounded bg-gray-50 p-3 text-sm text-gray-700">{exportMessage}</p>}
  <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4"><label className="text-sm">वर्ष<select value={year} onChange={e=>setYear(Number(e.target.value))} className="mt-1 block rounded border p-2">{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label><label className="text-sm">महिना<select value={month} onChange={e=>setMonth(Number(e.target.value))} className="mt-1 block rounded border p-2">{months.map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}</select></label><button onClick={()=>{const p=getPreviousMonthKey(monthKey);setYear(Number(p.slice(0,4)));setMonth(Number(p.slice(5,7)));}} className="rounded border p-2"><ChevronLeft className="h-4 w-4"/></button><button onClick={()=>{const n=getNextMonthKey(monthKey);setYear(Number(n.slice(0,4)));setMonth(Number(n.slice(5,7)));}} className="rounded border p-2"><ChevronRight className="h-4 w-4"/></button><span className="pb-2 font-semibold">{title(monthKey)}</span></div>
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[['एकूण जमा',summary.consolidated.totalIncome,'text-green-700'],['एकूण खर्च',summary.consolidated.totalExpense,'text-red-700'],['शिल्लक',summary.consolidated.balance,'text-blue-800']].map(([label,value,color])=><div key={String(label)} className="rounded-xl border bg-white p-4"><p className="text-sm text-gray-500">{label}</p><p className={`mt-2 text-2xl font-bold ${color}`}>{money(Number(value),sym)}</p></div>)}</div>
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div className="rounded-xl border bg-white p-4"><h3 className="mb-2 font-semibold">नियमित मंडळ</h3><p>जमा: {money(summary.regular.totalIncome,sym)}</p><p>खर्च: {money(summary.regular.totalExpense,sym)}</p><p>शिल्लक: {money(summary.regular.balance,sym)}</p></div><div className="rounded-xl border bg-white p-4"><h3 className="mb-2 font-semibold">कार्यक्रम</h3><p>जमा: {money(summary.program.totalIncome,sym)}</p><p>खर्च: {money(summary.program.totalExpense,sym)}</p><p>शिल्लक: {money(summary.program.balance,sym)}</p></div></div>
  <div className="flex flex-wrap items-center gap-3"><label className="text-sm">व्यवहार प्रकार<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)} className="ml-2 rounded border p-2"><option value="ALL">सर्व</option><option value="INCOME">जमा</option><option value="EXPENSE">खर्च</option></select></label><label className="text-sm"><input type="checkbox" checked={showCancelled} onChange={e=>setShowCancelled(e.target.checked)} className="mr-2"/>रद्द व्यवहार दाखवा</label><span className="text-sm text-gray-500">नोंदी: {rows.length} · प्रलंबित खर्च: {summary.consolidated.pendingCount}</span></div>
  <div className="overflow-x-auto rounded-xl border bg-white"><table className="min-w-full text-sm"><thead className="bg-gray-50"><tr>{['तारीख','प्रकार','वर्ग','वर्णन','रक्कम','पेमेंट','खाते','मंजुरी','स्थिती'].map(h=><th key={h} className="p-3 text-left">{h}</th>)}</tr></thead><tbody>{rows.length===0?<tr><td colSpan={9} className="p-5 text-center text-gray-500">या महिन्यात नोंदी नाहीत.</td></tr>:rows.map(tx=><tr key={tx.id} className="border-t"><td className="p-3">{tx.date}</td><td className="p-3">{tx.txType==='INCOME'?'जमा':'खर्च'}</td><td className="p-3"><span data-no-translate>{tx.category}</span></td><td className="p-3"><span data-no-translate>{tx.description}</span></td><td className="p-3 text-right">{money(tx.amount,sym)}</td><td className="p-3">{tx.paymentMode==='CASH'?'रोख':tx.paymentMode==='BANK'?'बँक':tx.paymentMode}</td><td className="p-3">{tx.scope==='REGULAR'?'नियमित':'कार्यक्रम'}</td><td className="p-3">{tx.approvalStatus==='APPROVED'?'मंजूर':tx.approvalStatus==='PENDING'?'प्रलंबित':'नामंजूर'}</td><td className="p-3">{tx.cancelled?'रद्द':'सक्रिय'}</td></tr>)}</tbody></table></div>
 </div>;
};
export default Reports;
