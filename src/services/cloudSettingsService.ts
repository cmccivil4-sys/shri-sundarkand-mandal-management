import { supabase } from '../lib/supabase';
import type { MandalSettings } from '../types/Transaction';
import {
  isBrowserOffline,
  isLikelyNetworkError,
  readOfflineCache,
  readOfflineSnapshotAsync,
  writeOfflineCache,
  type CachedMandalContext,
} from '../utils/offlineCache';
import { canQueueOfflineAction, offlinePermissionDeniedMessage } from '../utils/offlineQueue';
import { enqueueOfflineAction } from './offlineSyncService';
export const CLOUD_DEFAULT_SETTINGS:MandalSettings={
 mandalName:'श्री सुंदरकांड मंडळ',registrationNumber:'',address:'',
 defaultPaymentMode:'CASH',defaultScope:'REGULAR',showCancelledInReports:true,
 includePaymentBreakdownInExport:true,currencySymbol:'₹',updatedAt:''
};
async function context(){
 if(!supabase) throw new Error('Supabase configuration is missing.');
 const {data:u,error:ue}=await supabase.auth.getUser(); if(ue||!u.user) throw new Error('Please sign in.');
 const {data:m,error:me}=await supabase.from('mandal_members').select('mandal_id').eq('user_id',u.user.id).eq('is_active',true).single();
 if(me) throw me; return {db:supabase,mandalId:m.mandal_id};
}
export async function getCloudSettings(): Promise<MandalSettings> {
  let mandalId: string | undefined = readOfflineCache<CachedMandalContext>('mandal_context')?.data.mandalId;
  if (isBrowserOffline()) {
    const cached = await readOfflineSnapshotAsync<MandalSettings>('settings', mandalId ? { mandalId } : undefined);
    if (cached) return cached.data;
  }
  try {
    const ctx = await context();
    mandalId = ctx.mandalId;
    const { data, error } = await ctx.db
      .from('mandal_settings')
      .select('*')
      .eq('mandal_id', mandalId)
      .single();
    if (error) throw error;
    const settings: MandalSettings = {
      mandalName: data.mandal_name,
      registrationNumber: data.registration_number ?? '',
      address: data.address ?? '',
      currencySymbol: data.currency_symbol,
      defaultPaymentMode: data.default_payment_mode,
      defaultScope: data.default_scope,
      showCancelledInReports: data.show_cancelled_in_reports,
      includePaymentBreakdownInExport: data.include_payment_breakdown_in_export,
      updatedAt: data.updated_at,
    };
    writeOfflineCache('settings', settings, { mandalId });
    return settings;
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
      const cached = await readOfflineSnapshotAsync<MandalSettings>('settings', targetMandalId ? { mandalId: targetMandalId } : undefined);
      if (cached) return cached.data;
    }
    throw err;
  }
}
export async function saveCloudSettings(
  s: MandalSettings,
  options?: { skipOfflineQueue?: boolean }
): Promise<MandalSettings> {
  const queueOffline = async (): Promise<MandalSettings> => {
    const actor = readOfflineCache<CachedMandalContext>('mandal_context')?.data;
    if (!actor) throw new Error('ऑफलाइन सेटिंग्ज जतन करण्यासाठी आधी ऑनलाइन Sign in आवश्यक आहे.');
    if (!canQueueOfflineAction(actor.role, 'settings', 'SAVE')) {
      throw new Error(offlinePermissionDeniedMessage('settings'));
    }
    const updated: MandalSettings = { ...s, updatedAt: new Date().toISOString() };
    writeOfflineCache('settings', updated, { mandalId: actor.mandalId });
    await enqueueOfflineAction({
      entity: 'settings',
      operation: 'SAVE',
      payload: updated as unknown as Record<string, unknown>,
      mandalId: actor.mandalId,
      userId: actor.userId,
      role: actor.role,
      label: `मंडळ सेटिंग्ज अद्यतन: ${updated.mandalName}`,
    });
    return updated;
  };

  if (!options?.skipOfflineQueue && isBrowserOffline()) {
    return queueOffline();
  }

  try {
    const { db, mandalId } = await context();
    const { error } = await db.rpc('upsert_mandal_settings', {
      p_mandal_id: mandalId,
      p_mandal_name: s.mandalName,
      p_registration_number: s.registrationNumber || null,
      p_address: s.address || null,
      p_currency_symbol: s.currencySymbol,
      p_default_payment_mode: s.defaultPaymentMode,
      p_default_scope: s.defaultScope,
      p_show_cancelled_in_reports: s.showCancelledInReports,
      p_include_payment_breakdown_in_export: s.includePaymentBreakdownInExport,
    });
    if (error) throw error;
    return getCloudSettings();
  } catch (err) {
    if (!options?.skipOfflineQueue && isLikelyNetworkError(err)) {
      return queueOffline();
    }
    throw err;
  }
}
