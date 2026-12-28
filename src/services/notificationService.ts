import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
import {
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';
import {
  canManageNotifications,
  emitNotificationsChanged,
  sortNotifications,
  validateNotificationInput,
  type MandalNotification,
  type NotificationCategory,
  type NotificationInput,
} from '../utils/notifications';
import type { AppRole } from '../utils/rolePermissions';

export interface NotificationListResult {
  items: MandalNotification[];
  backendConnected: boolean;
}

interface DbNotificationRow {
  id: string;
  mandal_id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  pinned: boolean;
  created_by: string | null;
  created_by_name: string | null;
  created_by_role: 'admin' | 'sub_admin' | null;
  created_at: string;
  updated_at: string;
}

const LOCAL_PREVIEW_KEY = 'shri_sundarkand_v1_notifications_local';

function mapDbRow(row: DbNotificationRow): MandalNotification {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    category: row.category,
    pinned: Boolean(row.pinned),
    createdByUserId: row.created_by ?? undefined,
    createdByName: row.created_by_name ?? undefined,
    createdByRole: row.created_by_role ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isMissingBackendRelation(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message ?? '');
  const code = String((error as { code?: string })?.code ?? '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42883' ||
    /does not exist|schema cache|not found/i.test(msg)
  );
}

function readLocalPreviewNotifications(): MandalNotification[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_PREVIEW_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortNotifications(parsed as MandalNotification[]) : [];
  } catch {
    return [];
  }
}

function writeLocalPreviewNotifications(items: MandalNotification[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_PREVIEW_KEY, JSON.stringify(sortNotifications(items)));
  } catch {
    // Ignore storage errors
  }
}

async function resolveActorContext(): Promise<{
  mandalId: string;
  role: AppRole;
  userId: string;
  displayName: string;
}> {
  if (!supabase) throw new Error('Supabase configuration उपलब्ध नाही.');
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) throw new Error('कृपया पुन्हा Sign in करा.');
  const ctx = await getActiveMandalContext();
  const displayName =
    String(userData.user.user_metadata?.full_name ?? '').trim() ||
    String(userData.user.email ?? '').split('@')[0] ||
    (ctx.role === 'admin' ? 'Admin' : 'Co-Admin');
  return {
    mandalId: ctx.mandalId,
    role: ctx.role,
    userId: userData.user.id,
    displayName,
  };
}

