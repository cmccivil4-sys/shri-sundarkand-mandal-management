// src/services/calculationService.ts
import { IncomeTransaction, ExpenseTransaction, BaseTransaction, AccountingScope, PaymentMode, Summary } from '../types/Transaction';
import { getTransactions } from './transactionService';
import { getPrograms } from './programService';
import { getMonthKey } from '../utils/date';

export interface HistoricalMonthItem {
  monthKey: string;
  regularIncome: number;
  regularExpense: number;
  regularBalance: number;
  programIncome: number;
  programExpense: number;
  programBalance: number;
  consolidatedIncome: number;
  consolidatedExpense: number;
  consolidatedBalance: number;
  activeCount: number;
  cancelledCount: number;
  totalCount: number;
  isArchived: boolean;
}

/**
 * Returns a list of all distinct months that have at least one transaction
 * recorded in the central LocalStorage ledger (including active and cancelled).
 * Sorted chronologically descending (newest month first: e.g. 2026-11, 2026-10, 2025-12).
 * If the central ledger is completely empty, returns an empty array.
 */
export function getDistinctMonthKeys(): string[] {
  const all = getTransactions();
  const keys = new Set<string>();

  for (const t of all) {
    if (t.date) {
      try {
        keys.add(getMonthKey(t.date));
      } catch {}
    }
  }

  // Sort descending: e.g. "2026-11", "2026-05", "2025-12"
  return Array.from(keys).sort((a, b) => b.localeCompare(a));
}

/**
 * Returns all distinct years present in the transaction ledger.
 * Sorted descending (newest year first).
 * Includes the current year if no transactions exist.
 */
export function getDistinctYears(): number[] {
  const all = getTransactions();
  const currentYear = new Date().getFullYear();
  const years = new Set<number>();
  years.add(currentYear);

  for (const t of all) {
    if (t.date) {
      try {
        const [y] = t.date.split('-').map(Number);
        if (!isNaN(y) && y > 1900) {
          years.add(y);
        }
      } catch {}
    }
  }

  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Returns summary records for all months that have recorded transactions.
 */
export function getAllHistoricalMonthlyRecords(readyMeta: Record<string, boolean> = {}): HistoricalMonthItem[] {
  const monthKeys = getDistinctMonthKeys();
  return monthKeys.map((mKey) => {
    const summary = getMonthSummary(mKey);
    return {
      monthKey: mKey,
      regularIncome: summary.regular.totalIncome,
      regularExpense: summary.regular.totalExpense,
      regularBalance: summary.regular.balance,
      programIncome: summary.program.totalIncome,
      programExpense: summary.program.totalExpense,
      programBalance: summary.program.balance,
      consolidatedIncome: summary.consolidated.totalIncome,
      consolidatedExpense: summary.consolidated.totalExpense,
      consolidatedBalance: summary.consolidated.balance,
      activeCount: summary.consolidated.activeCount,
      cancelledCount: summary.consolidated.cancelledCount,
      totalCount: summary.consolidated.transactionCount,
      isArchived: !!readyMeta[mKey],
    };
  });
}

export interface MonthScopedSummary {
  monthKey: string;
  regular: Summary & { transactionCount: number; activeCount: number; cancelledCount: number };
  program: Summary & { transactionCount: number; activeCount: number; cancelledCount: number };
  consolidated: Summary & { transactionCount: number; activeCount: number; cancelledCount: number };
  transactions: (IncomeTransaction | ExpenseTransaction)[];
}

/**
 * Filter out cancelled transactions.
 */
function activeTransactions(): (IncomeTransaction | ExpenseTransaction)[] {
  return getTransactions().filter((t) => !(t as BaseTransaction).cancelled);
}

/**
 * Generic aggregation helper.
 */
function aggregate(transactions: (IncomeTransaction | ExpenseTransaction)[]): Summary {
  const byPaymentMode: Record<PaymentMode, { income: number; expense: number }> = {
    CASH: { income: 0, expense: 0 },
    BANK: { income: 0, expense: 0 },
    UPI: { income: 0, expense: 0 },
  };
  let totalIncome = 0;
  let totalExpense = 0;

  transactions.forEach((t) => {
    if (t.amount <= 0) return; // safeguard
    if ((t as IncomeTransaction).receiptRequired !== undefined) {
      // This is an income transaction
      totalIncome += t.amount;
      byPaymentMode[t.paymentMode].income += t.amount;
    } else {
      // Expense transaction
      totalExpense += t.amount;
      byPaymentMode[t.paymentMode].expense += t.amount;
    }
  });

  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    byPaymentMode,
  };
}

