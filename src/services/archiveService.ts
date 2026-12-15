// src/services/archiveService.ts
/**
 * Archive Service – Core logic for generating and persisting monthly Regular Mandal archives.
 *
 * This module operates **independently** of `transactionService` to avoid circular imports.
 * It reads raw transaction data directly from the storage layer (`storage.ts`) using the
 * existing `transactions` key.
 *
 * Workflow (per month):
 *   1️⃣ Acquire a Web Locks API lock named `archive-YYYY-MM` (non‑blocking).
 *   2️⃣ Skip the current month and any month with zero Regular transactions.
 *   3️⃣ If a ZIP already exists in IndexedDB, verify its structure, manifest, checksum,
 *      and that its `transactions.json` exactly matches the current source data.
 *      • If all checks pass, ensure the READY flag is set and skip further work.
 *      • Otherwise clear any READY flag and fall back to (re)creating the archive.
 *   4️⃣ Create a new ZIP containing `transactions.json` and `manifest.json`.
 *   5️⃣ Verify the generated ZIP (checksum, manifest fields) **before** persisting.
 *   6️⃣ Store the Blob in IndexedDB (`regularArchives` store).
 *   7️⃣ Retrieve it back and verify again.
 *   8️⃣ On complete success, set `regularArchivesMeta[monthKey] = true` in LocalStorage.
 *   ❌ On any failure, the month remains editable and no READY flag is written.
 */

import JSZip from 'jszip';
import { getItem, setItem } from './storage';
import { getMonthKey } from '../utils/date';
import { sha256 } from '../utils/hash';
import { getArchive, putArchive } from '../utils/idb';
import { IncomeTransaction, ExpenseTransaction } from '../types/Transaction';

type Transaction = IncomeTransaction | ExpenseTransaction;

type Manifest = {
  month: string;
  createdAt: string;
  transactionCount: number;
  checksum: string;
};

const TRANSACTIONS_KEY = 'transactions'; // matches key used in transactionService
const READY_META_KEY = 'regularArchivesMeta'; // boolean map { [monthKey]: true }

/** Main entry – call on app start to process any pending monthly archives. */
export async function maybeArchivePastMonths(): Promise<void> {
  // Load all stored transactions (raw, unfiltered).
  // Load all stored transactions safely – ensure we have an array.
  const rawAll = getItem<Transaction[]>(TRANSACTIONS_KEY);
  const allTx: Transaction[] =
    rawAll === null || rawAll === undefined
      ? []
      : Array.isArray(rawAll)
        ? rawAll
        : (console.warn('ArchiveService: transaction ledger malformed or not an array; treating as empty.'), []);

  // Group Regular transactions by month.
  const monthGroups: Record<string, Transaction[]> = {};
  for (const tx of allTx) {
    if (!tx || tx.scope !== 'REGULAR' || !tx.date) continue; // ignore Program transactions completely
    try {
      const monthKey = getMonthKey(tx.date);
      (monthGroups[monthKey] ||= []).push(tx);
    } catch {
      console.warn('ArchiveService: skipping transaction with invalid date:', tx.id);
    }
  }

  const currentMonthKey = getMonthKey(new Date());
  // Ensure current month is never marked READY, even if leftover metadata exists.
  const readyMetaRaw = (getItem<Record<string, boolean>>(READY_META_KEY) ?? {});
  if (readyMetaRaw[currentMonthKey]) {
    delete readyMetaRaw[currentMonthKey];
    setItem(READY_META_KEY, readyMetaRaw);
  }
  const readyMeta = readyMetaRaw;

  for (const monthKey of Object.keys(monthGroups)) {
    // 1️⃣ Skip current month.
    if (monthKey === currentMonthKey) continue;
    const transactions = monthGroups[monthKey];
    // 2️⃣ Skip months with zero Regular transactions (should not happen after grouping).
    if (transactions.length === 0) continue;

    const sourceJson = JSON.stringify(transactions);

    // 3️⃣ If a ZIP already exists, verify it thoroughly.
    const existingBlob = await getArchive(monthKey);
    let archiveIsValid = false;
    if (existingBlob) {
      const structuralValid = await verifyZipBlob(existingBlob, monthKey, transactions.length);
      if (structuralValid) {
        try {
          const zip = await JSZip.loadAsync(existingBlob);
          const txFile = zip.file('transactions.json');
          if (txFile) {
            const archivedJson = await txFile.async('string');
            if (archivedJson === sourceJson) {
              archiveIsValid = true;
            }
          }
        } catch (e) {
          console.warn('Error reading existing archive for month', monthKey, e);
        }
      }
    }

    if (archiveIsValid) {
      // Archive matches source – ensure READY flag is present and continue.
      if (!readyMeta[monthKey]) {
        const metaCopy = (getItem<Record<string, boolean>>(READY_META_KEY) ?? {});
        metaCopy[monthKey] = true;
        setItem(READY_META_KEY, metaCopy);
      }
      continue; // nothing more to do for this month
    }

    // Archive missing or invalid – clear any READY flag.
    if (readyMeta[monthKey]) {
      const metaCopy = (getItem<Record<string, boolean>>(READY_META_KEY) ?? {});
      delete metaCopy[monthKey];
      setItem(READY_META_KEY, metaCopy);
    }

    // 4️⃣ Acquire a per‑month Web Lock (non‑blocking).
    if (typeof navigator !== 'undefined' && 'locks' in navigator) {
      try {
        await (navigator as any).locks.request(
          `archive-${monthKey}`,
          { ifAvailable: true },
          async (lock: any) => {
            if (!lock) {
              // Lock not granted – skip this month safely.
              return false;
            }
            const success = await archiveMonth(monthKey, transactions);
            if (success) {
              const updatedMeta = (getItem<Record<string, boolean>>(READY_META_KEY) ?? {});
              updatedMeta[monthKey] = true;
              setItem(READY_META_KEY, updatedMeta);
            }
            return success;
          }
        );
      } catch (e) {
        console.warn(`Web Lock error for ${monthKey}:`, e);
        // On lock failure we simply skip – month remains open.
      }
    } else {
      console.warn('Web Locks API not available – skipping archival for month', monthKey);
      // Safe skip – nothing marked READY.
    }
  }
}

