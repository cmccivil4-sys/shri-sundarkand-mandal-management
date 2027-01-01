import assert from 'node:assert/strict';
import test from 'node:test';
import {
  UNIFIED_CALENDAR_CATEGORIES,
  buildEventShareText,
  buildNotificationDedupeKey,
  buildProgramsByDateMap,
  expandProgramOccurrencesInRange,
  getNextUpcomingFestival,
  matchesEventSearch,
  selectUpcomingActiveEvents,
} from '../src/utils/eventCalendarSync.ts';
import { toDevanagariDigits } from '../src/utils/marathiCalendar.ts';
import type { Program } from '../src/types/Transaction.ts';

test('Unified calendar exposes all 9 distinct categories with Marathi labels', () => {
  assert.equal(UNIFIED_CALENDAR_CATEGORIES.length, 9);
  const keys = UNIFIED_CALENDAR_CATEGORIES.map((c) => c.key);
  assert.deepEqual(keys, [
    'FESTIVAL',
    'PANCHANG',
    'MANDAL_PROGRAM',
    'SUNDARKAND_PATH',
    'SPECIAL_RELIGIOUS',
    'HOLIDAY',
    'IMPORTANT_DAY',
    'BOOKING_SATURDAY',
    'BOOKING_OTHER',
  ]);
});

test('toDevanagariDigits converts Gregorian numbers cleanly', () => {
  assert.equal(toDevanagariDigits(2027), '२०२७');
  assert.equal(toDevanagariDigits('26 Dec'), '२६ Dec');
});

test('Single-day, multi-day, and recurring events expand without duplicates', () => {
  const multiDay: Program = {
    id: 'ev-multi',
    name: 'नवरात्री महोत्सव',
    date: '2027-09-30',
    endDate: '2027-10-02',
    status: 'PLANNED',
    category: 'SPECIAL_RELIGIOUS',
    recurrenceRule: 'NONE',
  };
  assert.deepEqual(expandProgramOccurrencesInRange(multiDay, '2027-09-01', '2027-10-31'), [
    '2027-09-30',
    '2027-10-01',
    '2027-10-02',
  ]);

  const weekly: Program = {
    id: 'ev-weekly',
    name: 'साप्ताहिक सुंदरकांड पाठ',
    date: '2027-01-02',
    status: 'PLANNED',
    category: 'SUNDARKAND_PATH',
    recurrenceRule: 'WEEKLY',
  };
  const weeklyDates = expandProgramOccurrencesInRange(weekly, '2027-01-01', '2027-01-31');
  assert.deepEqual(weeklyDates, [
    '2027-01-02',
    '2027-01-09',
    '2027-01-16',
    '2027-01-23',
    '2027-01-30',
  ]);

  const map = buildProgramsByDateMap([multiDay, multiDay, weekly], '2027-01-01', '2027-10-31');
  assert.equal(map.get('2027-09-30')?.length, 1); // deduplicated!
});

test('Multi-day program occurrences are not truncated at 32 days', () => {
  const longProgram: Program = {
    id: 'ev-long',
    name: 'दीर्घ धार्मिक महोत्सव',
    date: '2027-01-01',
    endDate: '2027-03-15',
    status: 'PLANNED',
    category: 'SPECIAL_RELIGIOUS',
    recurrenceRule: 'NONE',
  };

  const dates = expandProgramOccurrencesInRange(longProgram, '2027-01-01', '2027-03-15');
  assert.equal(dates.length, 74);
  assert.equal(dates[0], '2027-01-01');
  assert.equal(dates.at(-1), '2027-03-15');
  assert.ok(dates.includes('2027-02-15'));
});

test('Upcoming events hide expired & completed items while keeping history intact', () => {
  const all: Program[] = [
    { id: '1', name: 'Past', date: '2026-12-01', status: 'PLANNED' },
    { id: '2', name: 'Completed', date: '2026-12-28', status: 'COMPLETED' },
    { id: '3', name: 'Later', date: '2027-01-10', status: 'PLANNED' },
    { id: '4', name: 'MultiActive', date: '2026-12-22', endDate: '2026-12-26', status: 'ONGOING' },
  ];
  const active = selectUpcomingActiveEvents(all, '2026-12-24');
  assert.deepEqual(
    active.map((e) => e.id),
    ['4', '3']
  );
  assert.equal(all.length, 4); // history untouched
});

test('Search, share text, next festival, and notification deduplication keys work', () => {
  const sample: Program = {
    id: 'p-1',
    name: 'हनुमान जयंती',
    titleEn: 'Hanuman Jayanti',
    date: '2027-04-20',
    eventTime: 'संध्याकाळी 6:00',
    location: 'मंदिर, ऊर्जानगर',
    status: 'PLANNED',
  };
  assert.equal(matchesEventSearch(sample, 'hanuman'), true);
  assert.equal(matchesEventSearch(sample, 'ऊर्जानगर'), true);
  assert.equal(matchesEventSearch(sample, 'diwali'), false);

  const share = buildEventShareText(sample);
  assert.match(share, /हनुमान जयंती/);
  assert.match(share, /Hanuman Jayanti/);
  assert.match(share, /मंदिर, ऊर्जानगर/);

  const nextFest = getNextUpcomingFestival('2027-04-01');
  assert.ok(nextFest);
  assert.equal(nextFest.date, '2027-04-07'); // Gudi Padwa

  assert.equal(buildNotificationDedupeKey('p-1', 'REMINDER', 1), 'p-1:REMINDER:1');
  assert.notEqual(
    buildNotificationDedupeKey('p-1', 'SCHEDULE_CHANGED', 1),
    buildNotificationDedupeKey('p-1', 'SCHEDULE_CHANGED', 2)
  );
});
