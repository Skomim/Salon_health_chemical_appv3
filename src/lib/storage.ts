/**
 * IndexedDB persistence strictly for approved dataset assets (SQLite bytes + sanitized icons).
 * Never stores search history, clinical notes, or user activity.
 * App updates preserve this IndexedDB store so users do not lose imported data.
 */

const DB_NAME = 'salon-ingredient-guide-dataset';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const RECORD_KEY = 'approved-dataset';

export interface StoredDatasetRecord {
  sha256: string;
  sqliteBytes: Uint8Array;
  icons: Record<string, string>;
  importMode: 'kit' | 'sqlite-only';
  sourceFilename: string;
  importedAt: string;
}

export interface StorageResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser storage (IndexedDB) is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Unable to open local browser storage.'));
    req.onblocked = () =>
      reject(new Error('Local storage is blocked by another open tab or browser setting.'));
  });
}

export async function saveDatasetRecord(
  record: StoredDatasetRecord,
): Promise<StorageResult> {
  try {
    const db = await openStore();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to write dataset to device storage.'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Device storage write was aborted (quota or private mode).'));
    });
    db.close();
    return { ok: true };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Could not save the database on this device.';
    return {
      ok: false,
      error: `${msg} The database is loaded for this session only — you will need to re-open the kit next time.`,
    };
  }
}

export async function loadDatasetRecord(): Promise<
  StorageResult<StoredDatasetRecord | null>
> {
  try {
    const db = await openStore();
    const data = await new Promise<StoredDatasetRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () =>
        resolve((req.result as StoredDatasetRecord | undefined) ?? null);
      req.onerror = () =>
        reject(req.error ?? new Error('Failed to read saved dataset.'));
    });
    db.close();
    return { ok: true, data };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Local browser storage is blocked.';
    return {
      ok: false,
      data: null,
      error: `${msg} You can still import the database for session-only use.`,
    };
  }
}

export async function clearDatasetRecord(): Promise<StorageResult> {
  try {
    const db = await openStore();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to remove local dataset.'));
    });
    db.close();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not clear browser storage.',
    };
  }
}
