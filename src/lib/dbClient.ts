import type {
  ChemicalDetail,
  EffectSearchResult,
  FunctionSearchResult,
  IngredientSearchResult,
  LiteratureResponse,
  PaginatedResponse,
  ProductDetail,
  ProductSummary,
} from '../types/salon';
import {
  SalonQueryAdapter,
  type DatabaseValidationResult,
} from './sqlQueries';
import type { WorkerRequest, WorkerResponse } from '../worker/dbWorker';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

declare global {
  interface Window {
    /** Set only in the portable single-file build (dist-portable/index.html). */
    __SALON_PORTABLE_INIT_SQL__?: () => Promise<import('sql.js').SqlJsStatic>;
  }
}

/**
 * Resolves the local bundled sql-wasm.wasm path relative to the current page,
 * supporting both root and subdirectory deployments.
 */
function resolveLocalWasmUrl(): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return new URL(`${normalizedBase}sql-wasm.wasm`, window.location.href).href;
}

type WorkerRequestBody = WorkerRequest extends infer U
  ? U extends WorkerRequest
    ? Omit<U, 'id'>
    : never
  : never;

export class SalonDbClient {
  private worker: Worker | null = null;
  private inlineAdapter: SalonQueryAdapter | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private useInlineMode = false;

  private ensureWorker(): Worker | null {
    if (this.useInlineMode) return null;
    if (this.worker) return this.worker;

    // Portable single-file builds on file:// use the embedded inline sql.js engine
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        typeof window.__SALON_PORTABLE_INIT_SQL__ === 'function')
    ) {
      this.useInlineMode = true;
      return null;
    }

    try {
      const worker = new Worker(
        new URL('../worker/dbWorker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const res = event.data;
        const call = this.pending.get(res.id);
        if (!call) return;
        this.pending.delete(res.id);
        if (res.ok) {
          call.resolve(res.data);
        } else {
          call.reject(new Error(res.error));
        }
      };
      worker.onerror = () => {
        // Reject pending worker calls cleanly
        for (const call of this.pending.values()) {
          call.reject(
            new Error('Database worker encountered an error. Reload or re-open the kit.'),
          );
        }
        this.pending.clear();
      };
      this.worker = worker;
      return worker;
    } catch {
      this.useInlineMode = true;
      return null;
    }
  }

  private send<T>(request: WorkerRequestBody, transfer?: Transferable[]): Promise<T> {
    const worker = this.ensureWorker();
    if (!worker) {
      return Promise.reject(new Error('Worker mode is not active.'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      const payload = { ...request, id } as WorkerRequest;
      if (transfer && transfer.length > 0) {
        worker.postMessage(payload, transfer);
      } else {
        worker.postMessage(payload);
      }
    });
  }

  async openDatabase(sqliteBytes: Uint8Array): Promise<DatabaseValidationResult> {
    // Copy bytes so caller's buffer (e.g. for IndexedDB persistence) is never neutered
    const copy = new Uint8Array(sqliteBytes.byteLength);
    copy.set(sqliteBytes);

    const worker = this.ensureWorker();
    if (worker) {
      return this.send<DatabaseValidationResult>(
        {
          type: 'open',
          sqliteBytes: copy.buffer,
          wasmUrl: resolveLocalWasmUrl(),
        },
        [copy.buffer],
      );
    }

    // Inline fallback (portable single-file build or environments without module workers)
    let SQL: import('sql.js').SqlJsStatic;
    if (typeof window.__SALON_PORTABLE_INIT_SQL__ === 'function') {
      SQL = await window.__SALON_PORTABLE_INIT_SQL__();
    } else {
      const mod = await import('sql.js');
      SQL = await mod.default({ locateFile: () => resolveLocalWasmUrl() });
    }
    const candidateDb = new SQL.Database(copy);
    let candidateAdapter: SalonQueryAdapter;
    try {
      candidateAdapter = new SalonQueryAdapter(candidateDb);
    } catch (err) {
      candidateDb.close();
      throw err;
    }
    if (this.inlineAdapter) {
      this.inlineAdapter.close();
    }
    this.inlineAdapter = candidateAdapter;
    return candidateAdapter.validation;
  }

  async closeDatabase(): Promise<void> {
    if (this.worker) {
      await this.send<void>({ type: 'close' });
    }
    if (this.inlineAdapter) {
      this.inlineAdapter.close();
      this.inlineAdapter = null;
    }
  }

  async searchProducts(
    query: string,
    page: number,
    personalCareOnly: boolean,
  ): Promise<PaginatedResponse<ProductSummary>> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.searchProducts(query, page, personalCareOnly);
    }
    return this.send<PaginatedResponse<ProductSummary>>({
      type: 'searchProducts',
      query,
      page,
      personalCareOnly,
    });
  }

  async searchProductUse(
    query: string,
    page: number,
    personalCareOnly: boolean,
  ): Promise<PaginatedResponse<ProductSummary>> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.searchProductUse(query, page, personalCareOnly);
    }
    return this.send<PaginatedResponse<ProductSummary>>({
      type: 'searchProductUse',
      query,
      page,
      personalCareOnly,
    });
  }

  async searchIngredients(
    query: string,
    page: number,
  ): Promise<PaginatedResponse<IngredientSearchResult>> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.searchIngredients(query, page);
    }
    return this.send<PaginatedResponse<IngredientSearchResult>>({
      type: 'searchIngredients',
      query,
      page,
    });
  }

  async searchChemicalFunction(
    query: string,
    page: number,
  ): Promise<PaginatedResponse<FunctionSearchResult>> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.searchChemicalFunction(query, page);
    }
    return this.send<PaginatedResponse<FunctionSearchResult>>({
      type: 'searchChemicalFunction',
      query,
      page,
    });
  }

  async searchHealthEffects(
    query: string,
    page: number,
  ): Promise<PaginatedResponse<EffectSearchResult>> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.searchHealthEffects(query, page);
    }
    return this.send<PaginatedResponse<EffectSearchResult>>({
      type: 'searchHealthEffects',
      query,
      page,
    });
  }

  async getProductDetail(
    productId: number,
    relatedPage = 1,
  ): Promise<ProductDetail | null> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.getProductDetail(productId, relatedPage);
    }
    return this.send<ProductDetail | null>({
      type: 'getProductDetail',
      productId,
      relatedPage,
    });
  }

  async getChemicalDetail(
    cas: string,
    productsPage = 1,
    personalCareOnly = false,
  ): Promise<ChemicalDetail | null> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.getChemicalDetail(
        cas,
        productsPage,
        personalCareOnly,
      );
    }
    return this.send<ChemicalDetail | null>({
      type: 'getChemicalDetail',
      cas,
      productsPage,
      personalCareOnly,
    });
  }

  async getLiteratureByScope(scope: string): Promise<LiteratureResponse> {
    if (this.inlineAdapter) {
      return this.inlineAdapter.getLiteratureByScope(scope);
    }
    return this.send<LiteratureResponse>({
      type: 'getLiteratureByScope',
      scope,
    });
  }

  async getTrackedChemicalCoverage(): Promise<
    Array<{
      cas: string;
      name: string;
      products: number;
      icons: number;
      ppe: number;
      prevention: number;
      functions: number;
      health: number;
      papers: number;
    }>
  > {
    if (this.inlineAdapter) {
      return this.inlineAdapter.getTrackedChemicalCoverage();
    }
    return this.send({ type: 'getTrackedChemicalCoverage' });
  }
}

export const dbClient = new SalonDbClient();
