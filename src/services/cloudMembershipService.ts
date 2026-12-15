import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';

export type CloudAccessMember = {
  user_id: string;
  role: 'admin' | 'member';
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
