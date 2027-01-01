import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineDedupeKey,
  canQueueOfflineAction,
  classifySyncError,
  computeQueueSummary,
  filterQueueForContext,
  mergePendingBookingsIntoList,
  mergePendingMembersIntoList,
  mergePendingProgramsIntoList,
  mergePendingTransactionsIntoList,
  type MergeableLedgerRow,
} from '../src/utils/offlineQueue.ts';
import {
  idbClearQueue,
  idbDeleteQueueItem,
  idbGetAllQueueItems,
  idbGetSnapshot,
  idbPutQueueItem,
  idbPutSnapshot,
  resetOfflineDbMemoryForTests,
  type OfflineQueueItem,
} from '../src/utils/offlineDb.ts';
import type { PathBookingRequest } from '../src/utils/pathBooking.ts';
import type { Member, Program } from '../src/types/Transaction.ts';

function makeQueueItem(overrides: Partial<OfflineQueueItem>): OfflineQueueItem {
  return {
    id: overrides.id ?? 'q-1',
    dedupeKey: overrides.dedupeKey ?? 'd-1',
    entity: overrides.entity ?? 'path_booking',
    operation: overrides.operation ?? 'CREATE',
    payload: overrides.payload ?? {},
    mandalId: overrides.mandalId ?? 'mandal-1',
    userId: overrides.userId ?? 'user-1',
    role: overrides.role ?? 'user',
    label: overrides.label ?? 'test item',
    status: overrides.status ?? 'PENDING',
    attempts: overrides.attempts ?? 0,
    createdAt: overrides.createdAt ?? '2026-12-30T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-30T10:00:00.000Z',
    targetId: overrides.targetId,
    tempId: overrides.tempId,
    lastError: overrides.lastError,
  };
}

test('offline permission matrix strictly enforces Admin, Co-Admin, Member, and User roles', () => {
  // Path booking request submission: ALL roles allowed
  for (const role of ['admin', 'sub_admin', 'member', 'user'] as const) {
    assert.equal(canQueueOfflineAction(role, 'path_booking', 'CREATE'), true, `${role} can submit path booking`);
  }

  // Approve / cancel / delete path bookings: Admin & Co-Admin only
  assert.equal(canQueueOfflineAction('admin', 'path_booking', 'UPDATE_STATUS'), true);
  assert.equal(canQueueOfflineAction('sub_admin', 'path_booking', 'UPDATE_STATUS'), true);
  assert.equal(canQueueOfflineAction('member', 'path_booking', 'UPDATE_STATUS'), false);
  assert.equal(canQueueOfflineAction('user', 'path_booking', 'UPDATE_STATUS'), false);
  assert.equal(canQueueOfflineAction('admin', 'path_booking', 'DELETE'), true);
  assert.equal(canQueueOfflineAction('sub_admin', 'path_booking', 'DELETE'), true);
  assert.equal(canQueueOfflineAction('member', 'path_booking', 'DELETE'), false);
  assert.equal(canQueueOfflineAction('user', 'path_booking', 'DELETE'), false);

  // Hisab / Ledger: Admin & Co-Admin only
  for (const op of ['CREATE_INCOME', 'CREATE_EXPENSE', 'UPDATE', 'CANCEL', 'REVIEW']) {
    assert.equal(canQueueOfflineAction('admin', 'transaction', op), true);
    assert.equal(canQueueOfflineAction('sub_admin', 'transaction', op), true);
    assert.equal(canQueueOfflineAction('member', 'transaction', op), false);
    assert.equal(canQueueOfflineAction('user', 'transaction', op), false);
  }

  // Programs & Members: Admin & Co-Admin only
  for (const entity of ['program', 'member'] as const) {
    for (const op of ['CREATE', 'UPDATE', 'DELETE']) {
      assert.equal(canQueueOfflineAction('admin', entity, op), true);
      assert.equal(canQueueOfflineAction('sub_admin', entity, op), true);
      assert.equal(canQueueOfflineAction('member', entity, op), false);
      assert.equal(canQueueOfflineAction('user', entity, op), false);
    }
  }

  // Settings: Admin only
  assert.equal(canQueueOfflineAction('admin', 'settings', 'SAVE'), true);
  assert.equal(canQueueOfflineAction('sub_admin', 'settings', 'SAVE'), false);
  assert.equal(canQueueOfflineAction('member', 'settings', 'SAVE'), false);
  assert.equal(canQueueOfflineAction('user', 'settings', 'SAVE'), false);

  // Null role denied everywhere
  assert.equal(canQueueOfflineAction(null, 'path_booking', 'CREATE'), false);
});

