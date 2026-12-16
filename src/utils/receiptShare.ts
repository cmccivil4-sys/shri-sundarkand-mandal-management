import type { LedgerRow } from '../services/supabaseLedgerService';

export type ReceiptKind = 'INCOME' | 'EXPENSE';

export function normalizeIndianMobile(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  const national = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(national) ? `91${national}` : null;
}

export function formatReceiptDate(value: string): string {
  const parts = value.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : value;
}

export function getReceiptNumber(row: LedgerRow, kind: ReceiptKind): string {
  return (kind === 'INCOME' ? row.receipt_number : row.voucher_number || row.receipt_number) || 'उपलब्ध नाही';
}

export function buildMarathiReceipt(row: LedgerRow, kind: ReceiptKind, mandalName: string, recipientName?: string): string {
  const title = kind === 'INCOME' ? 'जमा पावती' : 'खर्च पावती';
  const numberLabel = kind === 'INCOME' ? 'पावती क्रमांक' : 'व्हाउचर क्रमांक';
  const personLabel = kind === 'INCOME' ? 'देणगीदार' : 'देयक प्राप्तकर्ता';
  const person = recipientName?.trim() || (kind === 'INCOME' ? row.payer : row.vendor);
  const lines = [
    mandalName || 'श्री सुंदरकांड मंडळ',
    '------------------------------',
    title,
    `${numberLabel}: ${getReceiptNumber(row, kind)}`,
    `दिनांक: ${formatReceiptDate(row.date)}`,
    `वर्ग: ${row.category}`,
    `तपशील: ${row.description}`,
    `${personLabel}: ${person || 'नमूद नाही'}`,
    `रक्कम: ₹${Number(row.amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    `पेमेंट पद्धत: ${row.payment_mode}`,
    `खाते: ${row.scope === 'REGULAR' ? 'नियमित मंडळ' : 'कार्यक्रम'}`,
    row.notes ? `टीप: ${row.notes}` : '',
    '------------------------------',
    'ही पावती मंडळाच्या हिशोब व्यवस्थापन प्रणालीतून तयार केली आहे.'
  ];
  return lines.filter(Boolean).join('\n');
}

export function getWhatsAppShareUrl(phone: string, message: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getSmsShareUrl(phone: string, message: string): string {
  return `sms:+${phone}?body=${encodeURIComponent(message)}`;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function getEmailShareUrl(email: string, subject: string, message: string): string {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}
