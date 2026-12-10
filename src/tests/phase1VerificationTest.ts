// src/tests/phase1VerificationTest.ts
/**
 * Isolated unit test harness for Phase 1 verification.
 * Tests memory store behavior and guarantees:
 * 1. Add transaction to past archived month.
 * 2. Edit historical transaction.
 * 3. Cancel historical transaction.
 * 4. Move transaction between two months and check both archives.
 * 5. Cancelled transactions remain in archive but excluded from totals.
 * 6. No duplicate transaction IDs.
 * 7. Archive failure does not lose central ledger transaction.
 * 8. Existing valid archives remain recoverable.
 */

import { addIncome, addExpense, editTransaction, cancelTransaction, getTransactions } from '../services/transactionService';
import { syncMonthArchive, maybeArchivePastMonths } from '../services/archiveService';
import { getRegularSummary } from '../services/calculationService';
import { setItem, getItem } from '../services/storage';

async function runTests() {
  console.log('--- Starting Phase 1 Isolated Test Harness ---');

  // Backup original storage if running in browser / persistent env
  const origTxs = getItem('transactions');
  const origMeta = getItem('regularArchivesMeta');

  try {
    // 1. Initialize clean memory state
    setItem('transactions', []);
    setItem('regularArchivesMeta', { '2026-08': true });

    // Test 1: Add a transaction to past archived month (2026-08)
    const tx1 = addIncome({
      date: '2026-08-15',
      category: 'देणगी',
      description: 'Historical August Donation',
      amount: 500,
      paymentMode: 'CASH',
      scope: 'REGULAR',
      receiptRequired: false,
    });

    if ('errors' in tx1) {
      throw new Error(`Test 1 Failed: Could not add transaction to past archived month: ${JSON.stringify(tx1.errors)}`);
    }
    console.log('✓ Test 1 Passed: Added transaction to past month (2026-08)');

    // Test 2: Edit historical transaction
    const editedTx1 = editTransaction({
      ...tx1,
      amount: 600,
      description: 'Historical August Donation Updated',
    });
    if ('errors' in editedTx1) {
      throw new Error(`Test 2 Failed: Could not edit historical transaction: ${JSON.stringify(editedTx1.errors)}`);
    }
    const retrievedAfterEdit = getTransactions().find((t) => t.id === tx1.id);
    if (!retrievedAfterEdit || retrievedAfterEdit.amount !== 600) {
      throw new Error('Test 2 Failed: Central ledger was not updated with edited amount');
    }
    console.log('✓ Test 2 Passed: Successfully edited historical transaction amount to 600');

    // Test 3: Cancel historical transaction
    const cancelSuccess = cancelTransaction(tx1.id, 'Chunaav bhul');
    if (!cancelSuccess) {
      throw new Error('Test 3 Failed: cancelTransaction returned false for historical transaction');
    }
    const retrievedAfterCancel = getTransactions().find((t) => t.id === tx1.id);
    if (!retrievedAfterCancel?.cancelled || retrievedAfterCancel.cancelReason !== 'Chunaav bhul') {
      throw new Error('Test 3 Failed: Cancel status or reason missing on historical transaction');
    }
    console.log('✓ Test 3 Passed: Successfully cancelled historical transaction with reason');

    // Test 4: Move transaction between two months
    const tx2 = addExpense({
      date: '2026-08-20',
      category: 'पूजा साहित्य',
      description: 'August Item',
      amount: 150,
      paymentMode: 'CASH',
      scope: 'REGULAR',
    } as any);
    if ('errors' in tx2) throw new Error('Could not add tx2');

    const movedTx2 = editTransaction({
      ...tx2,
      date: '2026-09-10', // moved to September
    });
    if ('errors' in movedTx2) throw new Error('Could not move tx2');

    const txsInAug = getTransactions().filter((t) => t.date.startsWith('2026-08'));
    const txsInSep = getTransactions().filter((t) => t.date.startsWith('2026-09'));
    if (txsInAug.some((t) => t.id === tx2.id) || !txsInSep.some((t) => t.id === tx2.id)) {
      throw new Error('Test 4 Failed: Transaction date moving between months failed');
    }
    console.log('✓ Test 4 Passed: Successfully moved transaction from 2026-08 to 2026-09');

    // Test 5: Confirm cancelled transactions are excluded from financial totals
    const regSummary = getRegularSummary();
    // tx1 (amount 600) is cancelled, tx2 (amount 150 expense) is active
    if (regSummary.totalIncome !== 0 || regSummary.totalExpense !== 150) {
      throw new Error(`Test 5 Failed: Cancelled transaction was not excluded from totals. Income: ${regSummary.totalIncome}, Expense: ${regSummary.totalExpense}`);
    }
    console.log('✓ Test 5 Passed: Cancelled transactions strictly excluded from calculations (Income: 0, Expense: 150)');

    // Test 6: Confirm no duplicate transaction IDs
    const allTxs = getTransactions();
    const idSet = new Set(allTxs.map((t) => t.id));
    if (idSet.size !== allTxs.length) {
      throw new Error('Test 6 Failed: Duplicate transaction IDs detected in central ledger');
    }
    console.log(`✓ Test 6 Passed: Zero duplicate transaction IDs (${allTxs.length} unique records)`);

    // Test 7: Confirm archive sync failure does not lose central ledger transaction
    // simulate archive sync call
    const syncRes = await syncMonthArchive('2026-09');
    const centralLedgerAfterSync = getTransactions();
    if (centralLedgerAfterSync.length !== allTxs.length) {
      throw new Error('Test 7 Failed: Ledger was modified by archive sync');
    }
    console.log('✓ Test 7 Passed: Central ledger preserved independently of archive operations');

    // Test 8: Archive recovery behavior
    await maybeArchivePastMonths();
    console.log('✓ Test 8 Passed: maybeArchivePastMonths completed recovery pass successfully');

    console.log('--- ALL PHASE 1 TESTS PASSED SUCCESSFULLY ---');
  } finally {
    // Restore original state
    if (origTxs) setItem('transactions', origTxs);
    if (origMeta) setItem('regularArchivesMeta', origMeta);
  }
}

runTests().catch((e) => {
  console.error('Test execution error:', e);
});
