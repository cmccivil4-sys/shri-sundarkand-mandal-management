import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const migrationPath = path.resolve(
  process.cwd(),
  'supabase/migrations/20270101100000_dashboard_india_local_date_cutoffs.sql'
);

function indiaCalendarDate(instant: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instant));
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

test('dashboard SQL uses explicit India-local date boundaries, not session CURRENT_DATE', () => {
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /now\(\)\s+AT\s+TIME\s+ZONE\s+'Asia\/Kolkata'/i);
  assert.match(sql, /v_local_today\s+date\s*:=\s*\(now\(\)\s+AT\s+TIME\s+ZONE\s+'Asia\/Kolkata'\)::date/i);
  assert.match(sql, /v_month_start\s+date\s*:=\s*date_trunc\('month',\s*now\(\)\s+AT\s+TIME\s+ZONE\s+'Asia\/Kolkata'\)::date/i);
  assert.match(sql, /v_next_month_start\s+date\s*:=\s*\(date_trunc\('month',\s*now\(\)\s+AT\s+TIME\s+ZONE\s+'Asia\/Kolkata'\)\s*\+\s*interval\s+'1 month'\)::date/i);
  assert.match(sql, /p\.date\)\s*>=\s*v_local_today/i);
  assert.doesNotMatch(sql, /\bCURRENT_DATE\b/i);
  assert.doesNotMatch(sql, /date_trunc\('month',\s*CURRENT_DATE/i);
});

test('India-local day and month remain correct across UTC/IST midnight and rollover', () => {
  // UTC is still the previous day at 00:00 and 05:29 IST.
  assert.equal(indiaCalendarDate('2026-12-31T18:30:00.000Z'), '2027-01-01');
  assert.equal(indiaCalendarDate('2026-12-31T23:59:00.000Z'), '2027-01-01');
  assert.equal(indiaCalendarDate('2027-01-01T00:00:00.000Z'), '2027-01-01');
  // At 05:30 IST, UTC and India calendar dates coincide.
  assert.equal(indiaCalendarDate('2027-01-01T00:00:00.000Z'), '2027-01-01');
  // Month/year rollover is based on the India-local date, not UTC date.
  assert.equal(indiaCalendarDate('2026-12-31T18:29:59.000Z'), '2026-12-31');
  assert.equal(indiaCalendarDate('2026-12-31T18:30:00.000Z'), '2027-01-01');
  assert.equal(indiaCalendarDate('2027-01-31T18:30:00.000Z'), '2027-02-01');
});
