import test from 'node:test';
import assert from 'node:assert/strict';
import {
  USER_DESIGNATION_WITHDRAWN_REASON,
  isApprovedDashboardUserStatus,
  isApprovedUserApprovalRow,
  resolveMandalContextFromAccessStatus,
  resolvePostAuthGateState,
  resolveSignupApprovalNotice,
  shouldIgnoreSignupAuthEvent,
} from '../src/utils/authAccessState';

test('grants immediate app access when active mandal membership exists', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: true,
      checkingAccessStatus: false,
      mandalInitialized: true,
    }),
    'app'
  );
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: true,
      checkingAccessStatus: true,
      mandalInitialized: null,
    }),
    'app'
  );
});

test('shows loading while access status check is in flight without membership', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: true,
      mandalInitialized: null,
    }),
    'loading'
  );
});

test('allows primary mandal bootstrap only when verified uninitialized (hasMandal === false)', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: false,
      mandalInitialized: false,
    }),
    'bootstrap'
  );
});

test('shows pending designation approval screen for User when mandal already exists or status is indeterminate', () => {
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: false,
      mandalInitialized: true,
    }),
    'pending_approval'
  );
  assert.equal(
    resolvePostAuthGateState({
      hasMembership: false,
      checkingAccessStatus: false,
      mandalInitialized: null,
    }),
    'pending_approval'
  );
});

test('ignores auth state change events while signup OTP verification is in flight', () => {
  assert.equal(shouldIgnoreSignupAuthEvent(true), true);
  assert.equal(shouldIgnoreSignupAuthEvent(false), false);
});

test('returns accurate Marathi notice for each registration approval status', () => {
  const pendingMsg = resolveSignupApprovalNotice('pending');
  assert.ok(pendingMsg.includes('Admin कडे मंजुरीची विनंती पाठवली आहे'));
  assert.ok(pendingMsg.includes('Sign in'));

  const approvedMsg = resolveSignupApprovalNotice('approved');
  assert.ok(approvedMsg.includes('आधीच मंजूर आहे'));
  assert.ok(approvedMsg.includes('Sign in'));

  const assignedMsg = resolveSignupApprovalNotice('already_assigned');
  assert.ok(assignedMsg.includes('आधीच पदनाम'));
  assert.ok(assignedMsg.includes('Sign in'));

  assert.equal(resolveSignupApprovalNotice(undefined), pendingMsg);
});

test('resolves Mandal context only for active access status with a valid mandalId', () => {
  assert.deepEqual(
    resolveMandalContextFromAccessStatus({
      hasMandal: true,
      role: 'user',
      isActive: true,
      mandalId: 'mandal-123',
    }),
    { mandalId: 'mandal-123', role: 'user' }
  );
  assert.deepEqual(
    resolveMandalContextFromAccessStatus({
      hasMandal: true,
      role: 'member',
      isActive: true,
      mandalId: ' mandal-456 ',
    }),
    { mandalId: 'mandal-456', role: 'member' }
  );

  // Fail closed for inactive, pending, missing mandalId, or null responses
  assert.equal(
    isApprovedDashboardUserStatus({
      hasMandal: true,
      role: 'user',
      isActive: false,
      mandalId: 'mandal-123',
    }),
    false
  );
  assert.equal(
    resolveMandalContextFromAccessStatus({
      hasMandal: true,
      role: 'user',
      isActive: true,
      mandalId: '   ',
    }),
    null
  );
  assert.equal(
    resolveMandalContextFromAccessStatus({
      hasMandal: true,
      role: 'user',
      isActive: true,
      mandalId: null,
    }),
    null
  );
  assert.equal(resolveMandalContextFromAccessStatus(null), null);
});

test('recognizes approved and demoted-to-user approval rows while rejecting pending/rejected rows', () => {
  assert.equal(isApprovedUserApprovalRow({ status: 'APPROVED', rejection_reason: null }), true);
  assert.equal(
    isApprovedUserApprovalRow({
      status: 'WITHDRAWN',
      rejection_reason: USER_DESIGNATION_WITHDRAWN_REASON,
    }),
    true
  );
  assert.equal(
    isApprovedUserApprovalRow({ status: 'WITHDRAWN', rejection_reason: 'User cancelled' }),
    false
  );
  assert.equal(isApprovedUserApprovalRow({ status: 'PENDING', rejection_reason: null }), false);
  assert.equal(isApprovedUserApprovalRow({ status: 'REJECTED', rejection_reason: null }), false);
  assert.equal(isApprovedUserApprovalRow(null), false);
});

