import type { LedgerRow } from '../services/supabaseLedgerService';
import type { MandalSettings, Program } from '../types/Transaction';
import { getDepartmentLabel, resolveTransactionDepartment } from './departments';
import { toAsciiDigits } from './numerals';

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
 * Strictly validates and normalizes a mandatory recipient phone number:
 * - Empty input returns valid: false with required Marathi prompt.
 * - Accepts 10-digit Indian mobile numbers starting with 6-9 (normalized to +91XXXXXXXXXX).
 * - Accepts international numbers in valid E.164 format (+ followed by 8-15 digits; +91 requires 6-9 + 9 digits).
 */
export function normalizePhoneForMessaging(rawPhone: string): {
  valid: boolean;
  isEmpty: boolean;
  waDigits: string;
  smsTarget: string;
  error?: string;
} {
  const cleaned = toAsciiDigits(rawPhone.trim()).replace(/[\s\-()]/g, '');
  if (!cleaned) {
    return {
      valid: false,
      isEmpty: true,
      waDigits: '',
      smsTarget: '',
      error: 'कृपया मोबाईल क्रमांक प्रविष्ट करा.',
    };
  }

  // 10-digit Indian mobile number starting with 6-9
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    const waDigits = `91${cleaned}`;
    return {
      valid: true,
      isEmpty: false,
      waDigits,
      smsTarget: `+${waDigits}`,
    };
  }

  // International E.164 format (+<country code><subscriber>, 8 to 15 digits total)
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    const waDigits = cleaned.slice(1);
    if (waDigits.startsWith('91') && !/^91[6-9]\d{9}$/.test(waDigits)) {
      return {
        valid: false,
        isEmpty: false,
        waDigits: '',
        smsTarget: '',
        error: 'कृपया वैध मोबाईल क्रमांक प्रविष्ट करा.',
      };
    }
    return {
      valid: true,
      isEmpty: false,
      waDigits,
      smsTarget: cleaned,
    };
  }

  return {
    valid: false,
    isEmpty: false,
    waDigits: '',
    smsTarget: '',
    error: 'कृपया वैध मोबाईल क्रमांक प्रविष्ट करा.',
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

  const lines: string[] = [`🙏 *${mandalName}*`];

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

  const departmentCode = resolveTransactionDepartment({
    department: row.department,
    category: row.category,
    scope: row.scope,
  });

  lines.push(
    `तारीख: ${formatReceiptDate(row.date)}`,
    `रक्कम: *${formatCurrencyAmount(row.amount, currency)}*`,
    `पेमेंट मोड: ${PAYMENT_MODE_LABELS[row.payment_mode] ?? row.payment_mode}`,
    `खाते प्रकार: ${row.scope === 'PROGRAM' ? `कार्यक्रम (${programName})` : 'नियमित मंडळ'}`,
    `विभाग: ${getDepartmentLabel(departmentCode, 'mr')}`,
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

export function buildWhatsAppUrl(message: string, rawPhone: string): string {
  const normalized = normalizePhoneForMessaging(rawPhone);
  if (!normalized.valid || !normalized.waDigits) {
    return '';
  }
  return `https://wa.me/${normalized.waDigits}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUrl(message: string, rawPhone: string): string {
  const normalized = normalizePhoneForMessaging(rawPhone);
  if (!normalized.valid || !normalized.smsTarget) {
    return '';
  }
  return `sms:${normalized.smsTarget}?body=${encodeURIComponent(message)}`;
}


/** Returns true for a basic, usable email address. */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Opens the user's default email app with the receipt prepared; it does not send automatically. */
export function getEmailShareUrl(email: string, subject: string, message: string): string {
  return `mailto:${email.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}
