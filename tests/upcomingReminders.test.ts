import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DashboardEventItem } from '../src/utils/dashboard';
import type { PanchangEntry } from '../src/utils/marathiCalendar';
import {
  buildMiniMonthGrid,
  buildMonthItemsMap,
  buildPanchangShareText,
  buildUpcomingListItems,
  dismissAllDueReminders,
  dismissReminderForDate,
  filterAndSortUpcomingItems,
  formatCountdownLabel,
  getDaysUntilDate,
  getDueReminders,
  sanitizeReminderPreferences,
  setReminderLeadDays,
  shiftCalendarMonth,
  toggleReminderPreference,
} from '../src/utils/upcomingReminders';

const sampleEvents: DashboardEventItem[] = [
  {
    id: 'ev-past',
    name: 'जुना कार्यक्रम',
    date: '2026-12-10',
    status: 'PLANNED',
    category: 'MANDAL_PROGRAM',
  },
  {
    id: 'ev-done',
    name: 'पूर्ण कार्यक्रम',
    date: '2026-12-30',
    status: 'COMPLETED',
    category: 'MANDAL_PROGRAM',
  },
  {
    id: 'ev-ongoing',
    name: 'अखंड नामस्मरण सप्ताह',
    date: '2026-12-26',
    endDate: '2026-12-30',
    eventTime: 'सकाळी ०६:००',
    location: 'मंदिर प्रांगण',
    status: 'ONGOING',
    category: 'SPECIAL_RELIGIOUS',
  },
  {
    id: 'ev-future',
    name: 'हनुमान जयंती महोत्सव',
    titleEn: 'Hanuman Jayanti Mahotsav',
    date: '2027-01-15',
    eventTime: 'सायंकाळी ०७:००',
    location: 'ऊर्जानगर',
    status: 'PLANNED',
    category: 'SUNDARKAND_PATH',
  },
];

const samplePanchang: PanchangEntry[] = [
  {
    id: 'p-past',
    date: '2026-12-20',
    title: 'जुन्या तिथीची नोंद',
    shortLabel: 'जुनी',
    category: 'ekadashi',
    marathiMonth: 'Margashirsha (मार्गशीर्ष)',
  },
  {
    id: 'p-tomorrow',
    date: '2026-12-29',
    title: 'पौष कृष्ण एकादशी',
    shortLabel: 'एकादशी',
    category: 'ekadashi',
    marathiMonth: 'Margashirsha (मार्गशीर्ष)',
    tithi: 'एकादशी',
  },
  {
    id: 'p-fest',
    date: '2027-01-15',
    title: 'मकर संक्रांत',
    shortLabel: 'संक्रांत',
    category: 'festival',
    marathiMonth: 'Pausha (पौष)',
    note: 'तिळगूळ घ्या गोड गोड बोला',
  },
  {
    id: 'p-far',
    date: '2028-10-10',
    title: 'दूरचा सण',
    shortLabel: 'दूरचा',
    category: 'festival',
    marathiMonth: 'Ashwin (आश्विन)',
  },
];

