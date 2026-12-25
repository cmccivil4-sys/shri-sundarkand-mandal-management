import test from 'node:test';
import assert from 'node:assert/strict';
import type { LedgerRow } from '../src/services/supabaseLedgerService';
import type { MandalSettings, Program } from '../src/types/Transaction';
import {
  buildSmsUrl,
  buildWhatsAppUrl,
  canShareOfficialReceipt,
  formatReceiptMessage,
  getEmailShareUrl,
  isValidEmail,
  normalizePhoneForMessaging,
} from '../src/utils/receiptShare';

const BASE_SETTINGS: MandalSettings = {
  mandalName: 'श्री सुंदरकांड मंडळ',
  registrationNumber: 'REG-101',
  address: 'पुणे',
  currencySymbol: '₹',
  defaultPaymentMode: 'CASH',
  defaultScope: 'REGULAR',
  includePaymentBreakdownInExport: true,
  showCancelledInReports: false,
  updatedAt: '2026-12-01T00:00:00Z',
};

const PROGRAMS: Program[] = [
  {
    id: 'prog-1',
    name: 'हनुमान जयंती उत्सव',
    date: '2026-04-02',
    status: 'ONGOING',
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
  },
];

function makeRow(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: '12345678-abcd-ef00-1111-222233334444',
    mandal_id: 'mandal-1',
    tx_type: 'INCOME',
    date: '2026-12-10',
    category: 'देणगी',
    description: 'वार्षिक देणगी',
    amount: 1500,
    payment_mode: 'UPI',
    scope: 'REGULAR',
    program_id: null,
    notes: null,
    payer: 'रमेश कुलकर्णी',
    reference_number: 'UPI-9988',
    receipt_required: true,
    receipt_number: 'REC-0042',
    vendor: null,
    voucher_number: null,
    document_ref: null,
    cancelled: false,
    cancel_reason: null,
    cancelled_at: null,
    approval_status: 'APPROVED',
    approved_at: '2026-12-10T10:00:00Z',
    created_at: '2026-12-10T10:00:00Z',
    updated_at: '2026-12-10T10:00:00Z',
    ...overrides,
  };
}

test('canShareOfficialReceipt permits only active approved transactions', () => {
  assert.equal(canShareOfficialReceipt(makeRow()), true);
  assert.equal(canShareOfficialReceipt(makeRow({ tx_type: 'EXPENSE', approval_status: 'APPROVED' })), true);
  assert.equal(canShareOfficialReceipt(makeRow({ cancelled: true })), false);
  assert.equal(canShareOfficialReceipt(makeRow({ tx_type: 'EXPENSE', approval_status: 'PENDING' })), false);
  assert.equal(canShareOfficialReceipt(makeRow({ tx_type: 'EXPENSE', approval_status: 'REJECTED' })), false);
});

test('normalizePhoneForMessaging validates Indian 10-digit and international E.164 numbers', () => {
  const empty = normalizePhoneForMessaging('   ');
  assert.equal(empty.valid, false);
  assert.equal(empty.isEmpty, true);

  const indian = normalizePhoneForMessaging('98765 43210');
  assert.equal(indian.valid, true);
  assert.equal(indian.waDigits, '919876543210');
  assert.equal(indian.smsTarget, '+919876543210');

  const intl = normalizePhoneForMessaging('+1 415 555 2671');
  assert.equal(intl.valid, true);
  assert.equal(intl.waDigits, '14155552671');
  assert.equal(intl.smsTarget, '+14155552671');

  const invalidIndiaPrefix = normalizePhoneForMessaging('+911234567890');
  assert.equal(invalidIndiaPrefix.valid, false);

  const badShort = normalizePhoneForMessaging('12345');
  assert.equal(badShort.valid, false);
});

test('formatReceiptMessage formats income receipts and expense vouchers accurately', () => {
  const incomeText = formatReceiptMessage({
    row: makeRow(),
    settings: BASE_SETTINGS,
    programs: PROGRAMS,
  });
  assert.match(incomeText, /श्री सुंदरकांड मंडळ/);
  assert.match(incomeText, /जमा पावती \(Income Receipt\)/);
  assert.match(incomeText, /REC-0042/);
  assert.match(incomeText, /रमेश कुलकर्णी/);
  assert.match(incomeText, /10-12-2026/);
  assert.match(incomeText, /विभाग: इतर विभाग/);

  const expenseText = formatReceiptMessage({
    row: makeRow({
      tx_type: 'EXPENSE',
      scope: 'PROGRAM',
      program_id: 'prog-1',
      payer: null,
      receipt_number: null,
      vendor: 'सद्गुरू मंडप',
      voucher_number: 'VCH-0011',
      document_ref: 'BILL-77',
    }),
    settings: BASE_SETTINGS,
    programs: PROGRAMS,
    recipientName: 'सुरेश पाटील',
  });
  assert.match(expenseText, /खर्च पावती \(Expense Voucher\)/);
  assert.match(expenseText, /VCH-0011/);
  assert.match(expenseText, /हनुमान जयंती उत्सव/);
  assert.match(expenseText, /विभाग: कार्यक्रम व उत्सव विभाग/);
  assert.match(expenseText, /सुरेश पाटील/);
  assert.match(expenseText, /BILL-77/);
});

test('share URL builders produce valid WhatsApp, SMS, and Email links', () => {
  const msg = 'पावती मजकूर';
  const wa = buildWhatsAppUrl(msg, '9876543210');
  assert.ok(wa.startsWith('https://wa.me/919876543210?text='));
  assert.equal(buildWhatsAppUrl(msg, 'bad'), '');

  const sms = buildSmsUrl(msg, '9876543210');
  assert.ok(sms.startsWith('sms:+919876543210?body='));
  assert.equal(buildSmsUrl(msg, ''), '');

  assert.equal(isValidEmail('member@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  const mailto = getEmailShareUrl('member@example.com', 'जमा पावती', msg);
  assert.ok(mailto.startsWith('mailto:member@example.com?subject='));
});
