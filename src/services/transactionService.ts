// src/services/transactionService.ts

import { IncomeTransaction, ExpenseTransaction, BaseTransaction, AccountingScope, PaymentMode } from '../types/Transaction';
import { getItem, setItem } from './storage';
import { syncMonthArchive } from './archiveService';
import { getMonthKey } from '../utils/date';

// Keys (versioned via storage wrapper)
const TRANSACTIONS_KEY = 'transactions';
const RECEIPT_COUNTER_KEY = 'receipt_counter';

function generateId(): string {
  // Use native crypto.randomUUID if available (Node/Browser) otherwise fallback.
  if (typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID === 'function') {
    return (crypto as any).randomUUID();
  }
  // Simple fallback – not truly UUID.
  return Math.random().toString(36).substring(2, 15);
}

function getAllTransactions(): (IncomeTransaction | ExpenseTransaction)[] {
  const stored = getItem<(IncomeTransaction | ExpenseTransaction)[]>(TRANSACTIONS_KEY);
  if (stored === null || stored === undefined) {
    return [];
  }
  if (Array.isArray(stored)) {
    return stored;
  }
  console.warn('Transaction ledger is malformed or not an array. Returning empty list to avoid crashes.');
  return [];
}

function saveAll(transactions: (IncomeTransaction | ExpenseTransaction)[]): void {
  setItem(TRANSACTIONS_KEY, transactions);
}

function getNextReceiptNumber(): string {
  const counter = getItem<number>(RECEIPT_COUNTER_KEY) ?? 0;
  const next = counter + 1;
  setItem(RECEIPT_COUNTER_KEY, next);
  return `REC-${String(next).padStart(4, '0')}`;
}

function isReceiptNumberDuplicate(number: string): boolean {
  const txs = getAllTransactions();
  return txs.some((t) => 'receiptNumber' in t && (t as any).receiptNumber === number);
}

function validateBase(tx: BaseTransaction): string[] {
  const errors: string[] = [];
  if (!tx.date) errors.push('कृपया तारीख निवडा.');
  if (!tx.category) errors.push('कृपया वर्ग निवडा.');
  if (!tx.description) errors.push('वर्णन आवश्यक आहे.');
  if (tx.amount <= 0) errors.push('रक्कम शून्य किंवा नकारात्मक असू शकत नाही.');
  if (!['CASH', 'BANK', 'UPI'].includes(tx.paymentMode)) errors.push('पेमेंट मोड निवडा.');
  if (!['REGULAR', 'PROGRAM'].includes(tx.scope)) errors.push('खाते प्रकार निवडा (नियमित / कार्यक्रम).');
  if (tx.scope === 'PROGRAM' && !tx.programId) errors.push('कार्यक्रम निवडा.');
  return errors;
}

export function addIncome(data: Omit<IncomeTransaction, 'id' | 'createdAt' | 'updatedAt' | 'receiptNumber'>): IncomeTransaction | { errors: string[] } {
  const base: BaseTransaction = {
    id: generateId(),
    date: data.date,
    category: data.category,
    description: data.description,
    amount: data.amount,
    paymentMode: data.paymentMode as PaymentMode,
    scope: data.scope as AccountingScope,
    programId: data.programId,
    notes: data.notes,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cancelled: false,
  };

  const errors = validateBase(base);
  if (errors.length) return { errors };

  // Receipt handling
  let receiptNumber: string | undefined = undefined;
  if (data.receiptRequired) {
    receiptNumber = getNextReceiptNumber();
    if (isReceiptNumberDuplicate(receiptNumber)) {
      // roll back counter
      const current = getItem<number>(RECEIPT_COUNTER_KEY) ?? 1;
      setItem(RECEIPT_COUNTER_KEY, current - 1);
      return { errors: ['हा रीसिप्ट क्रमांक आधीच वापरला गेला आहे.'] };
    }
  }

  const transaction: IncomeTransaction = {
    ...base,
    payer: data.payer,
    referenceNumber: data.referenceNumber,
    receiptRequired: data.receiptRequired,
    receiptNumber,
  };

  const all = getAllTransactions();
  all.push(transaction);
  saveAll(all);

  // Synchronize archive snapshot for the affected month (non-blocking for ledger safety)
  if (transaction.scope === 'REGULAR') {
    const monthKey = getMonthKey(transaction.date);
    syncMonthArchive(monthKey).catch((err) => {
      console.warn(`Archive sync failed for month ${monthKey} after addIncome:`, err);
    });
  }

  return transaction;
}

