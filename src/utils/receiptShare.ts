import type { LedgerRow } from '../services/supabaseLedgerService';
import type { MandalSettings, Program } from '../types/Transaction';

export interface ReceiptFormatParams {
  row: LedgerRow;
  settings?: MandalSettings;
  programs?: Program[];
  recipientName?: string;
}

const PAYMENT_MODE_LABELS: Record<string, string> = {
  CASH: 'रोख (CASH)',
  BANK: 'बँक (BANK)',
  UPI: 'UPI',
};

export function canShareOfficialReceipt(row: LedgerRow): boolean {
  return !row.cancelled && row.approval_status === 'APPROVED';
}

/**
 * Normalizes user-entered phone numbers for WhatsApp (`wa.me`) and SMS (`sms:`).
 * - Empty input returns empty string (allows choosing contact inside the messaging app).
 * - 10-digit numbers default to India (+91).
 * - 11-digit numbers starting with 0 strip the leading 0 and prepend +91.
 * - Numbers with explicit country code (with or without +) keep digits only.
 */
export function normalizePhoneForMessaging(rawPhone: string): {
  valid: boolean;
  waDigits: string;
  smsTarget: string;
  error?: string;
} {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { valid: true, waDigits: '', smsTarget: '' };
  }

  const hasPlus = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/\D/g, '');

  if (!digitsOnly) {
    return { valid: false, waDigits: '', smsTarget: '', error: 'कृपया वैध मोबाईल क्रमांक टाका.' };
  }

  let waDigits = digitsOnly;
  if (!hasPlus) {
    if (digitsOnly.length === 10) {
      waDigits = `91${digitsOnly}`;
    } else if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
      waDigits = `91${digitsOnly.slice(1)}`;
    }
  }

  if (waDigits.length < 10 || waDigits.length > 15) {
    return {
      valid: false,
      waDigits: '',
      smsTarget: '',
      error: 'मोबाईल क्रमांक १० ते १५ अंकांचा असावा (उदा. 9876543210).',
    };
  }

  return {
    valid: true,
    waDigits,
    smsTarget: `+${waDigits}`,
  };
}

function formatReceiptDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return isoDate;
}

function formatCurrencyAmount(amount: number | string, symbol = '₹'): string {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return `${symbol}${amount}`;
  }
  return `${symbol}${numeric.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatReceiptMessage({ row, settings, programs, recipientName }: ReceiptFormatParams): string {
  const mandalName = settings?.mandalName?.trim() || 'श्री सुंदरकांड मंडळ';
  const currency = settings?.currencySymbol?.trim() || '₹';
  const isIncome = row.tx_type === 'INCOME';

  const headerMeta: string[] = [];
  if (settings?.registrationNumber?.trim()) {
    headerMeta.push(`नोंदणी क्र.: ${settings.registrationNumber.trim()}`);
  }
  if (settings?.address?.trim()) {
    headerMeta.push(`पत्ता: ${settings.address.trim()}`);
  }

  const programName =
    row.scope === 'PROGRAM'
      ? programs?.find((p) => p.id === row.program_id)?.name ?? 'कार्यक्रम'
      : null;

  const lines: string[] = [
    `🙏 *${mandalName}*`,
  ];

  if (headerMeta.length > 0) {
    lines.push(headerMeta.join(' | '));
  }

  lines.push(
    '',
    isIncome ? '📄 *जमा पावती (Income Receipt)*' : '📄 *खर्च पावती (Expense Voucher)*',
    '────────────────────'
  );

  if (isIncome) {
    if (row.receipt_number) {
      lines.push(`पावती क्र.: *${row.receipt_number}*`);
    } else {
      lines.push(`नोंद क्र.: ${row.id.slice(0, 8).toUpperCase()}`);
    }
    if (row.reference_number) {
      lines.push(`संदर्भ क्र.: ${row.reference_number}`);
    }
  } else {
    if (row.voucher_number) {
      lines.push(`व्हाउचर क्र.: *${row.voucher_number}*`);
    } else {
      lines.push(`नोंद क्र.: ${row.id.slice(0, 8).toUpperCase()}`);
    }
    if (row.document_ref) {
      lines.push(`दस्तऐवज संदर्भ: ${row.document_ref}`);
    }
  }

  lines.push(
    `तारीख: ${formatReceiptDate(row.date)}`,
    `रक्कम: *${formatCurrencyAmount(row.amount, currency)}*`,
    `पेमेंट मोड: ${PAYMENT_MODE_LABELS[row.payment_mode] ?? row.payment_mode}`,
    `खाते प्रकार: ${row.scope === 'PROGRAM' ? `कार्यक्रम (${programName})` : 'नियमित मंडळ'}`,
    `वर्ग: ${row.category}`
  );

  const personName = recipientName?.trim() || (isIncome ? row.payer : row.vendor);
  if (personName) {
    lines.push(isIncome ? `देणेकर्ता / दाते: ${personName}` : `विक्रेता / लाभार्थी: ${personName}`);
  }

  lines.push(`वर्णन: ${row.description}`);

  if (row.notes) {
    lines.push(`टीप: ${row.notes}`);
  }

  lines.push(
    'स्थिती: मंजूर (APPROVED)',
    '────────────────────',
    `— ${mandalName}`
  );

  return lines.join('\n');
}

export function buildWhatsAppUrl(message: string, rawPhone = ''): string {
  const normalized = normalizePhoneForMessaging(rawPhone);
  const encoded = encodeURIComponent(message);
  if (normalized.valid && normalized.waDigits) {
    return `https://wa.me/${normalized.waDigits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function buildSmsUrl(message: string, rawPhone = ''): string {
  const normalized = normalizePhoneForMessaging(rawPhone);
  const encoded = encodeURIComponent(message);
  if (normalized.valid && normalized.smsTarget) {
    return `sms:${normalized.smsTarget}?body=${encoded}`;
  }
  return `sms:?body=${encoded}`;
}


/** Returns true for a basic, usable email address. */
export function isValidEmail(value: string): boolean {
  return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value.trim());
}

/** Opens the user's default email app with the receipt prepared; it does not send automatically. */
export function getEmailShareUrl(email: string, subject: string, message: string): string {
  return `mailto:${email.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}
