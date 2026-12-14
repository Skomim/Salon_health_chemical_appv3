/// <reference lib="webworker" />

import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { SalonQueryAdapter } from '../lib/sqlQueries';

export type WorkerRequest =
  | { id: number; type: 'open'; sqliteBytes: ArrayBuffer; wasmUrl: string }
  | { id: number; type: 'close' }
  | {
      id: number;
      type: 'searchProducts';
      query: string;
      page: number;
      personalCareOnly: boolean;
    }
  | {
      id: number;
      type: 'searchProductUse';
      query: string;
      page: number;
      personalCareOnly: boolean;
    }
  | { id: number; type: 'searchIngredients'; query: string; page: number }
  | { id: number; type: 'searchChemicalFunction'; query: string; page: number }
  | { id: number; type: 'searchHealthEffects'; query: string; page: number }
  | { id: number; type: 'getProductDetail'; productId: number; relatedPage: number }
  | {
      id: number;
      type: 'getChemicalDetail';
      cas: string;
      productsPage: number;
      personalCareOnly: boolean;
    }
  | { id: number; type: 'getLiteratureByScope'; scope: string }
  | { id: number; type: 'getTrackedChemicalCoverage' };

export type WorkerResponse =
  | { id: number; ok: true; data: unknown }
  | { id: number; ok: false; error: string };

let sqlPromise: Promise<SqlJsStatic> | null = null;
let activeAdapter: SalonQueryAdapter | null = null;

function ensureSql(wasmUrl: string): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({
      locateFile: () => wasmUrl,
    });
  }
  return sqlPromise;
}

function requireAdapter(): SalonQueryAdapter {
  if (!activeAdapter) {
    throw new Error('No verified database is currently loaded.');
  }
  return activeAdapter;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'open': {
        const SQL = await ensureSql(req.wasmUrl);
        const bytes = new Uint8Array(req.sqliteBytes);
        const candidateDb = new SQL.Database(bytes);
        let candidateAdapter: SalonQueryAdapter;
        try {
          candidateAdapter = new SalonQueryAdapter(candidateDb);
        } catch (err) {
          candidateDb.close();
          throw err;
        }
        // Only swap datasets after validation succeeds
        if (activeAdapter) {
          activeAdapter.close();
        }
        activeAdapter = candidateAdapter;
        self.postMessage({
          id: req.id,
          ok: true,
          data: activeAdapter.validation,
        } satisfies WorkerResponse);
        break;
      }

      case 'close': {
        if (activeAdapter) {
          activeAdapter.close();
          activeAdapter = null;
        }
        self.postMessage({ id: req.id, ok: true, data: null } satisfies WorkerResponse);
        break;
      }

      case 'searchProducts': {
        const data = requireAdapter().searchProducts(
          req.query,
          req.page,
          req.personalCareOnly,
        );
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'searchProductUse': {
        const data = requireAdapter().searchProductUse(
          req.query,
          req.page,
          req.personalCareOnly,
        );
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'searchIngredients': {
        const data = requireAdapter().searchIngredients(req.query, req.page);
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'searchChemicalFunction': {
        const data = requireAdapter().searchChemicalFunction(req.query, req.page);
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'searchHealthEffects': {
        const data = requireAdapter().searchHealthEffects(req.query, req.page);
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'getProductDetail': {
        const data = requireAdapter().getProductDetail(
          req.productId,
          req.relatedPage,
        );
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'getChemicalDetail': {
        const data = requireAdapter().getChemicalDetail(
          req.cas,
          req.productsPage,
          req.personalCareOnly,
        );
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'getLiteratureByScope': {
        const data = requireAdapter().getLiteratureByScope(req.scope);
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }

      case 'getTrackedChemicalCoverage': {
        const data = requireAdapter().getTrackedChemicalCoverage();
        self.postMessage({ id: req.id, ok: true, data } satisfies WorkerResponse);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected query error.',
    } satisfies WorkerResponse);
  }
};