describe('upcomingReminders utilities', () => {
  it('merges active Mandal events and upcoming festivals within horizon', () => {
    const items = buildUpcomingListItems(sampleEvents, samplePanchang, '2026-12-28', 60);
    const ids = items.map((i) => i.id);

    assert.equal(ids.includes('event:ev-past'), false);
    assert.equal(ids.includes('event:ev-done'), false);
    assert.equal(ids.includes('panchang:p-past'), false);
    assert.equal(ids.includes('panchang:p-far'), false);

    assert.deepEqual(ids, [
      'event:ev-ongoing',
      'panchang:p-tomorrow',
      'event:ev-future',
      'panchang:p-fest',
    ]);
  });

  it('computes countdown diffs and localized labels accurately', () => {
    assert.equal(getDaysUntilDate('2026-12-28', '2026-12-28'), 0);
    assert.equal(getDaysUntilDate('2026-12-29', '2026-12-28'), 1);
    assert.equal(getDaysUntilDate('2027-01-01', '2026-12-28'), 4);
    assert.equal(getDaysUntilDate('invalid', '2026-12-28'), null);

    assert.equal(formatCountdownLabel(0, 'mr'), 'आज');
    assert.equal(formatCountdownLabel(1, 'mr'), 'उद्या');
    assert.equal(formatCountdownLabel(3, 'mr'), '३ दिवसांत');
    assert.equal(formatCountdownLabel(3, 'en'), 'In 3d');
    assert.equal(formatCountdownLabel(2, 'mr', true), 'सध्या सुरू');
  });

  it('expands multi-day events into month calendar map and excludes COMPLETED', () => {
    const map = buildMonthItemsMap(sampleEvents, samplePanchang, 2026, 11);
    assert.equal(map.get('2026-12-26')?.some((i) => i.id === 'event:ev-ongoing'), true);
    assert.equal(map.get('2026-12-28')?.some((i) => i.id === 'event:ev-ongoing'), true);
    assert.equal(map.get('2026-12-30')?.some((i) => i.id === 'event:ev-ongoing'), true);
    assert.equal(map.get('2026-12-30')?.some((i) => i.id === 'event:ev-done'), false);
    assert.equal(map.get('2026-12-29')?.some((i) => i.id === 'panchang:p-tomorrow'), true);
  });

  it('builds valid Sunday-first mini calendar grids and shifts months across year boundaries', () => {
    const cells = buildMiniMonthGrid(2026, 11, '2026-12-28');
    assert.equal(cells.length % 7, 0);
    assert.equal(cells[0].weekday, 0);
    const todayCell = cells.find((c) => c.dateKey === '2026-12-28');
    assert.ok(todayCell);
    assert.equal(todayCell.inMonth, true);
    assert.equal(todayCell.isToday, true);

    assert.deepEqual(shiftCalendarMonth(2026, 11, 1), { year: 2027, monthIndex: 0 });
    assert.deepEqual(shiftCalendarMonth(2027, 0, -1), { year: 2026, monthIndex: 11 });
  });

  it('filters by tab and search query and sorts correctly', () => {
    const items = buildUpcomingListItems(sampleEvents, samplePanchang, '2026-12-28', 60);

    const onlyEvents = filterAndSortUpcomingItems(items, 'events', '', 'soonest');
    assert.equal(onlyEvents.length, 2);
    assert.equal(onlyEvents.every((i) => i.kind === 'event'), true);

    const onlyFestivals = filterAndSortUpcomingItems(items, 'festivals', '', 'soonest');
    assert.equal(onlyFestivals.length, 2);
    assert.equal(onlyFestivals.every((i) => i.kind !== 'event'), true);

    const searched = filterAndSortUpcomingItems(items, 'all', 'संक्रांत', 'soonest');
    assert.equal(searched.length, 1);
    assert.equal(searched[0].id, 'panchang:p-fest');

    const newest = filterAndSortUpcomingItems(items, 'all', '', 'newest');
    assert.equal(newest[0].date, '2027-01-15');
    assert.equal(newest[newest.length - 1].date, '2026-12-26');
  });

  it('evaluates due reminders by lead time, handles dismissal, and sanitizes corrupt data', () => {
    const items = buildUpcomingListItems(sampleEvents, samplePanchang, '2026-12-28', 60);

    let prefs = toggleReminderPreference({}, 'panchang:p-tomorrow', 1);
    prefs = setReminderLeadDays(prefs, 'event:ev-future', 3); // 18 days away -> not due yet
    prefs = toggleReminderPreference(prefs, 'event:ev-ongoing', 0); // ongoing -> effective daysUntil = 0

    const due = getDueReminders(items, prefs, '2026-12-28');
    assert.deepEqual(
      due.map((d) => d.item.id),
      ['event:ev-ongoing', 'panchang:p-tomorrow']
    );

    const afterDismissOne = dismissReminderForDate(prefs, 'event:ev-ongoing', '2026-12-28');
    assert.deepEqual(
      getDueReminders(items, afterDismissOne, '2026-12-28').map((d) => d.item.id),
      ['panchang:p-tomorrow']
    );

    // Next day, dismissal no longer suppresses
    const afterDismissAll = dismissAllDueReminders(
      prefs,
      ['event:ev-ongoing', 'panchang:p-tomorrow'],
      '2026-12-28'
    );
    assert.equal(getDueReminders(items, afterDismissAll, '2026-12-28').length, 0);

    const toggledOff = toggleReminderPreference(prefs, 'panchang:p-tomorrow');
    assert.equal(toggledOff['panchang:p-tomorrow'].enabled, false);

    const sanitized = sanitizeReminderPreferences({
      valid: { enabled: true, leadDays: 3, dismissedDateKey: '2026-12-28' },
      badLead: { enabled: true, leadDays: 99, dismissedDateKey: 'not-a-date' },
      junk: 'nope',
    });
    assert.equal(sanitized.valid.leadDays, 3);
    assert.equal(sanitized.valid.dismissedDateKey, '2026-12-28');
    assert.equal(sanitized.badLead.leadDays, 1);
    assert.equal(sanitized.badLead.dismissedDateKey, undefined);
    assert.equal('junk' in sanitized, false);
  });

  it('builds readable Marathi share text for Panchang entries', () => {
    const text = buildPanchangShareText(samplePanchang[2]);
    assert.ok(text.includes('मकर संक्रांत'));
    assert.ok(text.includes('तिळगूळ'));
    assert.ok(text.includes('Pausha'));
  });
});
