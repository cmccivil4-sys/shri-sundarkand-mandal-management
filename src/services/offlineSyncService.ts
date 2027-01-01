import { getRolePermissions, type AppRole } from '../utils/rolePermissions';
import {
  getOfflineAutoSaveEnabled,
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  shouldRunAutoOfflineSync,
  type CachedMandalContext,
} from '../utils/offlineCache';
import {
  idbDeleteQueueItem,
  idbGetAllQueueItems,
  idbPutQueueItem,
  type OfflineQueueEntity,
  type OfflineQueueItem,
  type OfflineQueueRole,
} from '../utils/offlineDb';
import {
  OFFLINE_QUEUE_EVENT,
  buildOfflineDedupeKey,
  canQueueOfflineAction,
  classifySyncError,
  computeQueueSummary,
  createOfflineQueueId,
  filterQueueForContext,
  isTempOfflineId,
  offlinePermissionDeniedMessage,
  type OfflineQueueSummary,
} from '../utils/offlineQueue';
import { emitMandalEventsChanged } from '../utils/eventCalendarSync';
import { emitNotificationsChanged } from '../utils/notifications';
import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
import type { MandalSettings, Member, PaymentMode, Program, AccountingScope } from '../types/Transaction';
import type { PathBookingInput, PathBookingStatus } from '../utils/pathBooking';

export interface OfflineSyncResult {
  ok: boolean;
  skipped?: boolean;
  syncedDatasets: number;
  error?: string;
}

export interface OfflineQueueFlushResult {
  ok: boolean;
  skipped?: boolean;
  syncedCount: number;
  attentionCount: number;
  remainingPendingCount: number;
  error?: string;
}

let inFlightSync: Promise<OfflineSyncResult> | null = null;
const inFlightFlushes = new Map<string, Promise<OfflineQueueFlushResult>>();
let lastAttemptAt: number | null = null;

export function resetOfflineSyncThrottleForTests(): void {
  lastAttemptAt = null;
  inFlightSync = null;
  inFlightFlushes.clear();
}

export function emitOfflineQueueChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
    }
  } catch {
    // Ignore non-browser environments
  }
}

export async function getAllOfflineQueueItems(context?: {
  mandalId?: string;
  userId?: string;
}): Promise<OfflineQueueItem[]> {
  const all = await idbGetAllQueueItems();
  return filterQueueForContext(all, context);
}

export async function getOfflineQueueSummary(context?: {
  mandalId?: string;
  userId?: string;
}): Promise<OfflineQueueSummary> {
  const items = await getAllOfflineQueueItems(context);
  return computeQueueSummary(items);
}

/**
 * Persists an offline mutation into IndexedDB with strict role checks and deduplication.
 * If an identical pending item already exists (same dedupeKey), it is updated in place
 * so double-taps or repeated offline edits never create duplicate records on sync.
 */
export async function enqueueOfflineAction(input: {
  entity: OfflineQueueEntity;
  operation: string;
  payload: Record<string, unknown>;
  mandalId: string;
  userId: string;
  role: OfflineQueueRole;
  label: string;
  targetId?: string;
  tempId?: string;
}): Promise<OfflineQueueItem> {
  if (!canQueueOfflineAction(input.role, input.entity, input.operation)) {
    throw new Error(offlinePermissionDeniedMessage(input.entity));
  }

  const dedupeKey = buildOfflineDedupeKey({
    mandalId: input.mandalId,
    userId: input.userId,
    entity: input.entity,
    operation: input.operation,
    targetId: input.targetId,
    payload: input.payload,
  });

  const existingItems = await idbGetAllQueueItems();
  const duplicate = existingItems.find(
    (item) =>
      item.dedupeKey === dedupeKey &&
      (item.status === 'PENDING' || item.status === 'NEEDS_ATTENTION')
  );

  const now = new Date().toISOString();

  // If editing/cancelling a CREATE that is still unsynced in the queue, collapse cleanly
  if (input.targetId && isTempOfflineId(input.targetId) && input.operation !== 'CREATE') {
    const createItem = existingItems.find((item) => item.tempId === input.targetId);
    if (createItem) {
      if (input.operation === 'DELETE') {
        await idbDeleteQueueItem(createItem.id);
        emitOfflineQueueChanged();
        return {
          ...createItem,
          status: 'PENDING',
          updatedAt: now,
        };
      }
      if (input.operation === 'UPDATE') {
        const merged: OfflineQueueItem = {
          ...createItem,
          payload: { ...createItem.payload, ...input.payload },
          label: input.label || createItem.label,
          status: 'PENDING',
          lastError: undefined,
          updatedAt: now,
        };
        await idbPutQueueItem(merged);
        emitOfflineQueueChanged();
        return merged;
      }
    }
  }

  const item: OfflineQueueItem = duplicate
    ? {
        ...duplicate,
        payload: input.payload,
        label: input.label,
        status: 'PENDING',
        lastError: undefined,
        updatedAt: now,
      }
    : {
        id: createOfflineQueueId(),
        dedupeKey,
        entity: input.entity,
        operation: input.operation,
        payload: input.payload,
        targetId: input.targetId,
        tempId: input.tempId,
        mandalId: input.mandalId,
        userId: input.userId,
        role: input.role,
        label: input.label,
        status: 'PENDING',
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      };

  await idbPutQueueItem(item);
  emitOfflineQueueChanged();
  return item;
}

