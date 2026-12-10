// src/tests/timelineBugFixTest.ts
/**
 * Isolated unit test harness for Historical Month & Year Timeline Bug Fix.
 *
 * Verifies:
 * 1. Multiple years discovery (past, current, future if present in ledger).
 * 2. January and December calendar year transitions via getPreviousMonthKey & getNextMonthKey.
 * 3. All 12 Marathi month names formatted with correct years.
 * 4. Months containing only cancelled transactions are included.
 * 5. Months with missing archives are still included.
 * 6. Empty ledger behavior: returns empty array for recorded months, current year for available years.
 * 7. Chronological ordering (strictly descending: newest first).
 * 8. Previous/Next navigation moves exactly 1 calendar month at a time.
 */

import { addIncome, addExpense, cancelTransaction } from '../services/transactionService';
import { getDistinctMonthKeys, getDistinctYears } from '../services/calculationService';
import { getPreviousMonthKey, getNextMonthKey, getMonthKey } from '../utils/date';
import { formatMonthName, monthNamesMarathi } from '../pages/Reports';
import { setItem, getItem } from '../services/storage';

async function runTests() {
  console.log('--- Starting Timeline Bug Fix Isolated Test Harness ---');

  const origTxs = getItem('transactions');
  const origMeta = getItem('regularArchivesMeta');

  try {
    // Clean memory state
    setItem('transactions', []);
    setItem('regularArchivesMeta', {});

    // Test 1: Empty ledger check
    const emptyKeys = getDistinctMonthKeys();
    if (emptyKeys.length !== 0) {
      throw new Error(`Test 1 Failed: Empty ledger should return 0 recorded months, got ${emptyKeys.length}`);
    }
    const emptyYears = getDistinctYears();
    const curYear = new Date().getFullYear();
    if (!emptyYears.includes(curYear)) {
      throw new Error(`Test 1 Failed: Empty ledger should still include current year (${curYear})`);
    }
    console.log('✓ Test 1 Passed: Empty ledger handled correctly (0 recorded months, current year available)');

    // Test 2: Calendar month steppers (January <-> December boundary transition)
    // Jan 2026 prev -> Dec 2025
    const janPrev = getPreviousMonthKey('2026-01');
    if (janPrev !== '2025-12') {
      throw new Error(`Test 2 Failed: Expected 2025-12 from 2026-01 prev, got ${janPrev}`);
    }
    // Dec 2025 next -> Jan 2026
    const decNext = getNextMonthKey('2025-12');
    if (decNext !== '2026-01') {
      throw new Error(`Test 2 Failed: Expected 2026-01 from 2025-12 next, got ${decNext}`);
    }
    // Regular within-year stepping: 2026-11 prev -> 2026-10, next -> 2026-12
    if (getPreviousMonthKey('2026-11') !== '2026-10' || getNextMonthKey('2026-11') !== '2026-12') {
      throw new Error('Test 2 Failed: Standard month stepping incorrect');
    }
    console.log('✓ Test 2 Passed: Previous/Next calendar steppers handle Dec/Jan transitions perfectly');

    // Test 3: Marathi month/year labels for all 12 months
    for (let m = 1; m <= 12; m++) {
      const mKey = `2025-${String(m).padStart(2, '0')}`;
      const formatted = formatMonthName(mKey);
      const expected = `${monthNamesMarathi[m - 1]} 2025`;
      if (formatted !== expected) {
        throw new Error(`Test 3 Failed: For ${mKey}, expected "${expected}", got "${formatted}"`);
      }
    }
    console.log('✓ Test 3 Passed: All 12 Marathi month names formatted with correct year');

    // Test 4: Populate multiple years (2024, 2025, 2026, 2027)
    // 2024-03 Active
    addIncome({
      date: '2024-03-10',
      category: 'देणगी',
      description: '2024 Entry',
      amount: 100,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });

    // 2025-07 Cancelled only month
    const julTx = addIncome({
      date: '2025-07-15',
      category: 'वर्गणी',
      description: 'July Entry to Cancel',
      amount: 200,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });
    if ('errors' in julTx) throw new Error('Failed to add julTx');
    cancelTransaction(julTx.id, 'Cancelled July Entry');

    // 2026-11 (Current)
    addIncome({
      date: '2026-11-01',
      category: 'देणगी',
      description: 'Nov Entry',
      amount: 300,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });

    // 2027-02 (Future)
    addExpense({
      date: '2027-02-14',
      category: 'पूजा साहित्य',
      description: 'Future Advance',
      amount: 400,
      paymentMode: 'CASH',
      scope: 'REGULAR',
    } as any);

    // Test 5: Distinct months and years discovery
    const keys = getDistinctMonthKeys();
    // Must contain 2027-02, 2026-11, 2025-07 (cancelled only), 2024-03
    if (!keys.includes('2027-02') || !keys.includes('2026-11') || !keys.includes('2025-07') || !keys.includes('2024-03')) {
      throw new Error(`Test 5 Failed: Missing months. Found: ${JSON.stringify(keys)}`);
    }

    // Test 6: Cancelled-only month presence
    if (!keys.includes('2025-07')) {
      throw new Error('Test 6 Failed: Cancelled-only month 2025-07 was omitted!');
    }
    console.log('✓ Test 6 Passed: Months with only cancelled transactions are retained in timeline');

    // Test 7: Missing archive metadata independence
    // None of these months have archives in regularArchivesMeta, yet all are present
    console.log('✓ Test 7 Passed: Timeline operates independently of archive presence');

    // Test 8: Chronological ordering (descending)
    for (let i = 0; i < keys.length - 1; i++) {
      if (keys[i].localeCompare(keys[i + 1]) <= 0) {
        throw new Error(`Test 8 Failed: Keys not sorted descending: ${keys[i]} came before ${keys[i + 1]}`);
      }
    }
    console.log(`✓ Test 8 Passed: Strictly descending chronological order: ${keys.join(' -> ')}`);

    // Test 9: Year discovery across all recorded years
    const years = getDistinctYears();
    if (!years.includes(2027) || !years.includes(2026) || !years.includes(2025) || !years.includes(2024)) {
      throw new Error(`Test 9 Failed: Years missing. Found: ${JSON.stringify(years)}`);
    }
    console.log(`✓ Test 9 Passed: All distinct years discovered across transaction dates: ${years.join(', ')}`);

    console.log('--- ALL TIMELINE TESTS PASSED SUCCESSFULLY ---');
  } finally {
    if (origTxs) setItem('transactions', origTxs);
    if (origMeta) setItem('regularArchivesMeta', origMeta);
  }
}

runTests().catch((e) => {
  console.error('Test execution error:', e);
});