test('dedupe keys collapse double-submits and repeated edits to the same record', () => {
  const k1 = buildOfflineDedupeKey({
    mandalId: 'm1',
    userId: 'u1',
    entity: 'path_booking',
    operation: 'CREATE',
    payload: {
      bookingType: 'SATURDAY_MANDIR',
      preferredDate: '2027-01-09',
      startTime: '18:00',
      endTime: '21:30',
      mobile: '9876543210',
      familyName: 'कुलकर्णी परिवार',
    },
  });
  const k2 = buildOfflineDedupeKey({
    mandalId: 'm1',
    userId: 'u1',
    entity: 'path_booking',
    operation: 'CREATE',
    payload: {
      bookingType: 'SATURDAY_MANDIR',
      preferredDate: '2027-01-09',
      startTime: '18:00',
      endTime: '21:30',
      mobile: '9876543210',
      familyName: '  कुलकर्णी   परिवार ',
    },
  });
  assert.equal(k1, k2);

  const tx1 = buildOfflineDedupeKey({
    mandalId: 'm1',
    userId: 'u1',
    entity: 'transaction',
    operation: 'CREATE_EXPENSE',
    payload: { date: '2027-01-05', amount: 500, category: 'प्रसाद', description: 'लाडू', paymentMode: 'CASH' },
  });
  const tx2 = buildOfflineDedupeKey({
    mandalId: 'm1',
    userId: 'u1',
    entity: 'transaction',
    operation: 'CREATE_EXPENSE',
    payload: { date: '2027-01-05', amount: 600, category: 'प्रसाद', description: 'लाडू', paymentMode: 'CASH' },
  });
  assert.notEqual(tx1, tx2);
});

test('classifySyncError separates retryable network errors from conflict/permission errors', () => {
  assert.equal(classifySyncError(new Error('Failed to fetch')).kind, 'retryable');
  assert.equal(classifySyncError({ message: 'NetworkError when attempting to fetch resource.' }).kind, 'retryable');

  const conflict = classifySyncError({ code: '23505', message: 'slot already booked' });
  assert.equal(conflict.kind, 'attention');

  const perm = classifySyncError({ code: '42501', message: 'row-level security policy violation' });
  assert.equal(perm.kind, 'attention');

  const auth = classifySyncError({ message: 'JWT expired' });
  assert.equal(auth.kind, 'attention');
});

test('offline path booking requests NEVER appear APPROVED before server approval', () => {
  const server: PathBookingRequest[] = [
    {
      id: 'srv-1',
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      familyName: 'जोशी परिवार',
      mobile: '9876500001',
      preferredDate: '2027-01-02',
      startTime: '18:00',
      endTime: '21:30',
      address: 'श्री सुंदरकांड मंडळ मंदिर',
      participantsCount: 25,
      status: 'APPROVED',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    },
  ];

  const queue: OfflineQueueItem[] = [
    makeQueueItem({
      id: 'q-b1',
      entity: 'path_booking',
      operation: 'CREATE',
      tempId: 'offline-tmp-booking-1',
      mandalId: 'mandal-1',
      status: 'PENDING',
      payload: {
        bookingType: 'OTHER_DAY',
        venueType: 'HOME',
        familyName: 'देशमुख परिवार',
        mobile: '9876500002',
        preferredDate: '2027-01-05',
        startTime: '19:00',
        endTime: '21:00',
        address: 'ऊर्जानगर',
        participantsCount: 15,
        status: 'APPROVED', // Even if poisoned, merge MUST force PENDING
      },
    }),
    makeQueueItem({
      id: 'q-b2',
      entity: 'path_booking',
      operation: 'UPDATE_STATUS',
      targetId: 'srv-1',
      mandalId: 'mandal-1',
      status: 'NEEDS_ATTENTION',
      lastError: 'Slot conflict',
      payload: { status: 'CANCELLED', patch: { adminNote: 'offline cancel' } },
    }),
  ];

  const merged = mergePendingBookingsIntoList(server, queue, 'mandal-1');
  const offlineCreate = merged.find((b) => b.id === 'offline-tmp-booking-1');
  assert.ok(offlineCreate);
  assert.equal(offlineCreate.status, 'PENDING');
  assert.equal(offlineCreate.syncState, 'PENDING_SYNC');

  const serverRow = merged.find((b) => b.id === 'srv-1');
  assert.ok(serverRow);
  assert.equal(serverRow.status, 'APPROVED'); // Kept server-authoritative status until synced
  assert.equal(serverRow.syncState, 'NEEDS_ATTENTION');
  assert.equal(serverRow.syncError, 'Slot conflict');

  // Mandal isolation check
  const otherMandal = mergePendingBookingsIntoList(server, queue, 'mandal-2');
  assert.equal(otherMandal.length, 1);
});

