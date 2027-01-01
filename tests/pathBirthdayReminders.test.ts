import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { PathBookingRequest } from '../src/utils/pathBooking.ts';
import {
  BIRTHDAY_REMINDERS_STORAGE_KEY,
  DISMISSED_REMINDERS_STORAGE_KEY,
  addSavedBirthday,
  buildBirthdayReminderItems,
  buildPathReminderItems,
  buildWhatsAppMessageHref,
  dismissReminderToday,
  filterAndSortReminders,
  formatReminderCountdown,
  getNextBirthdayDateKey,
  isValidMonthDay,
  loadDismissedReminderIds,
  loadSavedBirthdays,
  removeSavedBirthday,
  restoreDismissedReminders,
} from '../src/utils/pathBirthdayReminders.ts';

function withMockLocalStorage(fn: (store: Map<string, string>) => void) {
  const store = new Map<string, string>();
  const previousWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  };
  try {
    fn(store);
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = previousWindow;
    }
  }
}

function makeBooking(overrides: Partial<PathBookingRequest> = {}): PathBookingRequest {
  return {
    id: 'bk-1',
    bookingType: 'SATURDAY_MANDIR',
    venueType: 'MANDIR',
    familyName: 'कुलकर्णी परिवार',
    mobile: '9876543210',
    preferredDate: '2026-12-31',
    startTime: '18:00',
    endTime: '20:00',
    address: 'मंदिर',
    participantsCount: 15,
    status: 'APPROVED',
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

describe('pathBirthdayReminders utilities', () => {
  it('validates calendar month/day pairs and handles leap-year birthdays', () => {
    assert.equal(isValidMonthDay(1, 31), true);
    assert.equal(isValidMonthDay(2, 29), true);
    assert.equal(isValidMonthDay(2, 30), false);
    assert.equal(isValidMonthDay(4, 31), false);
    assert.equal(isValidMonthDay(13, 1), false);

    assert.deepEqual(getNextBirthdayDateKey(2, 29, '2027-02-27'), {
      dateKey: '2027-02-28',
      daysUntil: 1,
    });
    assert.deepEqual(getNextBirthdayDateKey(1, 2, '2026-12-30'), {
      dateKey: '2027-01-02',
      daysUntil: 3,
    });
  });

  it('builds safe WhatsApp URLs with encoded devotional messages', () => {
    const url = buildWhatsAppMessageHref('98765 43210', 'जय श्रीराम');
    assert.ok(url?.startsWith('https://wa.me/919876543210?text='));
    assert.ok(url?.includes(encodeURIComponent('जय श्रीराम')));
    assert.equal(buildWhatsAppMessageHref('123', 'Hi'), null);
    assert.equal(buildWhatsAppMessageHref(undefined, 'Hi'), null);
  });

  it('builds Path reminders within window and restricts pending approvals to managers', () => {
    const bookings: PathBookingRequest[] = [
      makeBooking({ id: 'today', preferredDate: '2026-12-30', status: 'APPROVED' }),
      makeBooking({ id: 'soon', preferredDate: '2027-01-04', status: 'APPROVED' }),
      makeBooking({ id: 'far', preferredDate: '2027-01-20', status: 'APPROVED' }),
      makeBooking({ id: 'pend', preferredDate: '2027-01-12', status: 'PENDING', familyName: 'जोशी परिवार' }),
      makeBooking({ id: 'canc', preferredDate: '2026-12-30', status: 'CANCELLED' }),
    ];

    const managerItems = buildPathReminderItems(bookings, '2026-12-30', {
      includePending: true,
      windowDays: 7,
      language: 'mr',
    });
    assert.deepEqual(
      managerItems.map((i) => i.id).sort(),
      ['path_pending:pend', 'path_upcoming:soon', 'path_upcoming:today'],
    );
    assert.equal(managerItems.find((i) => i.id === 'path_upcoming:today')?.isToday, true);
    assert.equal(managerItems.find((i) => i.id === 'path_pending:pend')?.actionTo, '/programs#path-booking');

    const memberItems = buildPathReminderItems(bookings, '2026-12-30', {
      includePending: false,
      windowDays: 7,
      language: 'en',
    });
    assert.deepEqual(
      memberItems.map((i) => i.id).sort(),
      ['path_upcoming:soon', 'path_upcoming:today'],
    );
  });

  it('merges member birthdays with saved local birthdays and deduplicates matches', () => {
    const members = [
      { id: 'm1', name: 'श्री देशमुख', role: 'अध्यक्ष', phone: '9876543210', active: true, birthDate: '1980-12-31' },
      { id: 'm2', name: 'श्री पाटील', active: false, birthDate: '1990-12-30' },
      { id: 'm3', name: 'श्री मोरे', active: true, birthDate: '1990-06-15' },
    ];
    const saved = [
      { id: 's1', name: 'श्री देशमुख', month: 12, day: 31, phone: '9999999999', updatedAt: '' }, // dup
      { id: 's2', name: 'सौ. जोशी', month: 1, day: 5, phone: '9123456789', updatedAt: '' },
    ];

    const items = buildBirthdayReminderItems(members, saved, '2026-12-30', {
      windowDays: 14,
      language: 'mr',
    });
    assert.equal(items.length, 2);
    assert.equal(items[0].title, 'श्री देशमुख');
    assert.equal(items[0].daysUntil, 1);
    assert.equal(items[1].title, 'सौ. जोशी');
    assert.equal(items[1].daysUntil, 6);
    assert.equal(items[1].savedBirthdayId, 's2');
  });

  it('filters by tab, honors dismissed items, and prioritizes pending approvals first', () => {
    const items = [
      {
        id: 'path_upcoming:1',
        kind: 'path_upcoming' as const,
        title: 'A',
        subtitle: '',
        dateKey: '2026-12-30',
        daysUntil: 0,
        isToday: true,
      },
      {
        id: 'birthday:1',
        kind: 'birthday' as const,
        title: 'B',
        subtitle: '',
        dateKey: '2026-12-30',
        daysUntil: 0,
        isToday: true,
      },
      {
        id: 'path_pending:1',
        kind: 'path_pending' as const,
        title: 'C',
        subtitle: '',
        dateKey: '2027-01-10',
        daysUntil: 11,
        isToday: false,
      },
    ];

    assert.deepEqual(
      filterAndSortReminders(items, 'all', new Set()).map((i) => i.id),
      ['path_pending:1', 'path_upcoming:1', 'birthday:1'],
    );
    assert.deepEqual(
      filterAndSortReminders(items, 'birthday', new Set()).map((i) => i.id),
      ['birthday:1'],
    );
    assert.deepEqual(
      filterAndSortReminders(items, 'all', new Set(['path_pending:1'])).map((i) => i.id),
      ['path_upcoming:1', 'birthday:1'],
    );
    assert.equal(formatReminderCountdown(0, 'mr'), 'आज');
    assert.equal(formatReminderCountdown(1, 'en'), 'Tomorrow');
    assert.equal(formatReminderCountdown(5, 'mr', true), 'प्रलंबित');
  });

  it('persists saved birthdays and daily dismissals cleanly with next-day auto-reset', () => {
    withMockLocalStorage((store) => {
      const afterAdd = addSavedBirthday({ name: 'श्री कुलकर्णी', month: 1, day: 10, phone: '9876543210' });
      assert.equal(afterAdd.length, 1);
      assert.ok(store.has(BIRTHDAY_REMINDERS_STORAGE_KEY));
      assert.equal(loadSavedBirthdays().length, 1);

      const afterRemove = removeSavedBirthday(afterAdd[0].id);
      assert.equal(afterRemove.length, 0);

      dismissReminderToday('path_upcoming:1', '2026-12-30');
      assert.ok(store.has(DISMISSED_REMINDERS_STORAGE_KEY));
      assert.equal(loadDismissedReminderIds('2026-12-30').has('path_upcoming:1'), true);
      // Next day resets automatically
      assert.equal(loadDismissedReminderIds('2026-12-31').size, 0);

      restoreDismissedReminders('2026-12-30');
      assert.equal(loadDismissedReminderIds('2026-12-30').size, 0);
    });
  });

  it('wires RemindersHubWidget, fail-closed offline handling, and live refresh in Dashboard.tsx', () => {
    const dashboardSrc = fs.readFileSync(path.resolve('src/pages/Dashboard.tsx'), 'utf8');
    const widgetSrc = fs.readFileSync(
      path.resolve('src/components/dashboard/RemindersHubWidget.tsx'),
      'utf8',
    );
    const serviceSrc = fs.readFileSync(path.resolve('src/services/pathBookingService.ts'), 'utf8');

    assert.match(dashboardSrc, /<RemindersHubWidget/);
    assert.doesNotMatch(dashboardSrc, /DASHBOARD_OVERVIEW_CACHE_KEY|dashboard_overview_cache|localStorage/);
    assert.match(dashboardSrc, /if \(isBrowserOffline\(\)\)/);
    assert.match(dashboardSrc, /setOverview\(null\)/);
    assert.match(dashboardSrc, /LIVE_REFRESH_EVENT/);
    assert.match(widgetSrc, /id="dashboard-reminders-hub"/);
    assert.match(widgetSrc, /data-testid=\{`reminders-tab-\$\{tab\.key\}`\}/);
    assert.match(widgetSrc, /key:\s*'pending'/);
    assert.match(widgetSrc, /key:\s*'path'/);
    assert.match(widgetSrc, /buildPathReminderItems/);
    assert.match(widgetSrc, /buildWhatsAppShareHref/);
    assert.doesNotMatch(widgetSrc, /key:\s*'birthday'/);
    assert.doesNotMatch(widgetSrc, /reminders-add-birthday-btn/);
    assert.doesNotMatch(widgetSrc, /buildBirthdayReminderItems/);
    assert.match(widgetSrc, /LIVE_REFRESH_EVENT/);
    assert.match(serviceSrc, /participantsCount:\s*row\.participantsCount\s*\?\?\s*1/);
  });
});
