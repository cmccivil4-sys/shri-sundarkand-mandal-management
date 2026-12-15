import { supabase } from '../lib/supabase';
import type { AccountingScope, PaymentMode } from '../types/Transaction';

export type LedgerRow = {
  id: string; mandal_id: string; tx_type: 'INCOME' | 'EXPENSE'; date: string;
  category: string; description: string; amount: number; payment_mode: PaymentMode;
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

export async function getActiveMandalId(): Promise<string> {
  const db = client();
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) throw new Error('Please sign in.');
  const { data, error } = await db.from('mandal_members').select('mandal_id')
    .eq('user_id', userData.user.id).eq('is_active', true).single();
  if (error) throw error;
  return data.mandal_id;
}

export async function listLedgerTransactions(): Promise<LedgerRow[]> {
  const db = client();
  const mandalId = await getActiveMandalId();
  const { data, error } = await db.from('transactions').select('*')
    .eq('mandal_id', mandalId).order('date', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as LedgerRow[];
}

export async function createAdminTransaction(input: {
  txType: 'INCOME' | 'EXPENSE'; date: string; category: string; description: string;
  amount: number; paymentMode: PaymentMode; scope: AccountingScope; programId?: string;
  notes?: string; payer?: string; referenceNumber?: string; receiptRequired?: boolean;
  vendor?: string; voucherNumber?: string; documentRef?: string;
}): Promise<LedgerRow> {
  const db = client();
  const mandalId = await getActiveMandalId();
  const { data, error } = await db.rpc('create_mandal_transaction', {
    p_mandal_id: mandalId, p_tx_type: input.txType, p_date: input.date,
    p_category: input.category, p_description: input.description, p_amount: input.amount,
    p_payment_mode: input.paymentMode, p_scope: input.scope, p_program_id: input.programId ?? null,
    p_notes: input.notes ?? null, p_payer: input.payer ?? null,
    p_reference_number: input.referenceNumber ?? null, p_receipt_required: input.receiptRequired ?? false,
    p_vendor: input.vendor ?? null, p_voucher_number: input.voucherNumber ?? null,
    p_document_ref: input.documentRef ?? null
  });
  if (error) throw error;
  return data as LedgerRow;
}

export async function submitMemberExpense(input: {
  date: string; category: string; description: string; amount: number;
  paymentMode: PaymentMode; scope: AccountingScope; programId?: string;
  notes?: string; vendor?: string; voucherNumber?: string; documentRef?: string;
}): Promise<LedgerRow> {
  const db = client();
  const mandalId = await getActiveMandalId();
  const { data, error } = await db.rpc('submit_expense_for_approval', {
    p_mandal_id: mandalId, p_date: input.date, p_category: input.category,
    p_description: input.description, p_amount: input.amount,
    p_payment_mode: input.paymentMode, p_scope: input.scope, p_program_id: input.programId ?? null,
    p_notes: input.notes ?? null, p_vendor: input.vendor ?? null,
    p_voucher_number: input.voucherNumber ?? null, p_document_ref: input.documentRef ?? null
  });
  if (error) throw error;
  return data as LedgerRow;
}

export async function reviewExpense(transactionId: string, decision: 'APPROVE' | 'REJECT', notes?: string): Promise<LedgerRow> {
  const { data, error } = await client().rpc('review_expense_transaction', {
    p_transaction_id: transactionId, p_decision: decision, p_notes: notes ?? null
  });
  if (error) throw error;
  return data as LedgerRow;
}

export async function cancelLedgerTransaction(transactionId: string, reason: string): Promise<LedgerRow> {
  const { data, error } = await client().rpc('cancel_mandal_transaction', {
    p_transaction_id: transactionId, p_cancel_reason: reason
  });
  if (error) throw error;
  return data as LedgerRow;
}
