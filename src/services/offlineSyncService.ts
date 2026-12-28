import { getRolePermissions, type AppRole } from '../utils/rolePermissions';
import {
  getOfflineAutoSaveEnabled,
  shouldRunAutoOfflineSync,
} from '../utils/offlineCache';
import { listLedgerTransactions } from './supabaseLedgerService';
import { listCloudPrograms } from './cloudProgramService';
import { listCloudMembers } from './cloudDirectoryService';
import { getCloudSettings } from './cloudSettingsService';
import { pathBookingService } from './pathBookingService';
import { notificationService } from './notificationService';

export interface OfflineSyncResult {
  ok: boolean;
  skipped?: boolean;
  syncedDatasets: number;
  error?: string;
}

let inFlightSync: Promise<OfflineSyncResult> | null = null;
let lastAttemptAt: number | null = null;

export function resetOfflineSyncThrottleForTests(): void {
  lastAttemptAt = null;
  inFlightSync = null;
}

/**
 * Saves the latest allowed datasets for offline reading using existing read-only services.
 * Throttles automatic runs and deduplicates concurrent triggers so network usage stays minimal.
 */
export async function syncOfflineSnapshot(options: {
  role: AppRole | null;
  force?: boolean;
  minGapMs?: number;
}): Promise<OfflineSyncResult> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const enabled = getOfflineAutoSaveEnabled();

  if (
    !shouldRunAutoOfflineSync({
      enabled,
      isOnline,
      lastAttemptAt,
      now: Date.now(),
      force: options.force,
      minGapMs: options.minGapMs,
    })
  ) {
    return { ok: false, skipped: true, syncedDatasets: 0 };
  }

  if (inFlightSync) {
    return inFlightSync;
  }

  lastAttemptAt = Date.now();
  const isManager = getRolePermissions(options.role).canManagePrograms;

  inFlightSync = (async () => {
    const tasks: Array<Promise<unknown>> = [
      listCloudPrograms(),
      pathBookingService.listBookings(),
      notificationService.listNotifications(),
      getCloudSettings().catch(() => null),
    ];
    if (isManager) {
      tasks.push(listLedgerTransactions(), listCloudMembers());
    }

    const settled = await Promise.allSettled(tasks);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled' && r.value !== null).length;

    if (fulfilled === 0) {
      const firstRejected = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      return {
        ok: false,
        syncedDatasets: 0,
        error:
          firstRejected?.reason instanceof Error
            ? firstRejected.reason.message
            : 'ऑफलाइन माहिती जतन करता आली नाही.',
      };
    }

    return { ok: true, syncedDatasets: fulfilled };
  })();

  try {
    return await inFlightSync;
  } finally {
    inFlightSync = null;
  }
}
