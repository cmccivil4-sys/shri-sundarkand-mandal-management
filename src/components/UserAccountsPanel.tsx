import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, RefreshCw, Search, ShieldCheck, Trash2, Users } from 'lucide-react';
import { usePinVerification } from '../contexts/PinVerificationContext';
import {
  CloudUserAccount,
  listCloudUserAccounts,
  getCurrentUserAccountId,
  removeCloudUserAccount,
  setCloudUserAccountRole,
  UserAccountRole,
} from '../services/cloudUserAccountService';

const ROLE_OPTIONS: { value: UserAccountRole; label: string }[] = [
  { value: 'user', label: 'User' },
  { value: 'member', label: 'Member' },
  { value: 'sub_admin', label: 'Sub-Admin' },
  { value: 'admin', label: 'Admin' },
];

const ROLE_LABELS: Record<UserAccountRole, string> = {
  user: 'User',
  member: 'Member',
  sub_admin: 'Sub-Admin',
  admin: 'Admin',
};

export const UserAccountsPanel: React.FC = () => {
  const [accounts, setAccounts] = useState<CloudUserAccount[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [pendingRoles, setPendingRoles] = useState<Record<string, UserAccountRole>>({});
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserAccountRole>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const { requirePin } = usePinVerification();

  const loadAccounts = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const [rows, userId] = await Promise.all([listCloudUserAccounts(), getCurrentUserAccountId()]);
      setAccounts(rows);
      setCurrentUserId(userId);
      setPendingRoles(Object.fromEntries(rows.map(row => [row.user_id, row.role])));
      setNotice(null);
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'User Accounts लोड करता आले नाहीत.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
    // Auth users are not exposed through Realtime; refresh the scoped server-side list periodically.
    const interval = window.setInterval(() => void loadAccounts(true), 30000);
    return () => window.clearInterval(interval);
  }, [loadAccounts]);

  const filteredAccounts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return accounts
      .filter(account => roleFilter === 'all' || account.role === roleFilter)
      .filter(account => !query ||
        account.full_name.toLowerCase().includes(query) ||
        account.email.toLowerCase().includes(query) ||
        account.user_id.toLowerCase().includes(query))
      .sort((a, b) => {
        const difference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return sortOrder === 'newest' ? -difference : difference;
      });
  }, [accounts, roleFilter, search, sortOrder]);

  const handleRoleSave = async (account: CloudUserAccount) => {
    const nextRole = pendingRoles[account.user_id] ?? account.role;
    if (nextRole === account.role) return;
    const label = ROLE_LABELS[nextRole];
    if (!window.confirm(`${account.full_name} यांची भूमिका ${ROLE_LABELS[account.role]} वरून ${label} करायची आहे का?`)) return;
    const pinOk = await requirePin({ actionLabel: `User Account designation बदला: ${account.full_name}` });
    if (!pinOk) return;

    setBusyId(account.user_id);
    try {
      await setCloudUserAccountRole(account.user_id, nextRole);
      await loadAccounts(true);
      setNotice({ type: 'ok', text: `${account.full_name} यांची भूमिका ${label} करण्यात आली.` });
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Designation बदलता आले नाही.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (account: CloudUserAccount) => {
    if (!window.confirm(`कायमचे हटवा?\n\n${account.full_name}\n${account.email}\n\nयामुळे Supabase Auth खाते आणि त्याचा प्रवेश हटवला जाईल. ही कृती पूर्ववत करता येणार नाही.`)) return;
    const reason = window.prompt('खाते हटविण्याचे कारण नोंदवा:');
    if (reason === null) return;
    if (!reason.trim()) {
      setNotice({ type: 'error', text: 'खाते हटविण्याचे कारण आवश्यक आहे.' });
      return;
    }
    const pinOk = await requirePin({ actionLabel: `User Account कायमचे हटवा: ${account.full_name}` });
    if (!pinOk) return;

    setBusyId(account.user_id);
    try {
      const result = await removeCloudUserAccount(account.user_id);
      setNotice({ type: 'ok', text: result.auditWarning ? `${account.full_name} यांचे User Account हटवले; अंतिम audit नोंद तपासणे आवश्यक आहे.` : `${account.full_name} यांचे User Account कायमचे हटवले.` });
      await loadAccounts(true);
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'User Account हटवता आले नाही.' });
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = accounts.filter(account => account.is_active).length;

  return (
    <section id="user-accounts" className="rounded-xl border bg-white shadow-sm overflow-hidden">
      <div className="p-5 border-b space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-gray-900">
              <Users className="h-5 w-5 text-forest" />
              User Accounts
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              ॲपवर नोंदणी केलेली सर्व खाती. Admin आणि Sub-Admin यांना समान व्यवस्थापन अधिकार आहेत.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-green-50 border border-green-200 px-3 py-1 text-xs text-green-800">
              सक्रिय खाती: {activeCount}
            </span>
            <button type="button" onClick={() => void loadAccounts(true)} disabled={refreshing || loading}
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: 'एकूण Login खाती', value: accounts.length },
            { label: 'Admin', value: accounts.filter(a => a.role === 'admin').length },
            { label: 'Sub-Admin', value: accounts.filter(a => a.role === 'sub_admin').length },
            { label: 'Member', value: accounts.filter(a => a.role === 'member').length },
            { label: 'User', value: accounts.filter(a => a.role === 'user').length },
          ].map(item => (
            <div key={item.label} className="rounded-lg border bg-gray-50 p-3">
              <p className="text-xs text-gray-500">{item.label}</p>
              <p className="mt-1 text-2xl font-bold text-gray-900">{loading ? '—' : item.value}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500">सक्रिय खाती: {accounts.filter(a => a.is_active).length} · निष्क्रिय खाती: {accounts.filter(a => !a.is_active).length}. खालील सभासद निर्देशिका ही Login Accounts पासून स्वतंत्र आहे.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative sm:col-span-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input value={search} onChange={event => setSearch(event.target.value)}
              placeholder="नाव, ईमेल किंवा User ID शोधा"
              className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm" />
          </div>
          <select value={roleFilter} onChange={event => setRoleFilter(event.target.value as 'all' | UserAccountRole)}
            className="rounded-lg border px-3 py-2 text-sm bg-white" aria-label="Designation filter">
            <option value="all">सर्व Designations</option>
            {ROLE_OPTIONS.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}
          </select>
          <button type="button" onClick={() => setSortOrder(current => current === 'newest' ? 'oldest' : 'newest')}
            className="inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-gray-50">
            <ArrowDownUp className="h-4 w-4" /> {sortOrder === 'newest' ? 'नवीन नोंदणी प्रथम' : 'जुनी नोंदणी प्रथम'}
          </button>
        </div>
        {notice && (
          <p role={notice.type === 'error' ? 'alert' : 'status'}
            className={`rounded-lg border px-3 py-2 text-sm ${notice.type === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}>
            {notice.text}
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        {loading ? <div className="p-8 text-center text-sm text-gray-500">User Accounts लोड होत आहेत…</div>
          : filteredAccounts.length === 0 ? <div className="p-8 text-center text-sm text-gray-500">
            {accounts.length === 0 ? 'अद्याप कोणतेही User Accounts उपलब्ध नाहीत.' : 'शोध निकषांशी जुळणारे खाते सापडले नाही.'}
          </div>
          : <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-600">
              <tr>
                <th className="p-3 text-left">Sr. No.</th>
                <th className="p-3 text-left">Name / Email</th>
                <th className="p-3 text-left">Registration Date</th>
                <th className="p-3 text-left">Designation</th>
                <th className="p-3 text-left">Account Status</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredAccounts.map((account, index) => (
                <tr key={account.user_id} className="hover:bg-gray-50/60">
                  <td className="p-3 text-gray-500">{index + 1}</td>
                  <td className="p-3 min-w-[220px]">
                    <div className="font-medium text-gray-900">{account.full_name || 'नाव उपलब्ध नाही'}</div>
                    <div className="text-xs text-gray-500">{account.email}</div>
                    <div className="text-[11px] text-gray-400 break-all">{account.user_id}</div>
                    {!account.email_confirmed && <span className="mt-1 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">Email verification pending</span>}
                  </td>
                  <td className="p-3 whitespace-nowrap">{new Date(account.created_at).toLocaleString('mr-IN')}</td>
                  <td className="p-3 min-w-[155px]">
                    <select value={pendingRoles[account.user_id] ?? account.role}
                      onChange={event => setPendingRoles(current => ({ ...current, [account.user_id]: event.target.value as UserAccountRole }))}
                      disabled={busyId === account.user_id || account.user_id === currentUserId}
                      className="w-full rounded-lg border px-2 py-1.5 text-sm bg-white">
                      {ROLE_OPTIONS.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}
                    </select>
                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-gray-400">
                      <ShieldCheck className="h-3 w-3" /> {account.user_id === currentUserId ? "स्वतःची भूमिका बदलता येणार नाही" : "बदल त्वरित लागू होईल"}
                    </span>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium ${account.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                      {account.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    <div className="inline-flex flex-col sm:flex-row gap-2">
                      <button type="button" disabled={busyId === account.user_id || account.user_id === currentUserId || (pendingRoles[account.user_id] ?? account.role) === account.role}
                        onClick={() => void handleRoleSave(account)}
                        className="rounded-lg bg-forest px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-40">
                        {busyId === account.user_id ? 'प्रक्रिया…' : 'Save'}
                      </button>
                      <button type="button" disabled={busyId === account.user_id || account.user_id === currentUserId}
                        onClick={() => void handleRemove(account)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-40">
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>}
      </div>
      <div className="border-t px-5 py-3 text-xs text-gray-500">
        एकूण नोंदणीकृत खाती: {accounts.length} · ही यादी Cloud सभासद निर्देशिकेपासून स्वतंत्र आहे.
      </div>
    </section>
  );
};
