import { supabase } from '../lib/supabase';
import { getActiveMandalContext, listLedgerTransactions } from './supabaseLedgerService';
import { listCloudPrograms } from './cloudProgramService';
import { listCloudMembers } from './cloudDirectoryService';
import { getCloudSettings } from './cloudSettingsService';

type BackupPayload = {
  format: string; version: number; exportedAt: string; mandalId: string;
  settings: unknown; transactions: unknown[]; programs: unknown[];
  directoryMembers: unknown[]; monthlyArchives: unknown[];
  integrity: Record<string, number | string>;
};

async function buildBackup() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const context = await getActiveMandalContext();
  if (context.role !== 'admin') throw new Error('फक्त प्रशासक cloud backup तयार करू शकतात.');
  const [transactions, programs, members, settings, archives] = await Promise.all([
    listLedgerTransactions(), listCloudPrograms(), listCloudMembers(), getCloudSettings(),
    supabase.from('monthly_archives').select('month,snapshot,archive_version,created_at,updated_at')
      .eq('mandal_id', context.mandalId).order('month', { ascending: false }),
  ]);
  if (archives.error) throw archives.error;
  const payload: BackupPayload = {
    format: 'shri-sundarkand-mandal-cloud-backup', version: 1,
    exportedAt: new Date().toISOString(), mandalId: context.mandalId, settings,
    transactions, programs, directoryMembers: members, monthlyArchives: archives.data ?? [],
    integrity: {
      transactionCount: transactions.length, programCount: programs.length,
      directoryMemberCount: members.length, archiveCount: archives.data?.length ?? 0,
    },
  };
  const json = JSON.stringify(payload, null, 2);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const sha256 = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  const finalJson = JSON.stringify({ ...payload, integrity: { ...payload.integrity, sha256 } }, null, 2);
  return { context, payload, finalJson, sha256, blob: new Blob([finalJson], { type: 'application/json;charset=utf-8' }) };
}

export async function downloadCloudBackup(): Promise<{ fileName: string; recordCounts: Record<string, number> }> {
  const backup = await buildBackup();
  const date = new Date().toISOString().slice(0, 10);
  const fileName = `shri-sundarkand-cloud-backup-${date}.json`;
  const url = URL.createObjectURL(backup.blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = fileName;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { fileName, recordCounts: backup.payload.integrity as Record<string, number> };
}

export async function createVerifiedCloudBackup(): Promise<{ fileName: string; sha256: string; fileSizeBytes: number; recordCounts: Record<string, number> }> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const backup = await buildBackup();
  const date = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `mandal-backup-${date}.json`;
  const storagePath = `${backup.context.mandalId}/${crypto.randomUUID()}-${fileName}`;
  const { error: uploadError } = await supabase.storage.from('mandal-cloud-backups')
    .upload(storagePath, backup.blob, { contentType: 'application/json', upsert: false });
  if (uploadError) throw uploadError;

  try {
    const { data, error } = await supabase.storage.from('mandal-cloud-backups').download(storagePath);
    if (error || !data) throw error ?? new Error('Uploaded backup could not be downloaded for verification.');
    const downloaded = await data.text();
    const parsed = JSON.parse(downloaded) as BackupPayload;
    const { sha256: embeddedHash, ...integrityWithoutHash } = parsed.integrity as Record<string, number | string>;
    const canonicalPayload = { ...parsed, integrity: integrityWithoutHash };
    const canonicalJson = JSON.stringify(canonicalPayload, null, 2);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson));
    const verifiedHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    if (embeddedHash !== backup.sha256) throw new Error('Backup integrity metadata does not match the generated backup.');
    if (verifiedHash !== backup.sha256 || downloaded !== backup.finalJson) throw new Error('Backup verification failed: downloaded file checksum does not match.');
    const { error: manifestError } = await supabase.from('mandal_backup_runs').insert({
      mandal_id: backup.context.mandalId, storage_path: storagePath, file_name: fileName,
      sha256: verifiedHash, file_size_bytes: backup.blob.size,
      record_counts: backup.payload.integrity, verified: true, verified_at: new Date().toISOString(),
      created_by: (await supabase.auth.getUser()).data.user?.id,
    });
    if (manifestError) throw manifestError;
  } catch (error) {
    await supabase.storage.from('mandal-cloud-backups').remove([storagePath]);
    throw error;
  }
  return {
    fileName, sha256: backup.sha256, fileSizeBytes: backup.blob.size,
    recordCounts: backup.payload.integrity as Record<string, number>,
  };
}

export async function listVerifiedCloudBackups() {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'admin') throw new Error('फक्त प्रशासक backup history पाहू शकतात.');
  const { data, error } = await supabase.from('mandal_backup_runs').select('*')
    .eq('mandal_id', mandalId).eq('verified', true).order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}
