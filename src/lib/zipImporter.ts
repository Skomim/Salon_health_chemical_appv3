import { unzipSync } from 'fflate';
import { APPROVED_DATASET } from '../config/datasetConfig';
import { sha256Hex } from './sha256';
import { sanitizeSvgMarkup } from './svgSanitizer';

export class DatasetImportError extends Error {
  readonly code:
    | 'INVALID_FILE'
    | 'ZIP_TOO_LARGE'
    | 'ZIP_ENCRYPTED'
    | 'ZIP_TRAVERSAL'
    | 'ZIP_TOO_MANY_ENTRIES'
    | 'ZIP_DUPLICATE_ASSET'
    | 'ZIP_MISSING_SQLITE'
    | 'ZIP_DECOMPRESSED_TOO_LARGE'
    | 'INVALID_SQLITE_HEADER'
    | 'HASH_MISMATCH'
    | 'INVALID_SVG';
  readonly recoveryHint: string;

  constructor(
    code: DatasetImportError['code'],
    message: string,
    recoveryHint: string,
  ) {
    super(message);
    this.name = 'DatasetImportError';
    this.code = code;
    this.recoveryHint = recoveryHint;
  }
}

export interface ImportedKitPayload {
  sqliteBytes: Uint8Array;
  sha256: string;
  icons: Record<string, string>; // e.g. { 'GHS01.svg': '<svg...>' }
  importMode: 'kit' | 'sqlite-only';
  sourceFilename: string;
}

export type ImportProgressCallback = (stage: string, percent: number) => void;

