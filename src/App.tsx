import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Database, Search, X } from 'lucide-react';
import { AboutAndGuideView } from './components/AboutAndGuideView';
import { ChemicalDetailView } from './components/ChemicalDetailView';
import { DataKitPanel } from './components/DataKitPanel';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { ProductDetailView } from './components/ProductDetailView';
import {
  SearchResultsList,
  type SearchResultsPayload,
} from './components/SearchResultsList';
import {
  APP_CONFIG,
  APPROVED_DATASET,
  REQUIRED_NOTICES,
} from './config/datasetConfig';
import { dbClient } from './lib/dbClient';
import { sha256Hex } from './lib/sha256';
import {
  clearDatasetRecord,
  loadDatasetRecord,
  saveDatasetRecord,
} from './lib/storage';
import { svgToImageDataUrl } from './lib/svgSanitizer';
import {
  DatasetImportError,
  importDatasetFile,
  parseAndVerifyDatasetBytes,
} from './lib/zipImporter';
import type {
  ChemicalDetail,
  DatasetInfo,
  ProductDetail,
  SearchMode,
} from './types/salon';

type RouteFrame =
  | { view: 'search'; scrollY: number }
  | { view: 'product'; productId: number; relatedPage: number; scrollY: number }
  | {
      view: 'chemical';
      cas: string;
      productsPage: number;
      personalCareOnly: boolean;
      scrollY: number;
    }
  | { view: 'guide'; scrollY: number }
  | { view: 'about'; scrollY: number };

const SEARCH_MODES: Array<{
  id: SearchMode;
  label: string;
  inputLabel: string;
  placeholder: string;
}> = [
  {
    id: 'product',
    label: 'Product',
    inputLabel: 'Search by brand or product name',
    placeholder: 'e.g. Wella Blondor Freelights',
  },
  {
    id: 'ingredient',
    label: 'Ingredient',
    inputLabel: 'Search by ingredient name, synonym, or CAS number',
    placeholder: 'e.g. Diammonium peroxydisulfate or 7727-54-0',
  },
  {
    id: 'use',
    label: 'Product use',
    inputLabel: 'Search by product use or category',
    placeholder: 'e.g. hair bleach',
  },
  {
    id: 'function',
    label: 'Chemical function',
    inputLabel: 'Search by reported chemical function',
    placeholder: 'e.g. preservative',
  },
  {
    id: 'effect',
    label: 'Health effect',
    inputLabel: 'Search by health effect phrase or GHS code',
    placeholder: 'e.g. skin or H319',
  },
];

