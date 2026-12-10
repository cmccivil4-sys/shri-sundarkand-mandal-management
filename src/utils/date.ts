// src/utils/date.ts
/**
 * Date utilities for India (Asia/Kolkata) time zone.
 * All functions accept either a plain `YYYY‑MM‑DD` date string (treated as a
 * Kolkata calendar date) or a JavaScript `Date`/ISO‑8601 timestamp.
 * They return values based on the **Kolkata calendar** without any unintended
 * UTC offset shifting.
 */

/** Validate a `YYYY‑MM‑DD` date string. Returns true only if the string is a
 * valid calendar date in the Gregorian system.
 */
function isValidYMD(dateStr: string): boolean {
  const match = /^\d{4}-\d{2}-\d{2}$/.exec(dateStr);
  if (!match) return false;
  const [year, month, day] = dateStr.split('-').map(Number);
  // Basic range checks
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const test = new Date(Date.UTC(year, month - 1, day));
  return (
    test.getUTCFullYear() === year &&
    test.getUTCMonth() + 1 === month &&
    test.getUTCDate() === day
  );
}

/** Convert a JavaScript `Date` (or ISO timestamp) to its Kolkata‑local components.
 * Returns an object with numeric year, month (1‑12), day, hour, minute, second.
 */
function getKolkataComponents(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/** Parse a `YYYY‑MM‑DD` string **as a Kolkata calendar date**.
 * Throws an `Error` if the string is malformed or not a real date.
 */
export function parseKolkataDate(dateStr: string): Date {
  if (!isValidYMD(dateStr)) {
    throw new Error(`Invalid YYYY‑MM‑DD date string: ${dateStr}`);
  }
  // Build a UTC date representing the exact calendar day (midnight UTC).
  // This date is later interpreted as Kolkata‑local via the component helper.
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
}

/** Return the month key `"YYYY-MM"` for the given input, using Kolkata time.
 * Accepts a `Date` (any timezone) or a valid `YYYY-MM-DD` or ISO date string.
 * For calendar date strings (YYYY-MM-DD), directly extracts the calendar year and month
 * without any UTC/timezone shifting.
 */
export function getMonthKey(input: Date | string): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    // Direct match for standard calendar string YYYY-MM-DD or YYYY-MM
    const match = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(trimmed);
    if (match) {
      const year = match[1];
      const month = match[2];
      return `${year}-${month}`;
    }
    // Fallback: parse date string as Kolkata date
    const date = parseKolkataDate(trimmed);
    const comps = getKolkataComponents(date);
    return `${comps.year}-${comps.month.toString().padStart(2, '0')}`;
  }

  // Input is a Date object (e.g. new Date())
  const comps = getKolkataComponents(input);
  const month = comps.month.toString().padStart(2, '0');
  return `${comps.year}-${month}`;
}

/** Return the week key `"YYYY‑MM‑DD"` representing the **Monday** of the week
 * that contains the given input, according to the Kolkata calendar.
 * Handles month‑ and year‑boundaries correctly.
 */
export function getWeekKey(input: Date | string): string {
  let date: Date;
  if (typeof input === 'string') {
    date = parseKolkataDate(input);
  } else {
    date = input;
  }
  const { year, month, day } = getKolkataComponents(date);
  // Create a temporary Date using the Kolkata components (treated as UTC).
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = utcDate.getUTCDay(); // 0=Sun .. 6=Sat
  const daysToMonday = (dayOfWeek + 6) % 7; // number of days back to Monday
  const mondayUtc = new Date(utcDate.getTime() - daysToMonday * 86400000);
  const mondayYear = mondayUtc.getUTCFullYear();
  const mondayMonth = (mondayUtc.getUTCMonth() + 1).toString().padStart(2, '0');
  const mondayDay = mondayUtc.getUTCDate().toString().padStart(2, '0');
  return `${mondayYear}-${mondayMonth}-${mondayDay}`;
}

/** Format a `Date` (interpreted as Kolkata‑local) to `YYYY‑MM‑DD`.
 * The function expects the date to already represent the Kolkata calendar
 * (e.g., produced by `parseKolkataDate`).
 */
export function formatKolkataDate(date: Date): string {
  const comps = getKolkataComponents(date);
  const month = comps.month.toString().padStart(2, '0');
  const day = comps.day.toString().padStart(2, '0');
  return `${comps.year}-${month}-${day}`;
}

/**
 * Return the preceding calendar month key (YYYY-MM).
 * For example, "2026-01" -> "2025-12", "2026-11" -> "2026-10".
 */
export function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (m === 1) {
    return `${y - 1}-12`;
  }
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Return the succeeding calendar month key (YYYY-MM).
 * For example, "2025-12" -> "2026-01", "2026-10" -> "2026-11".
 */
export function getNextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (m === 12) {
    return `${y + 1}-01`;
  }
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

export const monthNamesMarathi = [
  'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
  'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'
];

export function formatMonthName(mKey: string): string {
  const parts = mKey.split('-');
  const y = parts[0];
  const m = parts[1];
  const idx = parseInt(m, 10) - 1;
  const monthName = monthNamesMarathi[idx];
  if (!monthName || isNaN(idx)) return mKey;
  return `${monthName} ${y}`;
}
