// src/utils/offlineQueue.ts
/**
 * Pure, framework-free offline queue rules, role permission checks, deduplication,
 * conflict classification, and optimistic merge helpers.
 */

import type { Member, Program } from '../types/Transaction';
import type { PathBookingRequest, PathBookingStatus, PathBookingType, PathVenueType } from './pathBooking';
import { isLikelyNetworkError } from './offlineCache';
import type { OfflineQueueEntity, OfflineQueueItem, OfflineQueueRole } from './offlineDb';

export const OFFLINE_QUEUE_EVENT = 'mandal:offline-queue-updated';
export const TEMP_OFFLINE_ID_PREFIX = 'offline-tmp-';

export type OfflineSyncState = 'PENDING_SYNC' | 'NEEDS_ATTENTION';

export interface OfflineQueueSummary {
  total: number;
  pendingCount: number;
  syncingCount: number;
  needsAttentionCount: number;
  hasPending: boolean;
  hasAttention: boolean;
}

export function isTempOfflineId(id: string | undefined | null): boolean {
  return typeof id === 'string' && id.startsWith(TEMP_OFFLINE_ID_PREFIX);
}

export function createTempOfflineId(entity: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${TEMP_OFFLINE_ID_PREFIX}${entity}-${rand}`;
}

export function createOfflineQueueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Enforces the approved offline permissions matrix:
 * - Path booking CREATE: Admin, Co-Admin, Member, User
 * - Path booking APPROVE/CANCEL/REJECT/RESCHEDULE/DELETE: Admin, Co-Admin only
 * - Hisab (transactions) add/edit/delete/cancel/review: Admin, Co-Admin only
 * - Programs create/update/delete: Admin, Co-Admin only
 * - Members create/update/delete: Admin, Co-Admin only
 * - Notifications create/update/delete: Admin, Co-Admin only
 * - Mandal settings save: Admin only (Co-Admin server RLS blocks settings)
 *
 * Supabase remains the final authority when syncing back online.
 */
export function canQueueOfflineAction(
  role: OfflineQueueRole | null | undefined,
  entity: OfflineQueueEntity,
  operation: string
): boolean {
  if (!role) return false;
  const isAdmin = role === 'admin';
  const isManager = role === 'admin' || role === 'sub_admin';
  const isApprovedUser = isManager || role === 'member' || role === 'user';

  switch (entity) {
    case 'path_booking':
      if (operation === 'CREATE') return isApprovedUser;
      if (operation === 'UPDATE_STATUS' || operation === 'DELETE') return isManager;
      return false;

    case 'transaction':
      if (
        operation === 'CREATE_INCOME' ||
        operation === 'CREATE_EXPENSE' ||
        operation === 'UPDATE' ||
        operation === 'CANCEL' ||
        operation === 'REVIEW'
      ) {
        return isManager;
      }
      return false;

    case 'program':
      if (operation === 'CREATE' || operation === 'UPDATE' || operation === 'DELETE') {
        return isManager;
      }
      return false;

    case 'member':
      if (operation === 'CREATE' || operation === 'UPDATE' || operation === 'DELETE') {
        return isManager;
      }
      return false;

    case 'notification':
      if (operation === 'CREATE' || operation === 'UPDATE' || operation === 'DELETE') {
        return isManager;
      }
      return false;

    case 'settings':
      if (operation === 'SAVE') return isAdmin;
      return false;

    default:
      return false;
  }
}

export function offlinePermissionDeniedMessage(entity: OfflineQueueEntity): string {
  switch (entity) {
    case 'path_booking':
      return 'फक्त Admin किंवा Co-Admin ऑफलाइन पाठ बुकिंग मंजूर किंवा रद्द करू शकतात.';
    case 'transaction':
      return 'फक्त Admin किंवा Co-Admin ऑफलाइन जमा-खर्च नोंदी करू शकतात.';
    case 'program':
      return 'फक्त Admin किंवा Co-Admin ऑफलाइन कार्यक्रम व्यवस्थापित करू शकतात.';
    case 'member':
      return 'फक्त Admin किंवा Co-Admin ऑफलाइन सभासद व्यवस्थापित करू शकतात.';
    case 'settings':
      return 'फक्त Admin मंडळ सेटिंग्ज बदलू शकतात.';
    case 'notification':
      return 'फक्त Admin किंवा Co-Admin सूचना व्यवस्थापित करू शकतात.';
    default:
      return 'या कृतीसाठी आवश्यक अधिकार नाहीत.';
  }
}

function stablePart(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Generates a deterministic deduplication key so double-taps, retries, or repeated edits
 * never create duplicate records during synchronization.
 */
export function buildOfflineDedupeKey(input: {
  mandalId: string;
  userId: string;
  entity: OfflineQueueEntity;
  operation: string;
  targetId?: string;
  payload: Record<string, unknown>;
}): string {
  const { mandalId, userId, entity, operation, targetId, payload } = input;
  const base = `${mandalId}|${userId}|${entity}|${operation}`;

  if (targetId) {
    return `${base}|target:${targetId}`;
  }

  if (entity === 'path_booking' && operation === 'CREATE') {
    return `${base}|${stablePart(payload.bookingType)}|${stablePart(payload.preferredDate)}|${stablePart(
      payload.startTime
    )}|${stablePart(payload.endTime)}|${stablePart(payload.mobile)}|${stablePart(payload.familyName)}`;
  }

  if (entity === 'transaction' && (operation === 'CREATE_INCOME' || operation === 'CREATE_EXPENSE')) {
    return `${base}|${stablePart(payload.date)}|${stablePart(payload.amount)}|${stablePart(
      payload.category
    )}|${stablePart(payload.description)}|${stablePart(payload.paymentMode)}`;
  }

  if (entity === 'program' && operation === 'CREATE') {
    return `${base}|${stablePart(payload.name)}|${stablePart(payload.date)}|${stablePart(payload.eventTime)}`;
  }

  if (entity === 'member' && operation === 'CREATE') {
    return `${base}|${stablePart(payload.name)}|${stablePart(payload.phone)}`;
  }

  if (entity === 'settings' && operation === 'SAVE') {
    return `${base}|singleton`;
  }

  return `${base}|${stablePart(payload.title ?? payload.name ?? '')}|${Date.now()}`;
}

/**
 * Classifies a synchronization error:
 * - retryable: transient network outage -> keep PENDING and retry when online
 * - attention: conflict, RLS/permission rejection, validation failure -> mark NEEDS_ATTENTION
 */
export function classifySyncError(error: unknown): {
  kind: 'retryable' | 'attention';
  message: string;
} {
  if (isLikelyNetworkError(error)) {
    return {
      kind: 'retryable',
      message: 'इंटरनेट कनेक्शन अस्थिर आहे. कनेक्ट झाल्यावर पुन्हा आपोआप Sync होईल.',
    };
  }

  const rawMsg =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');
  const code = String((error as { code?: unknown })?.code ?? '');
  const lower = rawMsg.toLowerCase();

  if (code === '42501' || /row-level security|permission denied|only admin|access denied/i.test(lower)) {
    return {
      kind: 'attention',
      message: rawMsg || 'सर्व्हरने परवानगी नाकारली आहे. कृपया प्रशासकाशी संपर्क साधा.',
    };
  }

  if (
    code === '23505' ||
    /already booked|duplicate|conflict|overlapping|slot.*unavailable|राखीव|आधीच बुक/i.test(lower)
  ) {
    return {
      kind: 'attention',
      message:
        rawMsg ||
        'ही तारीख किंवा वेळ आधीच इतर नोंदीमुळे राखीव आहे. कृपया दुसरी तारीख निवडा.',
    };
  }

  if (/jwt expired|please sign in|not authenticated|authentication required/i.test(lower)) {
    return {
      kind: 'attention',
      message: 'तुमचे लॉगिन सत्र संपले आहे. पुन्हा Sign in केल्यावर Sync होईल.',
    };
  }

  return {
    kind: 'attention',
    message: rawMsg || 'ही नोंद सर्व्हरवर जतन करता आली नाही. कृपया तपासून पुन्हा प्रयत्न करा.',
  };
}

export function computeQueueSummary(items: ReadonlyArray<OfflineQueueItem>): OfflineQueueSummary {
  let pendingCount = 0;
  let syncingCount = 0;
  let needsAttentionCount = 0;
  for (const item of items) {
    if (item.status === 'PENDING') pendingCount += 1;
    else if (item.status === 'SYNCING') syncingCount += 1;
    else if (item.status === 'NEEDS_ATTENTION') needsAttentionCount += 1;
  }
  return {
    total: items.length,
    pendingCount,
    syncingCount,
    needsAttentionCount,
    hasPending: pendingCount > 0 || syncingCount > 0,
    hasAttention: needsAttentionCount > 0,
  };
}

/** A queue item is eligible only when both live identity dimensions are known and match. */
export function isOfflineQueueItemOwnedByContext(
  item: Pick<OfflineQueueItem, 'userId' | 'mandalId'>,
  context: { userId?: string | null; mandalId?: string | null }
): boolean {
  if (!context.userId || !context.mandalId) return false;
  return item.userId === context.userId && item.mandalId === context.mandalId;
}

export function filterQueueForContext(
  items: ReadonlyArray<OfflineQueueItem>,
  context?: { mandalId?: string; userId?: string }
): OfflineQueueItem[] {
  if (!context) return [...items];
  return items.filter((item) => {
    if (context.mandalId && item.mandalId !== context.mandalId) return false;
    if (context.userId && item.userId !== context.userId) return false;
    return true;
  });
}

/**
 * Merges queued offline path bookings into the list shown in the UI.
 * IMPORTANT: Unsynced CREATE requests are strictly forced to status: 'PENDING'
 * so they NEVER appear confirmed/approved before server approval.
 */
export function mergePendingBookingsIntoList(
  serverBookings: ReadonlyArray<PathBookingRequest>,
  queueItems: ReadonlyArray<OfflineQueueItem>,
  mandalId?: string
): PathBookingRequest[] {
  const relevant = queueItems.filter(
    (q) => q.entity === 'path_booking' && (!mandalId || q.mandalId === mandalId)
  );
  if (relevant.length === 0) return [...serverBookings];

  const byId = new Map<string, PathBookingRequest>();
  for (const b of serverBookings) byId.set(b.id, { ...b });

  for (const q of relevant) {
    const syncState: OfflineSyncState =
      q.status === 'NEEDS_ATTENTION' ? 'NEEDS_ATTENTION' : 'PENDING_SYNC';

    if (q.operation === 'CREATE' && q.tempId) {
      const p = q.payload as {
        bookingType?: PathBookingType;
        venueType?: PathVenueType;
        familyName?: string;
        mobile?: string;
        preferredDate?: string;
        startTime?: string;
        endTime?: string;
        address?: string;
        participantsCount?: number;
        notes?: string;
      };
      byId.set(q.tempId, {
        id: q.tempId,
        bookingType: p.bookingType ?? 'OTHER_DAY',
        venueType: p.venueType ?? (p.bookingType === 'SATURDAY_MANDIR' ? 'MANDIR' : 'HOME'),
        familyName: p.familyName ?? '',
        mobile: p.mobile ?? '',
        preferredDate: p.preferredDate ?? '',
        startTime: p.startTime ?? '18:00',
        endTime: p.endTime ?? '21:30',
        address: p.address ?? '',
        participantsCount: Number(p.participantsCount ?? 1) || 1,
        notes: p.notes,
        // Never allow offline booking requests to appear confirmed before server approval.
        status: 'PENDING',
        createdAt: q.createdAt,
        updatedAt: q.updatedAt,
        syncState,
        syncError: q.lastError,
      });
    } else if (q.operation === 'UPDATE_STATUS' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        byId.set(q.targetId, {
          ...existing,
          syncState,
          syncError: q.lastError,
          adminNote:
            (q.payload.adminNote as string | undefined) ?? existing.adminNote,
          // Keep server status intact until server confirms the transition
        });
      }
    } else if (q.operation === 'DELETE' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        byId.set(q.targetId, {
          ...existing,
          syncState,
          syncError: q.lastError,
        });
      }
    }
  }

  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function mergePendingProgramsIntoList(
  serverPrograms: ReadonlyArray<Program>,
  queueItems: ReadonlyArray<OfflineQueueItem>,
  mandalId?: string
): Program[] {
  const relevant = queueItems.filter(
    (q) => q.entity === 'program' && (!mandalId || q.mandalId === mandalId)
  );
  if (relevant.length === 0) return [...serverPrograms];

  const byId = new Map<string, Program>();
  for (const p of serverPrograms) byId.set(p.id, { ...p });

  for (const q of relevant) {
    const syncState: OfflineSyncState =
      q.status === 'NEEDS_ATTENTION' ? 'NEEDS_ATTENTION' : 'PENDING_SYNC';

    if (q.operation === 'CREATE' && q.tempId) {
      const p = q.payload as Partial<Omit<Program, 'id'>>;
      byId.set(q.tempId, {
        id: q.tempId,
        name: p.name ?? '',
        titleEn: p.titleEn,
        date: p.date ?? '',
        endDate: p.endDate,
        eventTime: p.eventTime,
        location: p.location,
        description: p.description,
        abstract: p.abstract,
        status: p.status ?? 'PLANNED',
        category: p.category ?? 'MANDAL_PROGRAM',
        visibility: p.visibility ?? 'PUBLIC',
        recurrenceRule: p.recurrenceRule ?? 'NONE',
        notifyEnabled: Boolean(p.notifyEnabled),
        notifyVersion: 1,
        imageUrl: p.imageUrl,
        syncState,
        syncError: q.lastError,
      });
    } else if (q.operation === 'UPDATE' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        const patch = q.payload as Partial<Omit<Program, 'id'>>;
        byId.set(q.targetId, {
          ...existing,
          ...patch,
          id: existing.id,
          syncState,
          syncError: q.lastError,
        });
      }
    } else if (q.operation === 'DELETE' && q.targetId) {
      if (isTempOfflineId(q.targetId)) {
        byId.delete(q.targetId);
      } else {
        const existing = byId.get(q.targetId);
        if (existing) {
          byId.set(q.targetId, {
            ...existing,
            syncState,
            syncError: q.lastError,
          });
        }
      }
    }
  }

  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function mergePendingMembersIntoList(
  serverMembers: ReadonlyArray<Member>,
  queueItems: ReadonlyArray<OfflineQueueItem>,
  mandalId?: string
): Member[] {
  const relevant = queueItems.filter(
    (q) => q.entity === 'member' && (!mandalId || q.mandalId === mandalId)
  );
  if (relevant.length === 0) return [...serverMembers];

  const byId = new Map<string, Member>();
  for (const m of serverMembers) byId.set(m.id, { ...m });

  for (const q of relevant) {
    const syncState: OfflineSyncState =
      q.status === 'NEEDS_ATTENTION' ? 'NEEDS_ATTENTION' : 'PENDING_SYNC';

    if (q.operation === 'CREATE' && q.tempId) {
      const p = q.payload as Partial<Member>;
      byId.set(q.tempId, {
        id: q.tempId,
        name: p.name ?? '',
        role: p.role || 'सदस्य',
        phone: p.phone,
        email: p.email,
        address: p.address,
        joinedDate: p.joinedDate,
        active: p.active ?? true,
        notes: p.notes,
        createdAt: q.createdAt,
        updatedAt: q.updatedAt,
        syncState,
        syncError: q.lastError,
      });
    } else if (q.operation === 'UPDATE' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        const patch = q.payload as Partial<Member>;
        byId.set(q.targetId, {
          ...existing,
          ...patch,
          id: existing.id,
          updatedAt: q.updatedAt,
          syncState,
          syncError: q.lastError,
        });
      }
    } else if (q.operation === 'DELETE' && q.targetId) {
      if (isTempOfflineId(q.targetId)) {
        byId.delete(q.targetId);
      } else {
        const existing = byId.get(q.targetId);
        if (existing) {
          byId.set(q.targetId, {
            ...existing,
            syncState,
            syncError: q.lastError,
          });
        }
      }
    }
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface MergeableLedgerRow {
  id: string;
  mandal_id: string;
  tx_type: 'INCOME' | 'EXPENSE';
  date: string;
  category: string;
  description: string;
  amount: number | string;
  payment_mode: string;
  scope: string;
  program_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  cancelled: boolean;
  cancel_reason: string | null;
  receipt_number: string | null;
  receipt_required: boolean;
  payer: string | null;
  reference_number: string | null;
  vendor: string | null;
  voucher_number: string | null;
  document_ref: string | null;
  approval_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approved_by: string | null;
  approved_at: string | null;
  approval_notes: string | null;
  sync_state?: OfflineSyncState;
  sync_error?: string;
}

export function mergePendingTransactionsIntoList<T extends MergeableLedgerRow>(
  serverRows: ReadonlyArray<T>,
  queueItems: ReadonlyArray<OfflineQueueItem>,
  mandalId?: string
): T[] {
  const relevant = queueItems.filter(
    (q) => q.entity === 'transaction' && (!mandalId || q.mandalId === mandalId)
  );
  if (relevant.length === 0) return [...serverRows];

  const byId = new Map<string, T>();
  for (const r of serverRows) byId.set(r.id, { ...r });

  for (const q of relevant) {
    const sync_state: OfflineSyncState =
      q.status === 'NEEDS_ATTENTION' ? 'NEEDS_ATTENTION' : 'PENDING_SYNC';

    if ((q.operation === 'CREATE_INCOME' || q.operation === 'CREATE_EXPENSE') && q.tempId) {
      const p = q.payload as {
        date?: string;
        category?: string;
        description?: string;
        amount?: number;
        paymentMode?: string;
        scope?: string;
        programId?: string;
        notes?: string;
        payer?: string;
        referenceNumber?: string;
        receiptRequired?: boolean;
        vendor?: string;
        voucherNumber?: string;
        documentRef?: string;
      };
      const tx_type = q.operation === 'CREATE_INCOME' ? 'INCOME' : 'EXPENSE';
      byId.set(q.tempId, {
        id: q.tempId,
        mandal_id: q.mandalId,
        tx_type,
        date: p.date ?? q.createdAt.slice(0, 10),
        category: p.category ?? '',
        description: p.description ?? '',
        amount: Number(p.amount ?? 0),
        payment_mode: p.paymentMode ?? 'CASH',
        scope: p.scope ?? 'REGULAR',
        program_id: p.programId ?? null,
        notes: p.notes ?? null,
        created_by: q.userId,
        created_at: q.createdAt,
        updated_at: q.updatedAt,
        cancelled: false,
        cancel_reason: null,
        receipt_number: null,
        receipt_required: Boolean(p.receiptRequired),
        payer: p.payer ?? null,
        reference_number: p.referenceNumber ?? null,
        vendor: p.vendor ?? null,
        voucher_number: p.voucherNumber ?? null,
        document_ref: p.documentRef ?? null,
        approval_status: q.role === 'admin' ? 'APPROVED' : 'PENDING',
        approved_by: null,
        approved_at: null,
        approval_notes: null,
        sync_state,
        sync_error: q.lastError,
      } as T);
    } else if (q.operation === 'UPDATE' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        const p = q.payload as Record<string, unknown>;
        byId.set(q.targetId, {
          ...existing,
          date: (p.date as string) ?? existing.date,
          category: (p.category as string) ?? existing.category,
          description: (p.description as string) ?? existing.description,
          amount: p.amount !== undefined ? Number(p.amount) : existing.amount,
          payment_mode: (p.paymentMode as string) ?? existing.payment_mode,
          scope: (p.scope as string) ?? existing.scope,
          program_id: (p.programId as string | undefined) ?? existing.program_id,
          notes: (p.notes as string | undefined) ?? existing.notes,
          payer: (p.payer as string | undefined) ?? existing.payer,
          reference_number: (p.referenceNumber as string | undefined) ?? existing.reference_number,
          vendor: (p.vendor as string | undefined) ?? existing.vendor,
          voucher_number: (p.voucherNumber as string | undefined) ?? existing.voucher_number,
          document_ref: (p.documentRef as string | undefined) ?? existing.document_ref,
          updated_at: q.updatedAt,
          sync_state,
          sync_error: q.lastError,
        });
      }
    } else if (q.operation === 'CANCEL' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        byId.set(q.targetId, {
          ...existing,
          cancelled: true,
          cancel_reason: (q.payload.reason as string) ?? existing.cancel_reason,
          updated_at: q.updatedAt,
          sync_state,
          sync_error: q.lastError,
        });
      }
    } else if (q.operation === 'REVIEW' && q.targetId) {
      const existing = byId.get(q.targetId);
      if (existing) {
        byId.set(q.targetId, {
          ...existing,
          sync_state,
          sync_error: q.lastError,
        });
      }
    }
  }

  return [...byId.values()].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
  );
}

/** Optional metadata tag for booking requests returned from offline queue merges. */
export type BookingSyncStatusTag = PathBookingStatus;
