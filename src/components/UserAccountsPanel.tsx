import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownUp,
  ChevronDown,
  MoreVertical,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import { Modal } from './common/Modal';
import { RegistrationApprovalPanel } from './RegistrationApprovalPanel';
import { usePinVerification } from '../contexts/PinVerificationContext';
import {
  CloudUserAccount,
  getCurrentUserAccountId,
  listCloudUserAccounts,
  removeCloudUserAccount,
  setCloudUserAccountRole,
  UserAccountRole,
} from '../services/cloudUserAccountService';
import {
  countActiveAdmins,
  filterAndSortUserAccounts,
  getAccountActionGuard,
  getDesignationTransitions,
  USER_ACCOUNT_ROLE_BADGE_CLASSES,
  USER_ACCOUNT_ROLE_LABELS,
  USER_ACCOUNT_ROLES,
} from '../utils/userAccounts';

type ConfirmAction =
  | { kind: 'role'; account: CloudUserAccount; targetRole: UserAccountRole }
  | { kind: 'remove'; account: CloudUserAccount }
  | null;

type MenuAnchor = {
  userId: string;
  top: number;
  left: number;
};

interface UserAccountsPanelProps {
  embedded?: boolean;
  actorRole?: UserAccountRole;
}

export const UserAccountsPanel: React.FC<UserAccountsPanelProps> = ({
  embedded = false,
  actorRole,
}) => {
  const [accounts, setAccounts] = useState<CloudUserAccount[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserAccountRole>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [removalReason, setRemovalReason] = useState('');
  const [modalError, setModalError] = useState('');
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { requirePin } = usePinVerification();

  const loadAccounts = useCallback(async (quiet = false, preserveNotice = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const [rows, userId] = await Promise.all([listCloudUserAccounts(), getCurrentUserAccountId()]);
      setAccounts(rows);
      setCurrentUserId(userId);
      if (!preserveNotice) setNotice(null);
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'User Accounts लोड करता आले नाहीत.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
    // Auth users are not exposed through Realtime; refresh the scoped server-side list periodically.
    const interval = window.setInterval(() => void loadAccounts(true, true), 30000);
    return () => window.clearInterval(interval);
  }, [loadAccounts]);

  useEffect(() => {
    if (!menuAnchor) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuAnchor(null);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuAnchor(null);
    };
    const handleScroll = () => setMenuAnchor(null);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [menuAnchor]);

  const filteredAccounts = useMemo(
    () => filterAndSortUserAccounts(accounts, { search, roleFilter, sortOrder }),
    [accounts, roleFilter, search, sortOrder]
  );

  const activeCount = useMemo(() => accounts.filter((account) => account.is_active).length, [accounts]);
  const activeAdminCount = useMemo(() => countActiveAdmins(accounts), [accounts]);
  const effectiveActorRole = useMemo<UserAccountRole | undefined>(() => {
    if (actorRole) return actorRole;
    return accounts.find((account) => account.user_id === currentUserId)?.role;
  }, [actorRole, accounts, currentUserId]);

  const openActionMenu = (event: React.MouseEvent<HTMLButtonElement>, userId: string) => {
    if (menuAnchor?.userId === userId) {
      setMenuAnchor(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 224;
    const estimatedHeight = effectiveActorRole === 'sub_admin' ? 140 : 220;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const top =
      rect.bottom + estimatedHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - estimatedHeight - 6)
        : rect.bottom + 6;
    setMenuAnchor({ userId, top, left });
  };

  const openRoleConfirmModal = (account: CloudUserAccount, targetRole: UserAccountRole) => {
    setMenuAnchor(null);
    const guard = getAccountActionGuard(account, currentUserId, activeAdminCount, effectiveActorRole);
    if (!guard.canChangeRole || targetRole === account.role) return;
    if (effectiveActorRole === 'sub_admin' && (targetRole === 'admin' || targetRole === 'sub_admin')) return;
    setModalError('');
    setNotice(null);
    setConfirmAction({ kind: 'role', account, targetRole });
  };

  const openRemoveConfirmModal = (account: CloudUserAccount) => {
    setMenuAnchor(null);
    const guard = getAccountActionGuard(account, currentUserId, activeAdminCount, effectiveActorRole);
    if (!guard.canRemove) return;
    setRemovalReason('');
    setModalError('');
    setNotice(null);
    setConfirmAction({ kind: 'remove', account });
  };

  const closeConfirmModal = () => {
    if (busyId) return;
    setConfirmAction(null);
    setRemovalReason('');
    setModalError('');
  };

  const handleConfirmSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!confirmAction) return;
    setModalError('');

    const { account } = confirmAction;
    if (confirmAction.kind === 'role') {
      const targetRole = confirmAction.targetRole;
      const pinOk = await requirePin({
        actionLabel: `User Account designation बदला: ${account.full_name}`,
      });
      if (!pinOk) return;

      setBusyId(account.user_id);
      try {
        await setCloudUserAccountRole(account.user_id, targetRole);
        setNotice({
          type: 'ok',
          text: `${account.full_name} यांची भूमिका ${USER_ACCOUNT_ROLE_LABELS[targetRole]} करण्यात आली.`,
        });
        setConfirmAction(null);
        await loadAccounts(true, true);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Designation बदलता आले नाही.';
        setModalError(message);
      } finally {
        setBusyId(null);
      }
      return;
    }

    const trimmedReason = removalReason.trim();
    if (!trimmedReason || trimmedReason.length > 500) {
      setModalError('कृपया खाते हटविण्याचे कारण (१ ते ५०० अक्षरे) प्रविष्ट करा.');
      return;
    }

    const pinOk = await requirePin({
      actionLabel: `User Account कायमचे हटवा: ${account.full_name}`,
    });
    if (!pinOk) return;

    setBusyId(account.user_id);
    try {
      const result = await removeCloudUserAccount(account.user_id, trimmedReason);
      setNotice({
        type: 'ok',
        text: result.auditWarning
          ? `${account.full_name} यांचे User Account हटवले; अंतिम audit नोंद तपासणे आवश्यक आहे.`
          : `${account.full_name} यांचे User Account कायमचे हटवले.`,
      });
      setConfirmAction(null);
      setRemovalReason('');
      await loadAccounts(true, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'User Account हटवता आले नाही.';
      setModalError(message);
    } finally {
      setBusyId(null);
    }
  };

  const menuAccount = menuAnchor
    ? accounts.find((account) => account.user_id === menuAnchor.userId) ?? null
    : null;
  const menuGuard = menuAccount
    ? getAccountActionGuard(menuAccount, currentUserId, activeAdminCount, effectiveActorRole)
    : null;

  return (
    <section
      id={embedded ? undefined : 'user-accounts'}
      className={embedded ? 'overflow-hidden' : 'rounded-xl border bg-white shadow-sm overflow-hidden'}
    >
      <div className={embedded ? '' : 'px-5 pt-5'}>
        <RegistrationApprovalPanel
          actorRole={effectiveActorRole}
          onDecisionComplete={() => void loadAccounts(true, true)}
        />
      </div>
      <div className={`${embedded ? 'pb-4' : 'px-5 pb-5'} border-b space-y-3`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {!embedded ? (
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
                <Users className="h-5 w-5 text-forest shrink-0" />
                <span>User Accounts</span>
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                Admin सर्व खाती व्यवस्थापित करू शकतात; Sub-Admin फक्त Member व User खाती व्यवस्थापित करू शकतात.
              </p>
            </div>
          ) : (
            <p className="text-sm text-gray-500">
              Admin सर्व खाती व्यवस्थापित करू शकतात; Sub-Admin फक्त Member व User खाती व्यवस्थापित करू शकतात.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-green-50 border border-green-200 px-3 py-1 text-xs font-medium text-green-800">
              सक्रिय खाती: {activeCount}
            </span>
            <button
              type="button"
              onClick={() => void loadAccounts(true, false)}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative sm:col-span-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="नाव, ईमेल किंवा User ID शोधा"
              aria-label="Search user accounts"
              className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as 'all' | UserAccountRole)}
            className="rounded-lg border px-3 py-2 text-sm bg-white"
            aria-label="Designation filter"
          >
            <option value="all">सर्व Designations</option>
            {USER_ACCOUNT_ROLES.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortOrder((current) => (current === 'newest' ? 'oldest' : 'newest'))}
            className="inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-gray-50"
          >
            <ArrowDownUp className="h-4 w-4" />
            <span>{sortOrder === 'newest' ? 'नवीन नोंदणी प्रथम' : 'जुनी नोंदणी प्रथम'}</span>
          </button>
        </div>

        {notice && (
          <p
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`rounded-lg border px-3 py-2 text-sm ${
              notice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-green-200 bg-green-50 text-green-800'
            }`}
          >
            {notice.text}
          </p>
        )}
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-gray-500">User Accounts लोड होत आहेत…</div>
      ) : filteredAccounts.length === 0 ? (
        <div className="p-8 text-center text-sm text-gray-500">
          {accounts.length === 0
            ? 'अद्याप कोणतेही User Accounts उपलब्ध नाहीत.'
            : 'शोध निकषांशी जुळणारे खाते सापडले नाही.'}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full table-responsive-text">
              <thead className="bg-gray-50 text-xs sm:text-[13px] text-gray-600">
                <tr>
                  <th className="p-3 text-left">Sr. No.</th>
                  <th className="p-3 text-left">Name</th>
                  <th className="p-3 text-left">Email Address</th>
                  <th className="p-3 text-left">Registration Date</th>
                  <th className="p-3 text-left">Current Designation</th>
                  <th className="p-3 text-left">Account Status</th>
                  <th className="p-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredAccounts.map((account, index) => {
                  const guard = getAccountActionGuard(account, currentUserId, activeAdminCount, effectiveActorRole);
                  const isBusy = busyId === account.user_id;
                  return (
                    <tr key={account.user_id} className="hover:bg-gray-50/60">
                      <td className="p-3 text-gray-500 whitespace-nowrap">{index + 1}</td>
                      <td className="p-3 min-w-[235px]">
                        <div className="font-medium text-gray-900">
                          {account.full_name || 'नाव उपलब्ध नाही'}
                        </div>
                        <div
                          className="max-w-[200px] truncate font-mono text-[11px] text-gray-400"
                          title={account.user_id}
                        >
                          {account.user_id}
                        </div>
                        {!account.email_confirmed && (
                          <span className="mt-1 inline-block rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11.5px] font-medium text-amber-800">
                            Email verification pending
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-gray-700 break-words min-w-[200px]">
                        {account.email || '-'}
                      </td>
                      <td className="p-3 whitespace-nowrap text-gray-700">
                        {new Date(account.created_at).toLocaleString('mr-IN')}
                      </td>
                      <td className="p-3 min-w-[160px]">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${USER_ACCOUNT_ROLE_BADGE_CLASSES[account.role]}`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>{USER_ACCOUNT_ROLE_LABELS[account.role]}</span>
                        </span>
                        {guard.reason && (
                          <div className="mt-1 text-xs text-gray-500">{guard.reason}</div>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            account.is_active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {account.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isBusy || (!guard.canChangeRole && !guard.canRemove)}
                          aria-haspopup="menu"
                          aria-expanded={menuAnchor?.userId === account.user_id}
                          aria-label={`Actions for ${account.full_name || account.email}`}
                          onClick={(event) => openActionMenu(event, account.user_id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                          <span>{isBusy ? 'प्रक्रिया…' : 'Actions'}</span>
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Layout */}
          <div className="md:hidden divide-y divide-gray-100">
            {filteredAccounts.map((account, index) => {
              const guard = getAccountActionGuard(account, currentUserId, activeAdminCount, effectiveActorRole);
              const isBusy = busyId === account.user_id;
              return (
                <div key={account.user_id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-gray-400">#{index + 1}</div>
                      <div className="font-semibold text-gray-900 break-words">
                        {account.full_name || 'नाव उपलब्ध नाही'}
                      </div>
                      <div className="text-xs text-gray-600 break-all">{account.email}</div>
                      <div
                        className="mt-0.5 max-w-full truncate font-mono text-[11px] text-gray-400"
                        title={account.user_id}
                      >
                        {account.user_id}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        account.is_active
                          ? 'bg-green-100 text-green-800'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {account.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${USER_ACCOUNT_ROLE_BADGE_CLASSES[account.role]}`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>{USER_ACCOUNT_ROLE_LABELS[account.role]}</span>
                    </span>
                    {!account.email_confirmed && (
                      <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11.5px] font-medium text-amber-800">
                        Email verification pending
                      </span>
                    )}
                    <span className="text-gray-500">
                      नोंदणी: {new Date(account.created_at).toLocaleString('mr-IN')}
                    </span>
                  </div>

                  {guard.reason && <p className="text-xs text-gray-500">{guard.reason}</p>}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy || (!guard.canChangeRole && !guard.canRemove)}
                      aria-haspopup="menu"
                      aria-expanded={menuAnchor?.userId === account.user_id}
                      aria-label={`Actions for ${account.full_name || account.email}`}
                      onClick={(event) => openActionMenu(event, account.user_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                    >
                      <MoreVertical className="h-3.5 w-3.5" />
                      <span>{isBusy ? 'प्रक्रिया…' : 'Manage Designation / Account'}</span>
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className={`border-t ${embedded ? 'pt-3' : 'px-5 py-3'} text-xs text-gray-500`}>
        एकूण नोंदणीकृत खाती: {accounts.length}
      </div>

      {/* Floating Action Menu */}
      {menuAnchor && menuAccount && menuGuard && createPortal((
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions menu for ${menuAccount.full_name || menuAccount.email}`}
          style={{ top: menuAnchor.top, left: menuAnchor.left }}
          className="fixed z-[1000] max-h-[calc(100dvh-24px)] w-56 overflow-y-auto overscroll-contain rounded-xl border bg-white py-1.5 shadow-lg"
        >
          <div className="px-3 py-1.5 border-b text-[11px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            <UserCog className="h-3.5 w-3.5 text-forest" />
            <span>Change Designation</span>
          </div>
          {getDesignationTransitions(menuAccount.role, effectiveActorRole).map((option) => (
            <button
              key={option.role}
              type="button"
              role="menuitem"
              disabled={!menuGuard.canChangeRole}
              onClick={() => openRoleConfirmModal(menuAccount, option.role)}
              className="w-full px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-40"
            >
              {option.label}
            </button>
          ))}
          <div className="my-1 border-t" />
          <button
            type="button"
            role="menuitem"
            disabled={!menuGuard.canRemove}
            onClick={() => openRemoveConfirmModal(menuAccount)}
            className="w-full px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-1.5 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Account</span>
          </button>
        </div>
      ), document.body)}



      {/* Designation / Account Removal Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={closeConfirmModal}
        title={
          confirmAction?.kind === 'role'
            ? 'Designation बदलण्याची पुष्टी करा'
            : 'User Account कायमचे हटवा'
        }
      >
        {confirmAction && (
          <form onSubmit={handleConfirmSubmit} className="space-y-4">
            {confirmAction.kind === 'role' ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950 space-y-2">
                <p>
                  <strong>{confirmAction.account.full_name}</strong> ({confirmAction.account.email})
                  यांची भूमिका बदलली जाईल:
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-medium ${USER_ACCOUNT_ROLE_BADGE_CLASSES[confirmAction.account.role]}`}
                  >
                    {USER_ACCOUNT_ROLE_LABELS[confirmAction.account.role]}
                  </span>
                  <span className="text-gray-500">→</span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-medium ${USER_ACCOUNT_ROLE_BADGE_CLASSES[confirmAction.targetRole]}`}
                  >
                    {USER_ACCOUNT_ROLE_LABELS[confirmAction.targetRole]}
                  </span>
                </div>
                <p className="text-xs text-amber-900">
                  हा बदल त्वरित लागू होईल आणि Admin Audit Log मध्ये नोंदवला जाईल. Cloud सभासद निर्देशिकेत कोणताही बदल होणार नाही.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 space-y-1">
                  <p className="font-semibold">कायमचे खाते हटविण्याची चेतावणी</p>
                  <p>
                    <strong>{confirmAction.account.full_name}</strong> ({confirmAction.account.email})
                    यांचे Supabase Auth लॉगिन खाते कायमचे हटवले जाईल. ही कृती पूर्ववत करता येणार नाही.
                  </p>
                  <p className="text-xs text-red-800">
                    जुन्या आर्थिक नोंदी व Admin Audit Log सुरक्षित राहतील.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="remove-user-account-reason"
                    className="block text-sm font-medium text-gray-700 mb-1"
                  >
                    खाते हटविण्याचे कारण *
                  </label>
                  <input
                    id="remove-user-account-reason"
                    type="text"
                    required
                    maxLength={500}
                    value={removalReason}
                    onChange={(event) => setRemovalReason(event.target.value)}
                    placeholder="उदा. चुकीचे खाते / सदस्यत्व समाप्त"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {modalError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-800"
              >
                {modalError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={closeConfirmModal}
                className="px-4 py-2 rounded-lg bg-gray-200 text-gray-800 text-sm hover:bg-gray-300 disabled:opacity-50"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={Boolean(busyId)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50 ${
                  confirmAction.kind === 'remove'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-forest hover:bg-amber-800'
                }`}
              >
                {confirmAction.kind === 'remove' ? (
                  <>
                    <Trash2 className="h-4 w-4" />
                    <span>{busyId ? 'हटवत आहे…' : 'कायमचे हटवा'}</span>
                  </>
                ) : (
                  <span>{busyId ? 'जतन होत आहे…' : 'होय, भूमिका बदला'}</span>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
};