/**
 * Summary for Regular Mandal accounting (scope === 'REGULAR').
 */
export function getRegularSummary(): Summary {
  const regularTx = activeTransactions().filter((t) => t.scope === 'REGULAR');
  return aggregate(regularTx);
}

/**
 * Summary for a specific Program (by programId).
 */
export function getProgramSummary(programId: string): Summary {
  const progTx = activeTransactions().filter(
    (t) => t.scope === 'PROGRAM' && t.programId === programId,
  );
  return aggregate(progTx);
}

/**
 * Summaries for all programs – returns a map keyed by program id.
 */
export function getAllProgramSummaries(): Record<string, Summary> {
  const programs = getPrograms();
  const map: Record<string, Summary> = {};
  programs.forEach((p) => {
    map[p.id] = getProgramSummary(p.id);
  });
  return map;
}

/**
 * Consolidated summary (Regular + all Programs).
 */
export function getConsolidatedSummary(): Summary {
  const allTx = activeTransactions();
  return aggregate(allTx);
}

/**
 * Summary for a specific month (defaults to current month in Asia/Kolkata timezone).
 * Strictly filters by monthKey (YYYY-MM), segregates Regular and Program scopes,
 * and excludes cancelled transactions from all balance calculations while reporting counts.
 */
function safeGetMonthKey(date?: string): string | null {
  if (!date) return null;
  try {
    return getMonthKey(date);
  } catch {
    return null;
  }
}

export function getProgramSummaryForMonth(programId: string, targetMonthKey?: string): Summary {
  const monthKey = targetMonthKey ?? getMonthKey(new Date());
  const all = getTransactions();
  const monthTxs = all.filter((t) => safeGetMonthKey(t.date) === monthKey && t.scope === 'PROGRAM' && t.programId === programId && !(t as BaseTransaction).cancelled);
  return aggregate(monthTxs);
}

export function getAllProgramSummariesForMonth(targetMonthKey?: string): Record<string, Summary> {
  const programs = getPrograms();
  const map: Record<string, Summary> = {};
  programs.forEach((p) => {
    map[p.id] = getProgramSummaryForMonth(p.id, targetMonthKey);
  });
  return map;
}

export function getMonthSummary(targetMonthKey?: string): MonthScopedSummary {
  const monthKey = targetMonthKey ?? getMonthKey(new Date());
  const all = getTransactions();

  // Transactions belonging to this month (including active and cancelled)
  const monthTxs = all.filter((t) => safeGetMonthKey(t.date) === monthKey);

  const regularAll = monthTxs.filter((t) => t.scope === 'REGULAR');
  const regularActive = regularAll.filter((t) => !(t as BaseTransaction).cancelled);
  const regularCancelled = regularAll.length - regularActive.length;
  const regularAgg = aggregate(regularActive);

  const programAll = monthTxs.filter((t) => t.scope === 'PROGRAM');
  const programActive = programAll.filter((t) => !(t as BaseTransaction).cancelled);
  const programCancelled = programAll.length - programActive.length;
  const programAgg = aggregate(programActive);

  const consolidatedActive = monthTxs.filter((t) => !(t as BaseTransaction).cancelled);
  const consolidatedCancelled = monthTxs.length - consolidatedActive.length;
  const consolidatedAgg = aggregate(consolidatedActive);

  return {
    monthKey,
    regular: {
      ...regularAgg,
      transactionCount: regularAll.length,
      activeCount: regularActive.length,
      cancelledCount: regularCancelled,
    },
    program: {
      ...programAgg,
      transactionCount: programAll.length,
      activeCount: programActive.length,
      cancelledCount: programCancelled,
    },
    consolidated: {
      ...consolidatedAgg,
      transactionCount: monthTxs.length,
      activeCount: consolidatedActive.length,
      cancelledCount: consolidatedCancelled,
    },
    transactions: monthTxs,
  };
}
