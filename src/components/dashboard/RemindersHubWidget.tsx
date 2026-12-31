import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  CalendarClock,
  Check,
  Clock,
  MessageCircle,
  Phone,
  RotateCcw,
} from 'lucide-react';
import type { AppLanguage } from '../../utils/i18n';
import type { PathBookingRequest } from '../../utils/pathBooking';
import { getRolePermissions, type AppRole } from '../../utils/rolePermissions';
import { pathBookingService } from '../../services/pathBookingService';
import { formatTelHref } from '../../utils/mandalContact';
import { MANDAL_EVENTS_CHANGED_EVENT } from '../../utils/eventCalendarSync';
import { LIVE_REFRESH_EVENT } from '../../utils/pullToRefresh';
import { toDevanagariDigits } from '../../utils/marathiCalendar';
import {
  buildPathReminderItems,
  buildWhatsAppMessageHref,
  buildWhatsAppShareHref,
  dismissReminderToday,
  filterAndSortReminders,
  formatReminderCountdown,
  loadDismissedReminderIds,
  restoreDismissedReminders,
  type ActionableReminder,
  type ReminderFilterTab,
} from '../../utils/pathBirthdayReminders';

interface RemindersHubWidgetProps {
  role: AppRole | null | undefined;
  language: AppLanguage;
  todayKey: string;
  noticesSlot?: React.ReactNode;
}