export async function retryOfflineQueueItem(id: string): Promise<void> {
  const all = await idbGetAllQueueItems();
  const target = all.find((item) => item.id === id);
  if (!target) return;
  await idbPutQueueItem({
    ...target,
    status: 'PENDING',
    lastError: undefined,
    updatedAt: new Date().toISOString(),
  });
  emitOfflineQueueChanged();
}

export async function retryAllAttentionQueueItems(): Promise<void> {
  const all = await idbGetAllQueueItems();
  const now = new Date().toISOString();
  let changed = false;
  for (const item of all) {
    if (item.status === 'NEEDS_ATTENTION') {
      await idbPutQueueItem({
        ...item,
        status: 'PENDING',
        lastError: undefined,
        updatedAt: now,
      });
      changed = true;
    }
  }
  if (changed) emitOfflineQueueChanged();
}

export async function dismissOfflineQueueItem(id: string): Promise<void> {
  await idbDeleteQueueItem(id);
  emitOfflineQueueChanged();
}

/**
 * Replays a single queued offline action against live Supabase services.
 * Returns the newly created server ID when applicable so follow-up queued items
 * referencing a tempId can be safely mapped.
 */
async function executeQueuedItem(
  item: OfflineQueueItem,
  tempIdMap: Map<string, string>
): Promise<string | undefined> {
  const resolveId = (id?: string) => (id && tempIdMap.has(id) ? tempIdMap.get(id)! : id);

  if (!canQueueOfflineAction(item.role, item.entity, item.operation)) {
    throw new Error(offlinePermissionDeniedMessage(item.entity));
  }

  switch (item.entity) {
    case 'path_booking': {
      const { pathBookingService } = await import('./pathBookingService');
      if (item.operation === 'CREATE') {
        const created = await pathBookingService.createBooking(
          item.payload as unknown as PathBookingInput,
          { skipOfflineQueue: true }
        );
        return created.id;
      }
      const targetId = resolveId(item.targetId);
      if (!targetId) throw new Error('बुकिंग ओळख सापडली नाही.');
      if (item.operation === 'UPDATE_STATUS') {
        const p = item.payload as {
          status: Exclude<PathBookingStatus, 'PENDING'>;
          patch?: { preferredDate?: string; startTime?: string; endTime?: string; adminNote?: string };
        };
        await pathBookingService.updateBookingStatus(targetId, p.status, p.patch, {
          skipOfflineQueue: true,
        });
        return undefined;
      }
      if (item.operation === 'DELETE') {
        await pathBookingService.deleteBooking(targetId, { skipOfflineQueue: true });
        return undefined;
      }
      throw new Error('अवैध पाठ बुकिंग कृती.');
    }

    case 'transaction': {
      const ledger = await import('./supabaseLedgerService');
      type TxInput = {
        date: string;
        category: string;
        description: string;
        amount: number;
        paymentMode: PaymentMode;
        scope: AccountingScope;
        programId?: string;
        notes?: string;
        payer?: string;
        referenceNumber?: string;
        receiptRequired?: boolean;
        vendor?: string;
        voucherNumber?: string;
        documentRef?: string;
      };

      if (item.operation === 'CREATE_INCOME') {
        const row = await ledger.createAdminTransaction(
          { ...(item.payload as unknown as TxInput), txType: 'INCOME' },
          { skipOfflineQueue: true }
        );
        return row.id;
      }
      if (item.operation === 'CREATE_EXPENSE') {
        const row = await ledger.createExpenseForCurrentUser(
          item.payload as unknown as TxInput,
          { skipOfflineQueue: true }
        );
        return row.id;
      }
      const targetId = resolveId(item.targetId);
      if (!targetId) throw new Error('व्यवहार ओळख सापडली नाही.');
      if (item.operation === 'UPDATE') {
        await ledger.updateLedgerTransaction(
          targetId,
          item.payload as unknown as TxInput,
          { skipOfflineQueue: true }
        );
        return undefined;
      }
      if (item.operation === 'CANCEL') {
        await ledger.cancelLedgerTransaction(
          targetId,
          String(item.payload.reason ?? ''),
          { skipOfflineQueue: true }
        );
        return undefined;
      }
      if (item.operation === 'REVIEW') {
        await ledger.reviewExpense(
          targetId,
          item.payload.decision as 'APPROVED' | 'REJECTED',
          item.payload.notes as string | undefined,
          { skipOfflineQueue: true }
        );
        return undefined;
      }
      throw new Error('अवैध व्यवहार कृती.');
    }

    case 'program': {
      const prog = await import('./cloudProgramService');
      if (item.operation === 'CREATE') {
        const created = await prog.createCloudProgram(
          item.payload as unknown as Omit<Program, 'id'>,
          { skipOfflineQueue: true }
        );
        return created.id;
      }
      const targetId = resolveId(item.targetId);
      if (!targetId) throw new Error('कार्यक्रम ओळख सापडली नाही.');
      if (item.operation === 'UPDATE') {
        await prog.updateCloudProgram(
          targetId,
          item.payload as unknown as Partial<Omit<Program, 'id'>>,
          { skipOfflineQueue: true }
        );
        return undefined;
      }
      if (item.operation === 'DELETE') {
        await prog.deleteCloudProgram(targetId, { skipOfflineQueue: true });
        return undefined;
      }
      throw new Error('अवैध कार्यक्रम कृती.');
    }

    case 'member': {
      const dir = await import('./cloudDirectoryService');
      if (item.operation === 'CREATE') {
        const created = await dir.createCloudMember(
          item.payload as unknown as Omit<Member, 'id' | 'createdAt' | 'updatedAt'>,
          { skipOfflineQueue: true }
        );
        return created.id;
      }
      const targetId = resolveId(item.targetId);
      if (!targetId) throw new Error('सभासद ओळख सापडली नाही.');
      if (item.operation === 'UPDATE') {
        await dir.updateCloudMember(targetId, item.payload as unknown as Partial<Member>, {
          skipOfflineQueue: true,
        });
        return undefined;
      }
      if (item.operation === 'DELETE') {
        await dir.deleteCloudMember(
          targetId,
          item.payload.reason as string | undefined,
          { skipOfflineQueue: true }
        );
        return undefined;
      }
      throw new Error('अवैध सभासद कृती.');
    }

    case 'settings': {
      const settingsSvc = await import('./cloudSettingsService');
      if (item.operation === 'SAVE') {
        await settingsSvc.saveCloudSettings(item.payload as unknown as MandalSettings, {
          skipOfflineQueue: true,
        });
        return undefined;
      }
      throw new Error('अवैध सेटिंग्ज कृती.');
    }

    case 'notification': {
      const notifSvc = await import('./notificationService');
      if (item.operation === 'CREATE') {
        const res = await notifSvc.notificationService.createNotification(
          item.payload as unknown as Parameters<typeof notifSvc.notificationService.createNotification>[0]
        );
        return res.item.id;
      }
      const targetId = resolveId(item.targetId);
      if (!targetId) throw new Error('सूचना ओळख सापडली नाही.');
      if (item.operation === 'UPDATE') {
        await notifSvc.notificationService.updateNotification(
          targetId,
          item.payload as unknown as Parameters<typeof notifSvc.notificationService.updateNotification>[1]
        );
        return undefined;
      }
      if (item.operation === 'DELETE') {
        await notifSvc.notificationService.deleteNotification(targetId);
        return undefined;
      }
      throw new Error('अवैध सूचना कृती.');
    }

    default:
      throw new Error('असमर्थित ऑफलाइन कृती.');
  }
}

