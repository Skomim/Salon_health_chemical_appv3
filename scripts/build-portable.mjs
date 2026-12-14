/**
 * Builds dist-portable/index.html — a standalone single-file HTML bundle
 * usable directly via file:// without a local HTTP server or service worker.
 * Embeds Tailwind CSS, sql-wasm-inline.js (no fetch required), fflate, SHA-256,
 * and the full React application in one self-contained HTML file.
 */
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const PORTABLE_DIR = path.join(ROOT, 'dist-portable');

async function buildPortable() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('Run "npm run build" before "npm run build:portable" so CSS is compiled.');
  }

  // Locate compiled Tailwind stylesheet from dist/assets/
  const assetsDir = path.join(DIST_DIR, 'assets');
  const cssFiles = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith('.css'))
    .sort();
  if (cssFiles.length === 0) {
    throw new Error('No compiled CSS file found in dist/assets.');
  }
  const compiledCss = cssFiles
    .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf-8'))
    .join('\n');

  // Read sql.js official inline-WASM build (no external fetch() required on file://)
  const sqlInlinePath = path.join(
    ROOT,
    'node_modules/sql.js/dist/sql-wasm-inline.js',
  );
  if (!fs.existsSync(sqlInlinePath)) {
    throw new Error('Missing node_modules/sql.js/dist/sql-wasm-inline.js');
  }
  const sqlInlineCode = fs.readFileSync(sqlInlinePath, 'utf-8');

  // Bundle the React app as a browser IIFE with no ESM module CORS issues on file://
  const result = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/main.tsx')],
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    write: false,
    loader: {
      '.css': 'empty',
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env.BASE_URL': '"./"',
      'import.meta.env.VITE_PRIVATE_KIT_PATH': '""',
    },
  });

  const appJs = result.outputFiles[0].text;

  // Optionally embed the clean verified kit so portable file:// launches ready to search
  const bundledKitPath = path.join(
    ROOT,
    'public/bundled-kit/salon-verified-kit.zip',
  );
  const embeddedKitScript = fs.existsSync(bundledKitPath)
    ? `<script>window.__SALON_PORTABLE_KIT_B64__ = ${JSON.stringify(
        fs.readFileSync(bundledKitPath).toString('base64'),
      )};</script>`
    : '';

  // Escape any </script sequences inside bundled JS safely
  const safeSqlJs = sqlInlineCode.replace(/<\/script/gi, '<\\/script');
  const safeAppJs = appJs.replace(/<\/script/gi, '<\\/script');
  const safeCss = compiledCss.replace(/<\/style/gi, '<\\/style');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Salon Ingredient Guide (Portable Offline Edition)</title>
    <meta name="description" content="Standalone single-file offline reference guide for cosmetologists." />
    <meta name="theme-color" content="#0F5A5F" />
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    ${embeddedKitScript}
    <script>${safeSqlJs}</script>
    <script>
      window.__SALON_PORTABLE_INIT_SQL__ = function () {
        if (typeof window.initSqlJs !== 'function') {
          return Promise.reject(new Error('Embedded SQLite engine failed to initialize.'));
        }
        return window.initSqlJs();
      };
    </script>
    <script>${safeAppJs}</script>
  </body>
</html>
`;

  fs.mkdirSync(PORTABLE_DIR, { recursive: true });
  const outPath = path.join(PORTABLE_DIR, 'index.html');
  fs.writeFileSync(outPath, html, 'utf-8');

  const sizeKb = (Buffer.byteLength(html, 'utf-8') / 1024).toFixed(1);
  console.log(`Built portable single-file app: dist-portable/index.html (${sizeKb} KB)`);
}

buildPortable().catch((err) => {
  console.error('Portable build failed:', err);
  process.exit(1);
});