test('merge helpers overlay queued programs, members, and transactions cleanly', () => {
  const programs: Program[] = [
    { id: 'p1', name: 'हनुमान जयंती', date: '2027-04-20', status: 'PLANNED' },
  ];
  const mergedPrograms = mergePendingProgramsIntoList(
    programs,
    [
      makeQueueItem({
        id: 'qp1',
        entity: 'program',
        operation: 'CREATE',
        tempId: 'offline-tmp-prog-1',
        mandalId: 'mandal-1',
        payload: { name: 'रामनवमी', date: '2027-04-15', status: 'PLANNED' },
      }),
    ],
    'mandal-1'
  );
  assert.equal(mergedPrograms.length, 2);
  assert.equal(mergedPrograms.find((p) => p.id === 'offline-tmp-prog-1')?.syncState, 'PENDING_SYNC');

  const members: Member[] = [];
  const mergedMembers = mergePendingMembersIntoList(
    members,
    [
      makeQueueItem({
        id: 'qm1',
        entity: 'member',
        operation: 'CREATE',
        tempId: 'offline-tmp-member-1',
        mandalId: 'mandal-1',
        payload: { name: 'अशोक पाटील', role: 'सदस्य', active: true },
      }),
    ],
    'mandal-1'
  );
  assert.equal(mergedMembers.length, 1);
  assert.equal(mergedMembers[0].syncState, 'PENDING_SYNC');

  const txRows: MergeableLedgerRow[] = [];
  const mergedTx = mergePendingTransactionsIntoList(
    txRows,
    [
      makeQueueItem({
        id: 'qt1',
        entity: 'transaction',
        operation: 'CREATE_EXPENSE',
        tempId: 'offline-tmp-tx-1',
        mandalId: 'mandal-1',
        role: 'sub_admin',
        payload: {
          date: '2027-01-10',
          category: 'प्रसाद',
          description: 'फळे',
          amount: 450,
          paymentMode: 'CASH',
          scope: 'REGULAR',
        },
      }),
    ],
    'mandal-1'
  );
  assert.equal(mergedTx.length, 1);
  assert.equal(mergedTx[0].amount, 450);
  assert.equal(mergedTx[0].approval_status, 'PENDING');
  assert.equal(mergedTx[0].sync_state, 'PENDING_SYNC');
});

test('IndexedDB wrapper fallback persists snapshots and queue items safely and computes summary', async () => {
  resetOfflineDbMemoryForTests();
  await idbPutSnapshot('programs', {
    data: [{ id: 'p1', name: 'Test' }],
    savedAt: '2026-12-30T12:00:00.000Z',
    userId: 'user-1',
    mandalId: 'mandal-1',
    role: 'admin',
  });
  const snap = await idbGetSnapshot<Array<{ id: string }>>('programs', { userId: 'user-1', mandalId: 'mandal-1', role: 'admin' });
  assert.equal(snap?.data[0]?.id, 'p1');
  assert.equal(await idbGetSnapshot('programs', { userId: 'user-2', mandalId: 'mandal-1', role: 'admin' }), null);
  assert.equal(await idbGetSnapshot('programs', { userId: 'user-1', mandalId: 'mandal-1', role: 'member' }), null);
  assert.equal(await idbGetSnapshot('programs', { mandalId: 'mandal-1' }), null);

  await idbPutQueueItem(makeQueueItem({ id: 'a', status: 'PENDING', createdAt: '2026-12-30T10:00:00.000Z' }));
  await idbPutQueueItem(makeQueueItem({ id: 'b', status: 'NEEDS_ATTENTION', createdAt: '2026-12-30T10:01:00.000Z' }));

  const items = await idbGetAllQueueItems();
  assert.equal(items.length, 2);
  assert.equal(items[0].id, 'a');

  const summary = computeQueueSummary(items);
  assert.equal(summary.total, 2);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.needsAttentionCount, 1);
  assert.equal(summary.hasPending, true);
  assert.equal(summary.hasAttention, true);

  await idbDeleteQueueItem('a');
  assert.equal((await idbGetAllQueueItems()).length, 1);
  await idbClearQueue();
  assert.equal((await idbGetAllQueueItems()).length, 0);
});


test('queue listing fails closed unless both user and Mandal context are supplied', () => {
  const items = [
    makeQueueItem({ id: 'user-a', userId: 'user-a', mandalId: 'mandal-a' }),
    makeQueueItem({ id: 'user-b', userId: 'user-b', mandalId: 'mandal-a' }),
    makeQueueItem({ id: 'mandal-b', userId: 'user-a', mandalId: 'mandal-b' }),
  ];
  assert.deepEqual(filterQueueForContext(items), []);
  assert.deepEqual(filterQueueForContext(items, { userId: 'user-a' }), []);
  assert.deepEqual(filterQueueForContext(items, { mandalId: 'mandal-a' }), []);
  assert.deepEqual(
    filterQueueForContext(items, { userId: 'user-a', mandalId: 'mandal-a' }).map((item) => item.id),
    ['user-a']
  );
});
