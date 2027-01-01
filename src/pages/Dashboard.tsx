import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Instagram,
  CalendarClock,
  ArrowRight,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';
import { AboutAppSection } from '../components/dashboard/AboutAppSection';
import { UpcomingEventsWidget } from '../components/dashboard/UpcomingEventsWidget';
import { RemindersHubWidget } from '../components/dashboard/RemindersHubWidget';
import { NotificationsPanel } from '../components/notifications/NotificationsPanel';
import {
  calculateDashboardBalance,
  computeActiveProgramDashboardTotals,
  getDashboardRoleLabel,
  normalizeDashboardOverview,
  shouldShowDashboardProgramSummary,
  type DashboardOverview,
} from '../utils/dashboard';
import { listCloudPrograms } from '../services/cloudProgramService';
import { listLedgerTransactions } from '../services/supabaseLedgerService';
import { getMonthKey } from '../utils/date';
import {
  MANDAL_EVENTS_CHANGED_EVENT,
  selectUpcomingActiveEvents,
} from '../utils/eventCalendarSync';
import { getLocalTodayDateKey } from '../utils/pathBooking';
import { getRolePermissions } from '../utils/rolePermissions';
import { useLanguage } from '../contexts/LanguageContext';
import { notificationService } from '../services/notificationService';
import {
  MANDAL_NOTIFICATIONS_CHANGED_EVENT,
  countUnreadNotifications,
  getSeenNotificationIds,
} from '../utils/notifications';
import { LIVE_REFRESH_EVENT } from '../utils/pullToRefresh';
import {
  OFFLINE_CACHE_PREFIX,
  isBrowserOffline,
  isLikelyNetworkError,
} from '../utils/offlineCache';

const DASHBOARD_OVERVIEW_CACHE_KEY = `${OFFLINE_CACHE_PREFIX}dashboard_overview`;

function writeCachedDashboardOverview(overview: DashboardOverview): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DASHBOARD_OVERVIEW_CACHE_KEY, JSON.stringify(overview));
    }
  } catch {
    // Ignore storage quota / sandbox errors
  }
}

function readCachedDashboardOverview(): DashboardOverview | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DASHBOARD_OVERVIEW_CACHE_KEY);
    if (!raw) return null;
    return normalizeDashboardOverview(JSON.parse(raw));
  } catch {
    return null;
  }
}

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
  <div className="rounded-xl border border-[#EAE2D3] bg-white p-4 sm:p-5">
    <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#7A6355] sm:text-sm">
      <span>{label}</span>
      {kind === 'income' ? (
        <ArrowDownLeft className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
      ) : kind === 'expense' ? (
        <ArrowUpRight className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
      ) : (
        <Wallet className="h-4 w-4 shrink-0 text-[#241914]" aria-hidden="true" />
      )}
    </div>
    <p
      className={`mt-1.5 text-xl font-bold tabular-nums sm:text-2xl ${
        kind === 'income'
          ? 'text-emerald-700'
          : kind === 'expense'
          ? 'text-rose-700'
          : value >= 0
          ? 'text-[#241914]'
          : 'text-rose-700'
      }`}
    >
      {money(value, symbol)}
    </p>
  </div>
);

