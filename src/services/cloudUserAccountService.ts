import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';

export type UserAccountRole = 'user' | 'member' | 'sub_admin' | 'admin';

export type CloudUserAccount = {
  user_id: string;
  full_name: string;
  email: string;
  created_at: string;
  role: UserAccountRole;
  is_active: boolean;
  email_confirmed: boolean;
};

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

async function accountManagerContext() {
  const context = await getActiveMandalContext();
  if (context.role !== 'admin' && context.role !== 'sub_admin') {
    throw new Error('फक्त Admin आणि Sub-Admin वापरकर्ता खाती व्यवस्थापित करू शकतात.');
  }
  return context;
}

export async function listCloudUserAccounts(): Promise<CloudUserAccount[]> {
  await accountManagerContext();
  const { data, error } = await client().functions.invoke('manage-user-accounts', {
    body: { action: 'list' },
  });
  if (error) throw new Error(error.message || 'User Accounts लोड करता आले नाहीत.');
  if (data?.error) throw new Error(data.error);
  return (data?.accounts ?? []) as CloudUserAccount[];
}

export async function setCloudUserAccountRole(userId: string, role: UserAccountRole): Promise<void> {
  const { mandalId } = await accountManagerContext();
  const { error } = await client().rpc('set_mandal_user_account_role', {
    p_mandal_id: mandalId,
    p_target_user_id: userId,
    p_role: role,
  });
  if (error) throw error;
}

export async function removeCloudUserAccount(userId: string, reason: string): Promise<{ auditWarning: boolean }> {
  await accountManagerContext();
  const { data, error } = await client().functions.invoke('manage-user-accounts', {
    body: { action: 'delete', targetUserId: userId, reason: reason.trim() },
  });
  if (error) throw new Error(error.message || 'User Account हटवता आले नाही.');
  if (data?.error) throw new Error(data.error);
  if (!data?.success) throw new Error('User Account हटवण्याची पुष्टी मिळाली नाही.');
  return { auditWarning: !!data.auditWarning };
}

export async function getCurrentUserAccountId(): Promise<string> {
  const { data, error } = await client().auth.getUser();
  if (error || !data.user) throw error ?? new Error('Please sign in.');
  return data.user.id;
}
