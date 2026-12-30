import { supabase } from '../lib/supabase';
import type { Program } from '../types/Transaction';
import { getActiveMandalContext } from './supabaseLedgerService';
import {
  getProgramPhotoExtension,
  prepareProgramPhotoForUpload,
  validateProgramPhotoFile,
} from '../utils/programPhotos';
import { validateProgramUpdateGuard } from '../utils/programs';
import { emitMandalEventsChanged } from '../utils/eventCalendarSync';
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
  mergePendingProgramsIntoList,
  offlinePermissionDeniedMessage,
} from '../utils/offlineQueue';
import { enqueueOfflineAction } from './offlineSyncService';

interface OfflineCallOptions {
  skipOfflineQueue?: boolean;
}

type ProgramRow = {
  id: string;
  name: string;
  title_en?: string | null;
  date: string;
  end_date?: string | null;
  event_time?: string | null;
  location?: string | null;
  description: string | null;
  abstract: string | null;
  status: Program['status'];
  category?: Program['category'] | null;
  visibility?: Program['visibility'] | null;
  recurrence_rule?: Program['recurrenceRule'] | null;
  notify_enabled?: boolean | null;
  notify_version?: number | null;
  image_url: string | null;
};

const map = (r: ProgramRow): Program => ({
  id: r.id,
  name: r.name,
  titleEn: r.title_en ?? undefined,
  date: String(r.date).slice(0, 10),
  endDate: r.end_date ? String(r.end_date).slice(0, 10) : undefined,
  eventTime: r.event_time ?? undefined,
  location: r.location ?? undefined,
  description: r.description ?? undefined,
  abstract: r.abstract ?? undefined,
  status: r.status,
  category: r.category ?? 'MANDAL_PROGRAM',
  visibility: r.visibility ?? 'PUBLIC',
  recurrenceRule: r.recurrence_rule ?? 'NONE',
  notifyEnabled: Boolean(r.notify_enabled),
  notifyVersion: typeof r.notify_version === 'number' ? r.notify_version : 1,
  imageUrl: r.image_url ?? undefined,
});

function isMissingColumnError(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message ?? '');
  const code = String((error as { code?: string })?.code ?? '');
  return code === '42703' || code === 'PGRST204' || /column .* does not exist|schema cache/i.test(msg);
}

async function context() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const [{ data: u, error: ue }, ctx] = await Promise.all([
    supabase.auth.getUser(),
    getActiveMandalContext(),
  ]);
  if (ue || !u.user) throw new Error('Please sign in.');
  return { db: supabase, mandalId: ctx.mandalId, userId: u.user.id };
}

function getCachedActor(): CachedMandalContext | null {
  return readOfflineCache<CachedMandalContext>('mandal_context')?.data ?? null;
}

const PROGRAM_PHOTO_BUCKET = 'program-event-photos';

