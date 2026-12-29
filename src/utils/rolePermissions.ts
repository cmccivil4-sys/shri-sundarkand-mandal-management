export type AppRole = 'admin' | 'sub_admin' | 'member' | 'user';

export type V2TabKey =
  | 'dashboard'
  | 'transactions'
  | 'reports'
  | 'programs'
  | 'bhajans'
  | 'music'
  | 'members'
  | 'settings';

export interface RolePermissions {
  canViewDashboard: boolean;
  canManageDashboard: boolean;
  canAccessAccounting: boolean;
  canAddIncome: boolean;
  canAutoApproveExpense: boolean;
  canManageLedger: boolean;
  canAccessReports: boolean;
  canAccessPrograms: boolean;
  canManagePrograms: boolean;
  canSubmitPathBooking: boolean;
  canManagePathBookings: boolean;
  canAccessBhajans: boolean;
  canManageBhajans: boolean;
  canAccessSundarkandReader: boolean;
  canManageSundarkandSource: boolean;
  canAccessMusic: boolean;
  canManageMusic: boolean;
  canAccessMembers: boolean;
  canManageUserAccounts: boolean;
  canInviteMembers: boolean;
  canManageDirectory: boolean;
  canDeleteDirectoryMember: boolean;
  canAccessSettings: boolean;
  canEditMandalSettings: boolean;
  canEditContactDetails: boolean;
  canAccessCloudBackup: boolean;
  canAccessFactoryReset: boolean;
}

export function normalizeAppRole(raw: unknown): AppRole {
  if (raw === 'admin' || raw === 'sub_admin' || raw === 'member' || raw === 'user') {
    return raw;
  }
  return 'user';
}

export function getRolePermissions(role: AppRole | null | undefined): RolePermissions {
  const isAdmin = role === 'admin';
  const isCoAdmin = role === 'sub_admin';
  const isManager = isAdmin || isCoAdmin;
  const isApprovedUser = role === 'admin' || role === 'sub_admin' || role === 'member' || role === 'user';

  return {
    canViewDashboard: isApprovedUser,
    canManageDashboard: isManager,
    canAccessAccounting: isManager,
    // Preserve existing Admin-only Income entry and Expense auto-approval rules.
    canAddIncome: isAdmin,
    canAutoApproveExpense: isAdmin,
    canManageLedger: isManager,
    canAccessReports: isManager,
    canAccessPrograms: isApprovedUser,
    canManagePrograms: isManager,
    canSubmitPathBooking: isApprovedUser,
    canManagePathBookings: isManager,
    canAccessBhajans: isApprovedUser,
    canManageBhajans: isManager,
    canAccessSundarkandReader: isApprovedUser,
    canManageSundarkandSource: isManager,
    canAccessMusic: isApprovedUser,
    canManageMusic: isManager,
    canAccessMembers: isManager,
    canManageUserAccounts: isManager,
    canInviteMembers: isAdmin,
    canManageDirectory: isManager,
    canDeleteDirectoryMember: isAdmin,
    canAccessSettings: isApprovedUser,
    canEditMandalSettings: isAdmin,
    canEditContactDetails: isManager,
    canAccessCloudBackup: isAdmin,
    canAccessFactoryReset: isAdmin,
  };
}

export function canAccessV2Tab(tab: V2TabKey, role: AppRole | null | undefined): boolean {
  const perms = getRolePermissions(role);
  switch (tab) {
    case 'dashboard':
      return perms.canViewDashboard;
    case 'transactions':
      return perms.canAccessAccounting;
    case 'reports':
      return perms.canAccessReports;
    case 'programs':
      return perms.canAccessPrograms;
    case 'bhajans':
      return perms.canAccessBhajans;
    case 'music':
      return perms.canAccessMusic;
    case 'members':
      return perms.canAccessMembers;
    case 'settings':
      return perms.canAccessSettings;
    default:
      return false;
  }
}

export const V2_MAIN_TABS: ReadonlyArray<{
  key: V2TabKey;
  to: string;
  label: string;
  headerTitle: string;
}> = [
  { key: 'dashboard', to: '/dashboard', label: 'Dashboard', headerTitle: 'Dashboard' },
  {
    key: 'transactions',
    to: '/transactions',
    label: 'जमा-खर्च व्यवस्थापन',
    headerTitle: 'जमा-खर्च व्यवस्थापन',
  },
  {
    key: 'reports',
    to: '/reports',
    label: 'मासिक नोंदी आणि अहवाल',
    headerTitle: 'मासिक नोंदी आणि अहवाल',
  },
  {
    key: 'programs',
    to: '/programs',
    label: 'कार्यक्रम व्यवस्थापन',
    headerTitle: 'कार्यक्रम व्यवस्थापन',
  },
  { key: 'bhajans', to: '/bhajans', label: 'भजन संग्रह', headerTitle: 'भजन संग्रह' },
  { key: 'music', to: '/music', label: 'संगीत', headerTitle: 'संगीत' },
  {
    key: 'members',
    to: '/members',
    label: 'सभासद व्यवस्थापन',
    headerTitle: 'सभासद व्यवस्थापन',
  },
  { key: 'settings', to: '/settings', label: 'Settings', headerTitle: 'Settings' },
];

export const APP_ROLE_DISPLAY_LABELS: Record<AppRole, string> = {
  admin: 'Admin',
  sub_admin: 'Co-Admin',
  member: 'सभासद (Member)',
  user: 'वापरकर्ता (User)',
};
