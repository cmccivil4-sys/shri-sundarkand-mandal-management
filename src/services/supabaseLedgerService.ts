import { supabase } from '../lib/supabase';
import type { AccountingDepartment, AccountingScope, PaymentMode, IncomeTransaction, ExpenseTransaction } from '../types/Transaction';
import { isAccountingDepartment } from '../utils/departments';
import {
  resolveMandalContextFromAccessStatus,
  type AccessStatusResponse,
} from '../utils/authAccessState';
import {
  clearOfflineCache,
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  readOfflineSnapshotAsync,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';
import { idbGetAllQueueItems } from '../utils/offlineDb';
import {
  canQueueOfflineAction,
  createTempOfflineId,
  isTempOfflineId,
  mergePendingTransactionsIntoList,
  offlinePermissionDeniedMessage,
  type OfflineSyncState,
} from '../utils/offlineQueue';
import { enqueueOfflineAction } from './offlineSyncService';

export type LedgerRow = {
  id: string; mandal_id: string; tx_type: 'INCOME' | 'EXPENSE'; date: string;
  category: string; description: string; amount: number | string; payment_mode: PaymentMode;
  scope: AccountingScope; department?: AccountingDepartment | null; program_id: string | null; notes: string | null;
  created_by: string | null; created_at: string; updated_at: string;
  cancelled: boolean; cancel_reason: string | null; receipt_number: string | null;
  receipt_required: boolean; payer: string | null; reference_number: string | null;
  vendor: string | null; voucher_number: string | null; document_ref: string | null;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED'; approved_by: string | null;
  approved_at: string | null; approval_notes: string | null;
  sync_state?: OfflineSyncState;
  sync_error?: string;
};

interface OfflineCallOptions {
  skipOfflineQueue?: boolean;
}

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

const USER_STATUS_CACHE_TTL_MS = 15_000;
const inFlightUserAccessChecks = new Map<string, Promise<{ mandalId: string; role: 'admin' | 'sub_admin' | 'member' | 'user' }>>();
const recentUserAccessCache = new Map<string, { ctx: { mandalId: string; role: 'admin' | 'sub_admin' | 'member' | 'user' }; expiresAt: number }>();

export function clearInMemoryMandalContextCache(): void {
  inFlightUserAccessChecks.clear();
  recentUserAccessCache.clear();
}

async function resolveApprovedUserAccessContext(
  userId: string
): Promise<{ mandalId: string; role: 'admin' | 'sub_admin' | 'member' | 'user' }> {
  const now = Date.now();
  const cachedMem = recentUserAccessCache.get(userId);
  if (cachedMem && cachedMem.expiresAt > now) {
    return cachedMem.ctx;
  }

  const existing = inFlightUserAccessChecks.get(userId);
  if (existing) return existing;

  const task = (async () => {
    const db = client();
    const { data: sessionData } = await db.auth.getSession().catch(() => ({ data: { session: null } }));
    const accessToken = sessionData.session?.access_token;
    const { data: statusData, error: statusError } = await db.functions.invoke<AccessStatusResponse>(
      'manage-user-accounts',
      {
        body: { action: 'my_access_status' },
        ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
      }
    );

    if (statusError) {
      if (isLikelyNetworkError(statusError)) {
        const offlineCached = readOfflineCache<CachedMandalContext>('mandal_context', { userId });
        if (offlineCached) return { mandalId: offlineCached.data.mandalId, role: offlineCached.data.role };
      }
      throw statusError;
    }

    const resolved = resolveMandalContextFromAccessStatus(statusData);
    if (!resolved) {
      recentUserAccessCache.delete(userId);
      clearOfflineCache();
      throw new Error('या खात्यासाठी मंडळ प्रवेश मंजूर नाही.');
    }

    const cachedCtx: CachedMandalContext = { mandalId: resolved.mandalId, role: resolved.role, userId };
    writeOfflineCache('mandal_context', cachedCtx, { userId, mandalId: resolved.mandalId });
    recentUserAccessCache.set(userId, { ctx: resolved, expiresAt: Date.now() + USER_STATUS_CACHE_TTL_MS });
    return resolved;
  })().finally(() => {
    inFlightUserAccessChecks.delete(userId);
  });

  inFlightUserAccessChecks.set(userId, task);
  return task;
}

async function fallbackMandalContext(): Promise<{ mandalId: string; role: 'admin' | 'sub_admin' | 'member' | 'user' } | null> {
  const db = client();
  const { data: sessionData } = await db.auth.getSession().catch(() => ({ data: { session: null } }));
  const userId = sessionData.session?.user?.id;
  if (!userId) return null;
  const cached = readOfflineCache<CachedMandalContext>('mandal_context', { userId });
  if (!cached) return null;
  return { mandalId: cached.data.mandalId, role: cached.data.role };
}

export async function getActiveMandalContext(): Promise<{ mandalId: string; role: 'admin' | 'sub_admin' | 'member' | 'user' }> {
  const db = client();
  if (isBrowserOffline()) {
    const cached = await fallbackMandalContext();
    if (cached) return cached;
  }
  try {
    const { data: userData, error: userError } = await db.auth.getUser();
    if (userError || !userData.user) {
      if (isLikelyNetworkError(userError)) {
        const cached = await fallbackMandalContext();
        if (cached) return cached;
      }
      clearInMemoryMandalContextCache();
      throw new Error('Please sign in.');
    }
    const { data, error } = await db.from('mandal_members').select('mandal_id, role')
      .eq('user_id', userData.user.id).eq('is_active', true).maybeSingle();
    if (error) {
      if (isLikelyNetworkError(error)) {
        const cached = readOfflineCache<CachedMandalContext>('mandal_context', { userId: userData.user.id });
        if (cached) return { mandalId: cached.data.mandalId, role: cached.data.role };
      }
      throw error;
    }
    if (!data) {
      return await resolveApprovedUserAccessContext(userData.user.id);
    }
    recentUserAccessCache.delete(userData.user.id);
    const role =
      data.role === 'admin'
        ? 'admin'
        : data.role === 'sub_admin'
        ? 'sub_admin'
        : data.role === 'member'
        ? 'member'
        : 'user';
    const ctx: CachedMandalContext = { mandalId: data.mandal_id, role, userId: userData.user.id };
    writeOfflineCache('mandal_context', ctx, { userId: userData.user.id, mandalId: data.mandal_id });
    return { mandalId: ctx.mandalId, role: ctx.role };
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      const cached = await fallbackMandalContext();
      if (cached) return cached;
    }
    throw err;
  }
}

