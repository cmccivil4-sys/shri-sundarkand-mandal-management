import type { ExpenseTransaction, IncomeTransaction, PaymentMode, Program, Summary } from '../types/Transaction';
import {
  summarizeByDepartment,
  type AccountingDepartment,
  type DepartmentFinancialSummary,
} from './departments';

export type CloudTransaction = (IncomeTransaction | ExpenseTransaction) & {
  txType: 'INCOME' | 'EXPENSE';
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedAt?: string;
  approvedBy?: string;
  payer?: string;
  vendor?: string;
};

export interface CloudScopedSummary extends Summary {
  transactionCount: number;
  activeCount: number;
  cancelledCount: number;
  pendingCount: number;
  rejectedCount: number;
}

export interface CloudMonthSummary {
  monthKey: string;
  regular: CloudScopedSummary;
  program: CloudScopedSummary;
  closedProgram: CloudScopedSummary;
  consolidated: CloudScopedSummary;
  byDepartment: Record<AccountingDepartment, DepartmentFinancialSummary>;
  transactions: CloudTransaction[];
}

const emptyPayment = (): Record<PaymentMode, { income: number; expense: number }> => ({
  CASH: { income: 0, expense: 0 },
  BANK: { income: 0, expense: 0 },
  UPI: { income: 0, expense: 0 },
});

function summarize(rows: CloudTransaction[]): CloudScopedSummary {
  const totals = { totalIncome: 0, totalExpense: 0, balance: 0, byPaymentMode: emptyPayment() };
  const included = rows.filter((row) => !row.cancelled && row.approvalStatus === 'APPROVED' && row.amount > 0);
  for (const row of included) {
    if (row.txType === 'INCOME') {
      totals.totalIncome += row.amount;
      totals.byPaymentMode[row.paymentMode].income += row.amount;
    } else {
      totals.totalExpense += row.amount;
      totals.byPaymentMode[row.paymentMode].expense += row.amount;
    }
  }
  totals.balance = totals.totalIncome - totals.totalExpense;
  return {
    ...totals,
    transactionCount: rows.length,
    activeCount: included.length,
    cancelledCount: rows.filter((row) => !!row.cancelled).length,
    pendingCount: rows.filter((row) => !row.cancelled && row.approvalStatus === 'PENDING').length,
    rejectedCount: rows.filter((row) => !row.cancelled && row.approvalStatus === 'REJECTED').length,
  };
}

function splitProgramRows(
  rows: CloudTransaction[],
  programs?: ReadonlyArray<Pick<Program, 'id' | 'status'>>
): { activeProgram: CloudTransaction[]; closedProgram: CloudTransaction[] } {
  const closedProgramIds = new Set(
    (programs ?? []).filter((p) => p.status === 'COMPLETED').map((p) => p.id)
  );
  const programRows = rows.filter((row) => row.scope === 'PROGRAM');
  const activeProgram: CloudTransaction[] = [];
  const closedProgram: CloudTransaction[] = [];
  for (const row of programRows) {
    if (row.programId && closedProgramIds.has(row.programId)) {
      closedProgram.push(row);
    } else {
      activeProgram.push(row);
    }
  }
  return { activeProgram, closedProgram };
}

export function buildCloudMonthSummary(
  rows: CloudTransaction[],
  monthKey: string,
  programs?: ReadonlyArray<Pick<Program, 'id' | 'status'>>
): CloudMonthSummary {
  const transactions = rows.filter((row) => row.date?.slice(0, 7) === monthKey);
  const regular = transactions.filter((row) => row.scope === 'REGULAR');
  const { activeProgram, closedProgram } = splitProgramRows(transactions, programs);
  return {
    monthKey,
    regular: summarize(regular),
    program: summarize(activeProgram),
    closedProgram: summarize(closedProgram),
    consolidated: summarize(transactions),
    byDepartment: summarizeByDepartment(transactions),
    transactions: [...transactions].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    ),
  };
}

export function buildCloudLifetimeSummary(
  rows: CloudTransaction[],
  programs?: ReadonlyArray<Pick<Program, 'id' | 'status'>>
) {
  const regular = rows.filter((row) => row.scope === 'REGULAR');
  const { activeProgram, closedProgram } = splitProgramRows(rows, programs);
  return {
    regular: summarize(regular),
    program: summarize(activeProgram),
    closedProgram: summarize(closedProgram),
    consolidated: summarize(rows),
    byDepartment: summarizeByDepartment(rows),
  };
}
