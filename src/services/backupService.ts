// src/services/backupService.ts
/**
 * Full Backup Service
 *
 * Compiles a comprehensive, self-contained, tamper-verifiable full backup ZIP
 * containing:
 *  - All transactions (including cancelled records, reason, audit dates, etc.)
 *  - Programs and festivals
 *  - Members
 *  - Receipt counter
 *  - Regular archive metadata
 *  - All IndexedDB monthly archive ZIP files
 *  - Manifest with timestamp, record counts, and SHA-256 checksums
 *
 * STRICT SAFETY RULES:
 *  - Readonly operations only. No localStorage set/remove/clear.
 *  - No IndexedDB put/delete/clear.
 *  - Verifies generated ZIP internal structure and checksums before downloading.
 *  - Aborts immediately without downloading on any error and returns Marathi error message.
 */

import JSZip from 'jszip';
import { getItem } from './storage';
import { getAllArchives } from '../utils/idb';
import { sha256, sha256Blob } from '../utils/hash';

export interface BackupManifest {
  version: string;
  appName: string;
  backupDate: string;
  counts: {
    totalTransactions: number;
    activeTransactions: number;
    cancelledTransactions: number;
    programs: number;
    members: number;
    receiptCounter: number;
    monthlyArchivesCount: number;
    // Indicates whether the raw transaction data could not be parsed as an array.
    transactionsMalformed?: boolean;
  };
  archivedMonths: string[];
  files: {
    path: string;
    sha256: string;
    sizeBytes: number;
  }[];
}

export interface BackupResult {
  success: boolean;
  error?: string;
  fileName?: string;
  manifest?: BackupManifest;
  verificationPassed?: boolean; // true if internal ZIP verification succeeded
}

