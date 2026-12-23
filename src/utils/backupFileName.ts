export const MAX_BACKUP_FILE_BASE_LENGTH = 120;

export type BackupFileNameValidation = {
  valid: boolean;
  fileName: string;
  error: string;
};

const ILLEGAL_FILENAME_CHARS = /[\\/:*?"<>|\u0000-\u001F\u007F]/;

/**
 * Validates and normalizes a backup file name while preventing path traversal
 * and illegal OS characters. Supports both English and Devanagari names and
 * guarantees a single lowercase `.json` suffix.
 */
export function validateAndNormalizeBackupFileName(raw: string): BackupFileNameValidation {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, fileName: '', error: 'कृपया बॅकअप फाइलचे नाव प्रविष्ट करा.' };
  }

  if (ILLEGAL_FILENAME_CHARS.test(trimmed) || trimmed.includes('..')) {
    return {
      valid: false,
      fileName: '',
      error: 'फाइल नावात /, \\, .., :, *, ?, ", <, >, | ही चिन्हे वापरता येत नाहीत.',
    };
  }

  const collapsed = trimmed.replace(/\s+/g, '-');
  const rawBase = collapsed.toLowerCase().endsWith('.json')
    ? collapsed.slice(0, -5)
    : collapsed;

  const base = rawBase.replace(/^[.-]+|[.-]+$/g, '');
  if (!base) {
    return { valid: false, fileName: '', error: 'कृपया वैध बॅकअप फाइलचे नाव प्रविष्ट करा.' };
  }

  if (base.length > MAX_BACKUP_FILE_BASE_LENGTH) {
    return {
      valid: false,
      fileName: '',
      error: `फाइलचे नाव कमाल ${MAX_BACKUP_FILE_BASE_LENGTH} अक्षरांचे असावे.`,
    };
  }

  return { valid: true, fileName: `${base}.json`, error: '' };
}

/**
 * Strips the trailing `.json` extension for a friendlier edit input value.
 */
export function stripJsonExtension(fileName: string): string {
  const trimmed = String(fileName ?? '').trim();
  return trimmed.toLowerCase().endsWith('.json') ? trimmed.slice(0, -5) : trimmed;
}

/**
 * Sanitizes a stored backup filename before passing it to an anchor download attribute.
 */
export function sanitizeDownloadFileName(fileName: string | null | undefined): string {
  const raw = String(fileName ?? '').trim();
  const safe = raw.replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, '_').replace(/\.{2,}/g, '.');
  if (!safe || safe === '.json' || safe === '.') {
    return 'mandal-backup.json';
  }
  return safe.toLowerCase().endsWith('.json') ? safe : `${safe}.json`;
}

/**
 * Maps Supabase errors from backup rename/delete RPCs to clear Marathi messages.
 */
export function formatBackupActionError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('rename_cloud_backup_manifest') ||
    lower.includes('delete_cloud_backup_manifest') ||
    lower.includes('pgrst202') ||
    lower.includes('could not find the function')
  ) {
    return 'या सुविधेसाठी Supabase वर नवीन migration (20261223061000_manage_verified_backup_history.sql) लागू करणे आवश्यक आहे.';
  }

  if (lower.includes('fresh admin pin')) {
    return 'कृपया पुन्हा Admin PIN पडताळून प्रयत्न करा.';
  }

  if (lower.includes('access denied')) {
    return 'हा बदल फक्त सक्रिय प्रशासक (Admin) करू शकतात.';
  }

  return msg || fallback;
}