const Dashboard: React.FC = () => {
  const { language } = useLanguage();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'month' | 'all'>('month');
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  const [isOfflineOverview, setIsOfflineOverview] = useState(false);

  const load = useCallback(async () => {
    const cached = readCachedDashboardOverview();
    if (!supabase) {
      if (cached) {
        setOverview(cached);
        setIsOfflineOverview(true);
        setError('');
      } else {
        setError('Supabase configuration उपलब्ध नाही.');
      }
      setLoading(false);
      return;
    }
    if (isBrowserOffline()) {
      if (cached) {
        setOverview(cached);
        setIsOfflineOverview(true);
        setError('');
      } else {
        setError('तुम्ही सध्या ऑफलाइन आहात आणि डॅशबोर्ड माहिती अद्याप जतन नाही.');
      }
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('get_dashboard_overview');
      if (rpcError) {
        if (isLikelyNetworkError(rpcError) && cached) {
          setOverview(cached);
          setIsOfflineOverview(true);
        } else {
          setError(rpcError.message || 'डॅशबोर्ड माहिती लोड करता आली नाही.');
          setOverview(null);
        }
      } else {
        const normalized = normalizeDashboardOverview(data);
        if (!normalized) {
          setError('डॅशबोर्ड माहितीची रचना अवैध आहे.');
          setOverview(null);
        } else {
          let nextOverview = normalized;
          if (getRolePermissions(normalized.role).canManageDashboard) {
            try {
              const [programs, ledgerRows] = await Promise.all([
                listCloudPrograms(),
                listLedgerTransactions(),
              ]);
              const activeTotals = computeActiveProgramDashboardTotals(
                ledgerRows.map((row) => ({
                  txType: row.tx_type,
                  scope: row.scope,
                  programId: row.program_id,
                  amount: Number(row.amount),
                  date: row.date,
                  approvalStatus: row.approval_status,
                  cancelled: row.cancelled,
                })),
                programs,
                getMonthKey(new Date())
              );
              nextOverview = {
                ...normalized,
                activeProgramCount: activeTotals.activeProgramCount,
                monthProgram: activeTotals.monthProgram,
                lifetimeProgram: activeTotals.lifetimeProgram,
              };
            } catch {
              // Keep RPC aggregate payload when direct manager sync is unavailable
            }
          }
          setOverview(nextOverview);
          setIsOfflineOverview(false);
          writeCachedDashboardOverview(nextOverview);
          setBrokenImageIds({});
        }
      }
    } catch (err) {
      if (isLikelyNetworkError(err) && cached) {
        setOverview(cached);
        setIsOfflineOverview(true);
      } else {
        setError(err instanceof Error ? err.message : 'डॅशबोर्ड माहिती लोड करता आली नाही.');
        setOverview(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Auto-sync Dashboard whenever an event changes or user pulls to refresh
  useEffect(() => {
    const handler = () => void load();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    window.addEventListener(LIVE_REFRESH_EVENT, handler);
    return () => {
      window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
      window.removeEventListener(LIVE_REFRESH_EVENT, handler);
    };
  }, [load]);

  const loadNotificationSummary = useCallback(async () => {
    try {
      const result = await notificationService.listNotifications();
      setUnreadNotifCount(countUnreadNotifications(result.items, getSeenNotificationIds()));
    } catch {
      // Keep existing badge count when notification fetch fails
    }
  }, []);

  useEffect(() => {
    void loadNotificationSummary();
  }, [loadNotificationSummary]);

  useEffect(() => {
    const handler = () => void loadNotificationSummary();
    window.addEventListener(MANDAL_NOTIFICATIONS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_NOTIFICATIONS_CHANGED_EVENT, handler);
  }, [loadNotificationSummary]);

  const handleNotificationCountChange = useCallback(() => {
    setUnreadNotifCount(0);
  }, []);

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getLocalTodayDateKey(today), [today]);

  // Hide expired events from Upcoming Events while keeping them in historical calendar records
  const events = useMemo(
    () => selectUpcomingActiveEvents(overview?.upcomingEvents ?? [], todayKey),
    [overview?.upcomingEvents, todayKey]
  );

  const totals = view === 'month' ? overview?.month : overview?.lifetime;

  const handleEventImageError = useCallback((eventId: string) => {
    setBrokenImageIds((prev) => ({ ...prev, [eventId]: true }));
  }, []);

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="mandal-loading-pulse p-6 text-sm text-gray-500">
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
          className="rounded-lg bg-red-700 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-red-800"
        >
          पुन्हा प्रयत्न करा
        </button>
      </div>
    );
  }

  if (!overview || !totals) return null;

  const canManageDashboard = getRolePermissions(overview.role).canManageDashboard;
  const showProgramSummary = shouldShowDashboardProgramSummary(overview);

  const eventsSectionContent = (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch"
      data-no-translate
    >
      {/* Box 1: आगामी कार्यक्रम (Interactive Events & Festival Calendar Widget with Reminders) */}
      <div id="dashboard-box-events" className="h-full lg:col-span-2">
        <UpcomingEventsWidget
          events={events}
          language={language}
          canManageDashboard={canManageDashboard}
          todayKey={todayKey}
          brokenImageIds={brokenImageIds}
          onImageError={handleEventImageError}
        />
      </div>
    </div>
  );

  const mergedNoticesTab = (
    <div id="dashboard-box-notifications">
      <NotificationsPanel
        role={overview.role}
        compact
        embedded
        unreadCount={unreadNotifCount}
        onCountChange={handleNotificationCountChange}
      />
    </div>
  );

  return (
    <div className="mandal-enter mx-auto max-w-5xl space-y-4 sm:space-y-5">
      {/* Profile-style Mandal Feed Header (Compact Floating Card) */}
      <div className="overflow-hidden rounded-2xl border border-[#E4D8C4] bg-[#FFFDF9]/95 shadow-[0_10px_28px_rgba(36,25,20,0.08),0_2px_6px_rgba(110,30,36,0.04)] backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="ig-story-ring flex shrink-0 items-center justify-center rounded-full p-[2px] leading-none">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-[1.5px] leading-none">
                <MandalLogo size="sm" />
              </div>
            </div>
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-bold leading-tight text-[#241914] sm:text-[15.5px] truncate">
                {BRAND_TEXT.name}, {BRAND_TEXT.location}
              </h2>
              <p className="mt-0.5 text-[11px] text-[#7A6355] sm:text-xs truncate">
                {overview.mandalName} · {getDashboardRoleLabel(overview.role)} ·{' '}
                <span className="font-medium text-maroon">{BRAND_TEXT.greeting}</span>
              </p>
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <div className="flex items-center gap-0.5 rounded-full border border-[#E8DEC9] bg-[#F4ECE0]/90 p-0.5">
              <button
                type="button"
                onClick={() => setView('month')}
                aria-pressed={view === 'month'}
                className={`min-h-[30px] whitespace-nowrap rounded-full px-3 py-1 text-[11.5px] font-semibold transition sm:text-xs ${
                  view === 'month'
                    ? 'bg-white text-maroon shadow-sm ring-1 ring-[#E4CB8E]/50'
                    : 'text-[#6B5446] hover:text-[#241914]'
                }`}
              >
                चालू महिना
              </button>
              <button
                type="button"
                onClick={() => setView('all')}
                aria-pressed={view === 'all'}
                className={`min-h-[30px] whitespace-nowrap rounded-full px-3 py-1 text-[11.5px] font-semibold transition sm:text-xs ${
                  view === 'all'
                    ? 'bg-white text-maroon shadow-sm ring-1 ring-[#E4CB8E]/50'
                    : 'text-[#6B5446] hover:text-[#241914]'
                }`}
              >
                सर्वकालीन
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {isOfflineOverview && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-900">
                  ऑफलाइन
                </span>
              )}
              <a
                href="https://www.instagram.com/sundarkand_mandal_urjanagar/"
                target="_blank"
                rel="noopener noreferrer"
                title="Instagram वर फॉलो करा: @sundarkand_mandal_urjanagar"
                aria-label="सुंदरकांड मंडळ ऊर्जानगर Instagram प्रोफाइल उघडा (@sundarkand_mandal_urjanagar)"
                className="inline-flex min-h-[32px] max-w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-br from-[#833AB4] via-[#C13584] to-[#F77737] px-3 py-1 text-white shadow-sm transition hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C13584]"
              >
                <Instagram className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden truncate text-[11px] font-bold sm:inline">Instagram</span>
              </a>
              <button
                type="button"
                onClick={() => void load()}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E4D8C4] bg-white text-[#241914] shadow-sm transition hover:bg-[#F4ECE0]"
                title="रिफ्रेश करा"
                aria-label="डॅशबोर्ड रिफ्रेश करा"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 0. सुंदरकांड पाठ बुकिंग (Compact Floating Featured Card) */}
      <section
        id="dashboard-path-booking"
        className="flex flex-col gap-3 rounded-2xl border border-[#E4CB8E]/45 bg-gradient-to-r from-[#6E1E24] via-[#83281D] to-[#9E461A] px-4 py-3 text-[#FFF9EC] shadow-[0_10px_26px_rgba(110,30,36,0.18),0_2px_6px_rgba(36,25,20,0.08)] sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-[#FFF9EC] ring-1 ring-white/25">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[14.5px] font-bold tracking-tight text-[#FFF9EC] sm:text-base">
              सुंदरकांड पाठ बुकिंग
            </h3>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[#FDECC8] sm:text-xs">
              शनिवारचा मंदिरातील पाठ किंवा इतर दिवशी घरी / इतर ठिकाणी पाठाची उपलब्धता तपासा व WhatsApp पावती मिळवा.
            </p>
          </div>
        </div>
        <Link
          to="/programs#path-booking"
          className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#FFF9EC] px-4 py-1.5 text-xs font-bold text-[#6B1D1D] shadow-sm transition hover:bg-[#FDECC8] sm:text-[13px]"
        >
          <span>पाठ बुकिंग करा</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>

      {/* 0.5 आजची स्मरणपत्रे व अलीकडील सूचना (Threads Feed Block) */}
      <RemindersHubWidget
        role={overview.role}
        language={language}
        todayKey={todayKey}
        noticesSlot={mergedNoticesTab}
      />

      {/* 1. पुढील प्रमुख सण व आगामी कार्यक्रम */}
      <section id="dashboard-events" className="space-y-4">
        {eventsSectionContent}
      </section>

      {/* 4. स्वतंत्र आर्थिक सारांश (Admin / Co-Admin only) */}
      {canManageDashboard && (
        <section
          id="dashboard-finance"
          className="space-y-3.5 rounded-2xl border border-[#E4D8C4] bg-[#FFFDF9]/95 p-3.5 shadow-[0_10px_28px_rgba(36,25,20,0.08),0_2px_6px_rgba(110,30,36,0.04)] backdrop-blur-md sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DB] pb-3">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#241914] sm:text-lg">
              <Wallet className="h-5 w-5 shrink-0 text-maroon" aria-hidden="true" />
              <span>स्वतंत्र आर्थिक सारांश</span>
            </h3>
            <span className="text-xs font-medium text-[#7A6355]">
              {view === 'month' ? monthTitle(today) : 'सर्वकालीन'}
            </span>
          </div>
          <div className="space-y-5">
            {([
              {
                key: 'regular',
                title: 'नियमित आर्थिक सारांश',
                totals: view === 'month' ? overview.monthRegular : overview.lifetimeRegular,
              },
              ...(showProgramSummary
                ? [
                    {
                      key: 'program' as const,
                      title: 'कार्यक्रम आर्थिक सारांश',
                      totals: view === 'month' ? overview.monthProgram : overview.lifetimeProgram,
                    },
                  ]
                : []),
            ] as const).map((summary, idx) => (
              <div
                key={summary.key}
                className={`space-y-3 ${idx > 0 ? 'border-t border-[#EFE8DB] pt-4' : ''}`}
              >
                <h4 className="text-sm font-bold text-maroon sm:text-base">{summary.title}</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <StatCard label="एकूण जमा" value={summary.totals.income} symbol={overview.currencySymbol} kind="income" />
                  <StatCard label="एकूण खर्च" value={summary.totals.expense} symbol={overview.currencySymbol} kind="expense" />
                  <StatCard label="निव्वळ शिल्लक" value={calculateDashboardBalance(summary.totals)} symbol={overview.currencySymbol} kind="balance" />
                </div>
              </div>
            ))}
            <p className="border-t border-[#EFE8DB] pt-3 text-xs leading-relaxed text-[#7A6355]">
              {showProgramSummary
                ? 'दोन्ही सारांशांमध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. येथे फक्त सक्रिय (बंद न केलेले) कार्यक्रमांचा हिशोब दिसतो; बंद कार्यक्रमांचा तपशील मासिक अहवालामध्ये उपलब्ध आहे. Dashboard वर वैयक्तिक व्यवहार, पावत्या किंवा देणगीदारांची माहिती दिसत नाही.'
                : 'सारांशामध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. सध्या कोणताही सक्रिय कार्यक्रम नसल्याने कार्यक्रम आर्थिक सारांश लपवला आहे; बंद कार्यक्रमांचा तपशील मासिक अहवालामध्ये उपलब्ध आहे. Dashboard वर वैयक्तिक व्यवहार, पावत्या किंवा देणगीदारांची माहिती दिसत नाही.'}
            </p>
          </div>
        </section>
      )}

      {/* 5. ॲपबद्दल माहिती */}
      <div id="dashboard-about">
        <AboutAppSection />
      </div>
    </div>
  );
};

export default Dashboard;
