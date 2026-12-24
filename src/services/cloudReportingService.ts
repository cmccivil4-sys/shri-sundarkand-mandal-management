import type { ExpenseTransaction, IncomeTransaction, PaymentMode, Program, Summary } from '../types/Transaction';
import { getActiveMandalContext, listLedgerTransactions, toExpenseTransaction, toIncomeTransaction, type LedgerRow, type MandalRole } from './supabaseLedgerService';
import { supabase } from '../lib/supabase';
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
  transactions: CloudTransaction[];
}
export interface CloudFinancialSnapshot {
  mandalId: string;
  role: MandalRole;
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

export function buildCloudMonthSummary(rows: CloudTransaction[], monthKey: string): CloudMonthSummary {
  const transactions = rows.filter(row => row.date?.slice(0, 7) === monthKey);
  const regular = transactions.filter(row => row.scope === 'REGULAR');
  const program = transactions.filter(row => row.scope === 'PROGRAM');
  return {
    monthKey,
    regular: summarize(regular),
    program: summarize(program),
    consolidated: summarize(transactions),
    transactions: [...transactions].sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
  };
}

export function buildCloudLifetimeSummary(rows: CloudTransaction[]) {
  const regular = rows.filter(row => row.scope === 'REGULAR');
  const program = rows.filter(row => row.scope === 'PROGRAM');
  return { regular: summarize(regular), program: summarize(program), consolidated: summarize(rows) };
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


export interface MemberDashboardSummary {
  mandal_name: string;
  currency_symbol: string;
  current_month: string;
  current_summary: {
    regular_income: number | string;
    regular_expense: number | string;
    program_income: number | string;
    program_expense: number | string;
  };
  lifetime_summary: {
    regular_income: number | string;
    regular_expense: number | string;
    program_income: number | string;
    program_expense: number | string;
  };
}

export interface UserDashboardEvent {
  id: string;
  name: string;
  date: string;
  description?: string | null;
  abstract?: string | null;
  imageUrl?: string | null;
  status: string;
}
export interface UserDashboardOverview {
  mandalId: string;
  role: 'user';
  mandalName: string;
  currencySymbol: string;
  financialsHidden: true;
  upcomingEvents: UserDashboardEvent[];
}

/** User dashboard intentionally contains no financial totals. */
export async function loadUserDashboardOverview(): Promise<UserDashboardOverview> {
  const { role } = await getActiveMandalContext();
  if (role !== 'user') throw new Error('ही माहिती सामान्य User खात्यांसाठी आहे.');
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('get_dashboard_overview');
  if (error) throw error;
  if (!data || typeof data !== 'object' || data.financialsHidden !== true) {
    throw new Error('User Dashboard privacy response is invalid.');
  }
  return data as UserDashboardOverview;
}

/** Fetches aggregate-only dashboard values for ordinary members. */
export async function loadMemberDashboardSummary(): Promise<MemberDashboardSummary> {
  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'member') throw new Error('ही माहिती सामान्य User खात्यांसाठी आहे.');
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('get_member_dashboard_summary', { p_mandal_id: mandalId });
  if (error) throw error;
  if (!data || typeof data !== 'object') throw new Error('डॅशबोर्ड सारांश उपलब्ध नाही.');
  return data as MemberDashboardSummary;
}
