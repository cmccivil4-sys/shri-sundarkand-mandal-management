// src/services/backupService.ts
/**
 * Full Backup & Verified Restore Service
 *
 * Compiles a comprehensive, self-contained, tamper-verifiable full backup ZIP
 * and provides strict pre-verified, atomic-rollback restoration.
 */

import JSZip from 'jszip';
import { getItem, setItem, removeItem, STORAGE_VERSION } from './storage';
import { getAllArchives, getArchive, putArchive, clearAllArchives } from '../utils/idb';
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
  verificationPassed?: boolean;
  blob?: Blob;
}

export interface BackupPreview {
  backupDate: string;
  version: string;
  totalTransactions: number;
  activeTransactions: number;
  cancelledTransactions: number;
  programsCount: number;
  membersCount: number;
  receiptCounter: number;
  archivedMonths: string[];
  hasSettings: boolean;
  verifiedFilesCount: number;
}

export interface ValidatedBackupPayload {
  transactions: any[];
  programs: any[];
  members: any[];
  receiptCounter: number;
  regularArchivesMeta: Record<string, boolean>;
  settings: any | null;
  hasSettingsFile: boolean;
  archives: { monthKey: string; blob: Blob }[];
}

export interface BackupInspectResult {
  valid: boolean;
  error?: string;
  manifest?: BackupManifest;
  preview?: BackupPreview;
  payload?: ValidatedBackupPayload;
}

export interface RestoreResult {
  success: boolean;
  error?: string;
  preRestoreFileName?: string;
  rolledBack?: boolean;
  restoredCounts?: BackupPreview;
}

const EXPECTED_APP_NAME = 'Shri Sundarkand Mandal Hisab Vyavasthapan';
const REQUIRED_JSON_PATHS = [
  'data/transactions.json',
  'data/programs.json',
  'data/members.json',
  'data/receipt_counter.json',
  'data/regular_archives_meta.json',
] as const;