export const notificationService = {
  async listNotifications(): Promise<NotificationListResult> {
    if (isBrowserOffline()) {
      const cached = readOfflineCache<MandalNotification[]>('notifications');
      if (cached) {
        return { items: sortNotifications(cached.data), backendConnected: false };
      }
      return { items: readLocalPreviewNotifications(), backendConnected: false };
    }

    if (supabase) {
      try {
        const ctx = await getActiveMandalContext();
        const { data, error } = await supabase
          .from('mandal_notifications')
          .select(
            'id,mandal_id,title,message,category,pinned,created_by,created_by_name,created_by_role,created_at,updated_at'
          )
          .eq('mandal_id', ctx.mandalId)
          .order('pinned', { ascending: false })
          .order('created_at', { ascending: false });

        if (!error) {
          const items = sortNotifications(((data ?? []) as DbNotificationRow[]).map(mapDbRow));
          writeOfflineCache('notifications', items, { mandalId: ctx.mandalId });
          return { items, backendConnected: true };
        }
        if (!isMissingBackendRelation(error)) {
          throw error;
        }
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          const { data: sessionData } = await supabase.auth
            .getSession()
            .catch(() => ({ data: { session: null } }));
          const userId = sessionData.session?.user?.id;
          const mandalId = userId
            ? readOfflineCache<CachedMandalContext>('mandal_context', { userId })?.data.mandalId
            : undefined;
          const cached = readOfflineCache<MandalNotification[]>(
            'notifications',
            mandalId ? { mandalId } : undefined
          );
          if (cached) {
            return { items: sortNotifications(cached.data), backendConnected: false };
          }
        }
      }
    }

    return { items: readLocalPreviewNotifications(), backendConnected: false };
  },

  async createNotification(input: NotificationInput): Promise<{
    item: MandalNotification;
    backendConnected: boolean;
  }> {
    const validation = validateNotificationInput(input);
    if (!validation.valid) {
      throw new Error(validation.errors[0]);
    }
    const actor = await resolveActorContext();
    if (!canManageNotifications(actor.role)) {
      throw new Error('फक्त Admin आणि Co-Admin सूचना तयार करू शकतात.');
    }

    const title = input.title.trim();
    const message = input.message.trim();
    const pinned = Boolean(input.pinned);

    if (supabase) {
      const { data, error } = await supabase
        .from('mandal_notifications')
        .insert({
          mandal_id: actor.mandalId,
          title,
          message,
          category: input.category,
          pinned,
          created_by: actor.userId,
          created_by_name: actor.displayName,
          created_by_role: actor.role === 'admin' ? 'admin' : 'sub_admin',
          updated_by: actor.userId,
        })
        .select(
          'id,mandal_id,title,message,category,pinned,created_by,created_by_name,created_by_role,created_at,updated_at'
        )
        .single();

      if (!error && data) {
        const item = mapDbRow(data as DbNotificationRow);
        const existing = readOfflineCache<MandalNotification[]>('notifications', {
          mandalId: actor.mandalId,
        })?.data ?? [];
        writeOfflineCache('notifications', sortNotifications([item, ...existing]), {
          mandalId: actor.mandalId,
        });
        emitNotificationsChanged();
        return { item, backendConnected: true };
      }
      if (error && !isMissingBackendRelation(error)) {
        throw new Error(error.message || 'सूचना जतन करता आली नाही.');
      }
    }

    // Graceful local preview fallback when SQL migration is not yet executed
    const now = new Date().toISOString();
    const item: MandalNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      message,
      category: input.category,
      pinned,
      createdByUserId: actor.userId,
      createdByName: actor.displayName,
      createdByRole: actor.role,
      createdAt: now,
      updatedAt: now,
    };
    const next = sortNotifications([item, ...readLocalPreviewNotifications()]);
    writeLocalPreviewNotifications(next);
    writeOfflineCache('notifications', next, { mandalId: actor.mandalId });
    emitNotificationsChanged();
    return { item, backendConnected: false };
  },

  async updateNotification(
    id: string,
    patch: Partial<NotificationInput>
  ): Promise<{ item: MandalNotification; backendConnected: boolean }> {
    const actor = await resolveActorContext();
    if (!canManageNotifications(actor.role)) {
      throw new Error('फक्त Admin आणि Co-Admin सूचना संपादित करू शकतात.');
    }

    if (patch.title !== undefined || patch.message !== undefined || patch.category !== undefined) {
      const check = validateNotificationInput({
        title: patch.title ?? 'सूचना',
        message: patch.message ?? 'संदेश',
        category: patch.category ?? 'GENERAL',
      });
      if (!check.valid) throw new Error(check.errors[0]);
    }

    if (supabase && !id.startsWith('notif-')) {
      const dbPatch: Record<string, unknown> = {
        updated_by: actor.userId,
        updated_at: new Date().toISOString(),
      };
      if (patch.title !== undefined) dbPatch.title = patch.title.trim();
      if (patch.message !== undefined) dbPatch.message = patch.message.trim();
      if (patch.category !== undefined) dbPatch.category = patch.category;
      if (patch.pinned !== undefined) dbPatch.pinned = Boolean(patch.pinned);

      const { data, error } = await supabase
        .from('mandal_notifications')
        .update(dbPatch)
        .eq('id', id)
        .eq('mandal_id', actor.mandalId)
        .select(
          'id,mandal_id,title,message,category,pinned,created_by,created_by_name,created_by_role,created_at,updated_at'
        )
        .single();

      if (!error && data) {
        const updated = mapDbRow(data as DbNotificationRow);
        const existing = readOfflineCache<MandalNotification[]>('notifications', {
          mandalId: actor.mandalId,
        })?.data ?? [];
        writeOfflineCache(
          'notifications',
          sortNotifications(existing.map((n) => (n.id === id ? updated : n))),
          { mandalId: actor.mandalId }
        );
        emitNotificationsChanged();
        return { item: updated, backendConnected: true };
      }
      if (error && !isMissingBackendRelation(error)) {
        throw new Error(error.message || 'सूचना अपडेट करता आली नाही.');
      }
    }

    const existing = readLocalPreviewNotifications();
    const target = existing.find((n) => n.id === id);
    if (!target) throw new Error('सूचना आढळली नाही.');
    const updated: MandalNotification = {
      ...target,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.message !== undefined ? { message: patch.message.trim() } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.pinned !== undefined ? { pinned: Boolean(patch.pinned) } : {}),
      updatedAt: new Date().toISOString(),
    };
    const next = sortNotifications(existing.map((n) => (n.id === id ? updated : n)));
    writeLocalPreviewNotifications(next);
    writeOfflineCache('notifications', next, { mandalId: actor.mandalId });
    emitNotificationsChanged();
    return { item: updated, backendConnected: false };
  },

  async deleteNotification(id: string): Promise<{ backendConnected: boolean }> {
    const actor = await resolveActorContext();
    if (!canManageNotifications(actor.role)) {
      throw new Error('फक्त Admin आणि Co-Admin सूचना हटवू शकतात.');
    }

    if (supabase && !id.startsWith('notif-')) {
      const { error } = await supabase
        .from('mandal_notifications')
        .delete()
        .eq('id', id)
        .eq('mandal_id', actor.mandalId);
      if (!error) {
        const existing = readOfflineCache<MandalNotification[]>('notifications', {
          mandalId: actor.mandalId,
        })?.data ?? [];
        writeOfflineCache(
          'notifications',
          existing.filter((n) => n.id !== id),
          { mandalId: actor.mandalId }
        );
        emitNotificationsChanged();
        return { backendConnected: true };
      }
      if (!isMissingBackendRelation(error)) {
        throw new Error(error.message || 'सूचना हटवता आली नाही.');
      }
    }

    const next = readLocalPreviewNotifications().filter((n) => n.id !== id);
    writeLocalPreviewNotifications(next);
    writeOfflineCache('notifications', next, { mandalId: actor.mandalId });
    emitNotificationsChanged();
    return { backendConnected: false };
  },
};
