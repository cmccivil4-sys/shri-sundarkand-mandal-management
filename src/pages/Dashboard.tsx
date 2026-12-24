import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  Wallet,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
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
  Info,
  LayoutGrid,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';
import { Modal } from '../components/common/Modal';
import { SectionOverviewCard, SectionPageFrame, type SectionPageTabItem } from '../components/common/SectionPageView';
import { AboutAppSection } from '../components/dashboard/AboutAppSection';
import {
  calculateDashboardBalance,
  getDashboardRoleLabel,
  normalizeDashboardOverview,
  type DashboardEventItem,
  type DashboardOverview,
} from '../utils/dashboard';
import {
  MANDAL_EVENTS_CHANGED_EVENT,
  UNIFIED_CATEGORY_META_MAP,
  buildEventShareText,
  formatEventDateRangeMarathi,
  getNextUpcomingFestival,
  selectUpcomingActiveEvents,
} from '../utils/eventCalendarSync';
import { formatMarathiDisplayDate } from '../utils/marathiCalendar';
import { getLocalTodayDateKey } from '../utils/pathBooking';
import { getRolePermissions } from '../utils/rolePermissions';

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

type DashboardSectionKey = 'events' | 'path-booking' | 'quick-actions' | 'finance' | 'about';

const isDashboardSectionKey = (val: string | null): val is DashboardSectionKey =>
  val === 'events' || val === 'path-booking' || val === 'quick-actions' || val === 'finance' || val === 'about';