interface CentralDirectoryEntry {
  filename: string;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CD_HEADER_SIGNATURE = 0x02014b50;
const SQLITE_HEADER_BYTES = new TextEncoder().encode(
  APPROVED_DATASET.sqliteHeaderText,
);
const EXPECTED_ICON_SET = new Set(APPROVED_DATASET.expectedIcons);

/**
 * Reads ZIP Central Directory headers before decompression to enforce entry count,
 * encryption rejection, path traversal checks, and declared size caps.
 */
function inspectZipCentralDirectory(bytes: Uint8Array): CentralDirectoryEntry[] {
  if (bytes.length < 22) {
    throw new DatasetImportError(
      'INVALID_FILE',
      'This file is too small to be a valid ZIP archive.',
      'Select the unmodified Salon-Database-Kit.zip file or salon.sqlite.',
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const maxCommentScan = Math.min(bytes.length, 65557);
  let eocdOffset = -1;

  for (let i = bytes.length - 22; i >= bytes.length - maxCommentScan; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new DatasetImportError(
      'INVALID_FILE',
      'Could not read the ZIP directory in this file.',
      'Make sure you selected the complete Salon-Database-Kit.zip file (not a renamed or partial download).',
    );
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries > APPROVED_DATASET.zipLimits.maxEntries) {
    throw new DatasetImportError(
      'ZIP_TOO_MANY_ENTRIES',
      `This archive contains ${totalEntries} entries, exceeding the safety limit of ${APPROVED_DATASET.zipLimits.maxEntries}.`,
      'Select the official Salon-Database-Kit.zip archive rather than a general folder archive.',
    );
  }

  if (cdOffset + cdSize > bytes.length) {
    throw new DatasetImportError(
      'INVALID_FILE',
      'The ZIP archive directory appears corrupted or truncated.',
      'Re-download or re-copy Salon-Database-Kit.zip and try again.',
    );
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: CentralDirectoryEntry[] = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== CD_HEADER_SIGNATURE) {
      throw new DatasetImportError(
        'INVALID_FILE',
        'Unexpected ZIP header structure encountered.',
        'Select an unmodified Salon-Database-Kit.zip archive.',
      );
    }

    const flags = view.getUint16(ptr + 8, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);

    if (ptr + 46 + nameLen > bytes.length) {
      throw new DatasetImportError(
        'INVALID_FILE',
        'A ZIP entry name extends past the end of the file.',
        'Re-copy Salon-Database-Kit.zip and try again.',
      );
    }

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
    const filename = decoder.decode(nameBytes);

    entries.push({ filename, flags, compressedSize, uncompressedSize });
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function validateEntryPath(rawPath: string): void {
  if (
    !rawPath ||
    rawPath.includes('\0') ||
    rawPath.includes('\\') ||
    rawPath.startsWith('/') ||
    /^[a-zA-Z]:/.test(rawPath)
  ) {
    throw new DatasetImportError(
      'ZIP_TRAVERSAL',
      `Blocked unsafe archive path "${rawPath}".`,
      'Only standard archives with relative paths from Salon-Database-Kit.zip are accepted.',
    );
  }

  const segments = rawPath.split('/');
  for (const seg of segments) {
    if (seg === '..' || seg === '.') {
      throw new DatasetImportError(
        'ZIP_TRAVERSAL',
        `Blocked path traversal sequence in archive entry "${rawPath}".`,
        'Select an unmodified Salon-Database-Kit.zip archive.',
      );
    }
  }
}

export function hasSqliteHeader(bytes: Uint8Array): boolean {
  if (bytes.length < SQLITE_HEADER_BYTES.length) return false;
  for (let i = 0; i < SQLITE_HEADER_BYTES.length; i++) {
    if (bytes[i] !== SQLITE_HEADER_BYTES[i]) return false;
  }
  return true;
}

/**
 * Classifies an archive path as either 'salon.sqlite', an expected 'icons/GHS0X.svg',
 * or null (ignored). Supports either root-level layout or a single optional parent folder.
 */
function classifyKitAssetPath(
  path: string,
  parentPrefix: string | null,
): { kind: 'sqlite' } | { kind: 'icon'; iconName: string } | null {
  if (path.endsWith('/')) return null;

  let rel = path;
  if (parentPrefix !== null) {
    if (!path.startsWith(parentPrefix)) return null;
    rel = path.slice(parentPrefix.length);
  }

  if (rel === APPROVED_DATASET.sqliteFilename) {
    return { kind: 'sqlite' };
  }

  if (rel.startsWith('icons/')) {
    const iconName = rel.slice('icons/'.length);
    if (!iconName.includes('/') && EXPECTED_ICON_SET.has(iconName)) {
      return { kind: 'icon', iconName };
    }
  }

  return null;
}

/**
 * Determines whether all non-__MACOSX entries share a single parent folder
 * (e.g. "Salon-Database-Kit/salon.sqlite") or live at the archive root.
 */
function detectSingleParentPrefix(entries: CentralDirectoryEntry[]): string | null {
  const meaningful = entries.filter(
    (e) => !e.filename.startsWith('__MACOSX/') && !e.filename.endsWith('/'),
  );
  if (meaningful.length === 0) return null;

  const hasRootSqlite = meaningful.some(
    (e) => e.filename === APPROVED_DATASET.sqliteFilename,
  );
  if (hasRootSqlite) return null;

  const firstSlash = meaningful[0].filename.indexOf('/');
  if (firstSlash <= 0) return null;

  const candidatePrefix = meaningful[0].filename.slice(0, firstSlash + 1);
  const allUnderPrefix = meaningful.every((e) =>
    e.filename.startsWith(candidatePrefix),
  );
  return allUnderPrefix ? candidatePrefix : null;
}

export async function parseAndVerifyDatasetBytes(
  rawBytes: Uint8Array,
  filename: string,
  onProgress?: ImportProgressCallback,
): Promise<ImportedKitPayload> {
  onProgress?.('Checking file type and safety limits…', 10);

  if (rawBytes.byteLength === 0) {
    throw new DatasetImportError(
      'INVALID_FILE',
      'The selected file is empty.',
      'Select Salon-Database-Kit.zip or salon.sqlite from your device.',
    );
  }

  // Case 1: Standalone salon.sqlite fallback
  if (hasSqliteHeader(rawBytes)) {
    if (rawBytes.byteLength > APPROVED_DATASET.zipLimits.maxSqliteBytes) {
      throw new DatasetImportError(
        'ZIP_DECOMPRESSED_TOO_LARGE',
        'The selected SQLite file exceeds the maximum allowed size.',
        'Verify you selected the approved salon.sqlite file.',
      );
    }

    onProgress?.('Verifying SQLite SHA-256 fingerprint…', 55);
    const sha256 = await sha256Hex(rawBytes);
    if (sha256 !== APPROVED_DATASET.sqliteSha256) {
      throw new DatasetImportError(
        'HASH_MISMATCH',
        'This database file does not match the verified snapshot fingerprint for this version.',
        'Select the verified Salon-Database-Kit.zip or salon.sqlite for this release. Any previously loaded dataset has been kept.',
      );
    }

    onProgress?.('Verified standalone SQLite file…', 85);
    return {
      sqliteBytes: rawBytes,
      sha256,
      icons: {},
      importMode: 'sqlite-only',
      sourceFilename: filename,
    };
  }

  // Case 2: ZIP archive (PK\x03\x04 or PK\x05\x06)
  const isZipMagic =
    rawBytes.length >= 4 &&
    rawBytes[0] === 0x50 &&
    rawBytes[1] === 0x4b &&
    (rawBytes[2] === 0x03 || rawBytes[2] === 0x05);

  if (!isZipMagic) {
    throw new DatasetImportError(
      'INVALID_FILE',
      `"${filename}" is neither a ZIP archive nor a valid SQLite database.`,
      'Select Salon-Database-Kit.zip (recommended) or the extracted salon.sqlite file.',
    );
  }

  if (rawBytes.byteLength > APPROVED_DATASET.zipLimits.maxZipBytes) {
    throw new DatasetImportError(
      'ZIP_TOO_LARGE',
      'This ZIP archive exceeds the maximum supported size limit.',
      'Select the official Salon-Database-Kit.zip file.',
    );
  }

  const entries = inspectZipCentralDirectory(rawBytes);

  // Validate every entry path and reject encrypted files
  for (const entry of entries) {
    if ((entry.flags & 0x0001) !== 0) {
      throw new DatasetImportError(
        'ZIP_ENCRYPTED',
        `Encrypted archive entry "${entry.filename}" cannot be imported.`,
        'Provide an unencrypted Salon-Database-Kit.zip archive.',
      );
    }
    validateEntryPath(entry.filename);
  }

  const parentPrefix = detectSingleParentPrefix(entries);
  const allowedZipPaths = new Set<string>();
  let sqliteEntryPath: string | null = null;
  const iconEntryPaths = new Map<string, string>(); // iconName -> archive path
  let declaredTotal = 0;

  for (const entry of entries) {
    if (entry.filename.startsWith('__MACOSX/')) continue;
    const classified = classifyKitAssetPath(entry.filename, parentPrefix);
    if (!classified) continue;

    if (classified.kind === 'sqlite') {
      if (sqliteEntryPath !== null) {
        throw new DatasetImportError(
          'ZIP_DUPLICATE_ASSET',
          'This archive contains duplicate salon.sqlite files.',
          'Select a clean, unmodified Salon-Database-Kit.zip archive.',
        );
      }
      if (entry.uncompressedSize > APPROVED_DATASET.zipLimits.maxSqliteBytes) {
        throw new DatasetImportError(
          'ZIP_DECOMPRESSED_TOO_LARGE',
          'The salon.sqlite entry exceeds the maximum decompressed size limit.',
          'Select the official Salon-Database-Kit.zip archive.',
        );
      }
      sqliteEntryPath = entry.filename;
      allowedZipPaths.add(entry.filename);
      declaredTotal += entry.uncompressedSize;
    } else {
      if (iconEntryPaths.has(classified.iconName)) {
        throw new DatasetImportError(
          'ZIP_DUPLICATE_ASSET',
          `This archive contains duplicate entries for icons/${classified.iconName}.`,
          'Select a clean, unmodified Salon-Database-Kit.zip archive.',
        );
      }
      if (entry.uncompressedSize > APPROVED_DATASET.zipLimits.maxIconBytes) {
        throw new DatasetImportError(
          'ZIP_DECOMPRESSED_TOO_LARGE',
          `Icon icons/${classified.iconName} exceeds the maximum allowed file size.`,
          'Select the official Salon-Database-Kit.zip archive.',
        );
      }
      iconEntryPaths.set(classified.iconName, entry.filename);
      allowedZipPaths.add(entry.filename);
      declaredTotal += entry.uncompressedSize;
    }
  }

  if (!sqliteEntryPath) {
    throw new DatasetImportError(
      'ZIP_MISSING_SQLITE',
      'No salon.sqlite database was found in this ZIP archive.',
      'Select Salon-Database-Kit.zip containing salon.sqlite at its root (or inside a single parent folder).',
    );
  }

  if (declaredTotal > APPROVED_DATASET.zipLimits.maxTotalExtractedBytes) {
    throw new DatasetImportError(
      'ZIP_DECOMPRESSED_TOO_LARGE',
      'Total extracted asset size exceeds safety limits.',
      'Select the official Salon-Database-Kit.zip archive.',
    );
  }

  onProgress?.('Extracting database and pictograms locally…', 30);

  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(rawBytes, {
      filter: (file) => allowedZipPaths.has(file.name),
    });
  } catch {
    throw new DatasetImportError(
      'INVALID_FILE',
      'Unable to decompress the selected ZIP archive.',
      'Verify Salon-Database-Kit.zip is complete and not password-protected.',
    );
  }

  const sqliteBytes = unzipped[sqliteEntryPath];
  if (!sqliteBytes || sqliteBytes.byteLength === 0) {
    throw new DatasetImportError(
      'ZIP_MISSING_SQLITE',
      'Failed to extract salon.sqlite from the archive.',
      'Re-download Salon-Database-Kit.zip and try again.',
    );
  }

  if (sqliteBytes.byteLength > APPROVED_DATASET.zipLimits.maxSqliteBytes) {
    throw new DatasetImportError(
      'ZIP_DECOMPRESSED_TOO_LARGE',
      'Extracted salon.sqlite exceeds the maximum permitted size.',
      'Select the official Salon-Database-Kit.zip archive.',
    );
  }

  if (!hasSqliteHeader(sqliteBytes)) {
    throw new DatasetImportError(
      'INVALID_SQLITE_HEADER',
      'The extracted salon.sqlite file does not have a valid SQLite 3 header.',
      'Make sure Salon-Database-Kit.zip was not corrupted during download.',
    );
  }

  onProgress?.('Verifying database SHA-256 fingerprint…', 60);
  const sha256 = await sha256Hex(sqliteBytes);
  if (sha256 !== APPROVED_DATASET.sqliteSha256) {
    throw new DatasetImportError(
      'HASH_MISMATCH',
      'The database inside this ZIP does not match the verified SHA-256 hash for this release.',
      'Select the verified Salon-Database-Kit.zip for this version. Any prior working dataset remains active.',
    );
  }

  onProgress?.('Sanitizing GHS pictogram icons…', 80);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const icons: Record<string, string> = {};

  for (const [iconName, archivePath] of iconEntryPaths.entries()) {
    const iconBytes = unzipped[archivePath];
    if (!iconBytes) continue;
    if (iconBytes.byteLength > APPROVED_DATASET.zipLimits.maxIconBytes) {
      throw new DatasetImportError(
        'ZIP_DECOMPRESSED_TOO_LARGE',
        `Extracted icon ${iconName} exceeds size limit.`,
        'Select an unmodified Salon-Database-Kit.zip archive.',
      );
    }
    try {
      const rawSvg = decoder.decode(iconBytes);
      icons[iconName] = sanitizeSvgMarkup(rawSvg, iconName);
    } catch (err) {
      throw new DatasetImportError(
        'INVALID_SVG',
        err instanceof Error ? err.message : `Icon ${iconName} failed safety validation.`,
        'Select an unmodified Salon-Database-Kit.zip archive with standard GHS SVG icons.',
      );
    }
  }

  return {
    sqliteBytes,
    sha256,
    icons,
    importMode: Object.keys(icons).length > 0 ? 'kit' : 'sqlite-only',
    sourceFilename: filename,
  };
}

export async function importDatasetFile(
  file: File,
  onProgress?: ImportProgressCallback,
): Promise<ImportedKitPayload> {
  if (file.size > APPROVED_DATASET.zipLimits.maxZipBytes) {
    throw new DatasetImportError(
      'ZIP_TOO_LARGE',
      `File "${file.name}" exceeds the ${Math.round(APPROVED_DATASET.zipLimits.maxZipBytes / (1024 * 1024))} MB limit.`,
      'Select the official Salon-Database-Kit.zip or salon.sqlite file.',
    );
  }
  onProgress?.(`Reading ${file.name}…`, 5);
  const buffer = await file.arrayBuffer();
  return parseAndVerifyDatasetBytes(new Uint8Array(buffer), file.name, onProgress);
}
