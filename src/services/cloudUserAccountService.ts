import { supabase } from '../lib/supabase';
import { extractEdgeFunctionErrorMessage } from '../utils/edgeFunctionError';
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

async function getAccessToken(): Promise<string> {
  const { data, error } = await client().auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) {
    throw new Error('तुमचे लॉगिन सत्र संपले आहे. कृपया पुन्हा साइन इन करा.');
  }
  return token;
}

async function invokeManageUserAccounts<T>(
  body: Record<string, unknown>,
  fallbackError: string
): Promise<T> {
  const token = await getAccessToken();
  const { data, error } = await client().functions.invoke<T>('manage-user-accounts', {
    body,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (error) {
    throw new Error(await extractEdgeFunctionErrorMessage(error, data, fallbackError));
  }
  if (data && typeof data === 'object' && 'error' in data) {
    throw new Error(await extractEdgeFunctionErrorMessage(null, data, fallbackError));
  }
  return data as T;
}

export async function listCloudUserAccounts(): Promise<CloudUserAccount[]> {
  await accountManagerContext();
  const data = await invokeManageUserAccounts<{ accounts?: CloudUserAccount[] }>(
    { action: 'list' },
    'User Accounts लोड करता आले नाहीत.'
  );
  return data?.accounts ?? [];
}

function formatRoleRpcError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error;
  const raw =
    error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
      ? (error as { message: string }).message.trim()
      : '';
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const lower = raw.toLowerCase();

  if (code === 'PGRST202' || lower.includes('could not find the function')) {
    return new Error('सर्व्हरवर User Account भूमिका बदलण्याची सुविधा (migration) अद्याप अद्ययावत नाही.');
  }
  if (lower.includes('only the admin')) {
    return new Error('फक्त Admin हे Admin किंवा Co-Admin पदनाम बदलू शकतात.');
  }
  if (lower.includes('last active admin')) {
    return new Error('शेवटच्या सक्रिय Admin चे पदनाम बदलता येत नाही.');
  }
  if (lower.includes('access denied')) {
    return new Error('ही भूमिका बदलण्यासाठी आपल्याला आवश्यक अधिकार नाहीत.');
  }
  if (lower.includes('authentication required') || lower.includes('jwt expired') || lower.includes('please sign in')) {
    return new Error('तुमचे लॉगिन सत्र संपले आहे. कृपया पुन्हा साइन इन करा.');
  }
  if (lower.includes('valid different target account')) {
    return new Error('स्वतःचे पदनाम बदलता येत नाही.');
  }
  if (lower.includes('user account not found')) {
    return new Error('निवडलेले वापरकर्ता खाते सापडले नाही. कृपया यादी रीफ्रेश करा.');
  }
  return new Error(raw || fallback);
}

export async function setCloudUserAccountRole(userId: string, role: UserAccountRole): Promise<void> {
  const { mandalId } = await accountManagerContext();
  const { error } = await client().rpc('set_mandal_user_account_role', {
    p_mandal_id: mandalId,
    p_target_user_id: userId,
    p_role: role,
  });
  if (error) throw formatRoleRpcError(error, 'Designation बदलता आले नाही.');
}

export async function removeCloudUserAccount(userId: string, reason: string): Promise<{ auditWarning: boolean }> {
  await accountManagerContext();
  const data = await invokeManageUserAccounts<{ success?: boolean; auditWarning?: boolean }>(
    { action: 'delete', targetUserId: userId, reason: reason.trim() },
    'User Account हटवता आले नाही.'
  );
  if (!data?.success) throw new Error('User Account हटवण्याची पुष्टी मिळाली नाही.');
  return { auditWarning: !!data.auditWarning };
}

export async function getCurrentUserAccountId(): Promise<string> {
  const { data, error } = await client().auth.getUser();
  if (error || !data.user) {
    throw formatRoleRpcError(error, 'तुमचे लॉगिन सत्र संपले आहे. कृपया पुन्हा साइन इन करा.');
  }
  return data.user.id;
}

export type RegistrationApprovalRequest = {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  status: 'PENDING';
  requested_at: string;
};

export async function listRegistrationApprovalRequests(): Promise<RegistrationApprovalRequest[]> {
  await accountManagerContext();
  const data = await invokeManageUserAccounts<{ requests?: RegistrationApprovalRequest[] }>(
    { action: 'list_registration_requests' },
    'मंजुरीसाठी आलेल्या नोंदण्या लोड करता आल्या नाहीत.'
  );
  return data?.requests ?? [];
}

export async function decideRegistrationApproval(
  userId: string,
  decision: 'approve' | 'reject',
  role?: Exclude<UserAccountRole, 'user'>
): Promise<void> {
  await accountManagerContext();
  const data = await invokeManageUserAccounts<{ success?: boolean; error?: string }>(
    { action: 'decide_registration_request', targetUserId: userId, reason: decision, ...(role ? { role } : {}) },
    'नोंदणी मंजुरी प्रक्रिया पूर्ण करता आली नाही.'
  );
  if (!data?.success) throw new Error(data?.error || 'मंजुरीची पुष्टी मिळाली नाही.');
}