export function addExpense(data: Omit<ExpenseTransaction, 'id' | 'createdAt' | 'updatedAt'>): ExpenseTransaction | { errors: string[] } {
  const base: BaseTransaction = {
    id: generateId(),
    date: data.date,
    category: data.category,
    description: data.description,
    amount: data.amount,
    paymentMode: data.paymentMode as PaymentMode,
    scope: data.scope as AccountingScope,
    programId: data.programId,
    notes: data.notes,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cancelled: false,
  };

  const errors = validateBase(base);
  if (errors.length) {
    console.error('addExpense validation errors', errors);
    return { errors };
  }

  const transaction: ExpenseTransaction = {
    ...base,
    vendor: data.vendor,
    voucherNumber: data.voucherNumber,
    documentRef: data.documentRef,
  };

  const all = getAllTransactions();
  all.push(transaction);
  saveAll(all);

  // Synchronize archive snapshot for the affected month (non-blocking for ledger safety)
  if (transaction.scope === 'REGULAR') {
    const monthKey = getMonthKey(transaction.date);
    syncMonthArchive(monthKey).catch((err) => {
      console.warn(`Archive sync failed for month ${monthKey} after addIncome:`, err);
    });
  }

  return transaction;
}

export function editTransaction(updated: IncomeTransaction | ExpenseTransaction): IncomeTransaction | ExpenseTransaction | { errors: string[] } {
  const all = getAllTransactions();
  const idx = all.findIndex((t) => t.id === updated.id);
  if (idx === -1) return { errors: ['लेन-देन सापडले नाही.'] };

  const original = all[idx];

  const merged = {
    ...original,
    ...updated,
    id: original.id,
    createdAt: original.createdAt,
    ...(original && 'receiptNumber' in original && original.receiptNumber !== undefined
      ? { receiptNumber: original.receiptNumber }
      : {}),
    updatedAt: new Date().toISOString(),
  } as typeof original;

  const errors = validateBase(merged as BaseTransaction);
  if (errors.length) return { errors };

  all[idx] = merged;
  saveAll(all);

  // Synchronize archive snapshot for both old and new months if regular scope
  const origMonth = getMonthKey(original.date);
  const updMonth = getMonthKey(merged.date);

  if (original.scope === 'REGULAR') {
    syncMonthArchive(origMonth).catch((err) => {
      console.warn(`Archive sync failed for month ${origMonth} after editTransaction:`, err);
    });
  }
  if (merged.scope === 'REGULAR' && updMonth !== origMonth) {
    syncMonthArchive(updMonth).catch((err) => {
      console.warn(`Archive sync failed for month ${updMonth} after editTransaction:`, err);
    });
  }

  return merged;
}

export function cancelTransaction(id: string, reason: string): boolean {
  const all = getAllTransactions();
  const idx = all.findIndex((t) => t.id === id);
  if (idx === -1) return false;
  const tx = all[idx];
  if (tx.cancelled) return false; // already cancelled

  tx.cancelled = true;
  (tx as any).cancelReason = reason;
  tx.updatedAt = new Date().toISOString();
  all[idx] = tx;
  saveAll(all);

  // Synchronize archive snapshot for affected month (retains cancelled record in archive snapshot)
  if (tx.scope === 'REGULAR') {
    const monthKey = getMonthKey(tx.date);
    syncMonthArchive(monthKey).catch((err) => {
      console.warn(`Archive sync failed for month ${monthKey} after cancelTransaction:`, err);
    });
  }

  return true;
}

export function getTransactions(): (IncomeTransaction | ExpenseTransaction)[] {
  return getAllTransactions();
}
