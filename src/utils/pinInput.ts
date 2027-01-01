import { extractAsciiDigits } from './numerals';

// Convert Marathi/Arabic-Indic numerals to ASCII digits and ignore non-digit input.
export function normalizePinInput(value: string): string {
  return extractAsciiDigits(value).slice(0, 6);
}

export function isValidSixDigitPin(pin: string): boolean {
  return /^[0-9]{6}$/.test(pin);
}
