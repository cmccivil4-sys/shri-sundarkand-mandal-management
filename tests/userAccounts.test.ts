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

test('sub_admin actorRole restricts Admin/Sub-Admin account actions and role transitions', () => {
  const twoAdmins: CloudUserAccount[] = [
    SAMPLE_ACCOUNTS[0],
    {
      ...SAMPLE_ACCOUNTS[0],
      user_id: 'u-admin-2',
      email: 'admin2@mandal.org',
    },
    SAMPLE_ACCOUNTS[1],
    {
      ...SAMPLE_ACCOUNTS[1],
      user_id: 'u-sub-2',
      email: 'sub2@mandal.org',
    },
    SAMPLE_ACCOUNTS[2],
    SAMPLE_ACCOUNTS[3],
  ];
  const activeAdmins = countActiveAdmins(twoAdmins);
  assert.equal(activeAdmins, 2);

  // Sub-Admin cannot modify or remove Admin or another Sub-Admin
  const adminGuardForSubAdmin = getAccountActionGuard(twoAdmins[0], 'u-sub-1', activeAdmins, 'sub_admin');
  assert.equal(adminGuardForSubAdmin.canChangeRole, false);
  assert.equal(adminGuardForSubAdmin.canRemove, false);

  const peerSubAdminGuard = getAccountActionGuard(twoAdmins[3], 'u-sub-1', activeAdmins, 'sub_admin');
  assert.equal(peerSubAdminGuard.canChangeRole, false);
  assert.equal(peerSubAdminGuard.canRemove, false);

  // Sub-Admin can still manage Member and User accounts
  const memberGuard = getAccountActionGuard(twoAdmins[4], 'u-sub-1', activeAdmins, 'sub_admin');
  assert.equal(memberGuard.canChangeRole, true);
  assert.equal(memberGuard.canRemove, true);

  // Admin can modify another Admin and Sub-Admin when >=2 active admins exist
  const adminGuardForAdmin = getAccountActionGuard(twoAdmins[1], 'u-admin-1', activeAdmins, 'admin');
  assert.equal(adminGuardForAdmin.canChangeRole, true);
  assert.equal(adminGuardForAdmin.canRemove, true);

  // Sub-Admin transitions exclude Admin and Sub-Admin targets
  assert.deepEqual(getDesignationTransitions('user', 'sub_admin'), [
    { role: 'member', label: 'Promote to Member' },
  ]);
  assert.deepEqual(getDesignationTransitions('member', 'sub_admin'), [
    { role: 'user', label: 'Change to User' },
  ]);
  assert.deepEqual(getDesignationTransitions('user', 'admin'), [
    { role: 'member', label: 'Promote to Member' },
    { role: 'sub_admin', label: 'Promote to Sub-Admin' },
    { role: 'admin', label: 'Promote to Admin' },
  ]);
});