export async function createFullBackupZip(options?: {
  triggerDownload?: boolean;
  fileNamePrefix?: string;
}): Promise<BackupResult> {
  const triggerDownload = options?.triggerDownload ?? true;
  const fileNamePrefix = options?.fileNamePrefix ?? 'shri_sundarkand_full_backup';

  try {
    // 1. Read all version-prefixed localStorage data (read-only)
    const rawTransactions = getItem<any>('transactions');
    const rawPrograms = getItem<any[]>('programs') ?? [];
    const rawMembers = getItem<any[]>('members') ?? [];
    const receiptCounter = getItem<number>('receipt_counter') ?? 0;
    const regularArchivesMeta = getItem<Record<string, boolean>>('regularArchivesMeta') ?? {};
    const rawSettings = getItem<any>('settings');

    // 2. Read all IndexedDB monthly archives (read-only transaction)
    const idbArchives = await getAllArchives();

    // 3. Serialize data to JSON strings
    const transactionsJson = JSON.stringify(rawTransactions ?? [], null, 2);
    const programsJson = JSON.stringify(rawPrograms, null, 2);
    const membersJson = JSON.stringify(rawMembers, null, 2);
    const receiptCounterJson = JSON.stringify({ receiptCounter }, null, 2);
    const regularArchivesMetaJson = JSON.stringify(regularArchivesMeta, null, 2);

    const filesMeta: { path: string; sha256: string; sizeBytes: number }[] = [];
    const jsonFiles: { path: string; content: string }[] = [
      { path: 'data/transactions.json', content: transactionsJson },
      { path: 'data/programs.json', content: programsJson },
      { path: 'data/members.json', content: membersJson },
      { path: 'data/receipt_counter.json', content: receiptCounterJson },
      { path: 'data/regular_archives_meta.json', content: regularArchivesMetaJson },
    ];

    if (rawSettings !== null && rawSettings !== undefined) {
      jsonFiles.push({
        path: 'data/settings.json',
        content: JSON.stringify(rawSettings, null, 2),
      });
    }

    for (const jf of jsonFiles) {
      const hash = await sha256(jf.content);
      filesMeta.push({
        path: jf.path,
        sha256: hash,
        sizeBytes: new TextEncoder().encode(jf.content).length,
      });
    }

    // Compute SHA-256 checksums for each monthly archive ZIP blob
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

    // 5. Build Manifest
    const isTxArray = rawTransactions === null || Array.isArray(rawTransactions);
    const txList = Array.isArray(rawTransactions) ? rawTransactions : [];
    const totalTransactions = txList.length;
    const cancelledTransactions = txList.filter((t: any) => t && t.cancelled === true).length;
    const activeTransactions = totalTransactions - cancelledTransactions;

    const manifest: BackupManifest = {
      version: '1.0.0',
      appName: EXPECTED_APP_NAME,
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

    // 6. Create ZIP bundle
    const zip = new JSZip();
    zip.file('manifest.json', manifestJson);
    for (const jf of jsonFiles) {
      zip.file(jf.path, jf.content);
    }
    for (const af of archiveFiles) {
      zip.file(af.path, af.blob);
    }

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

    // 8. Trigger download in browser if requested
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
    const fileName = `${fileNamePrefix}_${dateStr}_${timeStr}.zip`;

    if (triggerDownload && typeof window !== 'undefined' && typeof document !== 'undefined') {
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
      blob: zipBlob,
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

function isValidTransactionRecord(t: any): boolean {
  if (!t || typeof t !== 'object') return false;
  if (typeof t.id !== 'string' || !t.id.trim()) return false;
  if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(t.date)) return false;
  if (typeof t.category !== 'string' || !t.category.trim()) return false;
  if (typeof t.description !== 'string') return false;
  if (typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount <= 0) return false;
  if (!['CASH', 'BANK', 'UPI'].includes(t.paymentMode)) return false;
  if (!['REGULAR', 'PROGRAM'].includes(t.scope)) return false;
  return true;
}

function isValidProgramRecord(p: any): boolean {
  if (!p || typeof p !== 'object') return false;
  if (typeof p.id !== 'string' || !p.id.trim()) return false;
  if (typeof p.name !== 'string' || !p.name.trim()) return false;
  if (typeof p.date !== 'string' || isNaN(Date.parse(p.date))) return false;
  if (!['PLANNED', 'ONGOING', 'COMPLETED'].includes(p.status)) return false;
  return true;
}

function isValidMemberRecord(m: any): boolean {
  if (!m || typeof m !== 'object') return false;
  if (typeof m.id !== 'string' || !m.id.trim()) return false;
  if (typeof m.name !== 'string' || !m.name.trim()) return false;
  return true;
}

/**
 * Inspect and rigorously verify a backup ZIP without mutating any storage.
 */
export async function inspectBackupZip(
  zipInput: Blob | File | ArrayBuffer | Uint8Array
): Promise<BackupInspectResult> {
  try {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(zipInput);
    } catch {
      return { valid: false, error: 'अवैध किंवा खराब झालेली ZIP फाइल आहे.' };
    }

    const manifestEntry = zip.file('manifest.json');
    if (!manifestEntry) {
      return { valid: false, error: 'बॅकअप ZIP मध्ये manifest.json सापडले नाही.' };
    }

    let manifest: BackupManifest;
    try {
      manifest = JSON.parse(await manifestEntry.async('string'));
    } catch {
      return { valid: false, error: 'manifest.json अवैध JSON स्वरूपात आहे.' };
    }

    if (
      !manifest ||
      manifest.appName !== EXPECTED_APP_NAME ||
      typeof manifest.version !== 'string' ||
      !manifest.version.startsWith('1.') ||
      !manifest.counts ||
      !Array.isArray(manifest.files) ||
      !Array.isArray(manifest.archivedMonths)
    ) {
      return { valid: false, error: 'हा बॅकअप या अॅपच्या सुसंगत आवृत्तीचा (v1.x) नाही.' };
    }

    if (manifest.counts.transactionsMalformed) {
      return { valid: false, error: 'बॅकअपमधील व्यवहार डेटा सदोष (malformed) म्हणून चिन्हांकित आहे.' };
    }

    // Build file meta lookup (excluding self-referencing manifest.json if present from older backups)
    const metaByPath = new Map<string, { sha256: string; sizeBytes: number }>();
    for (const fm of manifest.files) {
      if (!fm || typeof fm.path !== 'string' || typeof fm.sha256 !== 'string') {
        return { valid: false, error: 'manifest.json मधील फाइल मेटाडेटा अवैध आहे.' };
      }
      metaByPath.set(fm.path, { sha256: fm.sha256, sizeBytes: fm.sizeBytes });
    }

    // Verify all required JSON files exist and pass SHA-256 checksum
    const jsonStrings: Record<string, string> = {};
    let verifiedCount = 0;

    for (const reqPath of REQUIRED_JSON_PATHS) {
      const f = zip.file(reqPath);
      if (!f) {
        return { valid: false, error: `बॅकअप ZIP मध्ये आवश्यक फाइल ${reqPath} सापडली नाही.` };
      }
      const meta = metaByPath.get(reqPath);
      if (!meta) {
        return { valid: false, error: `manifest.json मध्ये ${reqPath} चा चेकसम सापडला नाही.` };
      }
      const content = await f.async('string');
      const actualHash = await sha256(content);
      if (actualHash !== meta.sha256) {
        return { valid: false, error: `${reqPath} ची SHA-256 चेकसम तपासणी अयशस्वी झाली (फाइल बदललेली असू शकते).` };
      }
      jsonStrings[reqPath] = content;
      verifiedCount++;
    }

    // Verify optional data/settings.json if present
    let parsedSettings: any | null = null;
    let hasSettingsFile = false;
    const settingsZipFile = zip.file('data/settings.json');
    if (settingsZipFile) {
      const settingsMeta = metaByPath.get('data/settings.json');
      if (!settingsMeta) {
        return { valid: false, error: 'manifest.json मध्ये data/settings.json चा चेकसम सापडला नाही.' };
      }
      const settingsContent = await settingsZipFile.async('string');
      const settingsHash = await sha256(settingsContent);
      if (settingsHash !== settingsMeta.sha256) {
        return { valid: false, error: 'data/settings.json ची SHA-256 चेकसम तपासणी अयशस्वी झाली.' };
      }
      try {
        parsedSettings = JSON.parse(settingsContent);
        if (parsedSettings !== null && typeof parsedSettings !== 'object') {
          return { valid: false, error: 'data/settings.json अवैध स्वरूपात आहे.' };
        }
      } catch {
        return { valid: false, error: 'data/settings.json अवैध JSON आहे.' };
      }
      hasSettingsFile = true;
      verifiedCount++;
    } else if (metaByPath.has('data/settings.json')) {
      return { valid: false, error: 'manifest.json मध्ये सूचीबद्ध data/settings.json ZIP मध्ये सापडली नाही.' };
    }

    // Parse and validate JSON structures
    let transactions: any[];
    let programs: any[];
    let members: any[];
    let receiptCounterObj: any;
    let regularArchivesMeta: Record<string, boolean>;

    try {
      const parsedTx = JSON.parse(jsonStrings['data/transactions.json']);
      transactions = parsedTx === null ? [] : parsedTx;
      programs = JSON.parse(jsonStrings['data/programs.json']);
      members = JSON.parse(jsonStrings['data/members.json']);
      receiptCounterObj = JSON.parse(jsonStrings['data/receipt_counter.json']);
      regularArchivesMeta = JSON.parse(jsonStrings['data/regular_archives_meta.json']);
    } catch {
      return { valid: false, error: 'बॅकअपमधील JSON फाइल्स वाचताना त्रुटी आली.' };
    }

    if (!Array.isArray(transactions) || !transactions.every(isValidTransactionRecord)) {
      return { valid: false, error: 'व्यवहार (transactions.json) डेटा संरचना अवैध आहे.' };
    }
    if (!Array.isArray(programs) || !programs.every(isValidProgramRecord)) {
      return { valid: false, error: 'कार्यक्रम (programs.json) डेटा संरचना अवैध आहे.' };
    }
    if (!Array.isArray(members) || !members.every(isValidMemberRecord)) {
      return { valid: false, error: 'सभासद (members.json) डेटा संरचना अवैध आहे.' };
    }
    if (
      !receiptCounterObj ||
      typeof receiptCounterObj.receiptCounter !== 'number' ||
      !Number.isInteger(receiptCounterObj.receiptCounter) ||
      receiptCounterObj.receiptCounter < 0
    ) {
      return { valid: false, error: 'पावती काउंटर (receipt_counter.json) अवैध आहे.' };
    }
    if (
      !regularArchivesMeta ||
      typeof regularArchivesMeta !== 'object' ||
      Array.isArray(regularArchivesMeta)
    ) {
      return { valid: false, error: 'आर्काइव्ह मेटाडेटा (regular_archives_meta.json) अवैध आहे.' };
    }

    // Verify counts match manifest
    if (
      transactions.length !== manifest.counts.totalTransactions ||
      programs.length !== manifest.counts.programs ||
      members.length !== manifest.counts.members ||
      receiptCounterObj.receiptCounter !== manifest.counts.receiptCounter
    ) {
      return { valid: false, error: 'manifest.json मधील नोंदींची संख्या प्रत्यक्ष फाइल्सशी जुळत नाही.' };
    }

    // Verify every monthly archive listed in manifest.archivedMonths & manifest.files
    const archivePathsInManifest = Array.from(metaByPath.keys()).filter((p) => p.startsWith('archives/'));
    if (archivePathsInManifest.length !== manifest.archivedMonths.length) {
      return { valid: false, error: 'manifest.json मधील मासिक आर्काइव्ह यादी विसंगत आहे.' };
    }

    const archives: { monthKey: string; blob: Blob }[] = [];
    for (const monthKey of manifest.archivedMonths) {
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { valid: false, error: `अवैध आर्काइव्ह महिना की: ${monthKey}` };
      }
      const archPath = `archives/${monthKey}.zip`;
      const archFile = zip.file(archPath);
      const archMeta = metaByPath.get(archPath);
      if (!archFile || !archMeta) {
        return { valid: false, error: `मासिक आर्काइव्ह ${archPath} गहाळ आहे.` };
      }

      const buf = await archFile.async('arraybuffer');
      const archBlob = new Blob([buf], { type: 'application/zip' });
      const archHash = await sha256Blob(archBlob);
      if (archHash !== archMeta.sha256) {
        return { valid: false, error: `${archPath} ची SHA-256 चेकसम तपासणी अयशस्वी झाली.` };
      }

      // Verify internal integrity of each monthly archive ZIP
      try {
        const innerZip = await JSZip.loadAsync(archBlob);
        const innerTxFile = innerZip.file('transactions.json');
        const innerManifestFile = innerZip.file('manifest.json');
        if (!innerTxFile || !innerManifestFile) {
          return { valid: false, error: `मासिक आर्काइव्ह ${archPath} मध्ये आवश्यक फाइल्स नाहीत.` };
        }
        const innerTxJson = await innerTxFile.async('string');
        const innerManifest = JSON.parse(await innerManifestFile.async('string'));
        const innerTxArr = JSON.parse(innerTxJson);
        if (
          innerManifest.month !== monthKey ||
          !Array.isArray(innerTxArr) ||
          innerManifest.transactionCount !== innerTxArr.length ||
          (await sha256(innerTxJson)) !== innerManifest.checksum
        ) {
          return { valid: false, error: `मासिक आर्काइव्ह ${archPath} ची अंतर्गत पडताळणी अयशस्वी झाली.` };
        }
      } catch {
        return { valid: false, error: `मासिक आर्काइव्ह ${archPath} वाचता आले नाही.` };
      }

      archives.push({ monthKey, blob: archBlob });
      verifiedCount++;
    }

    const cancelledCount = transactions.filter((t) => t.cancelled === true).length;
    const preview: BackupPreview = {
      backupDate: manifest.backupDate,
      version: manifest.version,
      totalTransactions: transactions.length,
      activeTransactions: transactions.length - cancelledCount,
      cancelledTransactions: cancelledCount,
      programsCount: programs.length,
      membersCount: members.length,
      receiptCounter: receiptCounterObj.receiptCounter,
      archivedMonths: [...manifest.archivedMonths].sort(),
      hasSettings: hasSettingsFile && parsedSettings !== null,
      verifiedFilesCount: verifiedCount,
    };

    return {
      valid: true,
      manifest,
      preview,
      payload: {
        transactions,
        programs,
        members,
        receiptCounter: receiptCounterObj.receiptCounter,
        regularArchivesMeta,
        settings: parsedSettings,
        hasSettingsFile,
        archives,
      },
    };
  } catch (err: any) {
    console.error('Backup inspection error:', err);
    return {
      valid: false,
      error: err?.message || 'बॅकअप फाइल तपासताना अनपेक्षित त्रुटी आली.',
    };
  }
}

function captureLocalStorageSnapshot(): Map<string, string> {
  const prefix = `${STORAGE_VERSION}_`;
  const snapshot = new Map<string, string>();
  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const v = localStorage.getItem(k);
        if (v !== null) snapshot.set(k, v);
      }
    }
  } else {
    // Memory fallback snapshot for known keys
    for (const key of ['transactions', 'programs', 'members', 'receipt_counter', 'regularArchivesMeta', 'settings']) {
      const val = getItem<any>(key);
      if (val !== null) {
        snapshot.set(`${prefix}${key}`, JSON.stringify(val));
      }
    }
  }
  return snapshot;
}

