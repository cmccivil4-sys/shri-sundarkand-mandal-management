import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  Clock,
  MapPin,
  Share2,
  X,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import type { DashboardEventItem } from '../../utils/dashboard';
import type { AppLanguage } from '../../utils/i18n';
import {
  buildEventShareText,
  formatEventDateRangeMarathi,
} from '../../utils/eventCalendarSync';
import { formatShortNoticeDate } from '../../utils/notifications';
import {
  REMINDER_LEAD_OPTIONS,
  buildNotificationDedupeKeyForReminder,
  dismissAllDueReminders,
  dismissReminderForDate,
  formatCountdownLabel,
  getBrowserNotificationPermission,
  getDueReminders,
  getEffectiveDaysUntil,
  mapDashboardEventToWidgetItem,
  readNotifiedKeys,
  readReminderPreferences,
  setReminderLeadDays,
  toggleReminderPreference,
  writeNotifiedKeys,
  writeReminderPreferences,
  type BrowserNotificationPermissionState,
  type ReminderLeadDays,
  type ReminderPreferencesMap,
  type UpcomingWidgetItem,
} from '../../utils/upcomingReminders';

interface UpcomingEventsWidgetProps {
  events: DashboardEventItem[];
  language: AppLanguage;
  canManageDashboard: boolean;
  todayKey: string;
  brokenImageIds: Record<string, boolean>;
  onImageError?: (eventId: string) => void;
}

