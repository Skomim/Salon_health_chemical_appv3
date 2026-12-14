import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
}

function renderBrandIconPng(size, maskable) {
  const raw = Buffer.alloc(size * (size * 4 + 1));

  // Brand palette: deep teal (#0F5A5F), warm white (#FAF8F4), amber dot (#9A5B13)
  const teal = [15, 90, 95, 255];
  const warmWhite = [250, 248, 244, 255];
  const amber = [154, 91, 19, 255];

  // For maskable icons, place inner card comfortably inside the central 70% safe zone
  const margin = maskable ? 0.18 : 0.12;
  const innerMin = size * margin;
  const innerMax = size * (1 - margin);
  const innerSize = innerMax - innerMin;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0

    for (let x = 0; x < size; x++) {
      let color = teal;

      // Inner warm-white square card
      if (x >= innerMin && x <= innerMax && y >= innerMin && y <= innerMax) {
        color = warmWhite;

        // Normalized coordinates inside inner card [0..1]
        const nx = (x - innerMin) / innerSize;
        const ny = (y - innerMin) / innerSize;

        // Clean geometric "S" / monograph mark (vertical spine + two horizontal bars + amber seal)
        const inSpine = nx >= 0.24 && nx <= 0.36 && ny >= 0.2 && ny <= 0.8;
        const inTopBar = nx >= 0.24 && nx <= 0.74 && ny >= 0.2 && ny <= 0.31;
        const inMidBar = nx >= 0.24 && nx <= 0.62 && ny >= 0.44 && ny <= 0.55;

        if (inSpine || inTopBar || inMidBar) {
          color = teal;
        }

        // Amber circular accent dot bottom-right
        const dx = nx - 0.7;
        const dy = ny - 0.72;
        if (dx * dx + dy * dy <= 0.095 * 0.095) {
          color = amber;
        }
      }

      const px = rowStart + 1 + x * 4;
      raw[px] = color[0];
      raw[px + 1] = color[1];
      raw[px + 2] = color[2];
      raw[px + 3] = color[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });

// 1. Generate local PNG icons for PWA & iOS Safari
fs.writeFileSync(
  path.join(PUBLIC_DIR, 'pwa-192x192.png'),
  renderBrandIconPng(192, false),
);
fs.writeFileSync(
  path.join(PUBLIC_DIR, 'pwa-512x512.png'),
  renderBrandIconPng(512, false),
);
fs.writeFileSync(
  path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'),
  renderBrandIconPng(512, true),
);
fs.writeFileSync(
  path.join(PUBLIC_DIR, 'apple-touch-icon.png'),
  renderBrandIconPng(180, false),
);

// 2. Copy local sql-wasm.wasm from node_modules into public/
const wasmSrc = path.join(ROOT, 'node_modules/sql.js/dist/sql-wasm.wasm');
const wasmDest = path.join(PUBLIC_DIR, 'sql-wasm.wasm');
if (fs.existsSync(wasmSrc)) {
  fs.copyFileSync(wasmSrc, wasmDest);
  console.log('Synced public/sql-wasm.wasm and PWA PNG icons.');
} else {
  console.warn('Warning: sql-wasm.wasm not found in node_modules/sql.js/dist.');
}