/** Archive a single month. Returns true only when the entire pipeline succeeds. */
async function archiveMonth(monthKey: string, transactions: Transaction[]): Promise<boolean> {
  // --- Create new archive -------------------------------------------------
  const transactionsJson = JSON.stringify(transactions);
  const checksum = await sha256(transactionsJson);
  const manifest: Manifest = {
    month: monthKey,
    createdAt: new Date().toISOString(),
    transactionCount: transactions.length,
    checksum,
  };

  const zip = new JSZip();
  zip.file('transactions.json', transactionsJson);
  zip.file('manifest.json', JSON.stringify(manifest));

  let zipBlob: Blob;
  try {
    zipBlob = await zip.generateAsync({ type: 'blob' });
  } catch (e) {
    console.error('JSZip generation failed for', monthKey, e);
    return false;
  }

  // Verify the freshly generated ZIP before persisting.
  const prePersistValid = await verifyZipBlob(zipBlob, monthKey, transactions.length);
  if (!prePersistValid) {
    console.warn('Generated ZIP failed verification for month', monthKey);
    return false;
  }

  // Store in IndexedDB.
  const stored = await putArchive(monthKey, zipBlob);
  if (!stored) {
    // Quota or other IndexedDB error – show Marathi message.
    console.error('साठवण कोटा ओलांडला: मासिक आर्काइव्ह साठवता येत नाही.', monthKey);
    return false;
  }

  // Retrieve back and verify again.
  const retrievedBlob = await getArchive(monthKey);
  if (!retrievedBlob) {
    console.warn('Failed to read back stored archive for month', monthKey);
    return false;
  }
  const postPersistValid = await verifyZipBlob(retrievedBlob, monthKey, transactions.length);
  if (!postPersistValid) {
    console.warn('Post‑persist verification failed for month', monthKey);
    return false;
  }

  return true;
}