export const UpcomingEventsWidget: React.FC<UpcomingEventsWidgetProps> = ({
  events,
  language,
  canManageDashboard,
  todayKey,
  brokenImageIds,
  onImageError,
}) => {
  const [reminders, setReminders] = useState<ReminderPreferencesMap>(() =>
    readReminderPreferences()
  );
  const [notifPermission, setNotifPermission] =
    useState<BrowserNotificationPermissionState>(() => getBrowserNotificationPermission());
  const [selectedItem, setSelectedItem] = useState<UpcomingWidgetItem | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const noteTimerRef = useRef<number | null>(null);

  const showStatusNote = (msg: string) => {
    setStatusNote(msg);
    if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
    noteTimerRef.current = window.setTimeout(() => {
      setStatusNote('');
      noteTimerRef.current = null;
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
    };
  }, []);

  useEffect(() => {
    writeReminderPreferences(reminders);
  }, [reminders]);

  // Only show Mandal's own added/edited karyakram (sorted soonest first)
  const karyakramItems = useMemo(
    () =>
      [...events]
        .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'mr'))
        .map(mapDashboardEventToWidgetItem),
    [events]
  );

  const dueReminders = useMemo(
    () => getDueReminders(karyakramItems, reminders, todayKey),
    [karyakramItems, reminders, todayKey]
  );

  const enabledReminderCount = useMemo(
    () => karyakramItems.filter((item) => reminders[item.id]?.enabled).length,
    [karyakramItems, reminders]
  );

  // Dispatch gentle browser notification once per due item per day (only if already granted)
  useEffect(() => {
    if (notifPermission !== 'granted' || dueReminders.length === 0) return;
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    const notified = readNotifiedKeys();
    let changed = false;

    for (const due of dueReminders) {
      const dedupeKey = buildNotificationDedupeKeyForReminder(due.item.id, todayKey);
      if (notified.has(dedupeKey)) continue;
      try {
        const countdown = formatCountdownLabel(
          due.daysUntil,
          language,
          due.item.status === 'ONGOING'
        );
        const bodyParts = [
          countdown,
          formatShortNoticeDate(due.item.date),
          due.item.eventTime || '',
          due.item.location || '',
        ].filter(Boolean);
        new Notification(due.item.title, {
          body: bodyParts.join(' · '),
          tag: dedupeKey,
        });
        notified.add(dedupeKey);
        changed = true;
      } catch {
        // Native notifications may be blocked inside iframes; in-app banner remains visible
      }
    }

    if (changed) writeNotifiedKeys(notified);
  }, [dueReminders, notifPermission, todayKey, language]);

  const t = {
    title:
      language === 'en'
        ? 'Upcoming Events'
        : language === 'hi'
          ? 'आगामी कार्यक्रम'
          : 'आगामी कार्यक्रम',
    manage:
      language === 'en' ? 'Manage' : language === 'hi' ? 'प्रबंधित करें' : 'व्यवस्थापित करा',
    viewAll:
      language === 'en' ? 'Calendar' : language === 'hi' ? 'कैलेंडर' : 'कॅलेंडर',
    share: language === 'en' ? 'Share' : language === 'hi' ? 'शेयर' : 'शेअर',
    shareFull: language === 'en' ? 'Share' : language === 'hi' ? 'शेयर करें' : 'शेअर करा',
    reminderOn:
      language === 'en' ? 'Reminder on' : language === 'hi' ? 'रिमाइंडर चालू' : 'स्मरणपत्र सुरू',
    reminderSet:
      language === 'en' ? 'Remind me' : language === 'hi' ? 'रिमाइंडर लगाएँ' : 'स्मरणपत्र',
    dueTitle:
      language === 'en'
        ? 'Reminders'
        : language === 'hi'
          ? 'रिमाइंडर'
          : 'आजची स्मरणपत्रे',
    dismiss: language === 'en' ? 'Dismiss' : language === 'hi' ? 'हटाएँ' : 'बंद करा',
    dismissAll:
      language === 'en' ? 'Dismiss all' : language === 'hi' ? 'सभी हटाएँ' : 'सर्व बंद',
    enableAlerts:
      language === 'en'
        ? 'Enable alerts'
        : language === 'hi'
          ? 'अलर्ट चालू करें'
          : 'अलर्ट सुरू करा',
    emptyList:
      language === 'en'
        ? 'No upcoming events added yet.'
        : language === 'hi'
          ? 'अभी कोई आगामी कार्यक्रम जोड़ा नहीं गया है।'
          : 'सध्या कोणतेही आगामी कार्यक्रम नोंदवलेले नाहीत.',
  };

  const handleToggleReminder = (item: UpcomingWidgetItem) => {
    const currentlyEnabled = Boolean(reminders[item.id]?.enabled);
    setReminders((prev) => toggleReminderPreference(prev, item.id, 1));
    showStatusNote(
      currentlyEnabled
        ? language === 'en'
          ? 'Reminder removed.'
          : 'स्मरणपत्र बंद केले.'
        : language === 'en'
          ? 'Reminder saved (1 day before).'
          : 'स्मरणपत्र सुरू केले (१ दिवस आधी).'
    );
  };

  const handleChangeLeadDays = (itemId: string, leadDays: ReminderLeadDays) => {
    setReminders((prev) => setReminderLeadDays(prev, itemId, leadDays));
  };

  const handleDismissReminder = (itemId: string) => {
    setReminders((prev) => dismissReminderForDate(prev, itemId, todayKey));
  };

  const handleDismissAllDue = () => {
    setReminders((prev) =>
      dismissAllDueReminders(
        prev,
        dueReminders.map((d) => d.item.id),
        todayKey
      )
    );
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        showStatusNote(
          language === 'en' ? 'Browser alerts enabled!' : 'ब्राउझर स्मरणपत्रे सुरू झाली!'
        );
      }
    } catch {
      // Ignore permission errors
    }
  };

  const handleShareItem = async (item: UpcomingWidgetItem) => {
    if (!item.rawEvent) return;
    const text = buildEventShareText({
      name: item.rawEvent.name,
      titleEn: item.rawEvent.titleEn ?? undefined,
      date: item.rawEvent.date,
      endDate: item.rawEvent.endDate ?? undefined,
      eventTime: item.rawEvent.eventTime ?? undefined,
      location: item.rawEvent.location ?? undefined,
      description: item.rawEvent.description ?? undefined,
      abstract: item.rawEvent.abstract ?? undefined,
    });
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        showStatusNote(
          language === 'en' ? 'Details copied!' : 'कार्यक्रमाचा तपशील कॉपी झाला!'
        );
      }
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-[#D7AD52] bg-white shadow-sm">
      {/* Header strip — matches NotificationsPanel compact height */}
      <div className="flex min-h-[58px] flex-wrap items-center justify-between gap-2 border-b border-[#E5D8BF] bg-[#F5F2EC] px-4 py-2.5 sm:flex-nowrap">
        <div className="flex min-w-0 items-center gap-2">
          <CalendarDays className="h-5 w-5 shrink-0 text-[#9B2C2C]" aria-hidden="true" />
          <h3 className="truncate whitespace-nowrap text-base font-bold text-[#1F1A17] sm:text-lg">
            {t.title}
          </h3>
          <span
            className="min-w-[24px] shrink-0 rounded-md bg-[#7A231D] px-2 py-0.5 text-center text-xs font-semibold tabular-nums text-[#FFF9EC]"
            aria-label={`एकूण ${karyakramItems.length} आगामी कार्यक्रम`}
          >
            {karyakramItems.length}
          </span>
          {enabledReminderCount > 0 && (
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                dueReminders.length > 0
                  ? 'border-[#C89B3C] bg-[#FFF1C2] text-[#6B1D1D]'
                  : 'border-[#D8C7A6] bg-white text-[#70430D]'
              }`}
              title={`${enabledReminderCount} ${t.reminderOn}`}
            >
              <BellRing className="h-3 w-3 shrink-0" aria-hidden="true" />
              {enabledReminderCount}
            </span>
          )}
        </div>

        <Link
          to={canManageDashboard ? '/programs' : '/programs?tab=panchang'}
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#D8C7A6] bg-white px-2.5 text-xs font-semibold text-[#70430D] transition hover:bg-[#FFFBF2]"
        >
          <span>{canManageDashboard ? t.manage : t.viewAll}</span>
          <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        </Link>
      </div>

      {/* Active Reminder Strip (shown only when a reminder is due) */}
      {dueReminders.length > 0 && (
        <div
          role="region"
          aria-label={t.dueTitle}
          className="border-b border-amber-300/90 bg-[#FFF4D8] px-4 py-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#6B1D1D]">
              <BellRing className="h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
              <span>
                {t.dueTitle} ({dueReminders.length})
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void handleRequestBrowserPermission()}
                  className="rounded-md border border-[#C89B3C] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#7A231D] hover:bg-amber-50"
                >
                  {t.enableAlerts}
                </button>
              )}
              {dueReminders.length > 1 && (
                <button
                  type="button"
                  onClick={handleDismissAllDue}
                  className="px-1 text-[11px] font-semibold text-[#70430D] hover:underline"
                >
                  {t.dismissAll}
                </button>
              )}
            </div>
          </div>

          <ul className="mt-1.5 space-y-1">
            {dueReminders.slice(0, 3).map(({ item, daysUntil }) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/90 px-2.5 py-1"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className="shrink-0 rounded bg-[#7A231D] px-1.5 py-0.5 text-[10px] font-bold text-[#FFF9EC]">
                    {formatCountdownLabel(daysUntil, language, item.status === 'ONGOING')}
                  </span>
                  <span className="truncate text-xs font-semibold text-[#2E2620]">
                    {language === 'en' && item.titleEn ? item.titleEn : item.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDismissReminder(item.id)}
                  aria-label={`${item.title} ${t.dismiss}`}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#6B4E3B] hover:bg-amber-100 hover:text-[#6B1D1D]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {statusNote && (
        <p
          role="status"
          className="border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-semibold text-emerald-900"
        >
          {statusNote}
        </p>
      )}

      {/* Simple Bulleted List of Mandal's Added/Edited Karyakram Only */}
      <div className="flex flex-1 flex-col">
        {karyakramItems.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center text-sm text-[#6B4E3B]">
            <CalendarDays className="mb-2 h-6 w-6 text-gold" aria-hidden="true" />
            <p>{t.emptyList}</p>
          </div>
        ) : (
          <ul className="max-h-[420px] flex-1 divide-y divide-[#EFE7D8] overflow-y-auto px-4 py-1">
            {karyakramItems.map((item) => {
              const pref = reminders[item.id];
              const hasReminder = Boolean(pref?.enabled);
              const daysUntil = getEffectiveDaysUntil(item, todayKey);
              const countdown = formatCountdownLabel(daysUntil, language, item.status === 'ONGOING');
              const shortSummary = (item.abstract || item.description || '').trim();
              const metaParts = [
                formatShortNoticeDate(item.date),
                countdown,
                item.eventTime,
                item.location,
              ].filter(Boolean);

              return (
                <li
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedItem(item);
                    }
                  }}
                  className="group cursor-pointer py-2.5 transition hover:bg-[#FFFBF2]"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#9B2C2C]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold leading-snug text-[#2E2620] group-hover:text-[#7A231D]">
                          {language === 'en' && item.titleEn ? item.titleEn : item.title}
                        </p>
                        <p className="mt-0.5 text-xs leading-snug text-[#6B4E3B]">
                          {metaParts.join(' · ')}
                        </p>
                        {shortSummary && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-[#4F4237]">
                            {shortSummary}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleReminder(item);
                        }}
                        aria-pressed={hasReminder}
                        aria-label={hasReminder ? `${item.title} ${t.reminderOn}` : `${item.title} ${t.reminderSet}`}
                        title={hasReminder ? t.reminderOn : t.reminderSet}
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition ${
                          hasReminder
                            ? 'border-[#B8860B] bg-[#FFF1C2] text-[#7A231D] hover:bg-[#FFE699]'
                            : 'border-[#E5D3A8] bg-[#FFFBF2] text-[#70430D] hover:bg-amber-100'
                        }`}
                      >
                        {hasReminder ? (
                          <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleShareItem(item);
                        }}
                        aria-label={`${item.title} ${t.share}`}
                        title={t.share}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#E5D3A8] bg-[#FFFBF2] text-[#70430D] transition hover:bg-amber-100"
                      >
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Event Details Modal */}
      {selectedItem && (
        <Modal
          isOpen={Boolean(selectedItem)}
          onClose={() => setSelectedItem(null)}
          title={selectedItem.title}
        >
          <div className="space-y-3 text-sm text-stone-700">
            {selectedItem.imageUrl &&
              selectedItem.rawEvent &&
              !brokenImageIds[selectedItem.rawEvent.id] && (
                <img
                  src={selectedItem.imageUrl}
                  alt={selectedItem.title}
                  onError={() => onImageError?.(selectedItem.rawEvent!.id)}
                  className="max-h-60 w-full rounded-lg border border-amber-200 object-cover"
                />
              )}
            {selectedItem.titleEn && (
              <p className="text-xs font-semibold text-[#8B6239]">{selectedItem.titleEn}</p>
            )}
            <p className="font-bold text-[#7A231D]">
              {formatEventDateRangeMarathi(selectedItem.date, selectedItem.endDate)}
            </p>
            {(selectedItem.eventTime || selectedItem.location) && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B4E3B]">
                {selectedItem.eventTime && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-4 w-4 text-[#C85A17]" aria-hidden="true" />
                    {selectedItem.eventTime}
                  </span>
                )}
                {selectedItem.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4 text-[#C85A17]" aria-hidden="true" />
                    {selectedItem.location}
                  </span>
                )}
              </div>
            )}
            {selectedItem.abstract && (
              <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs leading-relaxed text-[#512D16]">
                {selectedItem.abstract}
              </p>
            )}
            {selectedItem.description && (
              <p className="leading-relaxed">{selectedItem.description}</p>
            )}

            {/* Reminder Controls inside Modal */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5D8BF] bg-[#FAF6EC] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#2E2620]">
                {reminders[selectedItem.id]?.enabled ? (
                  <BellRing className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                ) : (
                  <BellOff className="h-4 w-4 text-[#7B6B58]" aria-hidden="true" />
                )}
                <span>
                  {reminders[selectedItem.id]?.enabled ? t.reminderOn : t.reminderSet}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {reminders[selectedItem.id]?.enabled && (
                  <select
                    value={reminders[selectedItem.id].leadDays}
                    onChange={(e) =>
                      handleChangeLeadDays(
                        selectedItem.id,
                        Number(e.target.value) as ReminderLeadDays
                      )
                    }
                    aria-label="Reminder lead time"
                    className="h-8 rounded-lg border border-[#D7AD52] bg-white px-2 text-xs font-medium text-[#2C1810]"
                  >
                    {REMINDER_LEAD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labels[language]}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleReminder(selectedItem)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition ${
                    reminders[selectedItem.id]?.enabled
                      ? 'border border-[#D8C7A6] bg-white text-[#7A231D] hover:bg-amber-50'
                      : 'bg-[#7A231D] text-[#FFF9EC] hover:bg-[#5c1618]'
                  }`}
                >
                  {reminders[selectedItem.id]?.enabled
                    ? language === 'en'
                      ? 'Turn off'
                      : 'बंद करा'
                    : language === 'en'
                      ? 'Set reminder'
                      : 'सुरू करा'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleShareItem(selectedItem)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-100"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> {t.shareFull}
              </button>
              <Link
                to="/programs"
                onClick={() => setSelectedItem(null)}
                className="rounded-lg bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] hover:bg-[#5c1618]"
              >
                {t.viewAll}
              </Link>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
