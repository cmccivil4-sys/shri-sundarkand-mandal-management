import type { DepartmentKey, ExpenseTransaction, IncomeTransaction, PaymentMode, Program, Summary } from '../types/Transaction';
import { DEPARTMENTS, DEFAULT_DEPARTMENT } from '../utils/departments';
import { getActiveMandalContext, listLedgerTransactions, toExpenseTransaction, toIncomeTransaction, type LedgerRow } from './supabaseLedgerService';
import { listCloudPrograms } from './cloudProgramService';
import { getCloudSettings } from './cloudSettingsService';

export type CloudTransaction = (IncomeTransaction | ExpenseTransaction) & {
  txType: 'INCOME' | 'EXPENSE';
  approvalStatus: LedgerRow['approval_status'];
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
  consolidated: CloudScopedSummary;
  departments: Record<DepartmentKey, CloudScopedSummary>;
  transactions: CloudTransaction[];
}
export interface CloudFinancialSnapshot {
  mandalId: string;
  role: 'admin' | 'sub_admin' | 'member' | 'user';
  transactions: CloudTransaction[];
  programs: Program[];
  settings: Awaited<ReturnType<typeof getCloudSettings>>;
  monthKeys: string[];
}

const emptyPayment = (): Record<PaymentMode, { income: number; expense: number }> => ({
  CASH: { income: 0, expense: 0 },
  BANK: { income: 0, expense: 0 },
  UPI: { income: 0, expense: 0 },
});

function mapRow(row: LedgerRow): CloudTransaction {
  const base = row.tx_type === 'INCOME' ? toIncomeTransaction(row) : toExpenseTransaction(row);
  return {
    ...base,
    txType: row.tx_type,
    department: row.scope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : (row.department ?? DEFAULT_DEPARTMENT),
    approvalStatus: row.approval_status,
    approvedAt: row.approved_at ?? undefined,
    approvedBy: row.approved_by ?? undefined,
    ...(row.tx_type === 'INCOME' ? { payer: row.payer ?? undefined } : { vendor: row.vendor ?? undefined }),
  } as CloudTransaction;
}

function summarize(rows: CloudTransaction[]): CloudScopedSummary {
  const totals = { totalIncome: 0, totalExpense: 0, balance: 0, byPaymentMode: emptyPayment() };
  const included = rows.filter(row => !row.cancelled && row.approvalStatus === 'APPROVED' && row.amount > 0);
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
    cancelledCount: rows.filter(row => !!row.cancelled).length,
    pendingCount: rows.filter(row => !row.cancelled && row.approvalStatus === 'PENDING').length,
    rejectedCount: rows.filter(row => !row.cancelled && row.approvalStatus === 'REJECTED').length,
  };
}

function summarizeDepartments(rows: CloudTransaction[]): Record<DepartmentKey, CloudScopedSummary> {
  return Object.fromEntries(
    DEPARTMENTS.map((department) => [
      department.key,
      summarize(rows.filter((row) =>
        (row.scope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : (row.department ?? DEFAULT_DEPARTMENT)) === department.key
      )),
    ])
  ) as Record<DepartmentKey, CloudScopedSummary>;
}

export function buildCloudMonthSummary(rows: CloudTransaction[], monthKey: string): CloudMonthSummary {
  const transactions = rows.filter(row => row.date?.slice(0, 7) === monthKey);
  const regular = transactions.filter(row => row.scope === 'REGULAR');
  const program = transactions.filter(row => row.scope === 'PROGRAM');
  return {
    monthKey,
    regular: summarize(regular),
    program: summarize(program),
    consolidated: summarize(transactions),
    departments: summarizeDepartments(transactions),
    transactions: [...transactions].sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
  };
}

export function buildCloudLifetimeSummary(rows: CloudTransaction[]) {
  const regular = rows.filter(row => row.scope === 'REGULAR');
  const program = rows.filter(row => row.scope === 'PROGRAM');
  return { regular: summarize(regular), program: summarize(program), consolidated: summarize(rows), departments: summarizeDepartments(rows) };
}

export async function loadCloudFinancialSnapshot(): Promise<CloudFinancialSnapshot> {
  const [context, rows, programs, settings] = await Promise.all([
    getActiveMandalContext(),
    listLedgerTransactions(),
    listCloudPrograms(),
    getCloudSettings(),
  ]);
  const transactions = rows.map(mapRow);
  return {
    mandalId: context.mandalId,
    role: context.role,
    transactions,
    programs,
    settings,
    monthKeys: [...new Set(transactions.map(row => row.date.slice(0, 7)).filter(Boolean))].sort((a,b) => b.localeCompare(a)),
  };
}
