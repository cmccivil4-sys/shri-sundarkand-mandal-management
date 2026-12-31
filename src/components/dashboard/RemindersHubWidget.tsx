import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Cake,
  CalendarClock,
  Check,
  Clock,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { Member } from '../../types/Transaction';
import type { AppLanguage } from '../../utils/i18n';
import type { PathBookingRequest } from '../../utils/pathBooking';
import { getRolePermissions, type AppRole } from '../../utils/rolePermissions';
import { pathBookingService } from '../../services/pathBookingService';
import { listCloudMembers } from '../../services/cloudDirectoryService';
import { formatTelHref } from '../../utils/mandalContact';
import { MANDAL_EVENTS_CHANGED_EVENT } from '../../utils/eventCalendarSync';
import { LIVE_REFRESH_EVENT } from '../../utils/pullToRefresh';
import { toDevanagariDigits } from '../../utils/marathiCalendar';
import {
  addSavedBirthday,
  buildBirthdayReminderItems,
  buildPathReminderItems,
  buildWhatsAppMessageHref,
  dismissReminderToday,
  filterAndSortReminders,
  formatReminderCountdown,
  isValidMonthDay,
  loadDismissedReminderIds,
  loadSavedBirthdays,
  removeSavedBirthday,
  restoreDismissedReminders,
  type ActionableReminder,
  type ReminderFilterTab,
  type SavedBirthdayReminder,
} from '../../utils/pathBirthdayReminders';

interface RemindersHubWidgetProps {
  role: AppRole | null | undefined;
  language: AppLanguage;
  todayKey: string;
  noticesSlot?: React.ReactNode;
}