async function removeProgramImageIfUnreferenced(
  db: NonNullable<typeof supabase>,
  mandalId: string,
  imageUrl: string | null | undefined
): Promise<void> {
  if (!imageUrl) return;
  const bucket = db.storage.from(PROGRAM_PHOTO_BUCKET);
  const marker = '__program_photo_path__';
  const markerUrl = bucket.getPublicUrl(marker).data.publicUrl;
  const markerIndex = markerUrl.lastIndexOf(marker);
  if (markerIndex < 0) return;
  const publicPrefix = markerUrl.slice(0, markerIndex);
  if (!imageUrl.startsWith(publicPrefix)) return;

  const encodedPath = imageUrl.slice(publicPrefix.length).split(/[?#]/, 1)[0];
  let objectPath: string;
  try {
    objectPath = decodeURIComponent(encodedPath);
  } catch {
    return;
  }
  const segments = objectPath.split('/');
  if (
    !objectPath.startsWith(`${mandalId}/`) ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) return;

  // A photo can be intentionally reused by more than one program; only remove
  // it after the final database reference has disappeared.
  const { data: references, error: referenceError } = await db
    .from('programs')
    .select('id')
    .eq('mandal_id', mandalId)
    .eq('image_url', imageUrl)
    .limit(1);
  if (referenceError) throw referenceError;
  if ((references ?? []).length > 0) return;

  const { error } = await bucket.remove([objectPath]);
  if (error) throw error;
}

async function cleanupProgramImage(
  db: NonNullable<typeof supabase>,
  mandalId: string,
  imageUrl: string | null | undefined
): Promise<void> {
  try {
    await removeProgramImageIfUnreferenced(db, mandalId, imageUrl);
  } catch (error) {
    // Photo cleanup is best-effort: never turn a successful program save/delete
    // into a failed operation. The leftover object can be reviewed separately.
    console.warn('[Programs] Could not remove an unreferenced event photo.', error);
  }
}

/** Removes an uploaded photo after a program save fails, if no program references it. */
export async function cleanupProgramImageUpload(imageUrl: string | null | undefined): Promise<void> {
  if (!imageUrl) return;
  try {
    const { db, mandalId } = await context();
    await cleanupProgramImage(db, mandalId, imageUrl);
  } catch (error) {
    console.warn('[Programs] Could not clean up an unused uploaded event photo.', error);
  }
}

export async function listCloudPrograms(): Promise<Program[]> {
  let mandalId: string | undefined = getCachedActor()?.mandalId;
  const mergePending = async (programs: Program[], mId?: string) => {
    const queueItems = await idbGetAllQueueItems();
    return mergePendingProgramsIntoList(programs, queueItems, mId);
  };
  if (isBrowserOffline()) {
    const cached = await readOfflineSnapshotAsync<Program[]>('programs', mandalId ? { mandalId } : undefined);
    if (cached) return mergePending(cached.data, mandalId);
  }
  try {
    const ctx = await context();
    mandalId = ctx.mandalId;
    const { data, error } = await ctx.db
      .from('programs')
      .select('*')
      .eq('mandal_id', mandalId)
      .order('date', { ascending: false });
    if (error) throw error;
    const programs = (data ?? []).map((r: ProgramRow) => map(r));
    writeOfflineCache('programs', programs, { mandalId });
    return mergePending(programs, mandalId);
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
      const cached = await readOfflineSnapshotAsync<Program[]>('programs', targetMandalId ? { mandalId: targetMandalId } : undefined);
      if (cached) return mergePending(cached.data, targetMandalId);
    }
    throw err;
  }
}

export async function createCloudProgram(
  input: Omit<Program, 'id'>,
  options?: OfflineCallOptions
): Promise<Program> {
  const queueOffline = async (): Promise<Program> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन कार्यक्रम जतन करण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'program', 'CREATE')) {
      throw new Error(offlinePermissionDeniedMessage('program'));
    }
    const tempId = createTempOfflineId('prog');
    await enqueueOfflineAction({
      entity: 'program',
      operation: 'CREATE',
      payload: input as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      tempId,
      label: `नवीन कार्यक्रम: ${input.name.trim()} (${input.date})`,
    });
    emitMandalEventsChanged();
    return { ...input, id: tempId, syncState: 'PENDING_SYNC' };
  };

  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    return queueOffline();
  }

  try {
    const { db, mandalId, userId } = await context();
    const basePayload: Record<string, unknown> = {
      mandal_id: mandalId,
      name: input.name.trim(),
      date: input.date,
      description: input.description?.trim() || null,
      abstract: input.abstract?.trim() || null,
      status: input.status,
      image_url: input.imageUrl || null,
      created_by: userId,
    };
    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
      title_en: input.titleEn?.trim() || null,
      end_date: input.endDate?.trim() || null,
      event_time: input.eventTime?.trim() || null,
      location: input.location?.trim() || null,
      category: input.category ?? 'MANDAL_PROGRAM',
      visibility: input.visibility ?? 'PUBLIC',
      recurrence_rule: input.recurrenceRule ?? 'NONE',
      notify_enabled: Boolean(input.notifyEnabled),
      notify_version: 1,
    };

    let { data, error } = await db.from('programs').insert(extendedPayload).select('*').single();
    if (error && isMissingColumnError(error)) {
      // Graceful compatibility before the latest SQL migration is pushed
      ({ data, error } = await db.from('programs').insert(basePayload).select('*').single());
    }
    if (error) throw error;

    const created = map(data as ProgramRow);
    emitMandalEventsChanged();
    return created;
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function updateCloudProgram(
  id: string,
  input: Partial<Omit<Program, 'id'>>,
  options?: OfflineCallOptions
): Promise<Program> {
  const queueOffline = async (): Promise<Program> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन संपादनासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'program', 'UPDATE')) {
      throw new Error(offlinePermissionDeniedMessage('program'));
    }
    const cached = await readOfflineSnapshotAsync<Program[]>('programs', { mandalId: actor.mandalId });
    const existing = cached?.data.find((p) => p.id === id);
    await enqueueOfflineAction({
      entity: 'program',
      operation: 'UPDATE',
      targetId: id,
      payload: input as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `कार्यक्रम संपादन: ${input.name?.trim() || existing?.name || id.slice(0, 8)}`,
    });
    emitMandalEventsChanged();
    return {
      ...(existing ?? { id, name: input.name ?? '', date: input.date ?? '', status: input.status ?? 'PLANNED' }),
      ...input,
      id,
      syncState: 'PENDING_SYNC',
    };
  };

  if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
    return queueOffline();
  }

  try {
    const { db, mandalId, userId } = await context();
    const { data: currentRow, error: currentErr } = await db
      .from('programs')
      .select('*')
      .eq('id', id)
      .single();
    if (currentErr) throw currentErr;

    const guard = validateProgramUpdateGuard(
      { status: currentRow.status as Program['status'], date: String(currentRow.date) },
      { status: input.status, date: input.date }
    );
    if (!guard.allowed) throw new Error(guard.error);

    const basePatch: Record<string, unknown> = { updated_by: userId };
    if (input.name !== undefined) basePatch.name = input.name.trim();
    if (input.date !== undefined) basePatch.date = input.date;
    if (input.description !== undefined) basePatch.description = input.description.trim() || null;
    if (input.abstract !== undefined) basePatch.abstract = input.abstract.trim() || null;
    if (input.status !== undefined) basePatch.status = input.status;
    if (input.imageUrl !== undefined) basePatch.image_url = input.imageUrl || null;

    const scheduleChanged =
      (input.date !== undefined && input.date !== String(currentRow.date).slice(0, 10)) ||
      (input.eventTime !== undefined && input.eventTime !== (currentRow.event_time ?? undefined)) ||
      (input.endDate !== undefined && input.endDate !== (currentRow.end_date ?? undefined));

    const extendedPatch: Record<string, unknown> = { ...basePatch };
    if (input.titleEn !== undefined) extendedPatch.title_en = input.titleEn.trim() || null;
    if (input.endDate !== undefined) extendedPatch.end_date = input.endDate.trim() || null;
    if (input.eventTime !== undefined) extendedPatch.event_time = input.eventTime.trim() || null;
    if (input.location !== undefined) extendedPatch.location = input.location.trim() || null;
    if (input.category !== undefined) extendedPatch.category = input.category;
    if (input.visibility !== undefined) extendedPatch.visibility = input.visibility;
    if (input.recurrenceRule !== undefined) extendedPatch.recurrence_rule = input.recurrenceRule;
    if (input.notifyEnabled !== undefined) extendedPatch.notify_enabled = Boolean(input.notifyEnabled);
    if (scheduleChanged && typeof currentRow.notify_version === 'number') {
      extendedPatch.notify_version = currentRow.notify_version + 1;
    }

    let { data, error } = await db
      .from('programs')
      .update(extendedPatch)
      .eq('id', id)
      .select('*')
      .single();
    if (error && isMissingColumnError(error)) {
      ({ data, error } = await db.from('programs').update(basePatch).eq('id', id).select('*').single());
    }
    if (error) throw error;

    const updated = map(data as ProgramRow);
    if (input.imageUrl !== undefined && input.imageUrl !== (currentRow.image_url ?? undefined)) {
      await cleanupProgramImage(db, mandalId, currentRow.image_url);
    }
    emitMandalEventsChanged();
    return updated;
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}