const Dashboard: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'month' | 'all'>('month');
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const [selectedEvent, setSelectedEvent] = useState<DashboardEventItem | null>(null);
  const [shareNote, setShareNote] = useState('');

  const rawSection = searchParams.get('section');
  const activeSection: DashboardSectionKey | null = isDashboardSectionKey(rawSection) ? rawSection : null;

  const openSection = (section: DashboardSectionKey | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (section) next.set('section', section);
      else next.delete('section');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

  // Auto-sync Dashboard whenever an event is created, edited, or deleted anywhere in the app
  useEffect(() => {
    const handler = () => void load();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
  }, [load]);

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => getLocalTodayDateKey(today), [today]);

  // Hide expired events from Upcoming Events while keeping them in historical calendar records
  const events = useMemo(
    () => selectUpcomingActiveEvents(overview?.upcomingEvents ?? [], todayKey),
    [overview?.upcomingEvents, todayKey]
  );

  const nextFestival = useMemo(() => getNextUpcomingFestival(todayKey), [todayKey]);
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
          className="rounded-lg bg-red-700 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-red-800"
        >
          पुन्हा प्रयत्न करा
        </button>
      </div>
    );
  }

  if (!overview || !totals) return null;

  const canManageDashboard = getRolePermissions(overview.role).canManageDashboard;

  const resolvedActiveSection: DashboardSectionKey | null =
    activeSection === 'quick-actions' && !canManageDashboard ? null : activeSection;

  const dashboardTabs: SectionPageTabItem<DashboardSectionKey>[] = [
    { key: 'events', label: 'आगामी कार्यक्रम', count: events.length },
    { key: 'path-booking', label: 'पाठ बुकिंग' },
    ...(canManageDashboard ? [{ key: 'quick-actions' as const, label: 'जलद व्यवस्थापन' }] : []),
    { key: 'finance', label: 'आर्थिक सारांश' },
    { key: 'about', label: 'ॲप माहिती' },
  ];

  const eventsSectionContent = (
    <div className="space-y-4">
      <Link
        to="/programs"
        className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-gradient-to-r from-rose-50 via-[#FFF8F6] to-white px-4 py-3 shadow-sm transition hover:border-rose-300"
      >
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-rose-800">
            पुढील प्रमुख सण (चंद्रपूर पंचांग)
          </p>
          <p className="mt-0.5 truncate text-sm font-bold text-[#7A231D]">
            {nextFestival ? nextFestival.title : 'पंचांग दिनदर्शिका पहा'}
          </p>
          {nextFestival && (
            <p className="text-xs text-rose-900/80">
              {formatMarathiDisplayDate(nextFestival.date)} · {nextFestival.marathiMonth}
            </p>
          )}
        </div>
        <Sparkles className="h-6 w-6 shrink-0 text-rose-500" aria-hidden="true" />
      </Link>

      <div className="relative overflow-hidden rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-r from-[#FFF3D1] via-[#FFF9EA] to-[#F6E5B9] p-4 shadow-sm sm:p-5">
        <div className="relative flex flex-wrap items-center gap-2 text-[#70430D]">
          <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h4 className="text-base font-bold sm:text-lg">
            आगामी कार्यक्रम (Upcoming Events)
          </h4>
          <span
            className="ml-auto rounded-md bg-[#8A4B12] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white"
            aria-label={`एकूण ${events.length} आगामी कार्यक्रम`}
          >
            {events.length}
          </span>
          {canManageDashboard && (
            <Link
              to="/programs"
              className="whitespace-nowrap rounded-lg border border-[#D7AD52] bg-white/90 px-2.5 py-1 text-xs font-semibold text-[#70430D] transition hover:bg-white"
            >
              व्यवस्थापित करा
            </Link>
          )}
        </div>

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
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 sm:space-y-6">
      {/* Mandal Banner + View Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:px-5">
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gold-light/60 pt-3">
          <div className="flex flex-wrap items-center gap-2">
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

          <a
            href="https://www.instagram.com/sundarkand_mandal_urjanagar/"
            target="_blank"
            rel="noopener noreferrer"
            title="Instagram वर फॉलो करा: @sundarkand_mandal_urjanagar"
            aria-label="सुंदरकांड मंडळ ऊर्जानगर Instagram प्रोफाइल उघडा (@sundarkand_mandal_urjanagar)"
            className="ml-auto inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-gradient-to-br from-[#833AB4] via-[#C13584] to-[#F77737] px-3 py-1.5 text-left text-white shadow-sm transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A83278]"
          >
            <Instagram className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex flex-col leading-tight">
              <span className="text-xs font-bold">Follow on Instagram</span>
              <span className="text-[11px] font-medium text-white/95">@sundarkand_mandal_urjanagar</span>
            </span>
          </a>
        </div>
      </div>

      {resolvedActiveSection === 'events' ? (
        <SectionPageFrame
          id="dashboard-upcoming-page"
          parentLabel="Dashboard"
          activeKey="events"
          activeLabel="पुढील प्रमुख सण व आगामी कार्यक्रम"
          activeSubtitle="चंद्रपूर पंचांगातील पुढील सण व मंडळाचे आगामी कार्यक्रम."
          activeCount={events.length}
          activeIcon={<CalendarDays className="h-5 w-5 shrink-0 text-[#C85A17]" aria-hidden="true" />}
          tabs={dashboardTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
          borderClassName="border-[#D7AD52]"
          bgClassName="bg-[#FFFDF8]"
        >
          {eventsSectionContent}
        </SectionPageFrame>
      ) : resolvedActiveSection === 'path-booking' ? (
        <SectionPageFrame
          id="dashboard-path-booking-page"
          parentLabel="Dashboard"
          activeKey="path-booking"
          activeLabel="सुंदरकांड पाठ बुकिंग"
          activeSubtitle="शनिवारचा मंदिरातील पाठ किंवा इतर दिवशी घरी / इतर ठिकाणी पाठाची उपलब्धता तपासा व WhatsApp पावती मिळवा."
          activeIcon={<CalendarClock className="h-5 w-5 shrink-0 text-maroon" aria-hidden="true" />}
          tabs={dashboardTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
          borderClassName="border-[#D7AD52]"
          bgClassName="bg-[#FFFBF2]"
        >
          <div className="flex flex-col gap-4 rounded-xl border border-[#D7AD52] bg-gradient-to-r from-[#FFF9EC] via-[#FFF3D8] to-[#FFF9EC] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-bold text-maroon">पाठ बुकिंग व मराठी दिनदर्शिका</p>
              <p className="mt-1 text-sm text-[#6B4E3B]">
                उपलब्ध तारीख निवडून शनिवारचा मंदिरातील पाठ किंवा इतर दिवशी घरी / इतर ठिकाणचा पाठ बुक करा.
              </p>
            </div>
            <Link
              to="/programs#path-booking"
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-maroon px-4 py-2.5 text-sm font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
            >
              <span>पाठ बुकिंग करा</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </SectionPageFrame>
      ) : resolvedActiveSection === 'quick-actions' && canManageDashboard ? (
        <SectionPageFrame
          id="dashboard-quick-manage-page"
          parentLabel="Dashboard"
          activeKey="quick-actions"
          activeLabel="जलद व्यवस्थापन (Quick Actions)"
          activeSubtitle={overview.role === 'admin' ? 'Admin पूर्ण प्रवेश' : 'Co-Admin पूर्ण Dashboard प्रवेश'}
          activeIcon={<LayoutGrid className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />}
          tabs={dashboardTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                  className="flex flex-col items-center justify-center gap-2 rounded-xl border border-gold-light/80 bg-[#FFFCF5] px-4 py-5 text-center text-sm font-semibold text-maroon transition hover:border-maroon/40 hover:bg-cream"
                >
                  <Icon className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </SectionPageFrame>
      ) : resolvedActiveSection === 'finance' ? (
        <SectionPageFrame
          id="dashboard-finance-page"
          parentLabel="Dashboard"
          activeKey="finance"
          activeLabel="स्वतंत्र आर्थिक सारांश"
          activeSubtitle={view === 'month' ? monthTitle(today) : 'सर्वकालीन'}
          activeIcon={<Wallet className="h-5 w-5 shrink-0 text-maroon" aria-hidden="true" />}
          tabs={dashboardTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <div className="space-y-4">
            {([
              { key: 'regular', title: 'नियमित आर्थिक सारांश', totals: view === 'month' ? overview.monthRegular : overview.lifetimeRegular },
              { key: 'program', title: 'कार्यक्रम आर्थिक सारांश', totals: view === 'month' ? overview.monthProgram : overview.lifetimeProgram },
            ] as const).map((summary) => (
              <div key={summary.key} className="space-y-3 rounded-2xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 sm:p-4">
                <h4 className="font-bold text-maroon">{summary.title}</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <StatCard label="एकूण जमा" value={summary.totals.income} symbol={overview.currencySymbol} kind="income" />
                  <StatCard label="एकूण खर्च" value={summary.totals.expense} symbol={overview.currencySymbol} kind="expense" />
                  <StatCard label="निव्वळ शिल्लक" value={calculateDashboardBalance(summary.totals)} symbol={overview.currencySymbol} kind="balance" />
                </div>
              </div>
            ))}
            <p className="text-xs leading-relaxed text-gray-500">
              दोन्ही सारांशांमध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. Dashboard वर वैयक्तिक व्यवहार, पावत्या किंवा देणगीदारांची माहिती दिसत नाही.
            </p>
          </div>
        </SectionPageFrame>
      ) : resolvedActiveSection === 'about' ? (
        <SectionPageFrame
          id="dashboard-about-page"
          parentLabel="Dashboard"
          activeKey="about"
          activeLabel="ॲपबद्दल माहिती"
          activeSubtitle="श्री सुंदरकांड मंडळ ऊर्जानगर अधिकृत डिजिटल व्यासपीठ."
          activeIcon={<Info className="h-5 w-5 shrink-0 text-maroon" aria-hidden="true" />}
          tabs={dashboardTabs}
          onBack={() => openSection(null)}
          onSelectTab={(k) => openSection(k)}
        >
          <AboutAppSection />
        </SectionPageFrame>
      ) : (
        /* Collapsed Dashboard Overview Cards — each opens its own dedicated URL-synced page view */
        <div className="space-y-3">
          <SectionOverviewCard
            id="dashboard-card-events"
            title="पुढील प्रमुख सण व आगामी कार्यक्रम"
            subtitle={
              nextMandalEvent
                ? `${nextMandalEvent.name} · ${formatEventDateRangeMarathi(nextMandalEvent.date, nextMandalEvent.endDate)}`
                : nextFestival
                ? `पुढील सण: ${nextFestival.title} · ${formatMarathiDisplayDate(nextFestival.date)}`
                : 'पंचांग दिनदर्शिका व आगामी कार्यक्रम पहा.'
            }
            count={events.length}
            icon={<CalendarDays className="h-5 w-5 text-[#C85A17]" aria-hidden="true" />}
            borderClassName="border-[#D7AD52] hover:border-[#B85014]"
            bgClassName="bg-gradient-to-r from-[#FFF9EC] to-[#FFF3D8] hover:from-[#FFF3D1] hover:to-[#F6E5B9]"
            countClassName="text-[#8A4B12]"
            iconBoxClassName="border-[#DFB967] bg-white"
            onClick={() => openSection('events')}
          />

          <SectionOverviewCard
            id="dashboard-card-path-booking"
            title="सुंदरकांड पाठ बुकिंग"
            subtitle="शनिवारचा मंदिरातील पाठ किंवा इतर दिवशी घरी / इतर ठिकाणी पाठासाठी बुकिंग."
            icon={<CalendarClock className="h-5 w-5 text-[#FFF9EC]" aria-hidden="true" />}
            borderClassName="border-[#D7AD52] hover:border-maroon"
            bgClassName="bg-[#FFFBF2] hover:bg-cream"
            iconBoxClassName="border-maroon bg-maroon"
            onClick={() => openSection('path-booking')}
          />

          {canManageDashboard && (
            <SectionOverviewCard
              id="dashboard-card-quick-actions"
              title="जलद व्यवस्थापन (Quick Actions)"
              subtitle="जमा-खर्च, मासिक अहवाल, कार्यक्रम, भजन संग्रह, संगीत आणि सभासद."
              icon={<LayoutGrid className="h-5 w-5 text-forest" aria-hidden="true" />}
              onClick={() => openSection('quick-actions')}
            />
          )}

          <SectionOverviewCard
            id="dashboard-card-finance"
            title="स्वतंत्र आर्थिक सारांश"
            subtitle={`${view === 'month' ? monthTitle(today) : 'सर्वकालीन'} · नियमित व कार्यक्रम खात्यांचा सारांश.`}
            icon={<Wallet className="h-5 w-5 text-maroon" aria-hidden="true" />}
            onClick={() => openSection('finance')}
          />

          <SectionOverviewCard
            id="dashboard-card-about"
            title="ॲपबद्दल माहिती"
            subtitle="श्री सुंदरकांड मंडळ ऊर्जानगर ॲपची वैशिष्ट्ये व आवृत्ती माहिती."
            icon={<Info className="h-5 w-5 text-maroon" aria-hidden="true" />}
            onClick={() => openSection('about')}
          />
        </div>
      )}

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
