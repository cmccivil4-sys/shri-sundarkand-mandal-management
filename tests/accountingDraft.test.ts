import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAccountingDraftKey,
  parseAccountingDraft,
  serializeAccountingDraft,
} from '../src/utils/accountingDraft';

test('scopes accounting drafts by user, form type, and edit context', () => {
  const income = createAccountingDraftKey('user-a', 'income', 'new:REGULAR');
  const expense = createAccountingDraftKey('user-a', 'expense', 'new:REGULAR');
  const otherUser = createAccountingDraftKey('user-b', 'income', 'new:REGULAR');
  const edit = createAccountingDraftKey('user-a', 'income', 'transaction-123:REGULAR');

  assert.notEqual(income, expense);
  assert.notEqual(income, otherUser);
  assert.notEqual(income, edit);
  assert.ok(income.includes('user-a'));
});

test('round-trips all entered form values and submission state', () => {
  const value = {
    date: '2026-12-29',
    category: 'देणगी',
    description: 'मंदिर देणगी',
    amount: '1250.50',
    paymentMode: 'UPI',
    referenceNumber: 'UPI-7788',
    receiptRequired: true,
  };
  const serialized = serializeAccountingDraft(value, 'submitting', 123456);
  assert.deepEqual(parseAccountingDraft<typeof value>(serialized), {
    version: 1,
    updatedAt: 123456,
    status: 'submitting',
    value,
  });
});

test('rejects corrupt, unsupported, or incomplete draft envelopes', () => {
  assert.equal(parseAccountingDraft('not-json'), null);
  assert.equal(parseAccountingDraft('null'), null);
  assert.equal(parseAccountingDraft(JSON.stringify({ version: 2, status: 'editing', updatedAt: 1, value: {} })), null);
  assert.equal(parseAccountingDraft(JSON.stringify({ version: 1, status: 'unknown', updatedAt: 1, value: {} })), null);
  assert.equal(parseAccountingDraft(null), null);
});

test('preserves an uncertain submission marker for duplicate-submit recovery', () => {
  const raw = serializeAccountingDraft({ amount: '500' }, 'uncertain', 789);
  const recovered = parseAccountingDraft<{ amount: string }>(raw);

  assert.equal(recovered?.status, 'uncertain');
  assert.equal(recovered?.value.amount, '500');
});
