import type { CloudUserAccount, UserAccountRole } from '../services/cloudUserAccountService';

export const USER_ACCOUNT_ROLES: { value: UserAccountRole; label: string }[] = [
  { value: 'user', label: 'User' },
  { value: 'member', label: 'Member' },
  { value: 'sub_admin', label: 'Sub-Admin' },
  { value: 'admin', label: 'Admin' },
];

export const USER_ACCOUNT_ROLE_LABELS: Record<UserAccountRole, string> = {
  user: 'User',
  member: 'Member',
  sub_admin: 'Sub-Admin',
  admin: 'Admin',
};

export const USER_ACCOUNT_ROLE_BADGE_CLASSES: Record<UserAccountRole, string> = {
  user: 'bg-gray-100 text-gray-700 border-gray-200',
  member: 'bg-blue-50 text-blue-800 border-blue-200',
  sub_admin: 'bg-amber-50 text-amber-900 border-amber-200',
  admin: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export interface AccountActionGuard {
  canChangeRole: boolean;
  canRemove: boolean;
  reason?: string;
}

export function countActiveAdmins(accounts: CloudUserAccount[]): number {
  return accounts.filter((account) => account.role === 'admin' && account.is_active).length;
}

export function isLastActiveAdmin(account: CloudUserAccount, activeAdminCount: number): boolean {
  return account.role === 'admin' && account.is_active && activeAdminCount <= 1;
}

export function getAccountActionGuard(
  account: CloudUserAccount,
  currentUserId: string,
  activeAdminCount: number,
  actorRole?: UserAccountRole
): AccountActionGuard {
  if (account.user_id === currentUserId) {
    return {
      canChangeRole: false,
      canRemove: false,
      reason: 'स्वतःची भूमिका बदलता किंवा खाते हटवता येणार नाही',
    };
  }
  if (actorRole === 'sub_admin' && (account.role === 'admin' || account.role === 'sub_admin')) {
    return {
      canChangeRole: false,
      canRemove: false,
      reason: 'फक्त Admin हे Admin / Sub-Admin खाते बदलू किंवा हटवू शकतात',
    };
  }
  if (isLastActiveAdmin(account, activeAdminCount)) {
    return {
      canChangeRole: false,
      canRemove: false,
      reason: 'शेवटचा सक्रिय Admin बदलता किंवा हटवता येणार नाही',
    };
  }
  return {
    canChangeRole: true,
    canRemove: true,
  };
}

export function filterAndSortUserAccounts(
  accounts: CloudUserAccount[],
  options: {
    search: string;
    roleFilter: 'all' | UserAccountRole;
    sortOrder: 'newest' | 'oldest';
  }
): CloudUserAccount[] {
  const query = options.search.trim().toLowerCase();
  return accounts
    .filter((account) => options.roleFilter === 'all' || account.role === options.roleFilter)
    .filter(
      (account) =>
        !query ||
        account.full_name.toLowerCase().includes(query) ||
        account.email.toLowerCase().includes(query) ||
        account.user_id.toLowerCase().includes(query)
    )
    .sort((a, b) => {
      const difference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return options.sortOrder === 'newest' ? -difference : difference;
    });
}

export function getDesignationTransitions(
  currentRole: UserAccountRole,
  actorRole?: UserAccountRole
): {
  role: UserAccountRole;
  label: string;
}[] {
  const ordered: UserAccountRole[] =
    actorRole === 'sub_admin' ? ['member', 'user'] : ['member', 'sub_admin', 'admin', 'user'];
  return ordered
    .filter((role) => role !== currentRole)
    .map((role) => ({
      role,
      label:
        currentRole === 'user' && (role === 'member' || role === 'sub_admin' || role === 'admin')
          ? `Promote to ${USER_ACCOUNT_ROLE_LABELS[role]}`
          : `Change to ${USER_ACCOUNT_ROLE_LABELS[role]}`,
    }));
}
