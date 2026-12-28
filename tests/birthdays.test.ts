import test from 'node:test';
import assert from 'node:assert/strict';
import { getUpcomingBirthdays, parseBirthMonthDay } from '../src/utils/birthdays';

test('parseBirthMonthDay rejects impossible calendar dates and accepts valid leap day', () => {
  assert.deepEqual(parseBirthMonthDay('1995-08-15'), { month: 8, day: 15 });
  assert.deepEqual(parseBirthMonthDay('2000-02-29'), { month: 2, day: 29 });

  assert.equal(parseBirthMonthDay('2026-02-29'), null);
  assert.equal(parseBirthMonthDay('2000-02-31'), null);
  assert.equal(parseBirthMonthDay('2000-04-31'), null);
  assert.equal(parseBirthMonthDay('2000-13-01'), null);
  assert.equal(parseBirthMonthDay('invalid'), null);
  assert.equal(parseBirthMonthDay(undefined), null);
});

test('getUpcomingBirthdays sorts upcoming active members and clamps Feb 29 to Feb 28 in non-leap years', () => {
  const ref = new Date(2026, 1, 27); // 2026-02-27 (non-leap year)
  const items = getUpcomingBirthdays(
    [
      { id: 'leap', name: 'Leap Member', active: true, birthDate: '2000-02-29' },
      { id: 'today', name: 'Today Member', active: true, birthDate: '1990-02-27' },
      { id: 'mar1', name: 'March Member', active: true, birthDate: '1992-03-01' },
      { id: 'inactive', name: 'Inactive Member', active: false, birthDate: '1990-02-27' },
      { id: 'bad', name: 'Invalid Date', active: true, birthDate: '2000-02-31' },
    ],
    ref
  );

  assert.deepEqual(
    items.map((item) => ({ id: item.id, daysUntil: item.daysUntil, isToday: item.isToday })),
    [
      { id: 'today', daysUntil: 0, isToday: true },
      { id: 'leap', daysUntil: 1, isToday: false }, // Feb 28, not March 1
      { id: 'mar1', daysUntil: 2, isToday: false },
    ]
  );
});
