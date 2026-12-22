import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Wallet, RefreshCw, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { loadCloudFinancialSnapshot, buildCloudMonthSummary, buildCloudLifetimeSummary, type CloudFinancialSnapshot, type CloudScopedSummary } from '../services/cloudReportingService';
import { getMonthKey } from '../utils/date';
import { useMandalRole } from '../hooks/useMandalRole';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';
import { PROGRAM_STATUS_META, getProgramCounts } from '../utils/programs';

const money = (value: number, symbol = '₹') => `${symbol}${value.toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;
const monthTitle = (key: string) => {
  const [year, month] = key.split('-').map(Number);
  return `${['जानेवारी','फेब्रुवारी','मार्च','एप्रिल','मे','जून','जुलै','ऑगस्ट','सप्टेंबर','ऑक्टोबर','नोव्हेंबर','डिसेंबर'][month - 1] || key} ${year}`;
};

const StatCard: React.FC<{label:string;value:number;symbol:string;kind:'income'|'expense'|'balance'}> = ({label,value,symbol,kind}) => (
  <div className="rounded-xl border bg-white p-3.5 sm:p-4 lg:p-5 shadow-sm">
    <div className="flex items-center justify-between text-[13px] sm:text-sm font-medium text-gray-600">
      <span>{label}</span>
      {kind==='income'?<ArrowDownLeft className="h-4 w-4 text-green-600 shrink-0"/>:kind==='expense'?<ArrowUpRight className="h-4 w-4 text-red-600 shrink-0"/>:<Wallet className="h-4 w-4 text-blue-600 shrink-0"/>}
    </div>
    <p className={`mt-2 kpi-value ${kind==='income'?'text-green-700':kind==='expense'?'text-red-700':value>=0?'text-blue-800':'text-red-700'}`}>{money(value,symbol)}</p>
  </div>
);

const SummarySection: React.FC<{title:string;summary:CloudScopedSummary;symbol:string}> = ({title,summary,symbol}) => (
  <section className="space-y-3">
    <h3 className="section-title text-gray-800">{title}</h3>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <StatCard label="एकूण जमा" value={summary.totalIncome} symbol={symbol} kind="income"/>
      <StatCard label="एकूण खर्च" value={summary.totalExpense} symbol={symbol} kind="expense"/>
      <StatCard label="शिल्लक" value={summary.balance} symbol={symbol} kind="balance"/>
    </div>
  </section>
);

const Dashboard: React.FC = () => {
  const [snapshot,setSnapshot] = useState<CloudFinancialSnapshot|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [view,setView] = useState<'month'|'all'>('month');
  const { role } = useMandalRole();
  const currentMonth = useMemo(()=>getMonthKey(new Date()),[]);
  const load = async () => {
    setLoading(true); setError('');
    try { setSnapshot(await loadCloudFinancialSnapshot()); }
    catch(e) { setError(e instanceof Error?e.message:'डॅशबोर्ड माहिती लोड करता आली नाही.'); }
    finally { setLoading(false); }
  };
  useEffect(()=>{void load();},[]);
  if(loading) return <div className="p-6 text-gray-500">डॅशबोर्ड लोड होत आहे…</div>;
  if(error) return <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800"><p>{error}</p><button onClick={load} className="rounded bg-red-700 px-3 py-2 text-white">पुन्हा प्रयत्न करा</button></div>;
  if(!snapshot) return null;
  const monthly = buildCloudMonthSummary(snapshot.transactions,currentMonth);
  const lifetime = buildCloudLifetimeSummary(snapshot.transactions);
  const shown = view==='month'?monthly.consolidated:lifetime.consolidated;
  const programCounts = getProgramCounts(snapshot.programs);
  const recent = [...snapshot.transactions].filter(tx=>!tx.cancelled).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt)).slice(0,8);
  return <div className="mx-auto max-w-7xl space-y-6">
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-3.5 py-3.5 sm:px-5 lg:px-6 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3 min-w-0">
        <MandalLogo size="md" />
        <div className="min-w-0">
          <p className="meta-text font-semibold text-forest">{BRAND_TEXT.greeting} · {BRAND_TEXT.motto}</p>
          <h2 className="page-title text-maroon truncate">{BRAND_TEXT.name}, {BRAND_TEXT.location}</h2>
          <p className="meta-text text-[#6B4E3B] truncate">{snapshot.settings.mandalName} · Supabase Cloud</p>
        </div>
      </div>
      <div className="flex gap-2 shrink-0"><button onClick={()=>setView('month')} className={`rounded-lg px-3 py-2 text-[13px] sm:text-sm font-medium transition ${view==='month'?'bg-maroon text-[#FFF9EC]':'border border-gold-light bg-white text-maroon hover:bg-cream-deep'}`}><CalendarDays className="mr-1 inline h-4 w-4"/>चालू महिना</button><button onClick={()=>setView('all')} className={`rounded-lg px-3 py-2 text-[13px] sm:text-sm font-medium transition ${view==='all'?'bg-maroon text-[#FFF9EC]':'border border-gold-light bg-white text-maroon hover:bg-cream-deep'}`}>सर्वकालीन</button><button onClick={load} className="rounded-lg border border-gold-light bg-white px-3 py-2 text-maroon hover:bg-cream-deep transition" title="Refresh"><RefreshCw className="h-4 w-4"/></button></div>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><StatCard label={view==='month'?monthTitle(currentMonth):'सर्वकालीन जमा'} value={shown.totalIncome} symbol={snapshot.settings.currencySymbol} kind="income"/><StatCard label="एकूण खर्च" value={shown.totalExpense} symbol={snapshot.settings.currencySymbol} kind="expense"/><StatCard label="निव्वळ शिल्लक" value={shown.balance} symbol={snapshot.settings.currencySymbol} kind="balance"/></div>
    {view==='month'?<><SummarySection title="नियमित मंडळ हिशोब" summary={monthly.regular} symbol={snapshot.settings.currencySymbol}/><SummarySection title="कार्यक्रम विभाग" summary={monthly.program} symbol={snapshot.settings.currencySymbol}/></>:<><SummarySection title="नियमित मंडळ हिशोब (सर्वकालीन)" summary={lifetime.regular} symbol={snapshot.settings.currencySymbol}/><SummarySection title="कार्यक्रम विभाग (सर्वकालीन)" summary={lifetime.program} symbol={snapshot.settings.currencySymbol}/></>}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="rounded-xl border bg-white p-3.5 sm:p-4 lg:p-5"><h3 className="mb-3 section-title text-gray-800">मंजुरी स्थिती</h3><div className="grid grid-cols-3 gap-2 text-center"><div className="rounded bg-amber-50 p-2.5 sm:p-3"><p className="kpi-value text-amber-700">{shown.pendingCount}</p><p className="meta-text text-gray-600 mt-0.5">प्रलंबित</p></div><div className="rounded bg-green-50 p-2.5 sm:p-3"><p className="kpi-value text-green-700">{shown.activeCount}</p><p className="meta-text text-gray-600 mt-0.5">मंजूर / सक्रिय</p></div><div className="rounded bg-red-50 p-2.5 sm:p-3"><p className="kpi-value text-red-700">{shown.rejectedCount}</p><p className="meta-text text-gray-600 mt-0.5">नामंजूर</p></div></div><p className="mt-3 meta-text text-gray-500">फक्त मंजूर व रद्द न केलेले व्यवहार आर्थिक एकूण रकमेत समाविष्ट आहेत.</p></section>
      <section className="rounded-xl border bg-white p-3.5 sm:p-4 lg:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="section-title text-gray-800">कार्यक्रम</h3>
          <Link to="/programs" className="text-[13px] sm:text-sm font-medium text-blue-700 hover:underline">सर्व पहा</Link>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded border border-amber-200 bg-amber-50 p-2.5">
            <p className="kpi-value text-amber-800">{programCounts.upcoming}</p>
            <p className="meta-text text-gray-700 mt-0.5">आगामी</p>
          </div>
          <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5">
            <p className="kpi-value text-emerald-800">{programCounts.running}</p>
            <p className="meta-text text-gray-700 mt-0.5">सुरू</p>
          </div>
          <div className="rounded border border-stone-300 bg-stone-100 p-2.5">
            <p className="kpi-value text-stone-700">{programCounts.closed}</p>
            <p className="meta-text text-gray-700 mt-0.5">बंद</p>
          </div>
        </div>
        {snapshot.programs.length===0?<p className="body-copy text-gray-500">कार्यक्रम उपलब्ध नाहीत.</p>:snapshot.programs.slice(0,6).map(p=><div key={p.id} className="flex justify-between gap-2 border-b py-2 text-[13.5px] sm:text-sm last:border-b-0"><span className="truncate font-medium text-gray-800">{p.name}</span><span className="text-gray-600 shrink-0">{PROGRAM_STATUS_META[p.status].shortLabel}</span></div>)}
      </section>
    </div>
    <section className="rounded-xl border bg-white p-3.5 sm:p-4 lg:p-5"><div className="mb-3 flex items-center justify-between"><h3 className="section-title text-gray-800">अलीकडील व्यवहार</h3>{role==='admin'&&<Link to="/reports" className="text-[13px] sm:text-sm font-medium text-blue-700 hover:underline">अहवाल पहा</Link>}</div>{recent.length===0?<p className="body-copy text-gray-500">व्यवहार उपलब्ध नाहीत.</p>:<div className="overflow-x-auto"><table className="min-w-full table-responsive-text"><thead className="bg-gray-50"><tr><th className="p-2 text-left font-semibold">तारीख</th><th className="p-2 text-left font-semibold">प्रकार</th><th className="p-2 text-left font-semibold">वर्णन</th><th className="p-2 text-right font-semibold">रक्कम</th><th className="p-2 text-left font-semibold">स्थिती</th></tr></thead><tbody>{recent.map(tx=><tr key={tx.id} className="border-t"><td className="p-2 whitespace-nowrap">{tx.date}</td><td className="p-2 whitespace-nowrap">{tx.txType==='INCOME'?'जमा':'खर्च'}</td><td className="p-2">{tx.description}</td><td className="p-2 text-right whitespace-nowrap">{money(tx.amount,snapshot.settings.currencySymbol)}</td><td className="p-2 whitespace-nowrap">{tx.approvalStatus==='APPROVED'?'मंजूर':tx.approvalStatus==='PENDING'?'प्रलंबित':'नामंजूर'}</td></tr>)}</tbody></table></div>}</section>
  </div>;
};
export default Dashboard;