export async function createFullBackupZip(): Promise<BackupResult> {
  try {
    // 1. Read all version‑prefixed localStorage data using existing storage abstraction (read‑only)
    // Do NOT coerce the transaction value – keep it exactly as stored (could be object, null, etc.)
    const rawTransactions = getItem<any>('transactions');
    const rawPrograms = getItem<any[]>('programs') ?? [];
    const rawMembers = getItem<any[]>('members') ?? [];
    const receiptCounter = getItem<number>('receipt_counter') ?? 0;
    const regularArchivesMeta = getItem<Record<string, boolean>>('regularArchivesMeta') ?? {};

    // 2. Read all IndexedDB monthly archives (read‑only transaction)
    const idbArchives = await getAllArchives();

    // 3. Serialize data to JSON strings – keep rawTransactions as‑is (JSON.stringify works for objects as well)
    const transactionsJson = JSON.stringify(rawTransactions, null, 2);
    const programsJson = JSON.stringify(rawPrograms, null, 2);
    const membersJson = JSON.stringify(rawMembers, null, 2);
    const receiptCounterJson = JSON.stringify({ receiptCounter }, null, 2);
    const regularArchivesMetaJson = JSON.stringify(regularArchivesMeta, null, 2);

    // 4. Compute SHA‑256 checksums for each JSON export
    const filesMeta: { path: string; sha256: string; sizeBytes: number }[] = [];

    const jsonFiles: { path: string; content: string }[] = [
      { path: 'data/transactions.json', content: transactionsJson },
      { path: 'data/programs.json', content: programsJson },
      { path: 'data/members.json', content: membersJson },
      { path: 'data/receipt_counter.json', content: receiptCounterJson },
      { path: 'data/regular_archives_meta.json', content: regularArchivesMetaJson },
    ];

    for (const jf of jsonFiles) {
      const hash = await sha256(jf.content);
      filesMeta.push({
        path: jf.path,
        sha256: hash,
        sizeBytes: new TextEncoder().encode(jf.content).length,
      });
    }

    // Compute SHA‑256 checksums for each monthly archive ZIP blob
    const archiveFiles: { path: string; blob: Blob; monthKey: string }[] = [];
    for (const arch of idbArchives) {
      const filePath = `archives/${arch.monthKey}.zip`;
      const hash = await sha256Blob(arch.blob);
      filesMeta.push({
        path: filePath,
        sha256: hash,
        sizeBytes: arch.blob.size,
      });
      archiveFiles.push({
        path: filePath,
        blob: arch.blob,
        monthKey: arch.monthKey,
      });
    }

    // 5. Build Manifest – handle malformed transaction data safely
    const isTxArray = Array.isArray(rawTransactions);
    const totalTransactions = isTxArray ? rawTransactions.length : 0;
    const cancelledTransactions = isTxArray
      ? rawTransactions.filter((t: any) => t && t.cancelled === true).length
      : 0;
    const activeTransactions = totalTransactions - cancelledTransactions;

    const manifest: BackupManifest = {
      version: '1.0.0',
      appName: 'Shri Sundarkand Mandal Hisab Vyavasthapan',
      backupDate: new Date().toISOString(),
      counts: {
        totalTransactions,
        activeTransactions,
        cancelledTransactions,
        programs: rawPrograms.length,
        members: rawMembers.length,
        receiptCounter,
        monthlyArchivesCount: idbArchives.length,
        ...(isTxArray ? {} : { transactionsMalformed: true }),
      },
      archivedMonths: idbArchives.map((a) => a.monthKey).sort(),
      files: filesMeta,
    };

    const manifestJson = JSON.stringify(manifest, null, 2);
    const manifestHash = await sha256(manifestJson);
    manifest.files.unshift({
      path: 'manifest.json',
      sha256: manifestHash,
      sizeBytes: new TextEncoder().encode(manifestJson).length,
    });

    // 6. Create ZIP bundle
    const zip = new JSZip();
    zip.file('manifest.json', manifestJson);
    for (const jf of jsonFiles) {
      zip.file(jf.path, jf.content);
    }
    for (const af of archiveFiles) {
      zip.file(af.path, af.blob);
    }

    // Generate ZIP blob
    const zipBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    // 7. Rigorous Verification before triggering download
    const testZip = await JSZip.loadAsync(zipBlob);
    const manifestFile = testZip.file('manifest.json');
    if (!manifestFile) {
      throw new Error('बॅकअप ZIP मध्ये manifest.json सापडले नाही.');
    }

    // Verify JSON files
    for (const jf of jsonFiles) {
      const f = testZip.file(jf.path);
      if (!f) {
        throw new Error(`बॅकअप ZIP मध्ये ${jf.path} समाविष्ट करण्यात अयशस्वी.`);
      }
      const verifiedContent = await f.async('string');
      const verifiedHash = await sha256(verifiedContent);
      const expectedHash = filesMeta.find((fm) => fm.path === jf.path)?.sha256;
      if (verifiedHash !== expectedHash) {
        throw new Error(`${jf.path} ची चेकसम तपासणी अयशस्वी झाली.`);
      }
    }

    // Verify archive ZIP files
    for (const af of archiveFiles) {
      const f = testZip.file(af.path);
      if (!f) {
        throw new Error(`बॅकअप ZIP मध्ये ${af.path} समाविष्ट करण्यात अयशस्वी.`);
      }
      const arrayBuf = await f.async('arraybuffer');
      const verifiedBlob = new Blob([arrayBuf]);
      const verifiedHash = await sha256Blob(verifiedBlob);
      const expectedHash = filesMeta.find((fm) => fm.path === af.path)?.sha256;
      if (verifiedHash !== expectedHash) {
        throw new Error(`${af.path} ची चेकसम तपासणी अयशस्वी झाली.`);
      }
    }

    // 8. Trigger download in browser
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
    const fileName = `shri_sundarkand_full_backup_${dateStr}_${timeStr}.zip`;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const downloadUrl = URL.createObjectURL(zipBlob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      setTimeout(() => {
        document.body.removeChild(anchor);
        URL.revokeObjectURL(downloadUrl);
      }, 2000);
    }

    return {
      success: true,
      fileName,
      manifest,
      verificationPassed: true,
    };
  } catch (err: any) {
    console.error('Backup generation failed:', err);
    return {
      success: false,
      error: err?.message || 'बॅकअप फाइल तयार करताना अनपेक्षित त्रुटी आली.',
      verificationPassed: false,
    };
  }
}
