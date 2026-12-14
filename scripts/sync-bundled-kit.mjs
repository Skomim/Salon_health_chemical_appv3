/**
 * Extracts ONLY the SHA-256-verified salon.sqlite and sanitized icons/GHS01.svg..GHS09.svg
 * from local-data/Salon-Database-Kit.zip (if present in the workspace) and writes a clean,
 * script-free archive to public/bundled-kit/salon-verified-kit.zip so the app runs
 * standalone out of the box without requiring manual user upload.
 */
import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
import { APPROVED_DATASET } from '../src/config/datasetConfig';
import { parseAndVerifyDatasetBytes } from '../src/lib/zipImporter';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'public/bundled-kit');
const OUT_ZIP = path.join(OUT_DIR, 'salon-verified-kit.zip');

function findSourceKit() {
  const candidates = [
    process.env.SALON_KIT_PATH,
    'local-data/Salon-Database-Kit.zip',
    'local-data/salon.sqlite',
    'Salon-Database-Kit.zip',
    'salon.sqlite',
  ].filter(Boolean);

  for (const rel of candidates) {
    const full = path.resolve(ROOT, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full;
    }
  }
  return null;
}

async function main() {
  const sourcePath = findSourceKit();
  if (!sourcePath) {
    if (fs.existsSync(OUT_ZIP)) {
      console.log('Keeping existing public/bundled-kit/salon-verified-kit.zip.');
    } else {
      console.log('No local database kit found; skipping bundled-kit sync.');
    }
    return;
  }

  const rawBytes = new Uint8Array(fs.readFileSync(sourcePath));
  const verified = await parseAndVerifyDatasetBytes(
    rawBytes,
    path.basename(sourcePath),
  );

  if (verified.sha256 !== APPROVED_DATASET.sqliteSha256) {
    throw new Error('Verified SHA-256 mismatch while bundling kit.');
  }

  // Pack ONLY salon.sqlite and the sanitized GHS01-GHS09 SVG icons (no scripts/HTML/other files)
  const cleanEntries = {
    'salon.sqlite': verified.sqliteBytes,
  };
  const encoder = new TextEncoder();
  for (const [iconName, sanitizedSvg] of Object.entries(verified.icons)) {
    cleanEntries[`icons/${iconName}`] = encoder.encode(sanitizedSvg);
  }

  const cleanZip = zipSync(cleanEntries, { level: 6 });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_ZIP, cleanZip);

  const mb = (cleanZip.byteLength / (1024 * 1024)).toFixed(2);
  console.log(
    `Bundled verified standalone kit: public/bundled-kit/salon-verified-kit.zip (${mb} MB, ${Object.keys(verified.icons).length} icons)`,
  );
}

main().catch((err) => {
  console.error('Failed to sync bundled kit:', err);
  process.exit(1);
});
