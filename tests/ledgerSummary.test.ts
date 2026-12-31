import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppGroupUrl,
  summarizeLedgerRows,
} from '../src/utils/ledgerSummary.ts';

describe('Ledger summary and WhatsApp group share helpers', () => {
  it('computes totals, payment modes, and pending counts ignoring cancelled rows', () => {
    const summary = summarizeLedgerRows([
      { amount: 500, payment_mode: 'CASH', approval_status: 'APPROVED', cancelled: false },
      { amount: '1250.5', payment_mode: 'UPI', approval_status: 'PENDING', cancelled: false },
      { amount: 300, payment_mode: 'BANK', approval_status: 'APPROVED', cancelled: false },
      { amount: 999, payment_mode: 'CASH', approval_status: 'APPROVED', cancelled: true },
      { amount: 150, payment_mode: 'UPI', approval_status: 'REJECTED', cancelled: false },
    ]);

    assert.equal(summary.count, 4);
    assert.equal(summary.totalAmount, 2200.5);
    assert.equal(summary.approvedCount, 2);
    assert.equal(summary.approvedTotal, 800);
    assert.equal(summary.pendingCount, 1);
    assert.equal(summary.pendingTotal, 1250.5);
    assert.equal(summary.cashTotal, 500);
    assert.equal(summary.bankTotal, 300);
    assert.equal(summary.upiTotal, 1400.5);
  });

  it('builds a phone-free WhatsApp share URL and rejects blank input', () => {
    assert.equal(buildWhatsAppGroupUrl('   '), '');
    assert.equal(
      buildWhatsAppGroupUrl('जय श्री राम'),
      `https://wa.me/?text=${encodeURIComponent('जय श्री राम')}`
    );
  });
});