const MONTH_OPTIONS: Record<AppLanguage, string[]> = {
  mr: ['जाने', 'फेब्रु', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें'],
  hi: ['जन', 'फर', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सितं', 'अक्टू', 'नवं', 'दिसं'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

export const RemindersHubWidget: React.FC<RemindersHubWidgetProps> = ({
  role,
  language,
  todayKey,
  noticesSlot,
}) => {
  const canManage = getRolePermissions(role).canManageDashboard;
  const [bookings, setBookings] = useState<PathBookingRequest[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [savedBirthdays, setSavedBirthdays] = useState<SavedBirthdayReminder[]>(() =>
    loadSavedBirthdays(),
  );
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() =>
    loadDismissedReminderIds(todayKey),
  );
  const [activeTab, setActiveTab] = useState<ReminderFilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [fromOfflineCache, setFromOfflineCache] = useState(false);

  // Quick-add birthday inline form state
  const [showAddBirthday, setShowAddBirthday] = useState(false);
  const [bdayName, setBdayName] = useState('');
  const [bdayMonth, setBdayMonth] = useState(() => Number(todayKey.slice(5, 7)) || 1);
  const [bdayDay, setBdayDay] = useState(() => Number(todayKey.slice(8, 10)) || 1);
  const [bdayPhone, setBdayPhone] = useState('');
  const [bdayError, setBdayError] = useState('');

  const isEn = language === 'en';
  const isHi = language === 'hi';
  const fmtNum = (n: number) => (isEn ? String(n) : toDevanagariDigits(n));

  useEffect(() => {
    setDismissedIds(loadDismissedReminderIds(todayKey));
  }, [todayKey]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bookingRes, memberRes] = await Promise.allSettled([
        pathBookingService.listBookings(),
        listCloudMembers(),
      ]);

      if (bookingRes.status === 'fulfilled') {
        setBookings(bookingRes.value.items);
        setFromOfflineCache(!bookingRes.value.backendConnected);
      }
      if (memberRes.status === 'fulfilled') {
        setMembers(memberRes.value);
      }
      setSavedBirthdays(loadSavedBirthdays());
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

  const allReminders = useMemo<ActionableReminder[]>(() => {
    const pathItems = buildPathReminderItems(bookings, todayKey, {
      includePending: canManage,
      windowDays: 7,
      language,
    });
    const birthdayItems = buildBirthdayReminderItems(members, savedBirthdays, todayKey, {
      windowDays: 14,
      language,
    });
    return [...pathItems, ...birthdayItems];
  }, [bookings, members, savedBirthdays, todayKey, canManage, language]);

  const visibleCounts = useMemo(() => {
    let pending = 0;
    let path = 0;
    let birthday = 0;
    let dismissedCount = 0;
    for (const item of allReminders) {
      if (dismissedIds.has(item.id)) {
        dismissedCount += 1;
        continue;
      }
      if (item.kind === 'path_pending') pending += 1;
      else if (item.kind === 'path_upcoming') path += 1;
      else birthday += 1;
    }
    return {
      all: pending + path + birthday,
      pending,
      path,
      birthday,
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
      ? 'Upcoming Path (7d), pending approvals & birthdays (14d).'
      : isHi
        ? 'आगामी पाठ (7 दिन), लंबित स्वीकृति व जन्मदिन (14 दिन)।'
        : 'येणारे पाठ (७ दिवस), प्रलंबित मंजुरी व वाढदिवस (१४ दिवस).',
    offlineTag: isEn ? 'Offline' : isHi ? 'ऑफ़लाइन' : 'ऑफलाइन',
    tabAll: isEn ? 'All' : isHi ? 'सभी' : 'सर्व',
    tabPending: isEn ? 'Pending' : isHi ? 'लंबित' : 'मंजुरी',
    tabPath: isEn ? 'Path' : isHi ? 'पाठ' : 'पाठ',
    tabBirthday: isEn ? 'Birthdays' : isHi ? 'जन्मदिन' : 'वाढदिवस',
    restore: isEn ? 'Show hidden' : isHi ? 'छिपे दिखाएँ' : 'लपवलेले दाखवा',
    addBday: isEn ? 'Add Birthday' : isHi ? 'जन्मदिन जोड़ें' : 'वाढदिवस जोडा',
    call: isEn ? 'Call' : isHi ? 'कॉल' : 'कॉल',
    wishOrRemind: (kind: ActionableReminder['kind']) =>
      kind === 'birthday'
        ? isEn
          ? 'Wish'
          : isHi
            ? 'शुभकामना'
            : 'शुभेच्छा'
        : isEn
          ? 'Remind'
          : isHi
            ? 'स्मरण'
            : 'स्मरण',
    reviewBtn: isEn ? 'Review' : isHi ? 'समीक्षा' : 'मंजूर / पहा',
    openBtn: isEn ? 'Open' : isHi ? 'खोलें' : 'पहा',
    dismissAria: isEn ? 'Dismiss for today' : isHi ? 'आज के लिए हटाएँ' : 'आजसाठी लपवा',
    deleteBdayAria: isEn ? 'Delete saved birthday' : isHi ? 'सहेजा जन्मदिन हटाएँ' : 'वाढदिवस नोंद काढा',
    loading: isEn ? 'Checking reminders…' : isHi ? 'रिमाइंडर लोड हो रहे हैं…' : 'स्मरणपत्रे तपासत आहे…',
    emptyTitle: isEn
      ? 'No reminders right now'
      : isHi
        ? 'अभी कोई रिमाइंडर नहीं है'
        : 'सध्या कोणतेही स्मरणपत्र नाही',
    emptySub: isEn
      ? 'Upcoming Path bookings and birthdays will appear here automatically.'
      : isHi
        ? 'आगामी पाठ बुकिंग और जन्मदिन यहाँ अपने आप दिखेंगे।'
        : 'येणारी पाठ बुकिंग आणि वाढदिवस येथे आपोआप दिसतील.',
    namePlaceholder: isEn ? 'Member / family name' : isHi ? 'सदस्य का नाम' : 'सभासदाचे नाव',
    phonePlaceholder: isEn ? 'Mobile (optional)' : isHi ? 'मोबाइल (वैकल्पिक)' : 'मोबाईल (ऐच्छिक)',
    saveBtn: isEn ? 'Save' : isHi ? 'सहेजें' : 'जतन करा',
    cancelBtn: isEn ? 'Cancel' : isHi ? 'रद्द करें' : 'रद्द करा',
    invalidBday: isEn
      ? 'Enter a valid name and date.'
      : isHi
        ? 'कृपया सही नाम और तारीख लिखें।'
        : 'कृपया वैध नाव आणि तारीख निवडा.',
  };

  const handleDismiss = (id: string) => {
    setDismissedIds(dismissReminderToday(id, todayKey));
  };

  const handleRestore = () => {
    setDismissedIds(restoreDismissedReminders(todayKey));
  };

  const handleAddBirthday = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = bdayName.trim();
    if (!cleanName || !isValidMonthDay(bdayMonth, bdayDay)) {
      setBdayError(t.invalidBday);
      return;
    }
    const nextList = addSavedBirthday({
      name: cleanName,
      month: bdayMonth,
      day: bdayDay,
      phone: bdayPhone.trim() || undefined,
    });
    setSavedBirthdays(nextList);
    setBdayName('');
    setBdayPhone('');
    setBdayError('');
    setShowAddBirthday(false);
    setActiveTab('birthday');
  };

  const handleRemoveSavedBirthday = (id: string) => {
    setSavedBirthdays(removeSavedBirthday(id));
  };

  const tabs: Array<{ key: ReminderFilterTab; label: string; count: number }> = [
    { key: 'all', label: t.tabAll, count: visibleCounts.all },
    ...(canManage ? [{ key: 'pending' as const, label: t.tabPending, count: visibleCounts.pending }] : []),
    { key: 'path', label: t.tabPath, count: visibleCounts.path },
    { key: 'birthday', label: t.tabBirthday, count: visibleCounts.birthday },
  ];

  // Keep non-managers off the pending tab
  useEffect(() => {
    if (!canManage && activeTab === 'pending') {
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {visibleCounts.dismissedCount > 0 && (
            <button
              type="button"
              onClick={handleRestore}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-gold-light bg-cream px-2.5 py-1 text-xs font-semibold text-[#5E4431] transition hover:bg-cream-deep"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t.restore} ({fmtNum(visibleCounts.dismissedCount)})
              </span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              data-testid="reminders-add-birthday-btn"
              onClick={() => {
                setShowAddBirthday((prev) => !prev);
                setBdayError('');
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-2.5 py-1 text-xs font-semibold text-maroon transition hover:bg-amber-100"
            >
              {showAddBirthday ? (
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{showAddBirthday ? t.cancelBtn : t.addBday}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline quick-add birthday form (works offline & immediately) */}
      {canManage && showAddBirthday && (
        <form
          onSubmit={handleAddBirthday}
          data-testid="reminders-birthday-form"
          className="rounded-xl border border-[#D7AD52] bg-[#FFFCF5] p-3 space-y-2.5"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={bdayName}
              onChange={(e) => {
                setBdayName(e.target.value);
                if (bdayError) setBdayError('');
              }}
              placeholder={t.namePlaceholder}
              className="sm:col-span-5 rounded-lg border border-[#C9B99B] bg-white px-3 py-2 text-sm text-[#2C1810] focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
            />
            <div className="sm:col-span-4 grid grid-cols-2 gap-2">
              <select
                aria-label="महिना"
                value={bdayMonth}
                onChange={(e) => setBdayMonth(Number(e.target.value))}
                className="rounded-lg border border-[#C9B99B] bg-white px-2 py-2 text-sm text-[#2C1810] focus:border-maroon focus:outline-none"
              >
                {MONTH_OPTIONS[language].map((label, idx) => (
                  <option key={label} value={idx + 1}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="तारीख"
                value={bdayDay}
                onChange={(e) => setBdayDay(Number(e.target.value))}
                className="rounded-lg border border-[#C9B99B] bg-white px-2 py-2 text-sm text-[#2C1810] focus:border-maroon focus:outline-none"
              >
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {fmtNum(d)}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="tel"
              inputMode="tel"
              value={bdayPhone}
              onChange={(e) => setBdayPhone(e.target.value)}
              placeholder={t.phonePlaceholder}
              className="sm:col-span-3 rounded-lg border border-[#C9B99B] bg-white px-3 py-2 text-sm text-[#2C1810] focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
            />
          </div>
          {bdayError && <p className="text-xs font-medium text-red-700">{bdayError}</p>}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              data-testid="reminders-birthday-save-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-maroon px-3.5 py-1.5 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.saveBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddBirthday(false);
                setBdayError('');
              }}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[#C9B99B] bg-white px-3 py-1.5 text-xs font-semibold text-[#5E4431] hover:bg-cream"
            >
              {t.cancelBtn}
            </button>
          </div>
        </form>
      )}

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
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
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
            const waHref = buildWhatsAppMessageHref(item.phone, item.whatsAppText ?? '');
            const isPending = item.kind === 'path_pending';
            const isBirthday = item.kind === 'birthday';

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
                        : isBirthday
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-[#FFF0D4] text-maroon'
                    }`}
                  >
                    {isPending ? (
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    ) : isBirthday ? (
                      <Cake className="h-4 w-4" aria-hidden="true" />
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
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-maroon px-2.5 py-1 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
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
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-emerald-800"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.wishOrRemind(item.kind)}</span>
                    </a>
                  )}
                  {item.actionTo && (
                    <Link
                      to={item.actionTo}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D7AD52] bg-white px-2.5 py-1 text-xs font-semibold text-maroon transition hover:bg-amber-50"
                    >
                      <span>{isPending ? t.reviewBtn : t.openBtn}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                  {canManage && item.savedBirthdayId && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSavedBirthday(item.savedBirthdayId!)}
                      aria-label={t.deleteBdayAria}
                      title={t.deleteBdayAria}
                      className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 transition hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDismiss(item.id)}
                    aria-label={t.dismissAria}
                    title={t.dismissAria}
                    className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[#DFCFAF] bg-white text-[#6B4E3B] transition hover:bg-cream"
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
