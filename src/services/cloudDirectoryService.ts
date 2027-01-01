import { supabase } from '../lib/supabase';
import type { Member } from '../types/Transaction';
import {
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  readOfflineSnapshotAsync,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';
import { idbGetAllQueueItems } from '../utils/offlineDb';
import {
  canQueueOfflineAction,
  createTempOfflineId,
  isTempOfflineId,
  mergePendingMembersIntoList,
  offlinePermissionDeniedMessage,
} from '../utils/offlineQueue';
import { enqueueOfflineAction } from './offlineSyncService';

interface OfflineCallOptions {
  skipOfflineQueue?: boolean;
}

type DirectoryRow = {
  id: string; name: string; designation: string; phone: string | null;
  email: string | null; address: string | null; joined_date: string | null;
  date_of_birth: string | null; active: boolean; notes: string | null; created_at: string; updated_at: string;
};
const mapMember = (r: DirectoryRow): Member => ({
  id:r.id, name:r.name, role:r.designation, phone:r.phone ?? undefined,
  email:r.email ?? undefined, address:r.address ?? undefined,
  joinedDate:r.joined_date ?? undefined, birthDate:r.date_of_birth ?? undefined,
  active:r.active, notes:r.notes ?? undefined,
  createdAt:r.created_at, updatedAt:r.updated_at
});
function normalizeBirthDate(value?: string): string | null {
  const date = value?.trim() ?? '';
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('कृपया वैध जन्मतारीख निवडा.');
  }
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    throw new Error('कृपया वैध जन्मतारीख निवडा.');
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (parsed > today) throw new Error('जन्मतारीख भविष्यातील असू शकत नाही.');
  return date;
}

function formatDirectoryError(error: unknown, fallback: string): Error {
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

  if (isLikelyNetworkError(error)) {
    return new Error('सर्व्हरशी संपर्क होऊ शकला नाही. कृपया इंटरनेट कनेक्शन तपासून पुन्हा प्रयत्न करा.');
  }
  if (code === '42501' || lower.includes('row-level security') || lower.includes('access denied')) {
    return new Error('या कृतीसाठी आवश्यक अधिकार नाहीत.');
  }
  if (code === 'PGRST116') {
    return new Error('संबंधित सभासद किंवा मंडळ सदस्यत्व सापडले नाही.');
  }
  if (lower.includes('pin verification') || lower.includes('recent_user_pin') || lower.includes('fresh pin')) {
    return new Error('ही कृती पूर्ण करण्यासाठी ताजी ६ अंकी PIN पडताळणी आवश्यक आहे.');
  }
  if (lower.includes('only the main administrator')) {
    return new Error('फक्त मुख्य प्रशासक (Main Admin) सभासद कायमचे हटवू शकतात.');
  }
  if (lower.includes('directory member not found')) {
    return new Error('हा सभासद निर्देशिकेत आढळला नाही. कृपया यादी रीफ्रेश करा.');
  }
  if (lower.includes('authentication required') || lower.includes('jwt expired') || lower.includes('please sign in')) {
    return new Error('तुमचे लॉगिन सत्र संपले आहे. कृपया पुन्हा साइन इन करा.');
  }
  if (lower.includes('invalid input syntax') && lower.includes('date')) {
    return new Error('कृपया वैध सदस्यता दिनांक निवडा.');
  }
  if (code === '23505' || lower.includes('duplicate key')) {
    return new Error('हा सभासद किंवा संपर्क आधीपासूनच निर्देशिकेत नोंदलेला आहे.');
  }
  return new Error(raw || fallback);
}

async function context() {
  if (!supabase) throw new Error('Supabase कॉन्फिगर केलेले नाही.');
  const {data:u,error:ue}=await supabase.auth.getUser();
  if(ue || !u.user) throw new Error('कृपया पुन्हा साइन इन करा.');
  const {data:m,error:me}=await supabase.from('mandal_members').select('mandal_id')
    .eq('user_id',u.user.id).eq('is_active',true).limit(2);
  if(me) throw formatDirectoryError(me, 'मंडळ सदस्यत्व पडताळता आले नाही.');
  if(!m || m.length === 0) throw new Error('या खात्यासाठी सक्रिय मंडळ सदस्यत्व आढळले नाही.');
  if(m.length > 1) throw new Error('एकापेक्षा जास्त सक्रिय मंडळ सदस्यत्वे आढळली. कृपया मुख्य प्रशासकाशी संपर्क साधा.');
  return {db:supabase,userId:u.user.id,mandalId:m[0].mandal_id};
}
function getCachedActor(): CachedMandalContext | null {
  return readOfflineCache<CachedMandalContext>('mandal_context')?.data ?? null;
}

