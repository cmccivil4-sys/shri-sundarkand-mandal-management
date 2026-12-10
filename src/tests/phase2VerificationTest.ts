// src/tests/phase2VerificationTest.ts
/**
 * Isolated unit test harness for Phase 2: Current Month Dashboard calculations.
 *
 * Verifies:
 * 1. Current-month filtering strictly includes only dates with the current month key (2026-11).
 * 2. Previous-month transactions (e.g. 2026-10) are excluded from current-month totals.
 * 3. Cancelled transactions are strictly excluded from income, expenses, and balance calculations.
 * 4. Regular Mandal and Program financial scopes remain completely segregated.
 * 5. Overall transaction count reflects all items including cancelled, with active/cancelled breakdowns.
 */

import { addIncome, addExpense, cancelTransaction } from '../services/transactionService';
import { getMonthSummary } from '../services/calculationService';
import { setItem, getItem } from '../services/storage';

async function runTests() {
  console.log('--- Starting Phase 2 Isolated Test Harness ---');

  const origTxs = getItem('transactions');
  const origMeta = getItem('regularArchivesMeta');

  try {
    // Clean memory state
    setItem('transactions', []);
    setItem('regularArchivesMeta', {});

    const currentMonthKey = '2026-11';
    const pastMonthKey = '2026-10';

    // 1. Add Past Month Regular Transaction (Should NOT appear in current month)
    addIncome({
      date: `${pastMonthKey}-15`,
      category: 'देणगी',
      description: 'October Income',
      amount: 1000,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });

    // 2. Add Current Month Regular Income
    const curIncome = addIncome({
      date: `${currentMonthKey}-05`,
      category: 'वर्गणी',
      description: 'November Membership Fee',
      amount: 500,
      paymentMode: 'UPI',
      scope: 'REGULAR',
      receiptRequired: false,
    });
    if ('errors' in curIncome) throw new Error('Failed to add curIncome');

    // 3. Add Current Month Regular Expense
    const curExpense = addExpense({
      date: `${currentMonthKey}-10`,
      category: 'पूजा साहित्य',
      description: 'November Flowers',
      amount: 200,
      paymentMode: 'CASH',
      scope: 'REGULAR',
    } as any);
    if ('errors' in curExpense) throw new Error('Failed to add curExpense');

    // 4. Add Current Month Cancelled Transaction
    const toCancel = addIncome({
      date: `${currentMonthKey}-12`,
      category: 'देणगी',
      description: 'Accidental Entry',
      amount: 300,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });
    if ('errors' in toCancel) throw new Error('Failed to add toCancel');
    cancelTransaction(toCancel.id, 'Wrong amount entered');

    // 5. Add Current Month PROGRAM Transaction (Scope Segregation Check)
    addIncome({
      date: `${currentMonthKey}-14`,
      category: 'कार्यक्रम देणगी',
      description: 'Diwali Program Fund',
      amount: 700,
      paymentMode: 'BANK',
      scope: 'PROGRAM',
      programId: 'diwali-prog-1',
      receiptRequired: false,
    });

    // Execute getMonthSummary for current month
    const summary = getMonthSummary(currentMonthKey);

    // --- Assertions ---

    // A. Month Key
    if (summary.monthKey !== currentMonthKey) {
      throw new Error(`Test Failed: monthKey mismatch: expected ${currentMonthKey}, got ${summary.monthKey}`);
    }
    console.log('✓ Assertion 1 Passed: Evaluated correct month key (2026-11)');

    // B. Previous Month Exclusion
    // If October 1000 was included, total regular income would be 1500 instead of 500
    if (summary.regular.totalIncome !== 500) {
      throw new Error(`Test Failed: Previous-month income leaked into current month! Expected 500, got ${summary.regular.totalIncome}`);
    }
    console.log('✓ Assertion 2 Passed: Previous-month transaction (1000) strictly excluded');

    // C. Regular Expense and Net Balance
    if (summary.regular.totalExpense !== 200) {
      throw new Error(`Test Failed: Regular expense mismatch. Expected 200, got ${summary.regular.totalExpense}`);
    }
    if (summary.regular.balance !== 300) {
      throw new Error(`Test Failed: Regular balance mismatch. Expected 300 (500 - 200), got ${summary.regular.balance}`);
    }
    console.log('✓ Assertion 3 Passed: Regular expense (200) and balance (300) correctly calculated');

    // D. Cancelled Transaction Exclusion
    // Cancelled transaction of 300 was excluded from regular.totalIncome (which is 500, not 800)
    if (summary.regular.cancelledCount !== 1 || summary.regular.activeCount !== 2) {
      throw new Error(`Test Failed: Cancelled count mismatch: expected 1 cancelled, 2 active; got ${summary.regular.cancelledCount} cancelled, ${summary.regular.activeCount} active`);
    }
    console.log('✓ Assertion 4 Passed: Cancelled transaction (300) excluded from financials and recorded in count');

    // E. Scope Segregation Check
    // Program income must be 700 and NOT commingled into regular.totalIncome
    if (summary.program.totalIncome !== 700 || summary.regular.totalIncome !== 500) {
      throw new Error(`Test Failed: Program funds commingled with regular funds! Program: ${summary.program.totalIncome}, Regular: ${summary.regular.totalIncome}`);
    }
    console.log('✓ Assertion 5 Passed: Program scope (700) and Regular scope (500) strictly segregated');

    // F. Total Transactions in Current Month
    // 2 active regular + 1 cancelled regular + 1 active program = 4 transactions
    if (summary.transactions.length !== 4) {
      throw new Error(`Test Failed: Current month transactions length mismatch. Expected 4, got ${summary.transactions.length}`);
    }
    console.log('✓ Assertion 6 Passed: Full transaction details list contains exactly 4 records for this month');

    console.log('--- ALL PHASE 2 TESTS PASSED SUCCESSFULLY ---');
  } finally {
    if (origTxs) setItem('transactions', origTxs);
    if (origMeta) setItem('regularArchivesMeta', origMeta);
  }
}

runTests().catch((e) => {
  console.error('Test execution error:', e);
});