export async function getActiveMandalId(): Promise<string> {
  return (await getActiveMandalContext()).mandalId;
}

export async function listLedgerTransactions(): Promise<LedgerRow[]> {
  const db = client();
  const { mandalId } = await getActiveMandalContext();
  const mergePending = async (rows: LedgerRow[]) => {
    const queueItems = await idbGetAllQueueItems();
    return mergePendingTransactionsIntoList(rows, queueItems, mandalId);
  };
  if (isBrowserOffline()) {
    const cached = await readOfflineSnapshotAsync<LedgerRow[]>('transactions', { mandalId });
    if (cached) return mergePending(cached.data);
  }
  try {
    // Fetch in bounded pages so large ledgers are not silently truncated by the
    // PostgREST project row limit. The first request remains a single query for
    // the normal small-ledger case.
    const pageSize = 500;
    const rows: LedgerRow[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await db.from('transactions').select(
        'id,mandal_id,tx_type,date,category,description,amount,payment_mode,scope,program_id,notes,created_by,created_at,updated_at,cancelled,cancel_reason,receipt_number,receipt_required,payer,reference_number,vendor,voucher_number,document_ref,approval_status,approved_by,approved_at,approval_notes'
      )
        .eq('mandal_id', mandalId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      const page = (data ?? []) as LedgerRow[];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    writeOfflineCache('transactions', rows, { mandalId });
    return mergePending(rows);
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      const cached = await readOfflineSnapshotAsync<LedgerRow[]>('transactions', { mandalId });
      if (cached) return mergePending(cached.data);
    }
    throw err;
  }
}

export function toIncomeTransaction(row: LedgerRow): IncomeTransaction {
  return {
    id: row.id, date: row.date, category: row.category, description: row.description,
    amount: Number(row.amount), paymentMode: row.payment_mode, scope: row.scope,
    department: isAccountingDepartment(row.department) ? row.department : undefined,
    programId: row.program_id ?? undefined, notes: row.notes ?? undefined,
    createdAt: row.created_at, updatedAt: row.updated_at, cancelled: row.cancelled,
    cancelReason: row.cancel_reason ?? undefined, payer: row.payer ?? undefined,
    referenceNumber: row.reference_number ?? undefined, receiptRequired: !!row.receipt_required,
    receiptNumber: row.receipt_number ?? undefined,
    syncState: row.sync_state,
    syncError: row.sync_error,
  };
}

export function toExpenseTransaction(row: LedgerRow): ExpenseTransaction {
  return {
    id: row.id, date: row.date, category: row.category, description: row.description,
    amount: Number(row.amount), paymentMode: row.payment_mode, scope: row.scope,
    department: isAccountingDepartment(row.department) ? row.department : undefined,
    programId: row.program_id ?? undefined, notes: row.notes ?? undefined,
    createdAt: row.created_at, updatedAt: row.updated_at, cancelled: row.cancelled,
    cancelReason: row.cancel_reason ?? undefined, vendor: row.vendor ?? undefined,
    voucherNumber: row.voucher_number ?? undefined, documentRef: row.document_ref ?? undefined,
    syncState: row.sync_state,
    syncError: row.sync_error,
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

function getCachedActor(): CachedMandalContext | null {
  return readOfflineCache<CachedMandalContext>('mandal_context')?.data ?? null;
}

function buildOptimisticLedgerRow(
  tempId: string,
  mandalId: string,
  userId: string,
  role: CachedMandalContext['role'],
  txType: 'INCOME' | 'EXPENSE',
  input: TransactionInput,
  createdAt: string
): LedgerRow {
  return {
    id: tempId,
    mandal_id: mandalId,
    tx_type: txType,
    date: input.date,
    category: input.category,
    description: input.description,
    amount: Number(input.amount),
    payment_mode: input.paymentMode,
    scope: input.scope,
    program_id: input.programId ?? null,
    notes: input.notes ?? null,
    created_by: userId,
    created_at: createdAt,
    updated_at: createdAt,
    cancelled: false,
    cancel_reason: null,
    receipt_number: null,
    receipt_required: Boolean(input.receiptRequired),
    payer: input.payer ?? null,
    reference_number: input.referenceNumber ?? null,
    vendor: input.vendor ?? null,
    voucher_number: input.voucherNumber ?? null,
    document_ref: input.documentRef ?? null,
    approval_status: role === 'admin' ? 'APPROVED' : 'PENDING',
    approved_by: null,
    approved_at: null,
    approval_notes: null,
    sync_state: 'PENDING_SYNC',
  };
}

export async function createAdminTransaction(
  input: TransactionInput & { txType: 'INCOME' | 'EXPENSE' },
  options?: OfflineCallOptions
): Promise<LedgerRow> {
  const queueOffline = async (): Promise<LedgerRow> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन हिशेब नोंद करण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    const operation = input.txType === 'INCOME' ? 'CREATE_INCOME' : 'CREATE_EXPENSE';
    if (actor.role !== 'admin' || !canQueueOfflineAction(actor.role, 'transaction', operation)) {
      throw new Error(input.txType === 'INCOME'
        ? 'जमा नोंद करण्याचा अधिकार फक्त प्रशासकाला आहे.'
        : 'फक्त Admin थेट मंजूर खर्च नोंदवू शकतात. Co-Admin खर्च मंजुरीसाठी पाठवू शकतात.');
    }
    const tempId = createTempOfflineId('tx');
    const { txType: _txType, ...payload } = input;
    const queued = await enqueueOfflineAction({
      entity: 'transaction',
      operation,
      payload: payload as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      tempId,
      label: `${input.txType === 'INCOME' ? 'जमा' : 'खर्च'} नोंद: ₹${input.amount} (${input.category})`,
    });
    return buildOptimisticLedgerRow(
      queued.tempId ?? tempId,
      actor.mandalId,
      actor.userId,
      actor.role,
      input.txType,
      input,
      queued.createdAt
    );
  };

  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    return queueOffline();
  }

  try {
    const db = client();
    const { mandalId, role } = await getActiveMandalContext();
    if (role !== 'admin') {
      throw new Error(input.txType === 'INCOME'
        ? 'जमा नोंद करण्याचा अधिकार फक्त प्रशासकाला आहे.'
        : 'फक्त Admin थेट मंजूर खर्च नोंदवू शकतात. Co-Admin खर्च मंजुरीसाठी पाठवू शकतात.');
    }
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
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function createExpenseForCurrentUser(
  input: TransactionInput,
  options?: OfflineCallOptions
): Promise<LedgerRow> {
  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    const actor = getCachedActor();
    if (actor?.role === 'admin') return createAdminTransaction({ ...input, txType: 'EXPENSE' }, options);
    return submitMemberExpense(input, options);
  }
  const { role } = await getActiveMandalContext();
  if (role === 'admin') return createAdminTransaction({ ...input, txType: 'EXPENSE' }, options);
  return submitMemberExpense(input, options);
}

export async function submitMemberExpense(
  input: TransactionInput,
  options?: OfflineCallOptions
): Promise<LedgerRow> {
  const queueOffline = async (): Promise<LedgerRow> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन खर्च नोंद करण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'transaction', 'CREATE_EXPENSE')) {
      throw new Error(offlinePermissionDeniedMessage('transaction'));
    }
    const tempId = createTempOfflineId('tx');
    const queued = await enqueueOfflineAction({
      entity: 'transaction',
      operation: 'CREATE_EXPENSE',
      payload: input as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      tempId,
      label: `खर्च नोंद: ₹${input.amount} (${input.category})`,
    });
    return buildOptimisticLedgerRow(
      queued.tempId ?? tempId,
      actor.mandalId,
      actor.userId,
      actor.role,
      'EXPENSE',
      input,
      queued.createdAt
    );
  };

  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    return queueOffline();
  }

  try {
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
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function updateLedgerTransaction(
  id: string,
  input: TransactionInput,
  options?: OfflineCallOptions
): Promise<LedgerRow> {
  const queueOffline = async (): Promise<LedgerRow> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन संपादनासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'transaction', 'UPDATE')) {
      throw new Error(offlinePermissionDeniedMessage('transaction'));
    }
    const queued = await enqueueOfflineAction({
      entity: 'transaction',
      operation: 'UPDATE',
      targetId: id,
      payload: input as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `व्यवहार संपादन: ₹${input.amount} (${input.category})`,
    });
    return buildOptimisticLedgerRow(id, actor.mandalId, actor.userId, actor.role, 'EXPENSE', input, queued.updatedAt);
  };

  if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
    return queueOffline();
  }

  try {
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
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function reviewExpense(
  transactionId: string,
  decision: 'APPROVED' | 'REJECTED',
  notes?: string,
  options?: OfflineCallOptions
): Promise<LedgerRow> {
  const queueOffline = async (): Promise<LedgerRow> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन मंजुरीसाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'transaction', 'REVIEW')) {
      throw new Error(offlinePermissionDeniedMessage('transaction'));
    }
    await enqueueOfflineAction({
      entity: 'transaction',
      operation: 'REVIEW',
      targetId: transactionId,
      payload: { decision, notes },
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `खर्च ${decision === 'APPROVED' ? 'मंजुरी' : 'नकार'}: ${transactionId.slice(0, 8)}`,
    });
    const cached = await readOfflineSnapshotAsync<LedgerRow[]>('transactions', { mandalId: actor.mandalId });
    const existing = cached?.data.find((r) => r.id === transactionId);
    if (existing) return { ...existing, sync_state: 'PENDING_SYNC' };
    throw new Error('व्यवहार ऑफलाइन रांगेत जतन झाला आहे. इंटरनेट आल्यावर Sync होईल.');
  };

  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    return queueOffline();
  }

  try {
    const { data, error } = await client().rpc('review_expense_transaction', {
      p_transaction_id: transactionId, p_decision: decision, p_notes: notes ?? null,
    });
    if (error) throw error;
    return rowFromRpc(data);
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function cancelLedgerTransaction(
  transactionId: string,
  reason: string,
  options?: OfflineCallOptions
): Promise<LedgerRow> {
  const queueOffline = async (): Promise<LedgerRow> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन रद्दीकरणासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'transaction', 'CANCEL')) {
      throw new Error(offlinePermissionDeniedMessage('transaction'));
    }
    await enqueueOfflineAction({
      entity: 'transaction',
      operation: 'CANCEL',
      targetId: transactionId,
      payload: { reason },
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `व्यवहार रद्द: ${reason.slice(0, 32) || transactionId.slice(0, 8)}`,
    });
    const cached = await readOfflineSnapshotAsync<LedgerRow[]>('transactions', { mandalId: actor.mandalId });
    const existing = cached?.data.find((r) => r.id === transactionId);
    if (existing) {
      return { ...existing, cancelled: true, cancel_reason: reason, sync_state: 'PENDING_SYNC' };
    }
    return buildOptimisticLedgerRow(
      transactionId,
      actor.mandalId,
      actor.userId,
      actor.role,
      'EXPENSE',
      { date: new Date().toISOString().slice(0, 10), category: '', description: '', amount: 0, paymentMode: 'CASH', scope: 'REGULAR' },
      new Date().toISOString()
    );
  };

  if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(transactionId))) {
    return queueOffline();
  }

  try {
    const { data, error } = await client().rpc('cancel_mandal_transaction', {
      p_transaction_id: transactionId, p_cancel_reason: reason,
    });
    if (error) throw error;
    return rowFromRpc(data);
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export interface DeleteCancelledResult {
  success: boolean;
  deleted_total: number;
  deleted_income: number;
  deleted_expense: number;
}

export async function deleteCancelledTransactions(options: {
  transactionIds?: string[];
  deleteAll?: boolean;
}): Promise<DeleteCancelledResult> {
  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'admin') {
    throw new Error('फक्त सक्रिय प्रशासक रद्द व्यवहार हटवू शकतात.');
  }

  const deleteAll = Boolean(options.deleteAll);
  const transactionIds = deleteAll ? null : (options.transactionIds ?? []);
  if (!deleteAll && (!transactionIds || transactionIds.length === 0)) {
    throw new Error('कृपया किमान एक रद्द व्यवहार निवडा.');
  }

  const { data, error } = await client().rpc('delete_cancelled_transactions', {
    p_mandal_id: mandalId,
    p_transaction_ids: transactionIds,
    p_delete_all: deleteAll,
  });

  if (error) {
    const code = (error as { code?: string }).code;
    if (code === 'PGRST202' || /delete_cancelled_transactions/i.test(error.message)) {
      throw new Error(
        'रद्द व्यवहार हटवण्यासाठी Supabase migration 20261217030500_delete_cancelled_transactions.sql लागू असणे आवश्यक आहे.'
      );
    }
    throw error;
  }

  const payload = (data ?? {}) as Partial<DeleteCancelledResult>;
  return {
    success: Boolean(payload.success),
    deleted_total: Number(payload.deleted_total ?? 0),
    deleted_income: Number(payload.deleted_income ?? 0),
    deleted_expense: Number(payload.deleted_expense ?? 0),
  };
}

export interface DepartmentAssignmentResult {
  applied: boolean;
  migrationPending: boolean;
  row?: LedgerRow;
}

/**
 * Assigns a transaction to one of the five accounting departments via the drafted
 * assign_transaction_department RPC. Gracefully reports migrationPending when the
 * database migration has not yet been authorized and applied, so existing live
 * transaction creation/editing remains 100% uninterrupted.
 */
export async function assignTransactionDepartment(
  transactionId: string,
  department: AccountingDepartment,
  reason?: string
): Promise<DepartmentAssignmentResult> {
  const { data, error } = await client().rpc('assign_transaction_department', {
    p_transaction_id: transactionId,
    p_department: department,
    p_reason: reason?.trim() || null,
  });

  if (error) {
    const code = (error as { code?: string }).code;
    if (code === 'PGRST202' || /assign_transaction_department/i.test(error.message)) {
      return { applied: false, migrationPending: true };
    }
    throw error;
  }

  return { applied: true, migrationPending: false, row: rowFromRpc(data) };
}


