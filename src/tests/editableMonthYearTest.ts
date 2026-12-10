// src/tests/editableMonthYearTest.ts
/**
 * Isolated unit test harness for Editable Month & Year Selection.
 *
 * Verifies:
 * 1. Manual selection of ANY month (1-12) and ANY year (e.g., 2023, 2024, 2025, 2026, 2030).
 * 2. Empty month selection returns safe zero totals without errors.
 * 3. Year changes while month number remains constant.
 * 4. December 2025 -> January 2026 (stepper next month).
 * 5. January 2026 -> December 2025 (stepper previous month).
 * 6. Correct calendar month mapping without UTC/timezone drift.
 * 7. Dynamic refresh of totals after selecting different months.
 */

import { addIncome, addExpense } from '../services/transactionService';
import { getMonthSummary } from '../services/calculationService';
import { getMonthKey, getPreviousMonthKey, getNextMonthKey } from '../utils/date';
import { formatMonthName } from '../pages/Reports';
import { setItem, getItem } from '../services/storage';

async function runTests() {
  console.log('--- Starting Editable Month & Year Isolated Test Harness ---');

  const origTxs = getItem('transactions');
  const origMeta = getItem('regularArchivesMeta');

  try {
    // Clean memory state
    setItem('transactions', []);
    setItem('regularArchivesMeta', {});

    // Test 1: Date parsing & format sanity
    // YYYY-MM-DD input must strictly extract YYYY-MM without local/UTC drift
    const k1 = getMonthKey('2026-11-20');
    if (k1 !== '2026-11') throw new Error(`Test 1 Failed: Expected '2026-11', got '${k1}'`);
    const k2 = getMonthKey('2025-01-01');
    if (k2 !== '2025-01') throw new Error(`Test 1 Failed: Expected '2025-01', got '${k2}'`);
    const k3 = getMonthKey('2024-12-31');
    if (k3 !== '2024-12') throw new Error(`Test 1 Failed: Expected '2024-12', got '${k3}'`);
    console.log('✓ Test 1 Passed: Calendar date strings extract exact YYYY-MM without timezone drift');

    // Test 2: Stepper boundary transitions
    // Dec 2025 -> Jan 2026
    const stepNext = getNextMonthKey('2025-12');
    if (stepNext !== '2026-01') throw new Error(`Test 2 Failed: Dec 2025 next gave ${stepNext}`);
    // Jan 2026 -> Dec 2025
    const stepPrev = getPreviousMonthKey('2026-01');
    if (stepPrev !== '2025-12') throw new Error(`Test 2 Failed: Jan 2026 prev gave ${stepPrev}`);
    console.log('✓ Test 2 Passed: December 2025 <-> January 2026 boundary transitions exact');

    // Test 3: Formatting arbitrary year and month
    const title2030 = formatMonthName('2030-08');
    if (title2030 !== 'ऑगस्ट 2030') throw new Error(`Test 3 Failed: Expected 'ऑगस्ट 2030', got '${title2030}'`);
    const title1995 = formatMonthName('1995-03');
    if (title1995 !== 'मार्च 1995') throw new Error(`Test 3 Failed: Expected 'मार्च 1995', got '${title1995}'`);
    console.log('✓ Test 3 Passed: Arbitrary past and future months/years format with correct Marathi labels');

    // Test 4: Empty month selection returns safe zero totals
    const emptySummary = getMonthSummary('2028-06');
    if (emptySummary.regular.totalIncome !== 0 || emptySummary.regular.totalExpense !== 0 || emptySummary.transactions.length !== 0) {
      throw new Error('Test 4 Failed: Empty month summary did not return zeroed totals');
    }
    console.log('✓ Test 4 Passed: Empty month (2028-06) returns valid zeroed totals without throwing');

    // Test 5: Populate transactions across multiple different years
    // 2024-05
    addIncome({
      date: '2024-05-15',
      category: 'देणगी',
      description: 'May 2024 Donation',
      amount: 1500,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });

    // 2025-05 (Same month, different year)
    addIncome({
      date: '2025-05-15',
      category: 'देणगी',
      description: 'May 2025 Donation',
      amount: 2500,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });

    // 2026-05 (Same month, third year)
    addExpense({
      date: '2026-05-15',
      category: 'पूजा साहित्य',
      description: 'May 2026 Expense',
      amount: 800,
      paymentMode: 'CASH',
      scope: 'REGULAR',
    } as any);

    // Test 6: Verify year changes while month stays selected (Month = 5 (May))
    const s2024 = getMonthSummary('2024-05');
    if (s2024.regular.totalIncome !== 1500 || s2024.regular.totalExpense !== 0) {
      throw new Error(`Test 6 Failed: 2024-05 totals incorrect: Income ${s2024.regular.totalIncome}`);
    }

    const s2025 = getMonthSummary('2025-05');
    if (s2025.regular.totalIncome !== 2500 || s2025.regular.totalExpense !== 0) {
      throw new Error(`Test 6 Failed: 2025-05 totals incorrect: Income ${s2025.regular.totalIncome}`);
    }

    const s2026 = getMonthSummary('2026-05');
    if (s2026.regular.totalIncome !== 0 || s2026.regular.totalExpense !== 800) {
      throw new Error(`Test 6 Failed: 2026-05 totals incorrect: Expense ${s2026.regular.totalExpense}`);
    }
    console.log('✓ Test 6 Passed: Changing year while month stays selected updates totals dynamically');

    console.log('--- ALL EDITABLE MONTH/YEAR TESTS PASSED SUCCESSFULLY ---');
  } finally {
    if (origTxs) setItem('transactions', origTxs);
    if (origMeta) setItem('regularArchivesMeta', origMeta);
  }
}

runTests().catch((e) => {
  console.error('Test execution error:', e);
});