/** Verify a ZIP Blob contains the expected manifest and checksum. */
async function verifyZipBlob(blob: Blob, expectedMonth: string, expectedCount: number): Promise<boolean> {
  try {
    const zip = await JSZip.loadAsync(blob);
    const txFile = zip.file('transactions.json');
    const manifestFile = zip.file('manifest.json');
    if (!txFile || !manifestFile) {
      console.warn('Missing expected files in ZIP for month', expectedMonth);
      return false;
    }
    const transactionsJson = await txFile.async('string');
    const manifestJson = await manifestFile.async('string');
    const manifest: Manifest = JSON.parse(manifestJson);

    // Verify manifest fields.
    if (manifest.month !== expectedMonth) {
      console.warn('Manifest month mismatch', manifest.month, expectedMonth);
      return false;
    }
    if (manifest.transactionCount !== expectedCount) {
      console.warn('Manifest transactionCount mismatch', manifest.transactionCount, expectedCount);
      return false;
    }
    // Compute checksum of the JSON string exactly as stored.
    const computed = await sha256(transactionsJson);
    if (computed !== manifest.checksum) {
      console.warn('Checksum mismatch for month', expectedMonth);
      return false;
    }
    return true;
  } catch (e) {
    console.error('ZIP verification error for month', expectedMonth, e);
    return false;
  }
}

/**
 * Synchronize/Rebuild archive for a specific month.
 * If the month is the current or future month, it is skipped (current months are live).
 * If the month has zero regular transactions, any existing archive or READY flag is cleared.
 * Otherwise, generates a verified ZIP snapshot and updates IndexedDB + READY metadata.
 * Returns true if the archive is successfully verified and persisted, or false on error.
 */
export async function syncMonthArchive(monthKey: string): Promise<boolean> {
  const currentMonthKey = getMonthKey(new Date());
  if (monthKey >= currentMonthKey) {
    // Current and future months are live; never archived
    return true;
  }

  // Load all transactions from central LocalStorage
  // Load all stored transactions safely – ensure we have an array.
  const rawAll = getItem<Transaction[]>(TRANSACTIONS_KEY);
  const allTx: Transaction[] =
    rawAll === null || rawAll === undefined
      ? []
      : Array.isArray(rawAll)
        ? rawAll
        : (console.warn('ArchiveService: transaction ledger malformed or not an array; treating as empty.'), []);

  // Filter all regular transactions for this month (including active and cancelled)
  const monthTransactions = allTx.filter((tx) => {
    if (!tx || tx.scope !== 'REGULAR' || !tx.date) return false;
    try {
      return getMonthKey(tx.date) === monthKey;
    } catch {
      return false;
    }
  });

  if (monthTransactions.length === 0) {
    // No transactions left in this past month: clear READY flag
    const readyMeta = getItem<Record<string, boolean>>(READY_META_KEY) ?? {};
    if (readyMeta[monthKey]) {
      delete readyMeta[monthKey];
      setItem(READY_META_KEY, readyMeta);
    }
    return true;
  }

  // Concurrency guard with Web Locks API if available
  if (typeof navigator !== 'undefined' && 'locks' in navigator) {
    try {
      return await (navigator as any).locks.request(
        `archive-${monthKey}`,
        { ifAvailable: true },
        async (lock: any) => {
          if (!lock) {
            console.warn(`Could not acquire Web Lock for archive sync of ${monthKey}; will retry on next startup`);
            return false;
          }
          const success = await archiveMonth(monthKey, monthTransactions);
          if (success) {
            const meta = getItem<Record<string, boolean>>(READY_META_KEY) ?? {};
            meta[monthKey] = true;
            setItem(READY_META_KEY, meta);
          }
          return success;
        }
      );
    } catch (e) {
      console.warn(`Web Lock error during archive sync for ${monthKey}:`, e);
      return false;
    }
  } else {
    // Fallback without Web Locks (e.g. Node or environments without Web Locks API)
    const success = await archiveMonth(monthKey, monthTransactions);
    if (success) {
      const meta = getItem<Record<string, boolean>>(READY_META_KEY) ?? {};
      meta[monthKey] = true;
      setItem(READY_META_KEY, meta);
    }
    return success;
  }
}

/** Helper to check whether a month has an active, verified archive. */
export function isMonthReady(monthKey: string): boolean {
  const currentMonthKey = getMonthKey(new Date());

  if (monthKey >= currentMonthKey) {
    return false;
  }

  const meta = getItem<Record<string, boolean>>(READY_META_KEY) ?? {};
  return !!meta[monthKey];
}
