import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Wallet, RefreshCw, ArrowUpRight, ArrowDownLeft, Sparkles, Instagram } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';
import {
  calculateDashboardBalance,
  formatDashboardEventDate,
  getDashboardRoleLabel,
  normalizeDashboardOverview,
  type DashboardOverview,
} from '../utils/dashboard';

const money = (value: number, symbol: string) =>
  `${symbol}${Number(value || 0).toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;

const monthTitle = (date: Date) =>
  `${['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'][date.getMonth()]} ${date.getFullYear()}`;

const StatCard: React.FC<{
  label: string;
  value: number;
  symbol: string;
  kind: 'income' | 'expense' | 'balance';
}> = ({ label, value, symbol, kind }) => (
  <div className="rounded-xl border border-gold-light/70 bg-white p-4 shadow-sm sm:p-5">
    <div className="flex items-center justify-between gap-2 text-sm font-medium text-gray-600">
      <span>{label}</span>
      {kind === 'income' ? (
        <ArrowDownLeft className="h-4 w-4 shrink-0 text-green-600" aria-hidden="true" />
      ) : kind === 'expense' ? (
        <ArrowUpRight className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
      ) : (
        <Wallet className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
      )}
    </div>
    <p
      className={`mt-2 text-xl font-bold tabular-nums sm:text-2xl ${
        kind === 'income'
          ? 'text-green-700'
          : kind === 'expense'
          ? 'text-red-700'
          : value >= 0
          ? 'text-blue-800'
          : 'text-red-700'
      }`}
    >
      {money(value, symbol)}
    </p>
  </div>
);

const Dashboard: React.FC = () => {
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'month' | 'all'>('month');
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!supabase) {
      setError('Supabase configuration उपलब्ध नाही.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('get_dashboard_overview');
      if (rpcError) {
        setError(rpcError.message || 'डॅशबोर्ड माहिती लोड करता आली नाही.');
        setOverview(null);
      } else {
        const normalized = normalizeDashboardOverview(data);
        if (!normalized) {
          setError('डॅशबोर्ड माहितीची रचना अवैध आहे.');
          setOverview(null);
        } else {
          setOverview(normalized);
          setBrokenImageIds({});
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'डॅशबोर्ड माहिती लोड करता आली नाही.');
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const today = useMemo(() => new Date(), []);
  const events = overview?.upcomingEvents ?? [];
  const totals = view === 'month' ? overview?.month : overview?.lifetime;

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="p-6 text-sm text-gray-500">
        डॅशबोर्ड लोड होत आहे…
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      >
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg bg-red-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-800 transition"
        >
          पुन्हा प्रयत्न करा
        </button>
      </div>
    );
  }

  if (!overview || !totals) return null;

  return (
    <div className="mx-auto max-w-7xl space-y-5 sm:space-y-6">
      {/* Mandal Banner + View Controls */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 lg:flex-row lg:items-center sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <MandalLogo size="md" />
          <div className="min-w-0">
            <p className="meta-text font-semibold text-forest">
              {BRAND_TEXT.greeting} · {BRAND_TEXT.motto}
            </p>
            <h2 className="page-title break-words text-maroon">
              {BRAND_TEXT.name}, {BRAND_TEXT.location}
            </h2>
            <p className="meta-text text-[#6B4E3B] break-words">
              {overview.mandalName} · प्रवेश स्तर: {getDashboardRoleLabel(overview.role)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap shrink-0 gap-2">
          <button
            type="button"
            onClick={() => setView('month')}
            aria-pressed={view === 'month'}
            className={`min-h-[40px] whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              view === 'month'
                ? 'bg-maroon text-[#FFF9EC]'
                : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
            }`}
          >
            चालू महिना
          </button>
          <button
            type="button"
            onClick={() => setView('all')}
            aria-pressed={view === 'all'}
            className={`min-h-[40px] whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              view === 'all'
                ? 'bg-maroon text-[#FFF9EC]'
                : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
            }`}
          >
            सर्वकालीन
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-gold-light bg-white px-3 py-2 text-maroon hover:bg-cream-deep transition"
            title="रिफ्रेश करा"
            aria-label="डॅशबोर्ड रिफ्रेश करा"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Highlighted Upcoming Events Box */}
      <section
        aria-labelledby="dashboard-upcoming-heading"
        className="relative overflow-hidden rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-r from-[#FFF3D1] via-[#FFF9EA] to-[#F6E5B9] p-4 shadow-md sm:p-5"
      >
        <div className="pointer-events-none absolute -right-4 -top-5 opacity-10" aria-hidden="true">
          <Sparkles className="h-28 w-28 text-[#8B5A16]" />
        </div>
        <div className="relative flex items-center gap-2 text-[#70430D]">
          <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h3 id="dashboard-upcoming-heading" className="text-base font-bold sm:text-lg">
            आगामी कार्यक्रम (Upcoming Events)
          </h3>
          <span
            className="ml-auto rounded-md bg-[#8A4B12] px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums"
            aria-label={`एकूण ${events.length} आगामी कार्यक्रम`}
          >
            {events.length}
          </span>
        </div>

        {events.length === 0 ? (
          <p className="relative mt-3 text-sm text-[#6B4E3B]">
            सध्या कोणतेही आगामी कार्यक्रम नोंदवलेले नाहीत.
          </p>
        ) : (
          <div
            className={`relative mt-3 grid gap-3 ${
              events.length === 1
                ? 'grid-cols-1 max-w-2xl'
                : events.length === 2
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {events.map((event) => {
              const showPhoto = Boolean(event.imageUrl) && !brokenImageIds[event.id];
              return (
                <article
                  key={event.id}
                  className="overflow-hidden rounded-xl border border-[#E5C77E] bg-white/90 shadow-sm flex flex-col"
                >
                  {showPhoto && (
                    <img
                      src={event.imageUrl!}
                      alt={event.name}
                      loading="lazy"
                      onError={() =>
                        setBrokenImageIds((prev) => ({ ...prev, [event.id]: true }))
                      }
                      className="h-44 sm:h-48 w-full object-cover bg-[#FAF3E0] border-b border-[#E5C77E]/60"
                    />
                  )}
                  <div className="p-3.5 sm:p-4 flex-1 flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[#512D16] break-words leading-snug">
                        {event.name}
                      </p>
                      {event.status === 'ONGOING' && (
                        <span className="shrink-0 rounded-md bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
                          सध्या सुरू
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-[#8A4B12]">
                      {formatDashboardEventDate(event.date)}
                    </p>
                    {event.abstract && (
                      <p className="text-sm text-[#6B4E3B] leading-relaxed line-clamp-4">
                        <span className="font-semibold text-[#70430D]">संक्षिप्त आढावा: </span>{event.abstract}
                      </p>
                    )}
                    {event.description && (
                      <p className="text-xs text-[#806B58] leading-relaxed line-clamp-2">
                        {event.description}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Separate aggregate-only financial summaries for Regular and Program accounts */}
      <section aria-labelledby="dashboard-finance-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="dashboard-finance-heading" className="section-title text-gray-800">
            स्वतंत्र आर्थिक सारांश
          </h3>
          <span className="text-xs sm:text-[13px] font-medium text-gray-500">
            {view === 'month' ? monthTitle(today) : 'सर्वकालीन'}
          </span>
        </div>

        {([
          { key: 'regular', title: 'नियमित आर्थिक सारांश', totals: view === 'month' ? overview.monthRegular : overview.lifetimeRegular },
          { key: 'program', title: 'कार्यक्रम आर्थिक सारांश', totals: view === 'month' ? overview.monthProgram : overview.lifetimeProgram },
        ] as const).map((summary) => (
          <div key={summary.key} className="space-y-3 rounded-2xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 sm:p-4">
            <h4 className="font-bold text-maroon">{summary.title}</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard
                label="एकूण जमा"
                value={summary.totals.income}
                symbol={overview.currencySymbol}
                kind="income"
              />
              <StatCard
                label="एकूण खर्च"
                value={summary.totals.expense}
                symbol={overview.currencySymbol}
                kind="expense"
              />
              <StatCard
                label="निव्वळ शिल्लक"
                value={calculateDashboardBalance(summary.totals)}
                symbol={overview.currencySymbol}
                kind="balance"
              />
            </div>
          </div>
        ))}

        <p className="text-xs text-gray-500 leading-relaxed">
          दोन्ही सारांशांमध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. Dashboard वर वैयक्तिक व्यवहार, पावत्या किंवा देणगीदारांची माहिती दिसत नाही.
        </p>
      </section>

      {/* Mandal Instagram */}
      <section
        aria-labelledby="dashboard-instagram-heading"
        className="flex flex-col gap-3 rounded-2xl border border-[#E8B7C8] bg-gradient-to-r from-[#FFF4F7] via-white to-[#FFF8EF] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#833AB4] via-[#C13584] to-[#F77737] text-white shadow-sm">
            <Instagram className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 id="dashboard-instagram-heading" className="font-bold text-[#512D3B]">
              आमच्या Instagram पेजला भेट द्या
            </h3>
            <p className="mt-0.5 break-all text-sm text-[#765365]">
              @sundarkand_mandal_urjanagar
            </p>
            <p className="mt-1 text-xs text-[#765365]">
              मंडळाचे कार्यक्रम, उपक्रम आणि छायाचित्रे पाहण्यासाठी आमच्याशी Instagram वर जोडले जा.
            </p>
          </div>
        </div>
        <a
          href="https://www.instagram.com/sundarkand_mandal_urjanagar/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="सुंदरकांड मंडळ ऊर्जानगर Instagram प्रोफाइल उघडा"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#A83278] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#87245F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A83278]"
        >
          <Instagram className="h-4 w-4" aria-hidden="true" />
          Instagram उघडा
        </a>
      </section>
    </div>
  );
};

export default Dashboard;