/**
 * Replays pending queued mutations in FIFO order against Supabase.
 * - Network outages stop cleanly and keep items PENDING for automatic retry.
 * - Conflicts/permission/validation errors move that specific item to NEEDS_ATTENTION
 *   without losing data or blocking unrelated queued items.
 */
export async function flushOfflineQueue(options?: {
  role?: AppRole | null;
  includeAttention?: boolean;
  refreshSnapshotAfter?: boolean;
}): Promise<OfflineQueueFlushResult> {
  if (isBrowserOffline()) {
    const { data: sessionData } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
    const userId = sessionData.session?.user?.id;
    const cachedContext = userId ? readOfflineCache<CachedMandalContext>('mandal_context', { userId }) : null;
    const all = await idbGetAllQueueItems();
    const scoped = cachedContext ? all.filter((item) => item.userId === userId && item.mandalId === cachedContext.data.mandalId) : [];
    const summary = computeQueueSummary(scoped);
    return {
      ok: false,
      skipped: true,
      syncedCount: 0,
      attentionCount: summary.needsAttentionCount,
      remainingPendingCount: summary.pendingCount,
    };
  }

  if (!supabase) return { ok: false, skipped: true, syncedCount: 0, attentionCount: 0, remainingPendingCount: 0, error: 'Authentication context unavailable.' };
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return { ok: false, skipped: true, syncedCount: 0, attentionCount: 0, remainingPendingCount: 0, error: 'Sign in is required before syncing offline actions.' };
  let liveContext: { mandalId: string; role: AppRole };
  try { liveContext = await getActiveMandalContext(); }
  catch { return { ok: false, skipped: true, syncedCount: 0, attentionCount: 0, remainingPendingCount: 0, error: 'Current account permissions could not be verified; offline actions were not synced.' }; }
  const currentUserId = authData.user.id;
  const identityKey = `${currentUserId}:${liveContext.mandalId}`;
  const existingFlush = inFlightFlushes.get(identityKey);
  if (existingFlush) return existingFlush;

  const flushPromise = (async () => {
    const cachedCtx = readOfflineCache<CachedMandalContext>('mandal_context', { userId: currentUserId });
    if (!cachedCtx || cachedCtx.data.mandalId !== liveContext.mandalId || cachedCtx.data.role !== liveContext.role) return { ok: false, skipped: true, syncedCount: 0, attentionCount: 0, remainingPendingCount: 0, error: 'Account or role changed; refresh the offline data before syncing.' };
    const allItems = await idbGetAllQueueItems();

    // Never replay queued actions without a verified current account, mandal, and role.
    const eligible = allItems.filter((item) => {
      if (item.userId !== currentUserId || item.mandalId !== liveContext.mandalId) return false;
      if (!canQueueOfflineAction(liveContext.role, item.entity, item.operation)) return false;
      if (item.status === 'PENDING' || item.status === 'SYNCING') return true;
      if (options?.includeAttention && item.status === 'NEEDS_ATTENTION') return true;
      return false;
    });

    if (eligible.length === 0) {
      const scopedItems = allItems.filter((item) => item.userId === currentUserId && item.mandalId === liveContext.mandalId);
      const summary = computeQueueSummary(scopedItems);
      return {
        ok: true,
        skipped: true,
        syncedCount: 0,
        attentionCount: summary.needsAttentionCount,
        remainingPendingCount: summary.pendingCount,
      };
    }

    let syncedCount = 0;
    let attentionCount = 0;
    let networkStopped = false;
    let lastError: string | undefined;
    let touchedEvents = false;
    let touchedNotifications = false;
    const tempIdMap = new Map<string, string>();

    for (const item of eligible) {
      if (networkStopped || isBrowserOffline()) break;
      const { data: latestAuth, error: latestAuthError } = await supabase.auth.getUser();
      if (latestAuthError || !latestAuth.user || latestAuth.user.id !== currentUserId) {
        networkStopped = true;
        lastError = 'Account changed during offline sync; remaining actions were kept pending.';
        break;
      }
      let latestContext: { mandalId: string; role: AppRole };
      try {
        latestContext = await getActiveMandalContext();
      } catch {
        networkStopped = true;
        lastError = 'Current Mandal access could not be verified; remaining actions were kept pending.';
        break;
      }
      if (latestContext.mandalId !== liveContext.mandalId || latestContext.role !== liveContext.role) {
        networkStopped = true;
        lastError = 'Mandal access or role changed during offline sync; remaining actions were kept pending.';
        break;
      }
      if (!canQueueOfflineAction(latestContext.role, item.entity, item.operation)) {
        await idbPutQueueItem({
          ...item,
          status: 'NEEDS_ATTENTION',
          lastError: 'Current role no longer permits this queued action.',
          updatedAt: new Date().toISOString(),
        });
        attentionCount += 1;
        emitOfflineQueueChanged();
        continue;
      }

      await idbPutQueueItem({
        ...item,
        status: 'SYNCING',
        attempts: item.attempts + 1,
        updatedAt: new Date().toISOString(),
      });
      emitOfflineQueueChanged();

      try {
        const createdId = await executeQueuedItem({ ...item, role: liveContext.role }, tempIdMap);
        if (item.tempId && createdId) {
          tempIdMap.set(item.tempId, createdId);
        }
        await idbDeleteQueueItem(item.id);
        syncedCount += 1;
        if (item.entity === 'path_booking' || item.entity === 'program') touchedEvents = true;
        if (item.entity === 'notification') touchedNotifications = true;
        emitOfflineQueueChanged();
      } catch (err) {
        const classified = classifySyncError(err);
        lastError = classified.message;
        if (classified.kind === 'retryable' || isLikelyNetworkError(err)) {
          await idbPutQueueItem({
            ...item,
            status: 'PENDING',
            attempts: item.attempts + 1,
            lastError: classified.message,
            updatedAt: new Date().toISOString(),
          });
          networkStopped = true;
        } else {
          await idbPutQueueItem({
            ...item,
            status: 'NEEDS_ATTENTION',
            attempts: item.attempts + 1,
            lastError: classified.message,
            updatedAt: new Date().toISOString(),
          });
          attentionCount += 1;
        }
        emitOfflineQueueChanged();
      }
    }

    if (touchedEvents) emitMandalEventsChanged();
    if (touchedNotifications) emitNotificationsChanged();

    // Refresh local snapshots after successful sync so server-assigned receipt numbers,
    // balances, and booking approvals appear immediately.
    if (syncedCount > 0 && options?.refreshSnapshotAfter !== false) {
      const effectiveRole = liveContext.role;
      void syncOfflineSnapshot({ role: effectiveRole, force: true }).catch(() => undefined);
    }

    const afterItems = await idbGetAllQueueItems();
    const afterScopedItems = afterItems.filter((item) => item.userId === currentUserId && item.mandalId === liveContext.mandalId);
    const afterSummary = computeQueueSummary(afterScopedItems);
    return {
      ok: !networkStopped && attentionCount === 0,
      syncedCount,
      attentionCount: afterSummary.needsAttentionCount,
      remainingPendingCount: afterSummary.pendingCount,
      ...(lastError ? { error: lastError } : {}),
    };
  })();
  inFlightFlushes.set(identityKey, flushPromise);

  try {
    return await flushPromise;
  } finally {
    if (inFlightFlushes.get(identityKey) === flushPromise) {
      inFlightFlushes.delete(identityKey);
    }
  }
}

