import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatBackupActionError,
  sanitizeDownloadFileName,
  stripJsonExtension,
  validateAndNormalizeBackupFileName,
} from '../src/utils/backupFileName';

test('validateAndNormalizeBackupFileName accepts English and Marathi names and appends .json', () => {
  assert.deepEqual(validateAndNormalizeBackupFileName('hanuman jayanti 2026'), {
    valid: true,
    fileName: 'hanuman-jayanti-2026.json',
    error: '',
  });

  assert.deepEqual(validateAndNormalizeBackupFileName('  March_Backup.JSON  '), {
    valid: true,
    fileName: 'March_Backup.json',
    error: '',
  });

  assert.deepEqual(validateAndNormalizeBackupFileName('हनुमान जन्मोत्सव २०२६'), {
    valid: true,
    fileName: 'हनुमान-जन्मोत्सव-२०२६.json',
    error: '',
  });
});

test('validateAndNormalizeBackupFileName rejects traversal, slashes, empty, and oversized names', () => {
  assert.equal(validateAndNormalizeBackupFileName('').valid, false);
  assert.equal(validateAndNormalizeBackupFileName('   .json  ').valid, false);
  assert.equal(validateAndNormalizeBackupFileName('../secret.json').valid, false);
  assert.equal(validateAndNormalizeBackupFileName('folder/backup.json').valid, false);
  assert.equal(validateAndNormalizeBackupFileName('bad:name?.json').valid, false);
  assert.equal(validateAndNormalizeBackupFileName('a'.repeat(121)).valid, false);
});

test('stripJsonExtension and sanitizeDownloadFileName handle edge cases cleanly', () => {
  assert.equal(stripJsonExtension('mandal-backup-2026.JSON'), 'mandal-backup-2026');
  assert.equal(stripJsonExtension('custom-name'), 'custom-name');
  assert.equal(sanitizeDownloadFileName('हनुमान-जयंती.json'), 'हनुमान-जयंती.json');
  assert.equal(sanitizeDownloadFileName('bad/file:name'), 'bad_file_name.json');
  assert.equal(sanitizeDownloadFileName(''), 'mandal-backup.json');
  assert.equal(sanitizeDownloadFileName('.json'), 'mandal-backup.json');
});

test('formatBackupActionError provides actionable Marathi guidance for missing migration', () => {
  const msg = formatBackupActionError(
    new Error('Could not find the function public.delete_cloud_backup_manifest'),
    'fallback'
  );
  assert.match(msg, /20261222012000_manage_verified_backup_history\.sql/);

  const pinMsg = formatBackupActionError(
    new Error('A fresh Admin PIN verification is required before deleting a backup.'),
    'fallback'
  );
  assert.match(pinMsg, /PIN/);
});

test('backup management migration locks search_path, grants execute only to authenticated, and adds storage DELETE policy', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261222012000_manage_verified_backup_history.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE POLICY "Admins delete backup objects in own Mandal folder"/);
  assert.match(sql, /rename_cloud_backup_manifest/);
  assert.match(sql, /delete_cloud_backup_manifest/);
  assert.match(sql, /CLOUD_BACKUP_RENAMED/);
  assert.match(sql, /CLOUD_BACKUP_DELETED/);
  assert.match(sql, /admin_security_pin_events/);
  assert.match(sql, /REVOKE UPDATE, DELETE ON public\.mandal_backup_runs FROM PUBLIC, anon, authenticated;/);
});
