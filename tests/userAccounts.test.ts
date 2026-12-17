import test from 'node:test';
import assert from 'node:assert/strict';
import type { CloudUserAccount } from '../src/services/cloudUserAccountService';
import {
  countActiveAdmins,
  filterAndSortUserAccounts,
  getAccountActionGuard,
  getDesignationTransitions,
  isLastActiveAdmin,
} from '../src/utils/userAccounts';

const SAMPLE_ACCOUNTS: CloudUserAccount[] = [
  {
    user_id: 'u-admin-1',
    full_name: 'Main Admin',
    email: 'admin1@mandal.org',
    created_at: '2026-01-01T10:00:00Z',
    role: 'admin',
    is_active: true,
    email_confirmed: true,
  },
  {
    user_id: 'u-sub-1',
    full_name: 'Sub Admin',
    email: 'sub@mandal.org',
    created_at: '2026-02-01T10:00:00Z',
    role: 'sub_admin',
    is_active: true,
    email_confirmed: true,
  },
  {
    user_id: 'u-member-1',
    full_name: 'Mandal Member',
    email: 'member@mandal.org',
    created_at: '2026-03-01T10:00:00Z',
    role: 'member',
    is_active: true,
    email_confirmed: true,
  },
  {
    user_id: 'u-user-1',
    full_name: 'New Signup',
    email: 'newsignup@mandal.org',
    created_at: '2026-04-01T10:00:00Z',
    role: 'user',
    is_active: true,
    email_confirmed: false,
  },
];

test('filterAndSortUserAccounts filters by search, role, and sorts by date', () => {
  const newestAll = filterAndSortUserAccounts(SAMPLE_ACCOUNTS, {
    search: '',
    roleFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(
    newestAll.map((a) => a.user_id),
    ['u-user-1', 'u-member-1', 'u-sub-1', 'u-admin-1']
  );

  const oldestSubAdmins = filterAndSortUserAccounts(SAMPLE_ACCOUNTS, {
    search: 'sub@',
    roleFilter: 'sub_admin',
    sortOrder: 'oldest',
  });
  assert.deepEqual(
    oldestSubAdmins.map((a) => a.user_id),
    ['u-sub-1']
  );

  const byUserId = filterAndSortUserAccounts(SAMPLE_ACCOUNTS, {
    search: 'u-member-1',
    roleFilter: 'all',
    sortOrder: 'newest',
  });
  assert.equal(byUserId.length, 1);
  assert.equal(byUserId[0].email, 'member@mandal.org');
});

test('last active admin and self-action guards prevent unsafe operations', () => {
  const activeAdmins = countActiveAdmins(SAMPLE_ACCOUNTS);
  assert.equal(activeAdmins, 1);
  assert.equal(isLastActiveAdmin(SAMPLE_ACCOUNTS[0], activeAdmins), true);

  // Self-action blocked
  const selfGuard = getAccountActionGuard(SAMPLE_ACCOUNTS[1], 'u-sub-1', activeAdmins);
  assert.equal(selfGuard.canChangeRole, false);
  assert.equal(selfGuard.canRemove, false);

  // Last active admin blocked even for another manager
  const lastAdminGuard = getAccountActionGuard(SAMPLE_ACCOUNTS[0], 'u-sub-1', activeAdmins);
  assert.equal(lastAdminGuard.canChangeRole, false);
  assert.equal(lastAdminGuard.canRemove, false);

  // Non-admin target allowed for Sub-Admin
  const userGuard = getAccountActionGuard(SAMPLE_ACCOUNTS[3], 'u-sub-1', activeAdmins);
  assert.equal(userGuard.canChangeRole, true);
  assert.equal(userGuard.canRemove, true);

  // With two active admins, another active admin can be modified
  assert.equal(isLastActiveAdmin(SAMPLE_ACCOUNTS[0], 2), false);
  const twoAdminGuard = getAccountActionGuard(SAMPLE_ACCOUNTS[0], 'u-sub-1', 2);
  assert.equal(twoAdminGuard.canChangeRole, true);
  assert.equal(twoAdminGuard.canRemove, true);
});

test('getDesignationTransitions excludes current role and labels promotions for user accounts', () => {
  const userOptions = getDesignationTransitions('user');
  assert.deepEqual(userOptions, [
    { role: 'member', label: 'Promote to Member' },
    { role: 'sub_admin', label: 'Promote to Sub-Admin' },
    { role: 'admin', label: 'Promote to Admin' },
  ]);

  const adminOptions = getDesignationTransitions('admin');
  assert.deepEqual(adminOptions, [
    { role: 'member', label: 'Change to Member' },
    { role: 'sub_admin', label: 'Change to Sub-Admin' },
    { role: 'user', label: 'Change to User' },
  ]);
});
