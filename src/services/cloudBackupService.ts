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

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = fileName;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadCloudBackup(): Promise<{ fileName: string; recordCounts: Record<string, number> }> {
  const backup = await buildBackup();
  const date = new Date().toISOString().slice(0, 10);
  const fileName = `shri-sundarkand-cloud-backup-${date}.json`;
  saveBlob(backup.blob, fileName);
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

export async function downloadVerifiedCloudBackup(backupId: string): Promise<{ fileName: string; sha256: string; recordCounts: Record<string, number> }> {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!backupId || typeof backupId !== 'string') throw new Error('अवैध backup निवडला आहे.');

  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'admin') throw new Error('फक्त प्रशासक cloud backup डाउनलोड करू शकतात.');

  const { data: manifest, error: manifestError } = await supabase.from('mandal_backup_runs')
    .select('id,mandal_id,storage_path,file_name,sha256,file_size_bytes,record_counts,verified')
    .eq('id', backupId).eq('mandal_id', mandalId).eq('verified', true).maybeSingle();
  if (manifestError) throw manifestError;
  if (!manifest) throw new Error('या मंडळासाठी verified backup उपलब्ध नाही.');

  const expectedPrefix = `${mandalId}/`;
  if (!manifest.storage_path.startsWith(expectedPrefix) || manifest.storage_path.includes('..')) {
    throw new Error('Backup storage path सुरक्षिततेच्या तपासणीत अयशस्वी झाला.');
  }

  const { data: blob, error: downloadError } = await supabase.storage.from('mandal-cloud-backups')
    .download(manifest.storage_path);
  if (downloadError || !blob) throw downloadError ?? new Error('Cloud backup डाउनलोड करता आला नाही.');
  if (blob.size !== Number(manifest.file_size_bytes)) throw new Error('Backup file size manifest शी जुळत नाही.');

  let parsed: BackupPayload;
  try {
    parsed = JSON.parse(await blob.text()) as BackupPayload;
  } catch {
    throw new Error('Backup JSON वाचता किंवा parse करता आला नाही.');
  }

  if (parsed.format !== 'shri-sundarkand-mandal-cloud-backup' || parsed.version !== 1
    || parsed.mandalId !== mandalId || !Array.isArray(parsed.transactions)
    || !Array.isArray(parsed.programs) || !Array.isArray(parsed.directoryMembers)
    || !Array.isArray(parsed.monthlyArchives) || !parsed.integrity || typeof parsed.integrity !== 'object') {
    throw new Error('Backup structure किंवा Mandal identity पडताळणी अयशस्वी झाली.');
  }

  const { sha256: embeddedHash, ...integrityWithoutHash } = parsed.integrity;
  const canonicalJson = JSON.stringify({ ...parsed, integrity: integrityWithoutHash }, null, 2);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson));
  const actualHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  if (embeddedHash !== manifest.sha256 || actualHash !== manifest.sha256) {
    throw new Error('Backup SHA-256 checksum manifest शी जुळत नाही. डाउनलोड रद्द केले.');
  }

  const safeName = String(manifest.file_name || 'mandal-backup.json').replace(/[^a-zA-Z0-9._-]/g, '_');
  saveBlob(blob, safeName);
  return {
    fileName: safeName, sha256: actualHash,
    recordCounts: manifest.record_counts as Record<string, number>,
  };
}