export async function deleteCloudProgram(id: string, options?: OfflineCallOptions): Promise<void> {
  const queueOffline = async (): Promise<void> => {
    const actor = getCachedActor();
    if (!actor) throw new Error('ऑफलाइन हटवण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'program', 'DELETE')) {
      throw new Error(offlinePermissionDeniedMessage('program'));
    }
    await enqueueOfflineAction({
      entity: 'program',
      operation: 'DELETE',
      targetId: id,
      payload: { id },
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `कार्यक्रम हटवणे: ${id.slice(0, 8)}`,
    });
    emitMandalEventsChanged();
  };

  if (!options?.skipOfflineQueue && (isBrowserOffline() || isTempOfflineId(id))) {
    await queueOffline();
    return;
  }

  try {
    const { db, mandalId } = await context();
    const { data: currentRow, error: currentError } = await db
      .from('programs')
      .select('image_url')
      .eq('mandal_id', mandalId)
      .eq('id', id)
      .maybeSingle();
    if (currentError) throw currentError;
    const { error } = await db.from('programs').delete().eq('mandal_id', mandalId).eq('id', id);
    if (error) throw error;
    await cleanupProgramImage(db, mandalId, currentRow?.image_url);
    emitMandalEventsChanged();
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      await queueOffline();
      return;
    }
    throw err;
  }
}

/** Optional notification deduplication log helper (prevents duplicate reminders/changes). */
export async function recordEventNotification(
  programId: string,
  notifyType: 'REMINDER' | 'SCHEDULE_CHANGED' | 'CANCELLED',
  notifyVersion: number,
  message?: string
): Promise<{ sent: boolean; duplicate: boolean }> {
  const { db, mandalId, userId } = await context();
  const { error } = await db.from('event_notification_logs').insert({
    mandal_id: mandalId,
    program_id: programId,
    notify_type: notifyType,
    notify_version: notifyVersion,
    sent_by: userId,
    message: message?.trim() || null,
  });

  if (!error) return { sent: true, duplicate: false };
  const code = String((error as { code?: string })?.code ?? '');
  if (code === '23505') return { sent: false, duplicate: true };
  if (code === '42P01' || code === 'PGRST205') return { sent: false, duplicate: false };
  throw new Error(error.message || 'सूचना नोंदवता आली नाही.');
}

/** Upload a public event image. Storage RLS restricts writes to Admin/Co-Admin. */
export async function uploadProgramImage(file: File): Promise<string> {
  const { db, mandalId } = await context();
  const validation = validateProgramPhotoFile(file);
  if (!validation.valid) throw new Error(validation.error);

  const uploadFile = await prepareProgramPhotoForUpload(file);
  const extension = getProgramPhotoExtension(uploadFile.type);
  const path = mandalId + '/' + crypto.randomUUID() + '.' + extension;
  const { error } = await db.storage
    .from('program-event-photos')
    .upload(path, uploadFile, {
      cacheControl: '31536000',
      upsert: false,
      contentType: uploadFile.type,
    });
  if (error) throw error;
  const { data } = db.storage.from('program-event-photos').getPublicUrl(path);
  return data.publicUrl;
}