declare global {
  interface Window {
    __SALON_PORTABLE_KIT_B64__?: string;
  }
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export default function App() {
  // Dataset state
  const [datasetInfo, setDatasetInfo] = useState<DatasetInfo | null>(null);
  const [iconSvgs, setIconSvgs] = useState<Record<string, string>>({});
  const [bootstrapping, setBootstrapping] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [rememberOnDevice, setRememberOnDevice] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    stage: string;
    percent: number;
  } | null>(null);
  const [importError, setImportError] = useState<{
    message: string;
    recoveryHint?: string;
  } | null>(null);
  const [showDataModal, setShowDataModal] = useState(false);

  // Search state (preserved when navigating to details and back)
  const [mode, setMode] = useState<SearchMode>('product');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [personalCareOnly, setPersonalCareOnly] = useState(false);
  const [results, setResults] = useState<SearchResultsPayload | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [emptySubmitHint, setEmptySubmitHint] = useState(false);

  // Navigation stack for preserving filters & scroll positions
  const [stack, setStack] = useState<RouteFrame[]>([
    { view: 'search', scrollY: 0 },
  ]);
  const [productDetail, setProductDetail] = useState<ProductDetail | null>(
    null,
  );
  const [chemicalDetail, setChemicalDetail] = useState<ChemicalDetail | null>(
    null,
  );
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const searchReqIdRef = useRef(0);
  const detailReqIdRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const currentFrame = stack[stack.length - 1];

  // Convert sanitized SVG strings to safe data URLs for <img> rendering
  const iconDataUrls = useMemo(() => {
    const urls: Record<string, string> = {};
    for (const [name, svg] of Object.entries(iconSvgs)) {
      urls[name] = svgToImageDataUrl(svg);
    }
    return urls;
  }, [iconSvgs]);

  // Helper to activate a verified dataset payload in the SQL worker
  const activateDataset = useCallback(
    async (params: {
      sqliteBytes: Uint8Array;
      sha256: string;
      icons: Record<string, string>;
      importMode: 'kit' | 'sqlite-only';
      sourceFilename: string;
      importedAt: string;
      persist: boolean;
      alreadyPersisted?: boolean;
    }) => {
      setImportProgress({
        stage: 'Opening SQLite database and verifying schema…',
        percent: 90,
      });

      const validation = await dbClient.openDatabase(params.sqliteBytes);

      let persisted = Boolean(params.alreadyPersisted);
      let storageMessage: string | null = null;

      if (params.persist && !params.alreadyPersisted) {
        const saveRes = await saveDatasetRecord({
          sha256: params.sha256,
          sqliteBytes: params.sqliteBytes,
          icons: params.icons,
          importMode: params.importMode,
          sourceFilename: params.sourceFilename,
          importedAt: params.importedAt,
        });
        persisted = saveRes.ok;
        if (!saveRes.ok) {
          storageMessage = saveRes.error ?? null;
        }
      } else if (!params.persist && !params.alreadyPersisted) {
        storageMessage = null;
      }

      setIconSvgs(params.icons);
      setDatasetInfo({
        sha256: params.sha256,
        sourceFilename: params.sourceFilename,
        importMode: params.importMode,
        importedAt: params.importedAt,
        snapshotDate: validation.snapshotDate,
        metadata: validation.metadata,
        counts: validation.counts,
        iconCount: Object.keys(params.icons).length,
        persisted,
        storageMessage,
      });
      setBootstrapError(null);
      setImportProgress({ stage: 'Database ready', percent: 100 });
    },
    [],
  );

  // Load the bundled verified database kit shipped with the app (no user upload needed)
  const loadBundledDataset = useCallback(async (): Promise<boolean> => {
    // 1. Portable single-file embedded kit
    if (
      typeof window !== 'undefined' &&
      typeof window.__SALON_PORTABLE_KIT_B64__ === 'string' &&
      window.__SALON_PORTABLE_KIT_B64__.length > 0
    ) {
      const bytes = base64ToUint8Array(window.__SALON_PORTABLE_KIT_B64__);
      const parsed = await parseAndVerifyDatasetBytes(
        bytes,
        'Bundled Salon Database Kit',
      );
      await activateDataset({
        ...parsed,
        importedAt: new Date().toISOString(),
        persist: false,
      });
      return true;
    }

    // 2. App-bundled verified kit in public/bundled-kit/salon-verified-kit.zip
    const base = import.meta.env.BASE_URL || './';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const candidatePath =
      import.meta.env.VITE_PRIVATE_KIT_PATH ||
      `${normalizedBase}bundled-kit/salon-verified-kit.zip`;
    const kitUrl = new URL(candidatePath, window.location.href).href;

    const res = await fetch(kitUrl);
    if (!res.ok) return false;

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) return false;

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < 64) return false;

    const parsed = await parseAndVerifyDatasetBytes(
      buf,
      'Bundled Salon Database Kit',
    );
    await activateDataset({
      ...parsed,
      importedAt: new Date().toISOString(),
      persist: true,
    });
    return true;
  }, [activateDataset]);

  // Auto-load saved IndexedDB dataset or bundled app kit immediately on startup
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const stored = await loadDatasetRecord();
        if (cancelled) return;

        if (stored.ok && stored.data) {
          const rec = stored.data;
          const actualHash = await sha256Hex(rec.sqliteBytes);
          if (actualHash === APPROVED_DATASET.sqliteSha256) {
            await activateDataset({
              sqliteBytes: rec.sqliteBytes,
              sha256: actualHash,
              icons: rec.icons,
              importMode: rec.importMode,
              sourceFilename: rec.sourceFilename,
              importedAt: rec.importedAt,
              persist: true,
              alreadyPersisted: true,
            });
            return;
          }
          await clearDatasetRecord();
        } else if (!stored.ok && stored.error) {
          setRememberOnDevice(false);
        }

        const loadedBundled = await loadBundledDataset();
        if (!loadedBundled && !cancelled) {
          setBootstrapError(
            'Bundled database kit was not found. Open Salon-Database-Kit.zip via the Data button to load locally.',
          );
        }
      } catch (err) {
        if (!cancelled) {
          setBootstrapError(
            err instanceof Error
              ? err.message
              : 'Unable to initialize the bundled database.',
          );
        }
      } finally {
        if (!cancelled) {
          setBootstrapping(false);
          setImportProgress(null);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [activateDataset, loadBundledDataset]);

  // Handle selecting or dropping Salon-Database-Kit.zip / salon.sqlite
  const handleSelectKitFile = useCallback(
    async (file: File) => {
      setImporting(true);
      setImportError(null);
      setImportProgress({ stage: 'Starting local import…', percent: 5 });

      try {
        const payload = await importDatasetFile(file, (stage, percent) => {
          setImportProgress({ stage, percent });
        });
        await activateDataset({
          ...payload,
          importedAt: new Date().toISOString(),
          persist: rememberOnDevice,
        });
        setShowDataModal(false);
      } catch (err) {
        if (err instanceof DatasetImportError) {
          setImportError({
            message: err.message,
            recoveryHint: err.recoveryHint,
          });
        } else {
          setImportError({
            message:
              err instanceof Error
                ? err.message
                : 'Unable to open this database file.',
            recoveryHint:
              'Select the verified Salon-Database-Kit.zip for this version. Any previously loaded database remains active.',
          });
        }
      } finally {
        setImporting(false);
        setImportProgress(null);
      }
    },
    [activateDataset, rememberOnDevice],
  );

  // Handle "Remove local data"
  const handleRemoveLocalData = useCallback(async () => {
    await clearDatasetRecord();
    await dbClient.closeDatabase();
    setDatasetInfo(null);
    setIconSvgs({});
    setResults(null);
    setQuery('');
    setSubmittedQuery('');
    setPage(1);
    setProductDetail(null);
    setChemicalDetail(null);
    setStack([{ view: 'search', scrollY: 0 }]);
    setShowDataModal(false);
  }, []);

  // Execute search query with stale-response suppression
  const runSearch = useCallback(
    async (
      targetMode: SearchMode,
      targetQuery: string,
      targetPage: number,
      targetPersonalCare: boolean,
    ) => {
      const trimmed = targetQuery.trim();
      if (!trimmed || !datasetInfo) {
        setResults(null);
        setSearchError(null);
        setSearching(false);
        return;
      }

      const reqId = ++searchReqIdRef.current;
      setSearching(true);
      setSearchError(null);

      try {
        let payload: SearchResultsPayload;
        switch (targetMode) {
          case 'product': {
            const data = await dbClient.searchProducts(
              trimmed,
              targetPage,
              targetPersonalCare,
            );
            payload = { mode: 'product', data };
            break;
          }
          case 'use': {
            const data = await dbClient.searchProductUse(
              trimmed,
              targetPage,
              targetPersonalCare,
            );
            payload = { mode: 'use', data };
            break;
          }
          case 'ingredient': {
            const data = await dbClient.searchIngredients(trimmed, targetPage);
            payload = { mode: 'ingredient', data };
            break;
          }
          case 'function': {
            const data = await dbClient.searchChemicalFunction(
              trimmed,
              targetPage,
            );
            payload = { mode: 'function', data };
            break;
          }
          case 'effect': {
            const data = await dbClient.searchHealthEffects(
              trimmed,
              targetPage,
            );
            payload = { mode: 'effect', data };
            break;
          }
        }

        // Ignore stale responses from superseded queries
        if (reqId !== searchReqIdRef.current) return;
        setResults(payload);
        setSubmittedQuery(trimmed);
      } catch (err) {
        if (reqId !== searchReqIdRef.current) return;
        setSearchError(
          err instanceof Error ? err.message : 'Search failed unexpectedly.',
        );
        setResults(null);
      } finally {
        if (reqId === searchReqIdRef.current) {
          setSearching(false);
        }
      }
    },
    [datasetInfo],
  );

  // Debounced live search while typing on Search view
  useEffect(() => {
    if (!datasetInfo || currentFrame.view !== 'search') return;
    const trimmed = query.trim();
    if (!trimmed) {
      searchReqIdRef.current += 1;
      setResults(null);
      setSearchError(null);
      setSearching(false);
      setSubmittedQuery('');
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(mode, trimmed, page, personalCareOnly);
    }, 180);

    return () => window.clearTimeout(timer);
  }, [datasetInfo, currentFrame.view, query, mode, page, personalCareOnly, runSearch]);

  // Load detail views when the top navigation frame changes
  useEffect(() => {
    if (!datasetInfo) return;

    if (currentFrame.view === 'product') {
      const reqId = ++detailReqIdRef.current;
      setLoadingDetail(true);
      setDetailError(null);
      dbClient
        .getProductDetail(currentFrame.productId, currentFrame.relatedPage)
        .then((res) => {
          if (reqId !== detailReqIdRef.current) return;
          if (!res) {
            setDetailError('Product record was not found in this snapshot.');
          }
          setProductDetail(res);
        })
        .catch((err) => {
          if (reqId !== detailReqIdRef.current) return;
          setDetailError(
            err instanceof Error
              ? err.message
              : 'Failed to load product details.',
          );
        })
        .finally(() => {
          if (reqId === detailReqIdRef.current) setLoadingDetail(false);
        });
    } else if (currentFrame.view === 'chemical') {
      const reqId = ++detailReqIdRef.current;
      setLoadingDetail(true);
      setDetailError(null);
      dbClient
        .getChemicalDetail(
          currentFrame.cas,
          currentFrame.productsPage,
          currentFrame.personalCareOnly,
        )
        .then((res) => {
          if (reqId !== detailReqIdRef.current) return;
          if (!res) {
            setDetailError('Chemical record was not found in this snapshot.');
          }
          setChemicalDetail(res);
        })
        .catch((err) => {
          if (reqId !== detailReqIdRef.current) return;
          setDetailError(
            err instanceof Error
              ? err.message
              : 'Failed to load chemical details.',
          );
        })
        .finally(() => {
          if (reqId === detailReqIdRef.current) setLoadingDetail(false);
        });
    }
  }, [datasetInfo, currentFrame]);

  // Navigation helpers preserving scroll position across back transitions
  const pushFrame = useCallback((nextFrame: RouteFrame) => {
    const savedY = typeof window !== 'undefined' ? window.scrollY : 0;
    setStack((prev) => {
      const updated = prev.slice();
      if (updated.length > 0) {
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          scrollY: savedY,
        };
      }
      return [...updated, nextFrame];
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const popFrame = useCallback(() => {
    setStack((prev) => {
      if (prev.length <= 1) return [{ view: 'search', scrollY: 0 }];
      const nextStack = prev.slice(0, -1);
      const targetScroll = nextStack[nextStack.length - 1].scrollY ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetScroll, behavior: 'auto' });
      });
      return nextStack;
    });
  }, []);

  const goHomeSearch = useCallback(() => {
    setStack([{ view: 'search', scrollY: 0 }]);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenProduct = useCallback(
    (productId: number) => {
      pushFrame({
        view: 'product',
        productId,
        relatedPage: 1,
        scrollY: 0,
      });
    },
    [pushFrame],
  );

  const handleOpenChemical = useCallback(
    (cas: string) => {
      pushFrame({
        view: 'chemical',
        cas,
        productsPage: 1,
        personalCareOnly: false,
        scrollY: 0,
      });
    },
    [pushFrame],
  );

  const handleChangeRelatedPage = useCallback((nextPage: number) => {
    setStack((prev) => {
      const top = prev[prev.length - 1];
      if (!top || top.view !== 'product') return prev;
      return [...prev.slice(0, -1), { ...top, relatedPage: nextPage }];
    });
  }, []);

  const handleChangeChemProductsPage = useCallback((nextPage: number) => {
    setStack((prev) => {
      const top = prev[prev.length - 1];
      if (!top || top.view !== 'chemical') return prev;
      return [...prev.slice(0, -1), { ...top, productsPage: nextPage }];
    });
  }, []);

  const handleToggleChemPersonalCare = useCallback((nextVal: boolean) => {
    setStack((prev) => {
      const top = prev[prev.length - 1];
      if (!top || top.view !== 'chemical') return prev;
      return [
        ...prev.slice(0, -1),
        { ...top, personalCareOnly: nextVal, productsPage: 1 },
      ];
    });
  }, []);

  const handleApplyExample = (targetMode: SearchMode, exampleText: string) => {
    setMode(targetMode);
    setQuery(exampleText);
    setPage(1);
    setStack([{ view: 'search', scrollY: 0 }]);
  };

  const handleResetSearch = () => {
    setQuery('');
    setSubmittedQuery('');
    setPage(1);
    setPersonalCareOnly(false);
    setResults(null);
    setSearchError(null);
  };

  const activeModeConfig =
    SEARCH_MODES.find((m) => m.id === mode) ?? SEARCH_MODES[0];

  const loadCoverage = useCallback(
    () => dbClient.getTrackedChemicalCoverage(),
    [],
  );
  const loadContextLiterature = useCallback(
    () => dbClient.getLiteratureByScope('context'),
    [],
  );
  const loadChemicalLiterature = useCallback(
    (cas: string) => dbClient.getLiteratureByScope(cas),
    [],
  );

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#182026] flex flex-col">
      {/* Skip to main content link for keyboard users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#0F5A5F] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Compact single-row Top Bar (<= 56px height) */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E5E0D6] bg-white/95 backdrop-blur-sm print:static print:border-b print:bg-white">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={goHomeSearch}
            className="text-base sm:text-lg font-semibold tracking-tight text-[#182026] hover:text-[#0F5A5F] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            {APP_CONFIG.title}
          </button>

          {/* Zone 2: Clean text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-6 text-sm font-medium text-[#4C5760] print:hidden"
          >
            <button
              type="button"
              onClick={goHomeSearch}
              className={`min-h-[40px] whitespace-nowrap shrink-0 hover:text-[#182026] ${
                currentFrame.view === 'search'
                  ? 'text-[#0F5A5F] underline underline-offset-4'
                  : ''
              }`}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => pushFrame({ view: 'guide', scrollY: 0 })}
              className={`min-h-[40px] whitespace-nowrap shrink-0 hover:text-[#182026] ${
                currentFrame.view === 'guide'
                  ? 'text-[#0F5A5F] underline underline-offset-4'
                  : ''
              }`}
            >
              How to read
            </button>
            <button
              type="button"
              onClick={() => pushFrame({ view: 'about', scrollY: 0 })}
              className={`min-h-[40px] whitespace-nowrap shrink-0 hover:text-[#182026] ${
                currentFrame.view === 'about'
                  ? 'text-[#0F5A5F] underline underline-offset-4'
                  : ''
              }`}
            >
              About
            </button>
          </nav>

          {/* Zone 3: Data status control + Install app */}
          <div className="flex items-center gap-2 shrink-0 print:hidden">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowDataModal(true)}
              aria-label="Open local database status and kit controls"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D8D1C5] bg-white text-xs font-medium text-[#182026] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
            >
              <Database
                className="h-3.5 w-3.5 text-[#0F5A5F]"
                aria-hidden="true"
              />
              <span>
                {bootstrapping
                  ? 'Loading data…'
                  : datasetInfo
                    ? `Data · ${datasetInfo.snapshotDate}`
                    : 'Data'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <OfflineBanner />

      {/* Persistent tracked-ingredients & current-label notice */}
      <div className="border-b border-[#ECE7DF] bg-[#F5F1E8] px-4 py-2 text-xs text-[#4C5760]">
        <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-2">
          <p>{REQUIRED_NOTICES.trackedOnly}</p>
          {datasetInfo && (
            <p className="tabular-nums text-[11px] text-[#4C5760] shrink-0">
              Snapshot: {datasetInfo.snapshotDate}
            </p>
          )}
        </div>
      </div>

      {/* Main content */}
      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-6 sm:py-8"
      >
        {currentFrame.view === 'guide' || currentFrame.view === 'about' ? (
          <AboutAndGuideView
            initialSection={currentFrame.view}
            datasetInfo={datasetInfo}
            onBack={popFrame}
            onSelectChemical={handleOpenChemical}
            onLoadCoverage={loadCoverage}
            onLoadContextLiterature={loadContextLiterature}
          />
        ) : currentFrame.view === 'product' && datasetInfo ? (
          detailError ? (
            <div role="alert" className="space-y-3">
              <p className="text-sm text-[#8C2318]">{detailError}</p>
              <button
                type="button"
                onClick={popFrame}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium"
              >
                Back to search
              </button>
            </div>
          ) : productDetail ? (
            <ProductDetailView
              detail={productDetail}
              datasetInfo={datasetInfo}
              iconDataUrls={iconDataUrls}
              onBack={popFrame}
              onSelectChemical={handleOpenChemical}
              onSelectProduct={handleOpenProduct}
              onChangeRelatedPage={handleChangeRelatedPage}
              onAttachKit={() => setShowDataModal(true)}
              loadingRelated={loadingDetail}
            />
          ) : (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#E5E0D6] bg-white p-6 text-sm text-[#4C5760]"
            >
              Loading product details…
            </div>
          )
        ) : currentFrame.view === 'chemical' && datasetInfo ? (
          detailError ? (
            <div role="alert" className="space-y-3">
              <p className="text-sm text-[#8C2318]">{detailError}</p>
              <button
                type="button"
                onClick={popFrame}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium"
              >
                Back
              </button>
            </div>
          ) : chemicalDetail ? (
            <ChemicalDetailView
              detail={chemicalDetail}
              datasetInfo={datasetInfo}
              iconDataUrls={iconDataUrls}
              personalCareOnly={currentFrame.personalCareOnly}
              onTogglePersonalCare={handleToggleChemPersonalCare}
              onBack={popFrame}
              onSelectProduct={handleOpenProduct}
              onSelectChemical={handleOpenChemical}
              onChangeProductsPage={handleChangeChemProductsPage}
              onLoadLiterature={loadChemicalLiterature}
              onAttachKit={() => setShowDataModal(true)}
              loadingProducts={loadingDetail}
            />
          ) : (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#E5E0D6] bg-white p-6 text-sm text-[#4C5760]"
            >
              Loading ingredient details…
            </div>
          )
        ) : (
          /* HOME & SEARCH WORKSPACE (always the landing page) */
          <div className="space-y-6">
            <section
              aria-label="Search salon database"
              className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-6 space-y-4"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = query.trim();
                  if (!trimmed) {
                    setEmptySubmitHint(true);
                    searchInputRef.current?.focus();
                    return;
                  }
                  setEmptySubmitHint(false);
                  setPage(1);
                  if (datasetInfo) {
                    void runSearch(mode, trimmed, 1, personalCareOnly);
                  }
                }}
                className="space-y-3"
                role="search"
              >
                <label
                  htmlFor="primary-search-input"
                  className="block text-base sm:text-lg font-semibold text-[#182026]"
                >
                  {activeModeConfig.inputLabel}
                </label>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#4C5760]"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      id="primary-search-input"
                      type="search"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setEmptySubmitHint(false);
                        setPage(1);
                      }}
                      placeholder={activeModeConfig.placeholder}
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full min-h-[48px] rounded-lg border border-[#C9C1B3] bg-[#FAF8F4] pl-11 pr-11 py-2.5 text-base text-[#182026] placeholder:text-[#6B7280] focus:border-[#0F5A5F] focus:bg-white focus:outline-2 focus:outline-offset-0 focus:outline-[#0F5A5F]"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmptySubmitHint(false);
                          handleResetSearch();
                        }}
                        aria-label="Clear search"
                        className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-md text-[#4C5760] hover:bg-[#ECE7DF] hover:text-[#182026]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-2.5 rounded-lg bg-[#0F5A5F] text-sm font-semibold text-white hover:bg-[#0B4549] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                  >
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span>Search</span>
                  </button>
                </div>

                {emptySubmitHint && !query.trim() && (
                  <p role="status" className="text-xs text-[#9A5B13]">
                    Enter a brand, product name, ingredient, or CAS number to
                    search.
                  </p>
                )}
              </form>

              {/* Five search mode buttons directly below the main search input */}
              <div
                role="tablist"
                aria-label="Search mode"
                className="flex flex-wrap gap-1.5 pt-1"
              >
                {SEARCH_MODES.map((m) => {
                  const active = m.id === mode;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setMode(m.id);
                        setEmptySubmitHint(false);
                        setPage(1);
                      }}
                      className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F] ${
                        active
                          ? 'bg-[#0F5A5F] text-white'
                          : 'bg-[#FAF8F4] text-[#182026] border border-[#E5E0D6] hover:bg-[#EFECE4]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {/* Plain-language explanation of Product use vs Chemical function + controls */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-[#ECE7DF] pt-3 text-xs text-[#4C5760]">
                <p className="leading-relaxed">
                  <strong className="text-[#182026]">Product use</strong> finds
                  products by category (for example,{' '}
                  <button
                    type="button"
                    onClick={() => handleApplyExample('use', 'hair bleach')}
                    className="text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42]"
                  >
                    hair bleach
                  </button>
                  ).{' '}
                  <strong className="text-[#182026]">Chemical function</strong>{' '}
                  finds chemicals by reported role (for example,{' '}
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyExample('function', 'preservative')
                    }
                    className="text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42]"
                  >
                    preservative
                  </button>
                  ).
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
                  {(mode === 'product' || mode === 'use') && (
                    <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer text-[#182026]">
                      <input
                        type="checkbox"
                        checked={personalCareOnly}
                        onChange={(e) => {
                          setPersonalCareOnly(e.target.checked);
                          setPage(1);
                        }}
                        className="h-4 w-4 accent-[#0F5A5F]"
                      />
                      <span className="whitespace-nowrap">
                        Personal care only
                      </span>
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => pushFrame({ view: 'guide', scrollY: 0 })}
                    className="min-h-[40px] text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42] whitespace-nowrap"
                  >
                    How to read results
                  </button>
                </div>
              </div>
            </section>

            {/* Inline status while bundled DB initializes in background */}
            {bootstrapping && !datasetInfo && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border border-[#E5E0D6] bg-white px-5 py-4 text-sm text-[#4C5760]"
              >
                Preparing verified local ingredient database…
              </div>
            )}

            {/* Recovery bar only if bundled DB failed or user removed local data */}
            {!bootstrapping && !datasetInfo && (
              <div
                role="alert"
                className="rounded-xl border border-[#E4C79B] bg-[#FDF6EC] p-5 space-y-3"
              >
                <p className="text-sm font-semibold text-[#6B3F0E]">
                  No local database is currently active.
                </p>
                {bootstrapError && (
                  <p className="text-xs text-[#6B3F0E]">{bootstrapError}</p>
                )}
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      setBootstrapping(true);
                      setBootstrapError(null);
                      try {
                        const ok = await loadBundledDataset();
                        if (!ok) {
                          setBootstrapError(
                            'Bundled database file was not found. Use Open database kit to select a local ZIP.',
                          );
                        }
                      } catch (err) {
                        setBootstrapError(
                          err instanceof Error
                            ? err.message
                            : 'Failed to reload bundled database.',
                        );
                      } finally {
                        setBootstrapping(false);
                        setImportProgress(null);
                      }
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#0F5A5F] text-sm font-medium text-white hover:bg-[#0B4549]"
                  >
                    Reload built-in database
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDataModal(true)}
                    className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4]"
                  >
                    Open database kit
                  </button>
                </div>
              </div>
            )}

            {/* Quick start examples when search box is empty */}
            {!query.trim() && datasetInfo && (
              <section
                aria-label="Example lookups"
                className="rounded-xl border border-[#E5E0D6] bg-white p-5 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[#182026]">
                    Ready to search ({datasetInfo.counts.products.toLocaleString()}{' '}
                    product records · {datasetInfo.counts.chemicals} tracked
                    chemicals)
                  </h2>
                  <p className="text-xs text-[#4C5760]">
                    Every mode defaults to showing all reported health and
                    hazard effects equally. Try an example lookup or enter text
                    from a product package above:
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyExample('product', 'Wella Blondor Freelights')
                    }
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-[#FAF8F4] text-xs font-medium text-[#182026] hover:bg-[#EFECE4]"
                  >
                    Product: Wella Blondor Freelights
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyExample(
                        'ingredient',
                        'Diammonium peroxydisulfate',
                      )
                    }
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-[#FAF8F4] text-xs font-medium text-[#182026] hover:bg-[#EFECE4]"
                  >
                    Ingredient: Diammonium peroxydisulfate
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyExample('ingredient', 'benzalkonium chloride')
                    }
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-[#FAF8F4] text-xs font-medium text-[#182026] hover:bg-[#EFECE4]"
                  >
                    Ingredient: benzalkonium chloride
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyExample('effect', 'H319')}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-[#FAF8F4] text-xs font-medium text-[#182026] hover:bg-[#EFECE4]"
                  >
                    Health effect: H319
                  </button>
                </div>
              </section>
            )}

            {/* Search results */}
            {datasetInfo && (query.trim() || results || searchError) && (
              <SearchResultsList
                query={submittedQuery || query}
                mode={mode}
                results={results}
                loading={searching}
                error={searchError}
                personalCareOnly={personalCareOnly}
                datasetInfo={datasetInfo}
                iconDataUrls={iconDataUrls}
                onSelectProduct={handleOpenProduct}
                onSelectChemical={handleOpenChemical}
                onChangePage={(nextPage) => {
                  setPage(nextPage);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                onResetSearch={handleResetSearch}
                onClearPersonalCare={() => {
                  setPersonalCareOnly(false);
                  setPage(1);
                }}
                onAttachKit={() => setShowDataModal(true)}
              />
            )}
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E5E0D6] bg-white px-4 py-4 text-xs text-[#4C5760] print:border-t print:pt-3">
        <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-3">
          <p>
            {APP_CONFIG.title} · Local on-device reference ·{' '}
            {REQUIRED_NOTICES.noSafetyClaim}
          </p>
          <div className="flex items-center gap-4 print:hidden">
            <button
              type="button"
              onClick={() => pushFrame({ view: 'guide', scrollY: 0 })}
              className="text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42]"
            >
              How to read results
            </button>
            <button
              type="button"
              onClick={() => pushFrame({ view: 'about', scrollY: 0 })}
              className="text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42]"
            >
              About &amp; sources
            </button>
            <button
              type="button"
              onClick={() => setShowDataModal(true)}
              className="text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42]"
            >
              Data status
            </button>
          </div>
        </div>
      </footer>

      {/* Data Kit Manager Modal */}
      {showDataModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Local database kit manager"
        >
          <div className="max-h-[90vh] w-full sm:max-w-xl overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#E5E0D6] bg-[#FAF8F4] p-5 sm:p-6 shadow-xl">
            <DataKitPanel
              datasetInfo={datasetInfo}
              rememberOnDevice={rememberOnDevice}
              onChangeRemember={setRememberOnDevice}
              onSelectFile={handleSelectKitFile}
              onRemoveLocalData={handleRemoveLocalData}
              importing={importing}
              importProgress={importProgress}
              importError={importError}
              onDismissError={() => setImportError(null)}
              isModal
              onCloseModal={() => setShowDataModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