/**
 * Saves the latest allowed datasets for offline reading using existing read-only services.
 * Throttles automatic runs and deduplicates concurrent triggers so network usage stays minimal.
 */
export async function syncOfflineSnapshot(options: {
  role: AppRole | null;
  force?: boolean;
  minGapMs?: number;
}): Promise<OfflineSyncResult> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const enabled = getOfflineAutoSaveEnabled();

  if (
    !shouldRunAutoOfflineSync({
      enabled,
      isOnline,
      lastAttemptAt,
      now: Date.now(),
      force: options.force,
      minGapMs: options.minGapMs,
    })
  ) {
    return { ok: false, skipped: true, syncedDatasets: 0 };
  }

  if (inFlightSync) {
    return inFlightSync;
  }

  lastAttemptAt = Date.now();
  const isManager = getRolePermissions(options.role).canManagePrograms;

  inFlightSync = (async () => {
    const [
      { listLedgerTransactions },
      { listCloudPrograms },
      { listCloudMembers },
      { getCloudSettings },
      { pathBookingService },
      { notificationService },
    ] = await Promise.all([
      import('./supabaseLedgerService'),
      import('./cloudProgramService'),
      import('./cloudDirectoryService'),
      import('./cloudSettingsService'),
      import('./pathBookingService'),
      import('./notificationService'),
    ]);

    const tasks: Array<Promise<unknown>> = [
      listCloudPrograms(),
      pathBookingService.listBookings(),
      notificationService.listNotifications(),
      getCloudSettings().catch(() => null),
    ];
    if (isManager) {
      tasks.push(listLedgerTransactions(), listCloudMembers());
    }

    const settled = await Promise.allSettled(tasks);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled' && r.value !== null).length;

    if (fulfilled === 0) {
      const firstRejected = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      return {
        ok: false,
        syncedDatasets: 0,
        error:
          firstRejected?.reason instanceof Error
            ? firstRejected.reason.message
            : 'ऑफलाइन माहिती जतन करता आली नाही.',
      };
    }

    return { ok: true, syncedDatasets: fulfilled };
  })();

  try {
    return await inFlightSync;
  } finally {
    inFlightSync = null;
  }
}
