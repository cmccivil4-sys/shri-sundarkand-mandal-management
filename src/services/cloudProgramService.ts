import { supabase } from '../lib/supabase';
import type { Program } from '../types/Transaction';
import { validateProgramPhotoFile } from '../utils/programPhotos';
import { validateProgramUpdateGuard } from '../utils/programs';
import { emitMandalEventsChanged } from '../utils/eventCalendarSync';
import {
  isLikelyNetworkError,
  readOfflineCache,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';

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
  const { data: u, error: ue } = await supabase.auth.getUser();
  if (ue || !u.user) throw new Error('Please sign in.');
  const { data: m, error: me } = await supabase
    .from('mandal_members')
    .select('mandal_id')
    .eq('user_id', u.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (m?.mandal_id) {
    return { db: supabase, mandalId: m.mandal_id as string, userId: u.user.id };
  }

  // Fallback for approved 'user' role reading PUBLIC events in calendar without member row
  const { data: req, error: reqErr } = await supabase
    .from('registration_approval_requests')
    .select('mandal_id')
    .eq('user_id', u.user.id)
    .eq('status', 'APPROVED')
    .order('reviewed_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (req?.mandal_id) {
    return { db: supabase, mandalId: req.mandal_id as string, userId: u.user.id };
  }

  throw me || reqErr || new Error('Mandal access not found.');
}

export async function listCloudPrograms(): Promise<Program[]> {
  let mandalId: string | undefined;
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
    return programs;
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
      const cached = readOfflineCache<Program[]>('programs', targetMandalId ? { mandalId: targetMandalId } : undefined);
      if (cached) return cached.data;
    }
    throw err;
  }
}

export async function createCloudProgram(input: Omit<Program, 'id'>): Promise<Program> {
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
}

export async function updateCloudProgram(
  id: string,
  input: Partial<Omit<Program, 'id'>>
): Promise<Program> {
  const { db, userId } = await context();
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
  emitMandalEventsChanged();
  return updated;
}

export async function deleteCloudProgram(id: string): Promise<void> {
  const { db } = await context();
  const { error } = await db.from('programs').delete().eq('id', id);
  if (error) throw error;
  emitMandalEventsChanged();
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
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = mandalId + '/' + crypto.randomUUID() + '.' + ext;
  const { error } = await db.storage
    .from('program-event-photos')
    .upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });
  if (error) throw error;
  const { data } = db.storage.from('program-event-photos').getPublicUrl(path);
  return data.publicUrl;
}
