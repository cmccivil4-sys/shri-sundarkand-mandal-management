// Convert Marathi/Arabic-Indic numerals to ASCII digits and ignore non-digit input.
export function normalizePinInput(value: string): string {
  return value
    .replace(/[०-९]/g, (digit) => String('०१२३४५६७८९'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[^0-9]/g, '')
    .slice(0, 6);
}

export function isValidSixDigitPin(pin: string): boolean {
  return /^[0-9]{6}$/.test(pin);
}