function restoreLocalStorageSnapshot(snapshot: Map<string, string>): void {
  const prefix = `${STORAGE_VERSION}_`;
  if (typeof localStorage !== 'undefined') {
    const existingKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) existingKeys.push(k);
    }
    for (const k of existingKeys) {
      localStorage.removeItem(k);
    }
    snapshot.forEach((v, k) => {
      localStorage.setItem(k, v);
    });
  } else {
    for (const key of ['transactions', 'programs', 'members', 'receipt_counter', 'regularArchivesMeta', 'settings']) {
      const raw = snapshot.get(`${prefix}${key}`);
      if (raw !== undefined) {
        setItem(key, JSON.parse(raw));
      } else {
        removeItem(key);
      }
    }
  }
}

/**
 * Safely restore from a verified backup ZIP.
 * - Re-verifies checksums and schemas before modifying any storage.
 * - Automatically creates a pre-restore backup first.
 * - Rolls back both localStorage and IndexedDB if any write/verification fails.
 */
export async function restoreFromBackupZip(
  zipInput: Blob | File | ArrayBuffer | Uint8Array,
  options?: { downloadPreRestoreBackup?: boolean }
): Promise<RestoreResult> {
  // 1. Strict verification before any side effects
  const inspectRes = await inspectBackupZip(zipInput);
  if (!inspectRes.valid || !inspectRes.payload || !inspectRes.preview) {
    return {
      success: false,
      error: inspectRes.error || 'बॅकअप पडताळणी अयशस्वी झाली.',
    };
  }

  // 2. Automatically create a verified pre-restore backup before touching anything
  const preRestoreRes = await createFullBackupZip({
    triggerDownload: options?.downloadPreRestoreBackup ?? true,
    fileNamePrefix: 'shri_sundarkand_pre_restore_backup',
  });
  if (!preRestoreRes.success || !preRestoreRes.verificationPassed) {
    return {
      success: false,
      error: `पुनर्संचयनापूर्वी सुरक्षा बॅकअप तयार करण्यात अयशस्वी झाल्यामुळे पुनर्संचयित प्रक्रिया रद्द केली: ${preRestoreRes.error || ''}`,
    };
  }

  // 3. Capture rollback snapshots
  const prevLocalStorage = captureLocalStorageSnapshot();
  const prevArchives = await getAllArchives();

  const { payload, preview } = inspectRes;

  try {
    // 4. Restore IndexedDB archives first (if IDB is supported)
    if (typeof indexedDB !== 'undefined') {
      const cleared = await clearAllArchives();
      if (!cleared) {
        throw new Error('IndexedDB मासिक आर्काइव्ह साफ करताना त्रुटी आली.');
      }

      for (const arch of payload.archives) {
        const stored = await putArchive(arch.monthKey, arch.blob);
        if (!stored) {
          throw new Error(`मासिक आर्काइव्ह ${arch.monthKey} साठवताना त्रुटी आली.`);
        }
        const readBack = await getArchive(arch.monthKey);
        if (!readBack) {
          throw new Error(`मासिक आर्काइव्ह ${arch.monthKey} ची पुनर्पडताळणी अयशस्वी झाली.`);
        }
        const expectedHash = await sha256Blob(arch.blob);
        const actualHash = await sha256Blob(readBack);
        if (expectedHash !== actualHash) {
          throw new Error(`मासिक आर्काइव्ह ${arch.monthKey} चा चेकसम जुळला नाही.`);
        }
      }
    }

    // 5. Restore LocalStorage keys
    setItem('transactions', payload.transactions);
    setItem('programs', payload.programs);
    setItem('members', payload.members);
    setItem('receipt_counter', payload.receiptCounter);
    setItem('regularArchivesMeta', payload.regularArchivesMeta);
    if (payload.hasSettingsFile && payload.settings !== null) {
      setItem('settings', payload.settings);
    }

    // Verify read-back counts from localStorage
    const verifyTxs = getItem<any[]>('transactions');
    const verifyProgs = getItem<any[]>('programs');
    const verifyMems = getItem<any[]>('members');
    const verifyCounter = getItem<number>('receipt_counter');
    if (
      !Array.isArray(verifyTxs) ||
      verifyTxs.length !== payload.transactions.length ||
      !Array.isArray(verifyProgs) ||
      verifyProgs.length !== payload.programs.length ||
      !Array.isArray(verifyMems) ||
      verifyMems.length !== payload.members.length ||
      verifyCounter !== payload.receiptCounter
    ) {
      throw new Error('LocalStorage डेटा पुनर्पडताळणी अयशस्वी झाली.');
    }

    return {
      success: true,
      preRestoreFileName: preRestoreRes.fileName,
      restoredCounts: preview,
    };
  } catch (err: any) {
    console.error('Restore failed, rolling back to previous state:', err);
    // 6. Rollback both localStorage and IndexedDB
    try {
      restoreLocalStorageSnapshot(prevLocalStorage);
      if (typeof indexedDB !== 'undefined') {
        await clearAllArchives();
        for (const prev of prevArchives) {
          await putArchive(prev.monthKey, prev.blob);
        }
      }
    } catch (rollbackErr) {
      console.error('Rollback encountered an error:', rollbackErr);
    }

    return {
      success: false,
      rolledBack: true,
      preRestoreFileName: preRestoreRes.fileName,
      error: `${err?.message || 'पुनर्संचयन अयशस्वी झाले.'} मागील डेटा सुरक्षितपणे पूर्ववत (Rollback) करण्यात आला आहे.`,
    };
  }
}
