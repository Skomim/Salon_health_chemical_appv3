# Salon Ingredient Guide

A standalone, mobile-first, offline-capable web app for cosmetologists to look up tracked product chemicals, reported health and GHS hazard statements, pictograms, source-specific prevention references, and products sharing the same tracked ingredients.

All queries run locally in the browser via `sql.js` (SQLite compiled to WebAssembly) with zero external API calls, zero CDNs, zero analytics, and zero login.

---

## Standalone Built-In Database

The verified research database (`salon.sqlite` + the nine sanitized official GHS icons) is bundled directly into the app (`public/bundled-kit/salon-verified-kit.zip`) and pre-cached by the service worker for offline use.

1. Open the app in your browser (or AI Studio preview) — it launches directly into the **Search** screen with no manual upload required.
2. On first load, the app verifies the SQLite SHA-256 fingerprint (`b784a70f69c89a6880dadcb822a53207e259dd107966b39e71fc35980ff03fba`), verifies the schema, runs `PRAGMA quick_check`, locks SQLite to `PRAGMA query_only = ON`, checks expected snapshot counts, and saves the verified dataset in IndexedDB for instant offline startup (no search history is stored).
3. You can click **Data · 2026-12-13** in the top bar at any time to view snapshot verification details, load an alternative local `Salon-Database-Kit.zip` / `salon.sqlite` (ignoring any archive scripts or HTML), or wipe local storage via **Remove local data**.

---

## Running Real-Database Acceptance Tests (GitHub / Local Workspace)

To run the full Section 7 snapshot acceptance test suite against the real database:

1. Place `Salon-Database-Kit.zip` (or `salon.sqlite`) into `local-data/Salon-Database-Kit.zip` (this directory is gitignored by default so the research database is not accidentally published to a public repo) — or pass `SALON_KIT_PATH=/path/to/Salon-Database-Kit.zip`.
2. Run:
   ```bash
   npm test
   ```
   Without the kit file, unit tests run and pass while real-snapshot checks are explicitly marked pending/skipped.

---

## Scripts & Builds

- `npm run dev` — Start local Vite dev server on port 3000.
- `npm run build` — Generate local PWA PNG icons, sync local `sql-wasm.wasm`, compile the static/PWA bundle into `dist/`, and emit the versioned `dist/sw.js` service worker.
- `npm run preview` — Serve the production `dist/` build locally (`http://localhost:4173`).
- `npm run build:portable` — Build the standalone single-file `dist-portable/index.html` (embeds compiled CSS, `sql-wasm-inline.js`, `fflate`, pure-JS SHA-256, and the React app for direct `file://` use without a server or service worker).
- `npm test` — Run unit tests and (when `Salon-Database-Kit.zip` is present) real-snapshot acceptance tests.
- `npm run lint` — TypeScript strict type-check (`tsc --noEmit`).

### One-Command Local Launch (Static/PWA)
```bash
npm run build && npm run preview
```

---

## Installing as a PWA & Operating Offline

1. Serve `dist/` over HTTPS or `http://localhost` (root or any subdirectory path is supported via relative `./` paths).
2. On Chromium/Android/Edge, click **Install app** in the top bar (or use the browser install icon). On iPhone/iPad Safari, tap **Add to Home** for step-by-step Share → Add to Home Screen instructions.
3. Open `Salon-Database-Kit.zip` once with **Remember this database on this device** enabled.
4. After installation and import, the app shell, JS chunks, Web Worker, local `sql-wasm.wasm`, and saved dataset work completely offline. App updates clear only old app-shell caches and never delete IndexedDB dataset records.

---

## Build & Export Checklist (Before Any Public Release)

- [ ] Verify `npm run lint`, `npm test` (with the real `Salon-Database-Kit.zip`), `npm run build`, and `npm run build:portable`.
- [ ] Confirm `local-data/` and `Salon-Database-Kit.zip` are excluded from any public deployment unless explicitly licensed for redistribution.
- [ ] Review third-party database licensing and attribution terms for PubChem, CPDat/product sources, and PubMed metadata.
- [ ] Complete clinical and occupational-health content review of Stage 1 review notes and prevention/PPE notices.
- [ ] Confirm current-formulation disclaimers remain visible across search, detail, and print views.

---

## Limitations & Important Notices

- **Tracked scope only:** Covers the 50 Stage 1 tracked chemicals and retained Stage 2 product records in the verified snapshot. It is not a complete product ingredient scanner.
- **Formulations change:** Product records reflect source snapshots only. Always check the current physical product label and Safety Data Sheet (Sections 2 and 8).
- **No safety scores or medical advice:** Absence of a chemical, pictogram, or health statement cannot establish personal safety. Evidence letters (A–F) are source categories, not a severity scale.
- **Portable `file://` notes:** In `dist-portable/index.html`, some browsers disable `IndexedDB` or `crypto.subtle` under `file://`; the app automatically falls back to its pure-JS SHA-256 verifier and session-only mode when storage is unavailable.
