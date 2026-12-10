// Simple verification script for archive guards (node environment)
import { addIncome, addExpense, editTransaction, cancelTransaction, getTransactions } from '../services/transactionService';
import { maybeArchivePastMonths } from '../services/archiveService';
import { getMonthKey } from '../utils/date';
import { setItem, getItem } from '../services/storage';

function resetStorage() {
  // clear transactions and ready meta
  setItem('transactions', []);
  setItem('regularArchivesMeta', {});
}

async function run() {
  resetStorage();
  // Create a transaction in March 2023 (open month)
  const openDate = '2023-03-15';
  const openMonth = getMonthKey(openDate);
  const result1 = addIncome({
    date: openDate,
    category: 'Test',
    description: 'open',
    amount: 100,
    paymentMode: 'CASH',
    scope: 'REGULAR',
    receiptRequired: false,
  });
  console.log('addIncome open month', result1);

  // Simulate archiving March 2023 by marking READY
  const meta = getItem<Record<string, boolean>>('regularArchivesMeta') ?? {};
  meta[openMonth] = true;
  setItem('regularArchivesMeta', meta);

  // Attempt to add regular transaction in READY month
  const result2 = addExpense({
    date: openDate,
    category: 'Test',
    description: 'blocked',
    amount: 50,
    paymentMode: 'CASH',
    scope: 'REGULAR',
    receiptRequired: false,
  } as any);
  console.log('addExpense READY month should error', result2);

  // Add program transaction in READY month (should succeed)
  const progResult = addIncome({
    date: openDate,
    category: 'Prog',
    description: 'prog',
    amount: 200,
    paymentMode: 'CASH',
    scope: 'PROGRAM',
    receiptRequired: false,
    programId: 'prog1',
  });
  console.log('addIncome PROGRAM in READY month', progResult);

  // Edit original regular transaction (which is now in READY month) attempt change description
  if (typeof result1 !== 'object' || 'errors' in result1) return;
  const editRes = editTransaction({ ...result1, description: 'edited' });
  console.log('editTransaction REGULAR in READY month', editRes);

  // Edit transaction to move to READY month (from open to same month - already ready)
  const newDate = '2023-03-20'; // same ready month
  const editMove = editTransaction({
    ...result1,
    date: newDate,
  });
  console.log('editTransaction move to READY month', editMove);

  // Cancel REGULAR transaction in READY month
  const cancelRes = cancelTransaction(result1.id, 'test');
  console.log('cancelTransaction READY month', cancelRes);

  // Add a non‑archived regular transaction for cancel test
  const otherDate = '2023-04-10';
  const other = addExpense({
    date: otherDate,
    category: 'Test',
    description: 'to cancel',
    amount: 30,
    paymentMode: 'CASH',
    scope: 'REGULAR',
    receiptRequired: false,
  } as any);
  if (typeof other !== 'object' || 'errors' in other) return;
  const cancelOk = cancelTransaction(other.id, 'user canceled');
  console.log('cancelTransaction open month', cancelOk);
  console.log('after cancel transaction', getTransactions().find(t => t.id === other.id));
}

run();
