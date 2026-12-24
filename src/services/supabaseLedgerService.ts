import { supabase } from '../lib/supabase';
import type { AccountingScope, PaymentMode, IncomeTransaction, ExpenseTransaction } from '../types/Transaction';

export type LedgerRow = {
  id: string; mandal_id: string; tx_type: 'INCOME' | 'EXPENSE'; date: string;
  category: string; description: string; amount: number | string; payment_mode: PaymentMode;
  scope: AccountingScope; program_id: string | null; notes: string | null;
  created_by: string | null; created_at: string; updated_at: string;
  cancelled: boolean; cancel_reason: string | null; receipt_number: string | null;
  receipt_required: boolean; payer: string | null; reference_number: string | null;
  vendor: string | null; voucher_number: string | null; document_ref: string | null;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED'; approved_by: string | null;
  approved_at: string | null; approval_notes: string | null;
};

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

export type MandalRole = 'admin' | 'sub_admin' | 'member' | 'user';

export async function getActiveMandalContext(): Promise<{ mandalId: string; role: MandalRole }> {
  const db = client();
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) throw new Error('Please sign in.');

  const { data, error } = await db.rpc('get_current_mandal_context');
  if (error) throw error;
  const context = Array.isArray(data) ? data[0] : data;
  if (!context?.mandal_id || !['admin', 'sub_admin', 'member', 'user'].includes(context.role)) {
    throw new Error('Mandal access is not approved for this account.');
  }
  return { mandalId: context.mandal_id, role: context.role as MandalRole };
}

export async function getActiveMandalId(): Promise<string> {
  return (await getActiveMandalContext()).mandalId;
}

export async function listLedgerTransactions(): Promise<LedgerRow[]> {
  const db = client();
  const { mandalId } = await getActiveMandalContext();
  const { data, error } = await db.from('transactions').select('*')
    .eq('mandal_id', mandalId).order('date', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as LedgerRow[];
}

export function toIncomeTransaction(row: LedgerRow): IncomeTransaction {
  return {
    id: row.id, date: row.date, category: row.category, description: row.description,
    amount: Number(row.amount), paymentMode: row.payment_mode, scope: row.scope,
    programId: row.program_id ?? undefined, notes: row.notes ?? undefined,
    createdAt: row.created_at, updatedAt: row.updated_at, cancelled: row.cancelled,
    cancelReason: row.cancel_reason ?? undefined, payer: row.payer ?? undefined,
    referenceNumber: row.reference_number ?? undefined, receiptRequired: !!row.receipt_required,
    receiptNumber: row.receipt_number ?? undefined,
  };
}

export function toExpenseTransaction(row: LedgerRow): ExpenseTransaction {
  return {
    id: row.id, date: row.date, category: row.category, description: row.description,
    amount: Number(row.amount), paymentMode: row.payment_mode, scope: row.scope,
    programId: row.program_id ?? undefined, notes: row.notes ?? undefined,
    createdAt: row.created_at, updatedAt: row.updated_at, cancelled: row.cancelled,
    cancelReason: row.cancel_reason ?? undefined, vendor: row.vendor ?? undefined,
    voucherNumber: row.voucher_number ?? undefined, documentRef: row.document_ref ?? undefined,
  };
}

function rowFromRpc(data: unknown): LedgerRow {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') throw new Error('Supabase returned an empty transaction response.');
  return row as LedgerRow;
}

type TransactionInput = {
  date: string; category: string; description: string; amount: number;
  paymentMode: PaymentMode; scope: AccountingScope; programId?: string;
  notes?: string; payer?: string; referenceNumber?: string; receiptRequired?: boolean;
  vendor?: string; voucherNumber?: string; documentRef?: string;
};

export async function createAdminTransaction(input: TransactionInput & { txType: 'INCOME' | 'EXPENSE' }): Promise<LedgerRow> {
  const db = client();
  const { mandalId } = await getActiveMandalContext();
  const { data, error } = await db.rpc('create_mandal_transaction', {
    p_mandal_id: mandalId, p_tx_type: input.txType, p_date: input.date,
    p_category: input.category, p_description: input.description, p_amount: input.amount,
    p_payment_mode: input.paymentMode, p_scope: input.scope, p_program_id: input.programId ?? null,
    p_notes: input.notes ?? null, p_payer: input.payer ?? null,
    p_reference_number: input.referenceNumber ?? null, p_receipt_required: input.receiptRequired ?? false,
    p_vendor: input.vendor ?? null, p_voucher_number: input.voucherNumber ?? null,
    p_document_ref: input.documentRef ?? null,
  });
  if (error) throw error;
  return rowFromRpc(data);
}

export async function createExpenseForCurrentUser(input: TransactionInput): Promise<LedgerRow> {
  const { role } = await getActiveMandalContext();
  if (role === 'admin') return createAdminTransaction({ ...input, txType: 'EXPENSE' });
  return submitMemberExpense(input);
}

export async function submitMemberExpense(input: TransactionInput): Promise<LedgerRow> {
  const db = client();
  const { mandalId } = await getActiveMandalContext();
  const { data, error } = await db.rpc('submit_expense_for_approval', {
    p_mandal_id: mandalId, p_date: input.date, p_category: input.category,
    p_description: input.description, p_amount: input.amount,
    p_payment_mode: input.paymentMode, p_scope: input.scope, p_program_id: input.programId ?? null,
    p_notes: input.notes ?? null, p_vendor: input.vendor ?? null,
    p_voucher_number: input.voucherNumber ?? null, p_document_ref: input.documentRef ?? null,
  });
  if (error) throw error;
  return rowFromRpc(data);
}

export async function updateLedgerTransaction(id: string, input: TransactionInput): Promise<LedgerRow> {
  const { data, error } = await client().rpc('edit_mandal_transaction', {
    p_transaction_id: id, p_date: input.date, p_category: input.category,
    p_description: input.description, p_amount: input.amount, p_payment_mode: input.paymentMode,
    p_scope: input.scope, p_program_id: input.programId ?? null, p_notes: input.notes ?? null,
    p_payer: input.payer ?? null, p_reference_number: input.referenceNumber ?? null,
    p_vendor: input.vendor ?? null, p_voucher_number: input.voucherNumber ?? null,
    p_document_ref: input.documentRef ?? null,
  });
  if (error) throw error;
  return rowFromRpc(data);
}

export async function reviewExpense(transactionId: string, decision: 'APPROVED' | 'REJECTED', notes?: string): Promise<LedgerRow> {
  const { data, error } = await client().rpc('review_expense_transaction', {
    p_transaction_id: transactionId, p_decision: decision, p_notes: notes ?? null,
  });
  if (error) throw error;
  return rowFromRpc(data);
}

export async function cancelLedgerTransaction(transactionId: string, reason: string): Promise<LedgerRow> {
  const { data, error } = await client().rpc('cancel_mandal_transaction', {
    p_transaction_id: transactionId, p_cancel_reason: reason,
  });
  if (error) throw error;
  return rowFromRpc(data);
}
