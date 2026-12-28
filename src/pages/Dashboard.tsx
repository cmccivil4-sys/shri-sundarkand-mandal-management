import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Wallet,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Instagram,
  CalendarClock,
  ArrowRight,
  FileBarChart2,
  BookOpen,
  Music,
  Users,
  ReceiptIndianRupee,
  Clock,
  MapPin,
  Share2,
  LayoutGrid,
  Bell,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';
import { Modal } from '../components/common/Modal';
import { AboutAppSection } from '../components/dashboard/AboutAppSection';
import { NotificationsPanel } from '../components/notifications/NotificationsPanel';
import {
  calculateDashboardBalance,
  computeActiveProgramDashboardTotals,
  getDashboardRoleLabel,
  normalizeDashboardOverview,
  shouldShowDashboardProgramSummary,
  type DashboardEventItem,
  type DashboardOverview,
} from '../utils/dashboard';
import { listCloudPrograms } from '../services/cloudProgramService';
import { listLedgerTransactions } from '../services/supabaseLedgerService';
import { getMonthKey } from '../utils/date';
import {
  MANDAL_EVENTS_CHANGED_EVENT,
  UNIFIED_CATEGORY_META_MAP,
  buildEventShareText,
  formatEventDateRangeMarathi,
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
  <div className="mandal-motion-card rounded-xl border border-gold-light/70 bg-white p-4 shadow-sm sm:p-5">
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
  const { language } = useLanguage();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'month' | 'all'>('month');
  const [topTab, setTopTab] = useState<'events' | 'notifications'>('events');
  const [notifCount, setNotifCount] = useState(0);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const [selectedEvent, setSelectedEvent] = useState<DashboardEventItem | null>(null);
  const [shareNote, setShareNote] = useState('');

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

  // Auto-sync Dashboard whenever an event is created, edited, or deleted anywhere in the app
  useEffect(() => {
    const handler = () => void load();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
  }, [load]);

  const loadNotificationSummary = useCallback(async () => {
    try {
      const result = await notificationService.listNotifications();
      setNotifCount(result.items.length);
      if (topTab === 'notifications') {
        setUnreadNotifCount(0);
      } else {
        setUnreadNotifCount(countUnreadNotifications(result.items, getSeenNotificationIds()));
      }
    } catch {
      // Keep existing badge count when notification fetch fails
    }
  }, [topTab]);

  useEffect(() => {
    void loadNotificationSummary();
  }, [loadNotificationSummary]);

  useEffect(() => {
    const handler = () => void loadNotificationSummary();
    window.addEventListener(MANDAL_NOTIFICATIONS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_NOTIFICATIONS_CHANGED_EVENT, handler);
  }, [loadNotificationSummary]);

  const handleNotificationCountChange = useCallback((count: number) => {
    setNotifCount(count);
    setUnreadNotifCount(0);
  }, []);

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getLocalTodayDateKey(today), [today]);

  // Hide expired events from Upcoming Events while keeping them in historical calendar records
  const events = useMemo(
    () => selectUpcomingActiveEvents(overview?.upcomingEvents ?? [], todayKey),
    [overview?.upcomingEvents, todayKey]
  );

  const nextMandalEvent = events[0] ?? null;
  const totals = view === 'month' ? overview?.month : overview?.lifetime;

  const handleShareEvent = async (ev: DashboardEventItem) => {
    const text = buildEventShareText({
      name: ev.name,
      titleEn: ev.titleEn ?? undefined,
      date: ev.date,
      endDate: ev.endDate ?? undefined,
      eventTime: ev.eventTime ?? undefined,
      location: ev.location ?? undefined,
      description: ev.description ?? undefined,
      abstract: ev.abstract ?? undefined,
    });
    try {
      if (navigator.share) {
        await navigator.share({ title: ev.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareNote('कार्यक्रमाचा तपशील कॉपी झाला!');
        window.setTimeout(() => setShareNote(''), 2500);
      }
    } catch {
      // User cancelled share sheet
    }
  };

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

  const eventsTabLabel =
    language === 'en' ? 'Upcoming Events' : language === 'hi' ? 'आगामी कार्यक्रम' : 'आगामी कार्यक्रम';
  const notificationsTabLabel =
    language === 'en' ? 'Notifications' : language === 'hi' ? 'सूचनाएँ' : 'सूचना';
  const fullNotifLinkLabel =
    language === 'en' ? 'All Notifications →' : language === 'hi' ? 'सभी सूचनाएँ →' : 'सर्व सूचना पहा →';
  const manageEventsLabel =
    language === 'en' ? 'Manage' : language === 'hi' ? 'प्रबंधित करें' : 'व्यवस्थापित करा';

  const eventsSectionContent = (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-r from-[#FFF3D1] via-[#FFF9EA] to-[#F6E5B9] p-4 shadow-sm sm:p-5">
        <div className="relative flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5C77E]/80 pb-3">
          <div
            role="tablist"
            aria-label={
              language === 'en'
                ? 'Upcoming events and notifications'
                : language === 'hi'
                ? 'आगामी कार्यक्रम और सूचनाएँ'
                : 'आगामी कार्यक्रम व सूचना'
            }
            className="flex flex-wrap items-center gap-2"
            data-no-translate
          >
            <button
              type="button"
              role="tab"
              id="dashboard-tab-events"
              aria-selected={topTab === 'events'}
              aria-controls="dashboard-panel-events"
              onClick={() => setTopTab('events')}
              className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon sm:text-base ${
                topTab === 'events'
                  ? 'bg-[#7A231D] text-[#FFF9EC] shadow-sm'
                  : 'border border-[#D7AD52] bg-white/85 text-[#70430D] hover:bg-white'
              }`}
            >
              <CalendarDays className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" aria-hidden="true" />
              <span>{eventsTabLabel}</span>
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  topTab === 'events'
                    ? 'bg-white/20 text-[#FFF9EC]'
                    : 'bg-[#8A4B12] text-white'
                }`}
                aria-label={`एकूण ${events.length} आगामी कार्यक्रम`}
              >
                {events.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              id="dashboard-tab-notifications"
              aria-selected={topTab === 'notifications'}
              aria-controls="dashboard-panel-notifications"
              onClick={() => {
                setTopTab('notifications');
                setUnreadNotifCount(0);
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maroon sm:text-base ${
                topTab === 'notifications'
                  ? 'bg-[#7A231D] text-[#FFF9EC] shadow-sm'
                  : 'border border-[#D7AD52] bg-white/85 text-[#70430D] hover:bg-white'
              }`}
            >
              <Bell className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" aria-hidden="true" />
              <span>{notificationsTabLabel}</span>
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  unreadNotifCount > 0 && topTab !== 'notifications'
                    ? 'bg-rose-600 text-white'
                    : topTab === 'notifications'
                    ? 'bg-white/20 text-[#FFF9EC]'
                    : 'bg-[#8A4B12] text-white'
                }`}
                aria-label={
                  unreadNotifCount > 0
                    ? `${unreadNotifCount} नवीन सूचना`
                    : `एकूण ${notifCount} सूचना`
                }
              >
                {unreadNotifCount > 0 ? unreadNotifCount : notifCount}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2" data-no-translate>
            {topTab === 'events' && canManageDashboard && (
              <Link
                to="/programs"
                className="whitespace-nowrap rounded-lg border border-[#D7AD52] bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-[#70430D] transition hover:bg-white"
              >
                {manageEventsLabel}
              </Link>
            )}
            {topTab === 'notifications' && (
              <Link
                to="/notifications"
                className="whitespace-nowrap rounded-lg border border-[#D7AD52] bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-[#70430D] transition hover:bg-white"
              >
                {fullNotifLinkLabel}
              </Link>
            )}
          </div>
        </div>

        {topTab === 'events' ? (
          <div id="dashboard-panel-events" role="tabpanel" aria-labelledby="dashboard-tab-events">
            {nextMandalEvent && (
              <button
                type="button"
                onClick={() => setSelectedEvent(nextMandalEvent)}
                className="relative mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-[#DFB967] bg-white/85 px-3.5 py-2.5 text-left transition hover:border-[#C85A17] hover:bg-white"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#8A4B12]">
                    पुढील मंडळ कार्यक्रम
                  </p>
                  <p className="mt-0.5 truncate text-sm font-bold text-[#7A231D]">
                    {nextMandalEvent.name}
                  </p>
                  <p className="text-xs text-[#6B4E3B]">
                    {formatEventDateRangeMarathi(nextMandalEvent.date, nextMandalEvent.endDate)}
                    {nextMandalEvent.eventTime ? ` · ${nextMandalEvent.eventTime}` : ''}
                    {nextMandalEvent.location ? ` · ${nextMandalEvent.location}` : ''}
                  </p>
                </div>
                <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#7A231D]">
                  तपशील पहा →
                </span>
              </button>
            )}

            {shareNote && (
              <p role="status" className="relative mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
                {shareNote}
              </p>
            )}

            {events.length === 0 ? (
              <p className="relative mt-3 text-sm text-[#6B4E3B]">
                सध्या कोणतेही आगामी कार्यक्रम नोंदवलेले नाहीत.
              </p>
            ) : (
              <div
                className={`relative mt-3 grid gap-3 ${
                  events.length === 1
                    ? 'max-w-2xl grid-cols-1'
                    : events.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {events.map((event) => {
                  const showPhoto = Boolean(event.imageUrl) && !brokenImageIds[event.id];
                  const catMeta =
                    UNIFIED_CATEGORY_META_MAP[event.category ?? 'MANDAL_PROGRAM'] ??
                    UNIFIED_CATEGORY_META_MAP.MANDAL_PROGRAM;
                  return (
                    <article
                      key={event.id}
                      onClick={() => setSelectedEvent(event)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedEvent(event);
                        }
                      }}
                      className="flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[#E5C77E] bg-white/95 shadow-sm transition hover:border-[#C85A17] hover:shadow-md"
                    >
                      {showPhoto && (
                        <img
                          src={event.imageUrl!}
                          alt={event.name}
                          loading="lazy"
                          onError={() =>
                            setBrokenImageIds((prev) => ({ ...prev, [event.id]: true }))
                          }
                          className="h-44 w-full border-b border-[#E5C77E]/60 bg-[#FAF3E0] object-cover sm:h-48"
                        />
                      )}
                      <div className="flex flex-1 flex-col gap-1.5 p-3.5 sm:p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="break-words font-semibold leading-snug text-[#512D16]">
                              {event.name}
                            </p>
                            {event.titleEn && (
                              <p className="text-[11px] font-medium text-[#8B6239]">{event.titleEn}</p>
                            )}
                          </div>
                          <span
                            className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                          >
                            {event.status === 'ONGOING' ? 'सध्या सुरू' : catMeta.label}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-[#8A4B12]">
                          {formatEventDateRangeMarathi(event.date, event.endDate)}
                        </p>
                        {(event.eventTime || event.location) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B4E3B]">
                            {event.eventTime && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-[#C85A17]" /> {event.eventTime}
                              </span>
                            )}
                            {event.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-[#C85A17]" /> {event.location}
                              </span>
                            )}
                          </div>
                        )}
                        {event.abstract && (
                          <p className="line-clamp-3 text-sm leading-relaxed text-[#6B4E3B]">
                            <span className="font-semibold text-[#70430D]">संक्षिप्त आढावा: </span>
                            {event.abstract}
                          </p>
                        )}
                        {event.description && !event.abstract && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-[#806B58]">
                            {event.description}
                          </p>
                        )}
                        <div className="mt-auto flex items-center justify-between pt-2 text-[11px] font-semibold text-[#7A231D]">
                          <span>तपशील पहा →</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleShareEvent(event);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[#70430D] hover:bg-amber-100"
                          >
                            <Share2 className="h-3 w-3" /> शेअर
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div
            id="dashboard-panel-notifications"
            role="tabpanel"
            aria-labelledby="dashboard-tab-notifications"
            className="relative mt-3"
          >
            <NotificationsPanel
              role={overview.role}
              compact
              onCountChange={handleNotificationCountChange}
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 sm:space-y-6">
      {/* Mandal Banner + View Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <MandalLogo size="md" />
            <div className="min-w-0">
              <p className="meta-text font-semibold text-forest">
                {BRAND_TEXT.greeting} · {BRAND_TEXT.motto}
              </p>
              <h2 className="page-title break-words text-maroon">
                {BRAND_TEXT.name}, {BRAND_TEXT.location}
              </h2>
              <p className="meta-text break-words text-[#6B4E3B]">
                {overview.mandalName} · प्रवेश स्तर: {getDashboardRoleLabel(overview.role)}
              </p>
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-col gap-2 md:w-auto md:items-end">
            <a
              href="https://www.instagram.com/sundarkand_mandal_urjanagar/"
              target="_blank"
              rel="noopener noreferrer"
              title="Instagram वर फॉलो करा: @sundarkand_mandal_urjanagar"
              aria-label="सुंदरकांड मंडळ ऊर्जानगर Instagram प्रोफाइल उघडा (@sundarkand_mandal_urjanagar)"
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-gradient-to-br from-[#833AB4] via-[#C13584] to-[#F77737] px-3 py-1.5 text-left text-white shadow-sm transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A83278] md:w-auto"
            >
              <Instagram className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex flex-col leading-tight">
                <span className="text-xs font-bold">Follow on Instagram</span>
                <span className="text-[11px] font-medium text-white/95">@sundarkand_mandal_urjanagar</span>
              </span>
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gold-light/60 pt-3">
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
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-gold-light bg-white px-3 py-2 text-maroon transition hover:bg-cream-deep"
            title="रिफ्रेश करा"
            aria-label="डॅशबोर्ड रिफ्रेश करा"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 1. पुढील प्रमुख सण व आगामी कार्यक्रम */}
      <section id="dashboard-events" className="space-y-4">
        {eventsSectionContent}
      </section>

      {/* 2. सुंदरकांड पाठ बुकिंग */}
      <section
        id="dashboard-path-booking"
        className="flex flex-col gap-4 rounded-2xl border border-[#D7AD52] bg-gradient-to-r from-[#FFF9EC] via-[#FFF3D8] to-[#FFF9EC] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5"
      >
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-maroon bg-maroon text-[#FFF9EC]">
            <CalendarClock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-maroon sm:text-lg">सुंदरकांड पाठ बुकिंग</h3>
            <p className="mt-0.5 text-sm text-[#6B4E3B]">
              शनिवारचा मंदिरातील पाठ किंवा इतर दिवशी घरी / इतर ठिकाणी पाठाची उपलब्धता तपासा व WhatsApp पावती मिळवा.
            </p>
          </div>
        </div>
        <Link
          to="/programs#path-booking"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-maroon px-4 py-2.5 text-sm font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
        >
          <span>पाठ बुकिंग करा</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      {/* 3. जलद व्यवस्थापन (Admin / Co-Admin) */}
      {canManageDashboard && (
        <section
          id="dashboard-quick-actions"
          className="space-y-3 rounded-2xl border border-gold-light bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-maroon sm:text-lg">
              <LayoutGrid className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
              <span>जलद व्यवस्थापन (Quick Actions)</span>
            </h3>
            <span className="rounded-md border border-gold-light bg-cream px-2.5 py-0.5 text-xs font-medium text-[#6B4E3B]">
              {overview.role === 'admin' ? 'Admin पूर्ण प्रवेश' : 'Co-Admin पूर्ण Dashboard प्रवेश'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { to: '/transactions', label: 'जमा-खर्च', icon: ReceiptIndianRupee },
              { to: '/reports', label: 'मासिक अहवाल', icon: FileBarChart2 },
              { to: '/programs', label: 'कार्यक्रम', icon: CalendarDays },
              { to: '/bhajans', label: 'भजन संग्रह', icon: BookOpen },
              { to: '/music', label: 'संगीत', icon: Music },
              { to: '/members', label: 'सभासद', icon: Users },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="mandal-motion-card mandal-enter flex flex-col items-center justify-center gap-2 rounded-xl border border-gold-light/80 bg-[#FFFCF5] px-3 py-4 text-center text-sm font-semibold text-maroon transition hover:border-maroon/40 hover:bg-cream"
                >
                  <Icon className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. स्वतंत्र आर्थिक सारांश (Admin / Co-Admin only) */}
      {canManageDashboard && (
        <section
          id="dashboard-finance"
          className="mandal-motion-card space-y-4 rounded-2xl border border-gold-light bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-maroon sm:text-lg">
              <Wallet className="h-5 w-5 shrink-0 text-maroon" aria-hidden="true" />
              <span>स्वतंत्र आर्थिक सारांश</span>
            </h3>
            <span className="text-xs font-medium text-[#6B4E3B]">
              {view === 'month' ? monthTitle(today) : 'सर्वकालीन'}
            </span>
          </div>
          <div className="space-y-4">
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
            ] as const).map((summary) => (
              <div key={summary.key} className="mandal-motion-card space-y-3 rounded-2xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 sm:p-4">
                <h4 className="font-bold text-maroon">{summary.title}</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <StatCard label="एकूण जमा" value={summary.totals.income} symbol={overview.currencySymbol} kind="income" />
                  <StatCard label="एकूण खर्च" value={summary.totals.expense} symbol={overview.currencySymbol} kind="expense" />
                  <StatCard label="निव्वळ शिल्लक" value={calculateDashboardBalance(summary.totals)} symbol={overview.currencySymbol} kind="balance" />
                </div>
              </div>
            ))}
            <p className="text-xs leading-relaxed text-gray-500">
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

      {/* Event Details Modal */}
      {selectedEvent && (
        <Modal
          isOpen={Boolean(selectedEvent)}
          onClose={() => setSelectedEvent(null)}
          title={selectedEvent.name}
        >
          <div className="space-y-3 text-sm text-stone-700">
            {selectedEvent.imageUrl && !brokenImageIds[selectedEvent.id] && (
              <img
                src={selectedEvent.imageUrl}
                alt={selectedEvent.name}
                className="max-h-60 w-full rounded-lg border border-amber-200 object-cover"
              />
            )}
            {selectedEvent.titleEn && (
              <p className="text-xs font-semibold text-[#8B6239]">{selectedEvent.titleEn}</p>
            )}
            <p className="font-bold text-[#7A231D]">
              {formatEventDateRangeMarathi(selectedEvent.date, selectedEvent.endDate)}
            </p>
            {(selectedEvent.eventTime || selectedEvent.location) && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B4E3B]">
                {selectedEvent.eventTime && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-4 w-4 text-[#C85A17]" /> {selectedEvent.eventTime}
                  </span>
                )}
                {selectedEvent.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4 text-[#C85A17]" /> {selectedEvent.location}
                  </span>
                )}
              </div>
            )}
            {selectedEvent.abstract && (
              <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs leading-relaxed text-[#512D16]">
                {selectedEvent.abstract}
              </p>
            )}
            {selectedEvent.description && <p className="leading-relaxed">{selectedEvent.description}</p>}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleShareEvent(selectedEvent)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-100"
              >
                <Share2 className="h-3.5 w-3.5" /> शेअर करा
              </button>
              <Link
                to="/programs"
                onClick={() => setSelectedEvent(null)}
                className="rounded-lg bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] hover:bg-[#5c1618]"
              >
                कॅलेंडरमध्ये पहा
              </Link>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Dashboard;
