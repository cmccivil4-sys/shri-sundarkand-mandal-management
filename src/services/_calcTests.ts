// src/services/_calcTests.ts
/**
 * Self‑contained verification script for calculation and program services.
 * It uses the real services but backs up any existing data and restores it
 * afterwards, ensuring the user's actual LocalStorage is never permanently altered.
 */
import {
  addIncome,
  addExpense,
  cancelTransaction,
} from './transactionService';
import {
  addProgram,
  deleteProgram,
} from './programService';
import {
  getRegularSummary,
  getProgramSummary,
  getConsolidatedSummary,
} from './calculationService';
import { getItem, setItem } from './storage';

// ---------- Backup real data (if any) ----------
const backupTransactions = getItem<any>('transactions');
const backupPrograms = getItem<any>('programs');
const backupReceiptCounter = getItem<any>('receipt_counter');

// ---------- Helper to restore after test ----------
function restoreData() {
  if (backupTransactions !== null) setItem('transactions', backupTransactions);
  else setItem('transactions', []);
  if (backupPrograms !== null) setItem('programs', backupPrograms);
  else setItem('programs', []);
  if (backupReceiptCounter !== null) setItem('receipt_counter', backupReceiptCounter);
  else setItem('receipt_counter', 0);
}

// ---------- Simple assertion utility ----------
function assertEqual(name: string, actual: any, expected: any) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${name}: ${pass ? 'PASS' : 'FAIL'}`);
  if (!pass) {
    console.error('  Expected:', expected);
    console.error('  Received:', actual);
    if (typeof (globalThis as any).process !== 'undefined') {
      (globalThis as any).process.exitCode = 1; // indicate failure
    }
  }
}

try {
  // --------- Begin isolated test data (clear current versioned data) ---------
  // We deliberately overwrite the versioned keys because we restored them later.
  setItem('transactions', []);
  setItem('programs', []);
  setItem('receipt_counter', 0);

  // ----- Regular Transactions -----
  addIncome({
    date: '2026-01-01',
    category: 'देणगी',
    description: 'नियमित देणगी',
    amount: 5000,
    paymentMode: 'CASH',
    scope: 'REGULAR',
    receiptRequired: false,
  });
  addIncome({
    date: '2026-01-05',
    category: 'सदस्य योगदान',
    description: 'सदस्याचा योगदान',
    amount: 3000,
    paymentMode: 'BANK',
    scope: 'REGULAR',
    receiptRequired: false,
  });
  addExpense({
    date: '2026-01-10',
    category: 'पूजा साहित्य',
    description: 'पूजा वस्तू',
    amount: 2000,
    paymentMode: 'CASH',
    scope: 'REGULAR',
  });

  // Cancelled regular income (should be ignored)
  const cancelled = addIncome({
    date: '2026-01-12',
    category: 'दानपेटी',
    description: 'रद्दी आय',
    amount: 1000,
    paymentMode: 'UPI',
    scope: 'REGULAR',
    receiptRequired: false,
  });
  if (!('errors' in cancelled)) cancelTransaction(cancelled.id, 'त्रुटीमुळे रद्द');

  // ----- Programs -----
  const progA = addProgram({ name: 'आनंदोत्सव', date: '2026-03-01' });
  const progB = addProgram({ name: 'स्वंयसेवक सभा', date: '2026-04-15' });
  if ('errors' in progA || 'errors' in progB) {
    throw new Error('Failed to create test programs');
  }

  // Program A transactions
  addIncome({
    date: '2026-03-02',
    category: 'कार्यक्रम देणगी',
    description: 'आनंदोत्सव योगदान',
    amount: 8000,
    paymentMode: 'BANK',
    scope: 'PROGRAM',
    programId: progA.id,
    receiptRequired: false,
  });
  addExpense({
    date: '2026-03-05',
    category: 'ध्वनी व्यवस्था',
    description: 'आनंदोत्सव साउंड',
    amount: 1500,
    paymentMode: 'CASH',
    scope: 'PROGRAM',
    programId: progA.id,
  });

  // Program B transactions (different payment modes)
  addIncome({
    date: '2026-04-16',
    category: 'कार्यक्रम देणगी',
    description: 'स्वंयसेवक सभा योगदान',
    amount: 4000,
    paymentMode: 'UPI',
    scope: 'PROGRAM',
    programId: progB.id,
    receiptRequired: false,
  });
  addExpense({
    date: '2026-04-18',
    category: 'प्रवास',
    description: 'स्वंयसेवक सभा प्रवास',
    amount: 800,
    paymentMode: 'BANK',
    scope: 'PROGRAM',
    programId: progB.id,
  });

  // Cancelled Program B income (should be ignored)
  const progBCancel = addIncome({
    date: '2026-04-20',
    category: 'कार्यक्रम देणगी',
    description: 'रद्दी आय',
    amount: 500,
    paymentMode: 'CASH',
    scope: 'PROGRAM',
    programId: progB.id,
    receiptRequired: false,
  });
  if (!('errors' in progBCancel)) cancelTransaction(progBCancel.id, 'वापरकर्ता रद्दी');

  // ---------- Assertions ----------
  const regular = getRegularSummary();
  assertEqual('Regular totalIncome', regular.totalIncome, 8000);
  assertEqual('Regular totalExpense', regular.totalExpense, 2000);
  assertEqual('Regular balance', regular.balance, 6000);
  assertEqual('Regular CASH income', regular.byPaymentMode.CASH.income, 5000);
  assertEqual('Regular BANK income', regular.byPaymentMode.BANK.income, 3000);
  assertEqual('Regular CASH expense', regular.byPaymentMode.CASH.expense, 2000);

  const progASum = getProgramSummary(progA.id);
  assertEqual('Program A totalIncome', progASum.totalIncome, 8000);
  assertEqual('Program A totalExpense', progASum.totalExpense, 1500);
  assertEqual('Program A balance', progASum.balance, 6500);
  assertEqual('Program A BANK income', progASum.byPaymentMode.BANK.income, 8000);
  assertEqual('Program A CASH expense', progASum.byPaymentMode.CASH.expense, 1500);

  const progBSum = getProgramSummary(progB.id);
  assertEqual('Program B totalIncome', progBSum.totalIncome, 4000);
  assertEqual('Program B totalExpense', progBSum.totalExpense, 800);
  assertEqual('Program B balance', progBSum.balance, 3200);
  assertEqual('Program B UPI income', progBSum.byPaymentMode.UPI.income, 4000);
  assertEqual('Program B BANK expense', progBSum.byPaymentMode.BANK.expense, 800);

  const consolidated = getConsolidatedSummary();
  assertEqual('Consolidated totalIncome', consolidated.totalIncome, 8000 + 8000 + 4000);
  assertEqual('Consolidated totalExpense', consolidated.totalExpense, 2000 + 1500 + 800);
  assertEqual('Consolidated balance', consolidated.balance, 6000 + 6500 + 3200);

  // Deletion safety – both programs have linked transactions, so deletion must be blocked.
  const delA = deleteProgram(progA.id);
  assertEqual('Delete Program A blocked', delA, { errors: ['या कार्यक्रमाशी जोडलेल्या व्यवहारांसाठी हा कार्यक्रम हटवू शकत नाही.'] });
  const delB = deleteProgram(progB.id);
  assertEqual('Delete Program B blocked', delB, { errors: ['या कार्यक्रमाशी जोडलेल्या व्यवहारांसाठी हा कार्यक्रम हटवू शकत नाही.'] });

  console.log('All assertions completed');
} finally {
  // Restore any original data so the user's real storage is untouched.
  restoreData();
}
