import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Wallet, RefreshCw, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { loadCloudFinancialSnapshot, buildCloudMonthSummary, buildCloudLifetimeSummary, type CloudFinancialSnapshot, type CloudScopedSummary } from '../services/cloudReportingService';
import { getMonthKey } from '../utils/date';
import { useMandalRole } from '../hooks/useMandalRole';
import { listCloudUserAccounts, type CloudUserAccount } from '../services/cloudUserAccountService';

const money = (value: number, symbol = '₹') => `${symbol}${value.toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;
const monthTitle = (key: string) => {
  const [year, month] = key.split('-').map(Number);
  return `${['जानेवारी','फेब्रुवारी','मार्च','एप्रिल','मे','जून','जुलै','ऑगस्ट','सप्टेंबर','ऑक्टोबर','नोव्हेंबर','डिसेंबर'][month - 1] || key} ${year}`;
};

const StatCard: React.FC<{label:string;value:number;symbol:string;kind:'income'|'expense'|'balance'}> = ({label,value,symbol,kind}) => (
  <div className="rounded-xl border bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between text-sm text-gray-600">
      <span>{label}</span>
      {kind==='income'?<ArrowDownLeft className="h-4 w-4 text-green-600"/>:kind==='expense'?<ArrowUpRight className="h-4 w-4 text-red-600"/>:<Wallet className="h-4 w-4 text-blue-600"/>}
    </div>
    <p className={`mt-2 text-2xl font-bold ${kind==='income'?'text-green-700':kind==='expense'?'text-red-700':value>=0?'text-blue-800':'text-red-700'}`}>{money(value,symbol)}</p>
  </div>
);

const SummarySection: React.FC<{title:string;summary:CloudScopedSummary;symbol:string}> = ({title,summary,symbol}) => (
  <section className="space-y-3">
    <h3 className="font-semibold text-gray-800">{title}</h3>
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
  const [accounts,setAccounts] = useState<CloudUserAccount[]>([]);
  const [accountsLoading,setAccountsLoading] = useState(false);
  const [accountsError,setAccountsError] = useState('');
  const { role } = useMandalRole();
  const canViewAccounts = role === 'admin' || role === 'sub_admin';
  const loadAccounts = async () => {
    if (!canViewAccounts) return;
    setAccountsLoading(true); setAccountsError('');
    try { setAccounts(await listCloudUserAccounts()); }
    catch(e) { setAccountsError(e instanceof Error ? e.message : 'खाते माहिती लोड करता आली नाही.'); }
    finally { setAccountsLoading(false); }
  };
  useEffect(()=>{ if (canViewAccounts) void loadAccounts(); },[canViewAccounts]);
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
  const recent = [...snapshot.transactions].filter(tx=>!tx.cancelled).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt)).slice(0,8);
  return <div className="mx-auto max-w-7xl space-y-6">
    <div className="flex flex-col justify-between gap-3 border-b pb-4 sm:flex-row sm:items-center">
      <div><h2 className="text-2xl font-bold text-gray-900">डॅशबोर्ड</h2><p className="mt-1 text-sm text-gray-500">{snapshot.settings.mandalName} · Supabase Cloud</p></div>
      <div className="flex gap-2"><button onClick={()=>setView('month')} className={`rounded-lg px-3 py-2 text-sm ${view==='month'?'bg-forest text-white':'border bg-white'}`}><CalendarDays className="mr-1 inline h-4 w-4"/>चालू महिना</button><button onClick={()=>setView('all')} className={`rounded-lg px-3 py-2 text-sm ${view==='all'?'bg-forest text-white':'border bg-white'}`}>सर्वकालीन</button><button onClick={load} className="rounded-lg border bg-white px-3 py-2" title="Refresh"><RefreshCw className="h-4 w-4"/></button></div>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><StatCard label={view==='month'?monthTitle(currentMonth):'सर्वकालीन जमा'} value={shown.totalIncome} symbol={snapshot.settings.currencySymbol} kind="income"/><StatCard label="एकूण खर्च" value={shown.totalExpense} symbol={snapshot.settings.currencySymbol} kind="expense"/><StatCard label="निव्वळ शिल्लक" value={shown.balance} symbol={snapshot.settings.currencySymbol} kind="balance"/></div>
    {canViewAccounts && <section className="space-y-3 rounded-xl border bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div><h3 className="font-semibold text-gray-900">सभासद व वापरकर्ता खाती</h3><p className="text-xs text-gray-500">नोंदणीकृत सर्व Login Accounts — भूमिका आणि स्थितीनुसार.</p></div>
        <button onClick={()=>void loadAccounts()} disabled={accountsLoading} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"><RefreshCw className={`mr-1 inline h-4 w-4 ${accountsLoading?'animate-spin':''}`}/> Refresh</button>
      </div>
      {accountsError ? <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{accountsError}</p> :
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            {label:'एकूण खाती',value:accounts.length},
            {label:'Admin',value:accounts.filter(a=>a.role==='admin').length},
            {label:'Sub-Admin',value:accounts.filter(a=>a.role==='sub_admin').length},
            {label:'Member',value:accounts.filter(a=>a.role==='member').length},
            {label:'इतर User',value:accounts.filter(a=>a.role==='user').length},
          ].map(item=><div key={item.label} className="rounded-lg border bg-gray-50 p-3"><p className="text-xs text-gray-500">{item.label}</p><p className="mt-1 text-2xl font-bold text-gray-900">{accountsLoading?'—':item.value}</p></div>)}
        </div>}
      <p className="text-xs text-gray-500">सक्रिय खाती: {accountsLoading?'—':accounts.filter(a=>a.is_active).length} · निष्क्रिय खाती: {accountsLoading?'—':accounts.filter(a=>!a.is_active).length}. ही मोजणी Login Accounts ची आहे; Cloud सभासद निर्देशिका स्वतंत्र आहे.</p>
    </section>}
    {view==='month'?<><SummarySection title="नियमित मंडळ हिशोब" summary={monthly.regular} symbol={snapshot.settings.currencySymbol}/><SummarySection title="कार्यक्रम विभाग" summary={monthly.program} symbol={snapshot.settings.currencySymbol}/></>:<><SummarySection title="नियमित मंडळ हिशोब (सर्वकालीन)" summary={lifetime.regular} symbol={snapshot.settings.currencySymbol}/><SummarySection title="कार्यक्रम विभाग (सर्वकालीन)" summary={lifetime.program} symbol={snapshot.settings.currencySymbol}/></>}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="rounded-xl border bg-white p-4"><h3 className="mb-3 font-semibold">मंजुरी स्थिती</h3><div className="grid grid-cols-3 gap-2 text-center"><div className="rounded bg-amber-50 p-3"><p className="text-xl font-bold text-amber-700">{shown.pendingCount}</p><p className="text-xs text-gray-600">प्रलंबित</p></div><div className="rounded bg-green-50 p-3"><p className="text-xl font-bold text-green-700">{shown.activeCount}</p><p className="text-xs text-gray-600">मंजूर / सक्रिय</p></div><div className="rounded bg-red-50 p-3"><p className="text-xl font-bold text-red-700">{shown.rejectedCount}</p><p className="text-xs text-gray-600">नामंजूर</p></div></div><p className="mt-3 text-xs text-gray-500">फक्त मंजूर व रद्द न केलेले व्यवहार आर्थिक एकूण रकमेत समाविष्ट आहेत.</p></section>
      <section className="rounded-xl border bg-white p-4"><div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">कार्यक्रम</h3><Link to="/programs" className="text-sm text-blue-700">सर्व पहा</Link></div>{snapshot.programs.length===0?<p className="text-sm text-gray-500">कार्यक्रम उपलब्ध नाहीत.</p>:snapshot.programs.slice(0,6).map(p=><div key={p.id} className="flex justify-between border-b py-2 text-sm"><span>{p.name}</span><span className="text-gray-500">{p.status==='COMPLETED'?'पूर्ण':p.status==='ONGOING'?'चालू':'नियोजित'}</span></div>)}</section>
    </div>
    <section className="rounded-xl border bg-white p-4"><div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">अलीकडील व्यवहार</h3>{role==='admin'&&<Link to="/reports" className="text-sm text-blue-700">अहवाल पहा</Link>}</div>{recent.length===0?<p className="text-sm text-gray-500">व्यवहार उपलब्ध नाहीत.</p>:<div className="overflow-x-auto"><table className="min-w-full text-sm"><thead className="bg-gray-50"><tr><th className="p-2 text-left">तारीख</th><th className="p-2 text-left">प्रकार</th><th className="p-2 text-left">वर्णन</th><th className="p-2 text-right">रक्कम</th><th className="p-2 text-left">स्थिती</th></tr></thead><tbody>{recent.map(tx=><tr key={tx.id} className="border-t"><td className="p-2">{tx.date}</td><td className="p-2">{tx.txType==='INCOME'?'जमा':'खर्च'}</td><td className="p-2">{tx.description}</td><td className="p-2 text-right">{money(tx.amount,snapshot.settings.currencySymbol)}</td><td className="p-2">{tx.approvalStatus==='APPROVED'?'मंजूर':tx.approvalStatus==='PENDING'?'प्रलंबित':'नामंजूर'}</td></tr>)}</tbody></table></div>}</section>
  </div>;
};
export default Dashboard;