export async function listCloudMembers():Promise<Member[]> {
  let mandalId: string | undefined = getCachedActor()?.mandalId;
  const mergePending = async (members: Member[], mId?: string) => {
    const queueItems = await idbGetAllQueueItems();
    return mergePendingMembersIntoList(members, queueItems, mId);
  };
  if (isBrowserOffline()) {
    const cached = await readOfflineSnapshotAsync<Member[]>('members', mandalId ? { mandalId } : undefined);
    if (cached) return mergePending(cached.data, mandalId);
  }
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
    return mergePending(members, mandalId);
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
      const cached = await readOfflineSnapshotAsync<Member[]>('members', targetMandalId ? { mandalId: targetMandalId } : undefined);
      if (cached) return mergePending(cached.data, targetMandalId);
    }
    throw formatDirectoryError(err, 'सभासद निर्देशिका लोड करता आली नाही.');
  }
}
export async function createCloudMember(
  input:Omit<Member,'id'|'createdAt'|'updatedAt'>,
  options?: OfflineCallOptions
):Promise<Member> {
  const trimmedName = input.name.trim();
  const birthDate = normalizeBirthDate(input.birthDate);
  if (!trimmedName) throw new Error('कृपया सभासदाचे पूर्ण नाव प्रविष्ट करा.');

  const queueOffline = async (): Promise<Member> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन सभासद नोंद करण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'member', 'CREATE')) {
      throw new Error(offlinePermissionDeniedMessage('member'));
    }
    const tempId = createTempOfflineId('member');
    const queued = await enqueueOfflineAction({
      entity: 'member',
      operation: 'CREATE',
      payload: { ...input, name: trimmedName } as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      tempId,
      label: `नवीन सभासद: ${trimmedName}`,
    });
    return {
      ...input,
      id: queued.tempId ?? tempId,
      name: trimmedName,
      role: input.role?.trim() || 'सदस्य',
      createdAt: queued.createdAt,
      updatedAt: queued.updatedAt,
      syncState: 'PENDING_SYNC',
    };
  };

  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    return queueOffline();
  }

  try {
    const {db,userId,mandalId}=await context();
    const {data,error}=await db.from('mandal_directory_members').insert({
      mandal_id:mandalId,name:trimmedName,designation:input.role?.trim()||'सदस्य',
      phone:input.phone?.trim()||null,email:input.email?.trim()||null,address:input.address?.trim()||null,
      joined_date:input.joinedDate||null,date_of_birth:birthDate,active:input.active,notes:input.notes?.trim()||null,created_by:userId
    }).select('*').single();
    if(error) throw formatDirectoryError(error, 'सभासद नोंद जतन करता आली नाही.');
    return mapMember(data as DirectoryRow);
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}
export async function updateCloudMember(
  id:string,
  updates:Partial<Member>,
  options?: OfflineCallOptions
):Promise<Member> {
  if (updates.name !== undefined && !updates.name.trim()) {
    throw new Error('कृपया सभासदाचे पूर्ण नाव प्रविष्ट करा.');
  }

  const queueOffline = async (): Promise<Member> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन संपादनासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'member', 'UPDATE')) {
      throw new Error(offlinePermissionDeniedMessage('member'));
    }
    const cached = await readOfflineSnapshotAsync<Member[]>('members', { mandalId: actor.mandalId });
    const existing = cached?.data.find((m) => m.id === id);
    const queued = await enqueueOfflineAction({
      entity: 'member',
      operation: 'UPDATE',
      targetId: id,
      payload: updates as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `सभासद संपादन: ${updates.name?.trim() || existing?.name || id.slice(0, 8)}`,
    });
    return {
      ...(existing ?? { id, name: updates.name ?? '', active: true, createdAt: queued.createdAt, updatedAt: queued.updatedAt }),
      ...updates,
      id,
      updatedAt: queued.updatedAt,
      syncState: 'PENDING_SYNC',
    };
  };

  if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
    return queueOffline();
  }

  try {
    const {db,userId,mandalId}=await context();
    const patch:Record<string,unknown>={updated_by:userId};
    if(updates.name!==undefined) {
      patch.name=updates.name.trim();
    }
    if(updates.role!==undefined) patch.designation=updates.role.trim()||'सदस्य';
    if(updates.phone!==undefined) patch.phone=updates.phone.trim()||null;
    if(updates.email!==undefined) patch.email=updates.email.trim()||null;
    if(updates.address!==undefined) patch.address=updates.address.trim()||null;
    if(updates.joinedDate!==undefined) patch.joined_date=updates.joinedDate||null;
    if(updates.birthDate!==undefined) patch.date_of_birth=normalizeBirthDate(updates.birthDate);
    if(updates.active!==undefined) patch.active=updates.active;
    if(updates.notes!==undefined) patch.notes=updates.notes.trim()||null;
    const {data,error}=await db
      .from('mandal_directory_members')
      .update(patch)
      .eq('id',id)
      .eq('mandal_id',mandalId)
      .select('*')
      .single();
    if(error) throw formatDirectoryError(error, 'सभासद माहिती अद्यतनित करता आली नाही.');
    return mapMember(data as DirectoryRow);
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function deleteCloudMember(
  id: string,
  reason?: string,
  options?: OfflineCallOptions
): Promise<void> {
  const queueOffline = async (): Promise<void> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन हटवण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'member', 'DELETE')) {
      throw new Error(offlinePermissionDeniedMessage('member'));
    }
    await enqueueOfflineAction({
      entity: 'member',
      operation: 'DELETE',
      targetId: id,
      payload: { id, reason },
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `सभासद हटवणे: ${id.slice(0, 8)}`,
    });
  };

  if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
    await queueOffline();
    return;
  }

  try {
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
    throw formatDirectoryError(error, 'सभासद हटवता आला नाही.');
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      await queueOffline();
      return;
    }
    throw err;
  }
}

