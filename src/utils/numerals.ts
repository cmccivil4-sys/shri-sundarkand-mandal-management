const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Converts Marathi (Devanagari) and Arabic-Indic numerals to ASCII digits (0-9)
 * while preserving all other characters (Marathi/English letters, punctuation, spaces, +, -).
 */
export function toAsciiDigits(value: string): string {
  return value
    .replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit)));
}

/**
 * Converts Devanagari/Arabic-Indic/ASCII digits to ASCII and strips non-digit characters.
 */
export function extractAsciiDigits(value: string): string {
  return toAsciiDigits(value).replace(/[^0-9]/g, '');
}

/**
 * Keeps only Marathi, Arabic-Indic, or English digit characters (preserving user script for display).
 */
export function keepFlexibleDigits(value: string): string {
  return value.replace(/[^0-9०-९٠-٩]/g, '');
}

/**
 * Normalizes a numeric/decimal string containing Marathi, Arabic-Indic, or English digits
 * (and optional comma thousands separators) into an ASCII decimal string.
 */
export function normalizeDecimalInput(value: string): string {
  const ascii = toAsciiDigits(value.trim()).replace(/,/g, '').replace(/\s+/g, '');
  if (!ascii) return '';

  const hasLeadingMinus = ascii.startsWith('-');
  const unsigned = hasLeadingMinus ? ascii.slice(1) : ascii;
  const parts = unsigned.split('.');
  if (parts.length > 2) {
    return `${hasLeadingMinus ? '-' : ''}${parts[0]}.${parts.slice(1).join('')}`;
  }
  return `${hasLeadingMinus ? '-' : ''}${unsigned}`;
}

/**
 * Parses a number typed in Marathi (Devanagari), Arabic-Indic, or English digits.
 * Returns NaN for empty or invalid values.
 */
export function parseFlexibleNumber(value: string | number | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN;
  }
  if (typeof value !== 'string') return NaN;
  const normalized = normalizeDecimalInput(value);
  if (!normalized || !/^-?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return NaN;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Parses an integer typed in Marathi (Devanagari), Arabic-Indic, or English digits.
 * Returns NaN for empty, decimal, or invalid values.
 */
export function parseFlexibleInteger(value: string | number | null | undefined): number {
  const parsed = parseFlexibleNumber(value);
  return Number.isInteger(parsed) ? parsed : NaN;
}
