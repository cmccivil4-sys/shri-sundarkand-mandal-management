import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Wallet, RefreshCw, ArrowUpRight, ArrowDownLeft, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';

type EventItem = { id: string; name: string; date: string; description?: string | null; imageUrl?: string | null; status: 'PLANNED' | 'ONGOING' };
type Totals = { income: number; expense: number };
type DashboardOverview = { mandalId: string; role: 'admin' | 'sub_admin' | 'member' | 'user'; mandalName: string; currencySymbol: string; month: Totals; lifetime: Totals; upcomingEvents: EventItem[] };
const money = (value: number, symbol: string) => `${symbol}${Number(value || 0).toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;
const monthTitle = (date: Date) => `${['जानेवारी','फेब्रुवारी','मार्च','एप्रिल','मे','जून','जुलै','ऑगस्ट','सप्टेंबर','ऑक्टोबर','नोव्हेंबर','डिसेंबर'][date.getMonth()]} ${date.getFullYear()}`;

const StatCard: React.FC<{ label: string; value: number; symbol: string; kind: 'income' | 'expense' | 'balance' }> = ({ label, value, symbol, kind }) => (
  <div className="rounded-xl border border-gold-light/70 bg-white p-4 shadow-sm sm:p-5">
    <div className="flex items-center justify-between text-sm font-medium text-gray-600"><span>{label}</span>{kind === 'income' ? <ArrowDownLeft className="h-4 w-4 shrink-0 text-green-600" /> : kind === 'expense' ? <ArrowUpRight className="h-4 w-4 shrink-0 text-red-600" /> : <Wallet className="h-4 w-4 shrink-0 text-blue-600" />}</div>
    <p className={`mt-2 text-xl font-bold tabular-nums sm:text-2xl ${kind === 'income' ? 'text-green-700' : kind === 'expense' ? 'text-red-700' : value >= 0 ? 'text-blue-800' : 'text-red-700'}`}>{money(value, symbol)}</p>
  </div>
);

const Dashboard: React.FC = () => {
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'month' | 'all'>('month');
  const load = useCallback(async () => {
    if (!supabase) { setError('Supabase configuration उपलब्ध नाही.'); setLoading(false); return; }
    setLoading(true); setError('');
    const { data, error: rpcError } = await supabase.rpc('get_dashboard_overview');
    if (rpcError) setError(rpcError.message || 'डॅशबोर्ड माहिती लोड करता आली नाही.');
    else setOverview(data as DashboardOverview);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const today = useMemo(() => new Date(), []);
  const events = overview?.upcomingEvents ?? [];
  const totals = view === 'month' ? overview?.month : overview?.lifetime;
  const balance = (totals?.income ?? 0) - (totals?.expense ?? 0);
  if (loading) return <div className="p-6 text-gray-500">डॅशबोर्ड लोड होत आहे…</div>;
  if (error) return <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><p>{error}</p><button onClick={() => void load()} className="rounded-lg bg-red-700 px-3 py-2 text-white">पुन्हा प्रयत्न करा</button></div>;
  if (!overview || !totals) return null;

  return <div className="mx-auto max-w-7xl space-y-5 sm:space-y-6">
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
      <div className="flex min-w-0 items-center gap-3"><MandalLogo size="md" /><div className="min-w-0"><p className="meta-text font-semibold text-forest">{BRAND_TEXT.greeting} · {BRAND_TEXT.motto}</p><h2 className="page-title truncate text-maroon">{BRAND_TEXT.name}, {BRAND_TEXT.location}</h2><p className="meta-text truncate text-[#6B4E3B]">{overview.mandalName}</p></div></div>
      <div className="flex shrink-0 gap-2"><button onClick={() => setView('month')} className={`rounded-lg px-3 py-2 text-sm font-medium ${view === 'month' ? 'bg-maroon text-[#FFF9EC]' : 'border border-gold-light bg-white text-maroon'}`}>चालू महिना</button><button onClick={() => setView('all')} className={`rounded-lg px-3 py-2 text-sm font-medium ${view === 'all' ? 'bg-maroon text-[#FFF9EC]' : 'border border-gold-light bg-white text-maroon'}`}>सर्वकालीन</button><button onClick={() => void load()} className="rounded-lg border border-gold-light bg-white px-3 py-2 text-maroon" title="Refresh" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button></div>
    </div>

    <section className="relative overflow-hidden rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-r from-[#FFF3D1] via-[#FFF9EA] to-[#F6E5B9] p-4 shadow-md sm:p-5">
      <div className="pointer-events-none absolute -right-4 -top-5 opacity-10"><Sparkles className="h-28 w-28 text-[#8B5A16]" /></div>
      <div className="relative flex items-center gap-2 text-[#70430D]"><CalendarDays className="h-5 w-5 shrink-0" /><h3 className="text-base font-bold sm:text-lg">आगामी कार्यक्रम (Upcoming Events)</h3><span className="ml-auto rounded-full bg-[#8A4B12] px-2.5 py-1 text-xs font-semibold text-white">{events.length}</span></div>
      {events.length === 0 ? <p className="relative mt-3 text-sm text-[#6B4E3B]">सध्या कोणतेही आगामी कार्यक्रम नोंदवलेले नाहीत.</p> : <div className="relative mt-3 grid gap-3 md:grid-cols-2">{events.map((event) => <article key={event.id} className="overflow-hidden rounded-xl border border-[#E5C77E] bg-white/85"><div className="p-3.5">{event.imageUrl && <img src={event.imageUrl} alt={event.name} loading="lazy" className="mb-3 max-h-48 w-full rounded-lg object-cover" />}<p className="font-semibold text-[#512D16]">{event.name}</p><p className="mt-1 text-sm font-medium text-[#8A4B12]">{new Date(`${event.date}T00:00:00`).toLocaleDateString('mr-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>{event.description && <p className="mt-1 text-sm text-[#6B4E3B]">{event.description}</p>}{event.status === 'ONGOING' && <span className="mt-2 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">सध्या सुरू</span>}</div></article>)}</div>}
    </section>

    <section className="space-y-3"><div className="flex items-center justify-between gap-2"><h3 className="section-title text-gray-800">आर्थिक सारांश</h3><span className="text-xs text-gray-500">{view === 'month' ? monthTitle(today) : 'सर्वकालीन'}</span></div><div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><StatCard label="एकूण जमा" value={totals.income} symbol={overview.currencySymbol} kind="income" /><StatCard label="एकूण खर्च" value={totals.expense} symbol={overview.currencySymbol} kind="expense" /><StatCard label="निव्वळ शिल्लक" value={balance} symbol={overview.currencySymbol} kind="balance" /></div><p className="text-xs text-gray-500">आर्थिक आकडेवारीमध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. Dashboard वर वैयक्तिक व्यवहार नोंदी दिसत नाहीत.</p></section>
  </div>;
};
export default Dashboard;
