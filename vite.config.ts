import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function walkFiles(dir: string, baseDir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      results.push(rel);
    }
  }
  return results;
}

export default defineConfig(() => {
  return {
    // Relative base supports root or subdirectory static hosting
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Ensures local sql-wasm.wasm is always available in public/ without CDNs
      {
        name: 'sync-local-sql-wasm',
        buildStart() {
          const wasmSrc = path.resolve(
            __dirname,
            'node_modules/sql.js/dist/sql-wasm.wasm',
          );
          const wasmDest = path.resolve(__dirname, 'public/sql-wasm.wasm');
          if (fs.existsSync(wasmSrc)) {
            fs.mkdirSync(path.dirname(wasmDest), { recursive: true });
            if (
              !fs.existsSync(wasmDest) ||
              fs.statSync(wasmSrc).size !== fs.statSync(wasmDest).size
            ) {
              fs.copyFileSync(wasmSrc, wasmDest);
            }
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build' as const,
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Emits a versioned service worker precaching ONLY app-owned assets
      // (shell, JS chunks, worker, CSS, local WASM, manifest, and icons).
      // Never caches external origins and never deletes IndexedDB data on update.
      {
        name: 'generate-versioned-sw',
        apply: 'build' as const,
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;

          const allFiles = walkFiles(distDir, distDir).filter((rel) => {
            if (rel === 'sw.js') return false;
            // Exclude any non-app attachments or local research data if present
            if (rel.startsWith('assets/aistudio/')) return false;
            if (rel.endsWith('.sqlite') || rel.endsWith('.zip')) return false;
            return /\.(html|js|css|wasm|webmanifest|svg|png|ico)$/i.test(rel);
          });

          const precacheUrls = Array.from(
            new Set(['./', ...allFiles.map((f) => `./${f}`)]),
          ).sort();

          const hash = crypto
            .createHash('sha256')
            .update(precacheUrls.join('\n'))
            .digest('hex')
            .slice(0, 12);

          const cacheName = `salon-ingredient-guide-v1-${hash}`;

          const swSource = `/* Versioned Service Worker for Salon Ingredient Guide */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const CACHE_PREFIX = 'salon-ingredient-guide-';
const PRECACHE_ASSETS = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const scopedUrls = PRECACHE_ASSETS.map(
        (rel) => new URL(rel, self.registration.scope).href
      );
      return cache.addAll(scopedUrls);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  // Clean up old app-shell caches ONLY. Never clears IndexedDB user datasets.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Only cache same-origin requests within this app's scope
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).catch(() => {
        if (req.mode === 'navigate') {
          return caches.match(new URL('./index.html', self.registration.scope).href);
        }
        return new Response('Offline', { status: 503 });
      });
    })
  );
});
`;

          fs.writeFileSync(path.join(distDir, 'sw.js'), swSource, 'utf-8');
        },
      },
    ],
    worker: {
      format: 'es' as const,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
