import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MARATHI_AMANTA_MONTH_SPANS,
  MARATHI_PANCHANG_ENTRIES,
  PANCHANG_YEAR_NOTES,
  formatMarathiDisplayDate,
  getMarathiMonthsForGregorianMonth,
  getPanchangForMonth,
  groupPanchangByDate,
} from '../src/utils/marathiCalendar.ts';

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

test('All Panchang entries have unique IDs and valid calendar dates', () => {
  const ids = new Set<string>();
  for (const entry of MARATHI_PANCHANG_ENTRIES) {
    assert.equal(ids.has(entry.id), false, `Duplicate ID: ${entry.id}`);
    ids.add(entry.id);
    assert.equal(isValidIsoDate(entry.date), true, `Invalid date: ${entry.date} (${entry.id})`);
    assert.ok(entry.title.trim().length > 0);
    assert.ok(entry.shortLabel.trim().length > 0);
    assert.ok(entry.marathiMonth.trim().length > 0);
  }
});

test('Remaining December 2026 entries include Sankashti (8:17 PM IST) and Kalashtami/Budhashtami', () => {
  const dec2026 = getPanchangForMonth(2026, 11);
  assert.equal(dec2026.length, 3);

  const sankashti = dec2026.find((e) => e.date === '2026-12-26');
  assert.ok(sankashti);
  assert.equal(sankashti.category, 'sankashti');
  assert.match(sankashti.moonriseIst ?? '', /8:17 PM/);

  const kalashtami = dec2026.find((e) => e.date === '2026-12-30');
  assert.ok(kalashtami);
  assert.equal(kalashtami.category, 'vrat');
  assert.match(kalashtami.title, /Kalashtami/);
  assert.match(kalashtami.title, /Budhashtami/);
});

test('All 12 monthly 2027 Sankashti Chaturthi dates and Angarki 2027/2028 are present', () => {
  const sankashti2027 = MARATHI_PANCHANG_ENTRIES.filter(
    (e) => e.category === 'sankashti' && e.date.startsWith('2027-')
  );
  assert.equal(sankashti2027.length, 12);
  assert.deepEqual(
    sankashti2027.map((e) => e.date),
    [
      '2027-01-25',
      '2027-02-24',
      '2027-03-25',
      '2027-04-24',
      '2027-05-23',
      '2027-06-22',
      '2027-07-22',
      '2027-08-20',
      '2027-09-19',
      '2027-10-18',
      '2027-11-17',
      '2027-12-16',
    ]
  );

  // Verify Angarki Sankashti in 2027 (June 22) and 2028 (Dec 5 + Aug 8 Tuesday Heramba)
  const grouped = groupPanchangByDate();
  assert.match(grouped.get('2027-06-22')?.[0]?.title ?? '', /Angarki/);
  assert.match(grouped.get('2028-08-08')?.[0]?.title ?? '', /Heramba/);
  assert.match(grouped.get('2028-12-05')?.[0]?.title ?? '', /Angarki/);
});

test('Key 2027 and 2028 festivals and Pradosh Vrat highlights match exact dates', () => {
  const grouped = groupPanchangByDate();
  const mustHave: Array<[string, string]> = [
    ['2027-01-05', 'pradosh'],
    ['2027-01-20', 'pradosh'],
    ['2027-03-20', 'pradosh'],
    ['2027-08-14', 'pradosh'],
    ['2027-04-07', 'festival'], // Gudi Padwa
    ['2027-04-15', 'festival'], // Ram Navami
    ['2027-04-20', 'festival'], // Hanuman Jayanti
    ['2027-09-04', 'festival'], // Ganesh Chaturthi
    ['2027-10-09', 'festival'], // Dasara
    ['2027-10-29', 'festival'], // Diwali Lakshmi Puja
    ['2027-12-13', 'purnima'], // Datta Jayanti
    ['2028-02-23', 'festival'], // Mahashivratri
    ['2028-03-27', 'festival'], // Gudi Padwa
    ['2028-04-03', 'festival'], // Ram Navami
    ['2028-04-09', 'festival'], // Hanuman Jayanti
    ['2028-06-04', 'pradosh'], // Ravi Pradosh
    ['2028-06-20', 'pradosh'], // Bhauma Pradosh
    ['2028-08-23', 'festival'], // Ganesh Chaturthi
    ['2028-09-27', 'festival'], // Dasara
    ['2028-10-17', 'festival'], // Diwali Lakshmi Puja
    ['2028-12-13', 'pradosh'], // Budha Pradosh
  ];

  for (const [dateKey, category] of mustHave) {
    const items = grouped.get(dateKey) ?? [];
    assert.ok(
      items.some((e) => e.category === category),
      `Expected ${category} on ${dateKey}, found ${JSON.stringify(items.map((i) => i.category))}`
    );
  }
});

test('Marathi Amanta month spans and year notes resolve cleanly', () => {
  for (const span of MARATHI_AMANTA_MONTH_SPANS) {
    assert.equal(isValidIsoDate(span.startDate), true);
    assert.equal(isValidIsoDate(span.endDate), true);
    assert.ok(span.startDate <= span.endDate);
  }

  const jan2027Spans = getMarathiMonthsForGregorianMonth(2027, 0);
  assert.deepEqual(
    jan2027Spans.map((s) => s.month),
    ['Margashirsha', 'Pausha']
  );

  assert.ok((PANCHANG_YEAR_NOTES[2026]?.length ?? 0) >= 1);
  assert.ok((PANCHANG_YEAR_NOTES[2027]?.length ?? 0) >= 1);
  assert.ok((PANCHANG_YEAR_NOTES[2028]?.length ?? 0) >= 1);
  assert.match(formatMarathiDisplayDate('2026-12-26'), /26 डिसेंबर 2026/);
});

test('Public holidays, Makar Sankranti, and Devanagari digits work accurately', () => {
  const grouped = groupPanchangByDate();
  assert.ok(grouped.get('2027-01-14')?.some((e) => e.category === 'festival' && /Makar/i.test(e.title)));
  assert.ok(grouped.get('2028-01-15')?.some((e) => e.category === 'festival' && /Makar/i.test(e.title)));
  assert.ok(grouped.get('2027-01-26')?.some((e) => e.category === 'holiday'));
  assert.ok(grouped.get('2027-08-15')?.some((e) => e.category === 'holiday'));
  assert.ok(grouped.get('2026-12-25')?.some((e) => e.category === 'holiday'));
});

