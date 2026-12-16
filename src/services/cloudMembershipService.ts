import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';

export type CloudAccessMember = {
  user_id: string;
  role: 'admin' | 'sub_admin' | 'member';
  is_active: boolean;
  full_name: string | null;
  email: string;
  created_at: string;
  deactivated_at: string | null;
  deactivation_reason: string | null;
};
function client(){if(!supabase)throw new Error('Supabase is not configured.');return supabase;}
async function adminContext(){
 const ctx=await getActiveMandalContext();
 if(ctx.role!=='admin')throw new Error('फक्त प्रशासक प्रवेश सदस्य व्यवस्थापित करू शकतात.');
 return ctx;
}
export async function listCloudAccessMembers():Promise<CloudAccessMember[]>{
 const {mandalId}=await adminContext();
 const {data,error}=await client().rpc('get_admin_mandal_members',{p_mandal_id:mandalId});
 if(error)throw error;
 return (data??[]) as CloudAccessMember[];
}
export async function setCloudAccessMemberStatus(userId:string,active:boolean,reason?:string):Promise<void>{
 const {mandalId}=await adminContext();
 const {error}=await client().rpc('set_mandal_member_status',{
  p_mandal_id:mandalId,p_target_user_id:userId,p_active:active,p_reason:reason??null
 });
 if(error)throw error;
}


export type CloudAdminApproval = {
  id: string;
  mandal_id: string;
  action_type: 'PROMOTE_ADMIN' | 'REMOVE_ADMIN';
  target_user_id: string;
  requested_by: string;
  approved_by: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reason: string | null;
  created_at: string;
  completed_at: string | null;
  rejection_reason: string | null;
};

export async function getCurrentAdminUserId(): Promise<string> {
  await adminContext();
  const { data, error } = await client().auth.getUser();
  if (error || !data.user) throw error ?? new Error('Please sign in.');
  return data.user.id;
}

export async function listCloudAdminApprovals(): Promise<CloudAdminApproval[]> {
  const { mandalId } = await adminContext();
  const { data, error } = await client().from('admin_approvals')
    .select('id,mandal_id,action_type,target_user_id,requested_by,approved_by,status,reason,created_at,completed_at,rejection_reason')
    .eq('mandal_id', mandalId)
    .eq('status', 'PENDING')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CloudAdminApproval[];
}

export async function promoteInitialCoAdmin(userId: string, reason?: string): Promise<void> {
  const { mandalId } = await adminContext();
  const { error } = await client().rpc('promote_initial_co_admin', {
    p_mandal_id: mandalId, p_target_user_id: userId, p_reason: reason ?? null,
  });
  if (error) throw error;
}

export async function requestAdminPromotion(userId: string, reason?: string): Promise<void> {
  const { mandalId } = await adminContext();
  const { error } = await client().rpc('request_admin_promotion', {
    p_mandal_id: mandalId, p_target_user_id: userId, p_reason: reason ?? null,
  });
  if (error) throw error;
}

export async function requestAdminRemoval(userId: string, reason: string): Promise<void> {
  const { mandalId } = await adminContext();
  const { error } = await client().rpc('request_admin_removal', {
    p_mandal_id: mandalId, p_target_user_id: userId, p_reason: reason,
  });
  if (error) throw error;
}

export async function approveAdminRoleChange(approvalId: string, actionType: CloudAdminApproval['action_type']): Promise<void> {
  await adminContext();
  const rpcName = actionType === 'PROMOTE_ADMIN' ? 'approve_admin_promotion' : 'approve_admin_removal';
  const { error } = await client().rpc(rpcName, { p_approval_id: approvalId });
  if (error) throw error;
}

export async function rejectAdminRoleChange(approvalId: string, reason: string): Promise<void> {
  await adminContext();
  const { error } = await client().rpc('reject_admin_approval', { p_approval_id: approvalId, p_reason: reason });
  if (error) throw error;
}

function isMissingRpcError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === 'PGRST202' || (error.message ?? '').includes('Could not find the function');
}

export async function getMainAdminUserId(accessMembers?: CloudAccessMember[]): Promise<string | null> {
  const { mandalId } = await adminContext();
  const { data, error } = await client().rpc('get_main_admin_user_id', { p_mandal_id: mandalId });
  if (!error) {
    return typeof data === 'string' && data ? data : null;
  }
  if (!isMissingRpcError(error)) {
    throw error;
  }
  const rows = accessMembers ?? (await listCloudAccessMembers());
  return rows.find((row) => row.is_active && row.role === 'admin')?.user_id ?? null;
}

export async function deleteCloudAccessMember(userId: string, reason?: string): Promise<void> {
  const { mandalId } = await adminContext();
  const { error } = await client().rpc('delete_mandal_access_member', {
    p_mandal_id: mandalId,
    p_target_user_id: userId,
    p_reason: reason?.trim() || null,
  });
  if (error) {
    if (isMissingRpcError(error)) {
      throw new Error('सदस्य कायमचा हटवण्याची सुविधा सुरू करण्यासाठी Supabase मध्ये migration 13_main_admin_delete_member.sql लागू करणे आवश्यक आहे.');
    }
    throw error;
  }
}