export const RemindersHubWidget: React.FC<RemindersHubWidgetProps> = ({
  role,
  language,
  todayKey,
  noticesSlot,
}) => {
  const canManage = getRolePermissions(role).canManageDashboard;
  const [bookings, setBookings] = useState<PathBookingRequest[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() =>
    loadDismissedReminderIds(todayKey),
  );
  const [activeTab, setActiveTab] = useState<ReminderFilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [fromOfflineCache, setFromOfflineCache] = useState(false);

  const isEn = language === 'en';
  const isHi = language === 'hi';
  const fmtNum = (n: number) => (isEn ? String(n) : toDevanagariDigits(n));

  useEffect(() => {
    setDismissedIds(loadDismissedReminderIds(todayKey));
  }, [todayKey]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const bookingRes = await pathBookingService.listBookings();
      setBookings(bookingRes.items);
      setFromOfflineCache(!bookingRes.backendConnected);
    } catch {
      // Keep existing state when offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const handleRefresh = () => {
      void loadData();
    };
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handleRefresh);
    window.addEventListener(LIVE_REFRESH_EVENT, handleRefresh);
    return () => {
      window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handleRefresh);
      window.removeEventListener(LIVE_REFRESH_EVENT, handleRefresh);
    };
  }, [loadData]);

  const allReminders = useMemo<ActionableReminder[]>(
    () =>
      buildPathReminderItems(bookings, todayKey, {
        includePending: canManage,
        windowDays: 7,
        language,
      }),
    [bookings, todayKey, canManage, language],
  );

  const visibleCounts = useMemo(() => {
    let pending = 0;
    let path = 0;
    let dismissedCount = 0;
    for (const item of allReminders) {
      if (dismissedIds.has(item.id)) {
        dismissedCount += 1;
        continue;
      }
      if (item.kind === 'path_pending') pending += 1;
      else if (item.kind === 'path_upcoming') path += 1;
    }
    return {
      all: pending + path,
      pending,
      path,
      dismissedCount,
    };
  }, [allReminders, dismissedIds]);

  const filteredItems = useMemo(
    () => filterAndSortReminders(allReminders, activeTab, dismissedIds),
    [allReminders, activeTab, dismissedIds],
  );

  const t = {
    title: isEn ? 'Daily Reminders' : isHi ? 'आज के रिमाइंडर' : 'आजची स्मरणपत्रे',
    subtitle: isEn
      ? 'Upcoming Path bookings (7d) and pending approvals.'
      : isHi
        ? 'आगामी पाठ बुकिंग (7 दिन) व लंबित स्वीकृति।'
        : 'येणारे पाठ (७ दिवस) आणि प्रलंबित मंजुरी.',
    offlineTag: isEn ? 'Offline' : isHi ? 'ऑफ़लाइन' : 'ऑफलाइन',
    tabAll: isEn ? 'All' : isHi ? 'सभी' : 'सर्व',
    tabPending: isEn ? 'Pending' : isHi ? 'लंबित' : 'मंजुरी',
    tabPath: isEn ? 'Path' : isHi ? 'पाठ' : 'पाठ',
    restore: isEn ? 'Show hidden' : isHi ? 'छिपे दिखाएँ' : 'लपवलेले दाखवा',
    call: isEn ? 'Call' : isHi ? 'कॉल' : 'कॉल',
    remindLabel: (hasDirectPhone: boolean) =>
      !hasDirectPhone
        ? isEn
          ? 'Share'
          : isHi
            ? 'शेयर'
            : 'शेअर'
        : isEn
          ? 'Remind'
          : isHi
            ? 'स्मरण'
            : 'स्मरण',
    reviewBtn: isEn ? 'Review' : isHi ? 'समीक्षा' : 'मंजूर / पहा',
    openBtn: isEn ? 'Open' : isHi ? 'खोलें' : 'पहा',
    dismissAria: isEn ? 'Dismiss for today' : isHi ? 'आज के लिए हटाएँ' : 'आजसाठी लपवा',
    loading: isEn ? 'Checking reminders…' : isHi ? 'रिमाइंडर लोड हो रहे हैं…' : 'स्मरणपत्रे तपासत आहे…',
    emptyTitle: isEn
      ? 'No reminders right now'
      : isHi
        ? 'अभी कोई रिमाइंडर नहीं है'
        : 'सध्या कोणतेही स्मरणपत्र नाही',
    emptySub: isEn
      ? 'Upcoming Path bookings will appear here automatically.'
      : isHi
        ? 'आगामी पाठ बुकिंग यहाँ अपने आप दिखेंगी।'
        : 'येणारी पाठ बुकिंग येथे आपोआप दिसतील.',
  };

  const handleDismiss = (id: string) => {
    setDismissedIds(dismissReminderToday(id, todayKey));
  };

  const handleRestore = () => {
    setDismissedIds(restoreDismissedReminders(todayKey));
  };

  const tabs: Array<{ key: ReminderFilterTab; label: string; count: number }> = [
    { key: 'all', label: t.tabAll, count: visibleCounts.all },
    ...(canManage ? [{ key: 'pending' as const, label: t.tabPending, count: visibleCounts.pending }] : []),
    { key: 'path', label: t.tabPath, count: visibleCounts.path },
  ];

  useEffect(() => {
    if (!canManage && activeTab === 'pending') {
      setActiveTab('all');
    }
    if (activeTab === 'birthday') {
      setActiveTab('all');
    }
  }, [canManage, activeTab]);

  return (
    <section
      id="dashboard-reminders-hub"
      data-no-translate
      className="overflow-hidden rounded-2xl border-2 border-[#D7AD52]/90 bg-white shadow-sm"
    >
      <div className="p-4 sm:p-5 space-y-3.5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-maroon sm:text-lg">
              <BellRing className="h-5 w-5 shrink-0 text-[#C85A17]" aria-hidden="true" />
              <span>{t.title}</span>
              {visibleCounts.all > 0 && (
                <span className="inline-flex min-w-[22px] items-center justify-center rounded-md bg-maroon px-1.5 py-0.5 text-[11px] font-bold text-[#FFF9EC] tabular-nums">
                  {fmtNum(visibleCounts.all)}
                </span>
              )}
              {fromOfflineCache && (
                <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  {t.offlineTag}
                </span>
              )}
            </h3>
            <p className="mt-0.5 text-xs text-[#6B4E3B]">{t.subtitle}</p>
          </div>

          {visibleCounts.dismissedCount > 0 && (
            <button
              type="button"
              onClick={handleRestore}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-gold-light bg-cream px-2.5 py-1 text-xs font-semibold text-[#5E4431] transition hover:bg-cream-deep"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t.restore} ({fmtNum(visibleCounts.dismissedCount)})
              </span>
            </button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EFE4CE] pb-2.5">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-testid={`reminders-tab-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                aria-pressed={isActive}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-maroon text-[#FFF9EC]'
                    : 'border border-[#E5D8BF] bg-[#FFFCF5] text-[#5E4431] hover:bg-amber-50'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`tabular-nums text-[11px] ${
                    isActive ? 'text-[#FDECC8]' : 'text-[#8A6D57]'
                  }`}
                >
                  {fmtNum(tab.count)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        {loading ? (
          <p className="py-3 text-xs text-[#6B4E3B]">{t.loading}</p>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DFCFAF] bg-[#FFFCF5] px-4 py-5 text-center">
            <p className="text-sm font-semibold text-[#5E4431]">{t.emptyTitle}</p>
            <p className="mt-0.5 text-xs text-[#8A6D57]">{t.emptySub}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredItems.slice(0, 6).map((item) => {
              const telHref = item.phone ? formatTelHref(item.phone) : null;
              const directWaHref = buildWhatsAppMessageHref(item.phone, item.whatsAppText ?? '');
              const waHref = directWaHref ?? buildWhatsAppShareHref(undefined, item.whatsAppText ?? '');
              const isPending = item.kind === 'path_pending';

              return (
                <div
                  key={item.id}
                  data-testid={`reminder-item-${item.kind}`}
                  className={`flex flex-col gap-2.5 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
                    isPending
                      ? 'border-amber-300 bg-amber-50/60'
                      : item.isToday
                        ? 'border-[#D7AD52] bg-[#FFF8E6]'
                        : 'border-[#E5D8BF] bg-[#FFFCF5]'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isPending
                          ? 'bg-amber-200/70 text-amber-900'
                          : 'bg-[#FFF0D4] text-maroon'
                      }`}
                    >
                      {isPending ? (
                        <Clock className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <CalendarClock className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-[#2C1810]">{item.title}</p>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isPending
                              ? 'bg-amber-600 text-white'
                              : item.isToday
                                ? 'bg-maroon text-[#FFF9EC]'
                                : 'bg-white border border-[#DFCFAF] text-[#7A5B47]'
                          }`}
                        >
                          {formatReminderCountdown(item.daysUntil, language, isPending)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#6B4E3B]">{item.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 sm:justify-end">
                    {telHref && (
                      <a
                        href={telHref}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.call}</span>
                      </a>
                    )}
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.remindLabel(Boolean(directWaHref))}</span>
                      </a>
                    )}
                    {item.actionTo && (
                      <Link
                        to={item.actionTo}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D7AD52] bg-white px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-amber-50"
                      >
                        <span>{isPending ? t.reviewBtn : t.openBtn}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDismiss(item.id)}
                      aria-label={t.dismissAria}
                      title={t.dismissAria}
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[#DFCFAF] bg-white text-[#6B4E3B] transition hover:bg-cream"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {noticesSlot && (
        <div className="border-t border-[#E5D8BF]">
          {noticesSlot}
        </div>
      )}
    </section>
  );
};
