import { supabase } from '../lib/supabase';
import type { Member } from '../types/Transaction';
import {
  isLikelyNetworkError,
  readOfflineCache,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';

type DirectoryRow = {
  id: string; name: string; designation: string; phone: string | null;
  email: string | null; address: string | null; joined_date: string | null;
  active: boolean; notes: string | null; created_at: string; updated_at: string;
};
const mapMember = (r: DirectoryRow): Member => ({
  id:r.id, name:r.name, role:r.designation, phone:r.phone ?? undefined,
  email:r.email ?? undefined, address:r.address ?? undefined,
  joinedDate:r.joined_date ?? undefined, active:r.active, notes:r.notes ?? undefined,
  createdAt:r.created_at, updatedAt:r.updated_at
});
async function context() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const {data:u,error:ue}=await supabase.auth.getUser();
  if(ue || !u.user) throw new Error('Please sign in.');
  const {data:m,error:me}=await supabase.from('mandal_members').select('mandal_id')
    .eq('user_id',u.user.id).eq('is_active',true).single();
  if(me) throw me;
  return {db:supabase,userId:u.user.id,mandalId:m.mandal_id};
}
export async function listCloudMembers():Promise<Member[]> {
  let mandalId: string | undefined;
  try {
    const ctx = await context();
    mandalId = ctx.mandalId;
    const { data, error } = await ctx.db
      .from('mandal_directory_members')
      .select('*')
      .eq('mandal_id', mandalId)
      .order('name');
    if (error) throw error;
    const members = (data ?? []).map((r: DirectoryRow) => mapMember(r));
    writeOfflineCache('members', members, { mandalId });
    return members;
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      let targetMandalId = mandalId;
      if (!targetMandalId && supabase) {
        const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
        const userId = sessionData.session?.user?.id;
        if (userId) {
          targetMandalId = readOfflineCache<CachedMandalContext>('mandal_context', { userId })?.data.mandalId;
        }
      }
      const cached = readOfflineCache<Member[]>('members', targetMandalId ? { mandalId: targetMandalId } : undefined);
      if (cached) return cached.data;
    }
    throw err;
  }
}
export async function createCloudMember(input:Omit<Member,'id'|'createdAt'|'updatedAt'>):Promise<Member> {
  const {db,userId,mandalId}=await context();
  const {data,error}=await db.from('mandal_directory_members').insert({
    mandal_id:mandalId,name:input.name.trim(),designation:input.role?.trim()||'सदस्य',
    phone:input.phone?.trim()||null,email:input.email?.trim()||null,address:input.address?.trim()||null,
    joined_date:input.joinedDate||null,active:input.active,notes:input.notes?.trim()||null,created_by:userId
  }).select('*').single();
  if(error) throw error;
  return mapMember(data as DirectoryRow);
}
export async function updateCloudMember(id:string,updates:Partial<Member>):Promise<Member> {
  const {db,userId}=await context();
  const patch:Record<string,unknown>={updated_by:userId};
  if(updates.name!==undefined) patch.name=updates.name.trim();
  if(updates.role!==undefined) patch.designation=updates.role.trim()||'सदस्य';
  if(updates.phone!==undefined) patch.phone=updates.phone.trim()||null;
  if(updates.email!==undefined) patch.email=updates.email.trim()||null;
  if(updates.address!==undefined) patch.address=updates.address.trim()||null;
  if(updates.joinedDate!==undefined) patch.joined_date=updates.joinedDate||null;
  if(updates.active!==undefined) patch.active=updates.active;
  if(updates.notes!==undefined) patch.notes=updates.notes.trim()||null;
  const {data,error}=await db.from('mandal_directory_members').update(patch).eq('id',id).select('*').single();
  if(error) throw error;
  return mapMember(data as DirectoryRow);
}

export async function deleteCloudMember(id: string, reason?: string): Promise<void> {
  const { db, mandalId } = await context();
  const { error } = await db.rpc('delete_mandal_directory_member', {
    p_mandal_id: mandalId,
    p_member_id: id,
    p_reason: reason?.trim() || null,
  });
  if (!error) return;
  if (error.code === 'PGRST202' || (error.message ?? '').includes('Could not find the function')) {
    const { data: deletedRows, error: deleteError } = await db
      .from('mandal_directory_members')
      .delete()
      .eq('id', id)
      .eq('mandal_id', mandalId)
      .select('id');
    if (deleteError) {
      throw new Error('सभासद हटवण्यासाठी मुख्य प्रशासक परवानगी आणि Supabase migration 13_main_admin_delete_member.sql लागू असणे आवश्यक आहे.');
    }
    if (!deletedRows || deletedRows.length === 0) {
      throw new Error('फक्त मुख्य प्रशासक (Main Admin) सभासद कायमचे हटवू शकतात किंवा हा सभासद आढळला नाही.');
    }
    return;
  }
  throw error;
}

