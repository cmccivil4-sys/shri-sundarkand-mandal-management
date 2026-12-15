import { supabase } from '../lib/supabase';
import { getActiveMandalContext, listLedgerTransactions } from './supabaseLedgerService';
import { listCloudPrograms } from './cloudProgramService';
import { listCloudMembers } from './cloudDirectoryService';
import { getCloudSettings } from './cloudSettingsService';

export async function downloadCloudBackup(): Promise<{ fileName: string; recordCounts: Record<string, number> }> {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  const context = await getActiveMandalContext();
  if (context.role !== 'admin') throw new Error('फक्त प्रशासक cloud backup डाउनलोड करू शकतात.');
  const [transactions, programs, members, settings, archives] = await Promise.all([
    listLedgerTransactions(),
    listCloudPrograms(),
    listCloudMembers(),
    getCloudSettings(),
    supabase.from('monthly_archives').select('month,snapshot,archive_version,created_at,updated_at').eq('mandal_id',context.mandalId).order('month',{ascending:false}),
  ]);
  if (archives.error) throw archives.error;
  const payload = {
    format: 'shri-sundarkand-mandal-cloud-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    mandalId: context.mandalId,
    settings,
    transactions,
    programs,
    directoryMembers: members,
    monthlyArchives: archives.data ?? [],
    integrity: {
      transactionCount: transactions.length,
      programCount: programs.length,
      directoryMemberCount: members.length,
      archiveCount: archives.data?.length ?? 0,
    },
  };
  const json = JSON.stringify(payload, null, 2);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const sha256 = Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
  const finalPayload = JSON.stringify({ ...payload, integrity: { ...payload.integrity, sha256 } }, null, 2);
  const blob = new Blob([finalPayload], {type:'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const date = new Date().toISOString().slice(0,10);
  const fileName = `shri-sundarkand-cloud-backup-${date}.json`;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
  return {fileName,recordCounts:payload.integrity};
}
