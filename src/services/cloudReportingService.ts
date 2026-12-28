import type { Program } from '../types/Transaction';
import { getActiveMandalContext, listLedgerTransactions, toExpenseTransaction, toIncomeTransaction, type LedgerRow } from './supabaseLedgerService';
import { listCloudPrograms } from './cloudProgramService';
import { getCloudSettings } from './cloudSettingsService';
import {
  buildCloudLifetimeSummary,
  buildCloudMonthSummary,
  type CloudMonthSummary,
  type CloudScopedSummary,
  type CloudTransaction,
} from '../utils/reportingSummary';

export {
  buildCloudLifetimeSummary,
  buildCloudMonthSummary,
  type CloudMonthSummary,
  type CloudScopedSummary,
  type CloudTransaction,
};

export interface CloudFinancialSnapshot {
  mandalId: string;
  role: 'admin' | 'sub_admin' | 'member' | 'user';
  transactions: CloudTransaction[];
  programs: Program[];
  settings: Awaited<ReturnType<typeof getCloudSettings>>;
  monthKeys: string[];
}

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
    monthKeys: [...new Set(transactions.map((row) => row.date.slice(0, 7)).filter(Boolean))].sort((a, b) =>
      b.localeCompare(a)
    ),
  };
}
