import type { Database, SqlValue } from 'sql.js';
import { APP_CONFIG, APPROVED_DATASET } from '../config/datasetConfig';
import type {
  AliasRecord,
  ChemicalDetail,
  ChemicalFunctionRecord,
  CitationRecord,
  DatasetCounts,
  EffectMatchPassage,
  EffectSearchResult,
  FunctionSearchResult,
  HealthEffectAnnotation,
  IngredientEffectsSummary,
  IngredientSearchResult,
  LiteratureHit,
  LiteratureResponse,
  OccurrenceRecord,
  PaginatedResponse,
  PictogramRecord,
  PreventionRecord,
  ProductDetail,
  ProductIngredientDetail,
  ProductSummary,
  RelatedProductItem,
} from '../types/salon';
import {
  isFullCasNumber,
  normalizePhraseQuery,
  normalizeTokenQuery,
} from './normalize';

export interface DatabaseValidationResult {
  counts: DatasetCounts;
  metadata: Record<string, string>;
  snapshotDate: string;
}

export interface ValidationOptions {
  /** True in production; only disabled in isolated synthetic unit tests. */
  verifyExpectedCounts?: boolean;
}

type RowObj = Record<string, SqlValue>;

function strOrNull(val: SqlValue | undefined): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val);
  return s.length > 0 ? s : null;
}

function strReq(val: SqlValue | undefined): string {
  return val === null || val === undefined ? '' : String(val);
}

function numOrNull(val: SqlValue | undefined): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function numReq(val: SqlValue | undefined): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function runAll(db: Database, sql: string, params: SqlValue[] = []): RowObj[] {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) {
      stmt.bind(params);
    }
    const rows: RowObj[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

function runOne(
  db: Database,
  sql: string,
  params: SqlValue[] = [],
): RowObj | null {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) {
      stmt.bind(params);
    }
    if (stmt.step()) {
      return stmt.getAsObject();
    }
    return null;
  } finally {
    stmt.free();
  }
}

function runScalarNum(
  db: Database,
  sql: string,
  params: SqlValue[] = [],
): number {
  const row = runOne(db, sql, params);
  if (!row) return 0;
  const firstKey = Object.keys(row)[0];
  return firstKey ? numReq(row[firstKey]) : 0;
}

/**
 * Validates SQLite read-only mode, required tables/views, PRAGMA quick_check,
 * and expected snapshot counts. Throws a plain-language Error if incompatible.
 */
export function validateOpenedDatabase(
  db: Database,
  options: ValidationOptions = {},
): DatabaseValidationResult {
  const verifyExpectedCounts = options.verifyExpectedCounts !== false;

  // Lock connection to read-only immediately
  db.run('PRAGMA query_only = ON;');

  // Verify required tables and views exist
  const objects = runAll(
    db,
    "SELECT type, name FROM sqlite_master WHERE type IN ('table', 'view')",
  );
  const tables = new Set<string>();
  const views = new Set<string>();
  for (const row of objects) {
    const type = strReq(row.type);
    const name = strReq(row.name);
    if (type === 'table') tables.add(name);
    if (type === 'view') views.add(name);
  }

  const missingTables = APPROVED_DATASET.requiredTables.filter(
    (t) => !tables.has(t),
  );
  const missingViews = APPROVED_DATASET.requiredViews.filter(
    (v) => !views.has(v),
  );

  if (missingTables.length > 0 || missingViews.length > 0) {
    const parts: string[] = [];
    if (missingTables.length > 0) {
      parts.push(`missing tables (${missingTables.join(', ')})`);
    }
    if (missingViews.length > 0) {
      parts.push(`missing views (${missingViews.join(', ')})`);
    }
    throw new Error(
      `Incompatible database schema: ${parts.join('; ')}. Select the verified Salon-Database-Kit.zip for this version.`,
    );
  }

  // Run SQLite integrity quick_check
  const checkRow = runOne(db, 'PRAGMA quick_check;');
  const checkVal = checkRow ? strReq(checkRow[Object.keys(checkRow)[0]]) : '';
  if (checkVal.toLowerCase() !== 'ok') {
    throw new Error(
      `Database integrity check failed (${checkVal || 'unknown error'}). Re-download Salon-Database-Kit.zip and try again.`,
    );
  }

  const counts: DatasetCounts = {
    chemicals: runScalarNum(db, 'SELECT COUNT(*) FROM chemical'),
    products: runScalarNum(db, 'SELECT COUNT(*) FROM product'),
    distinctProductNames: runScalarNum(
      db,
      'SELECT COUNT(DISTINCT name) FROM product',
    ),
    memberships: runScalarNum(db, 'SELECT COUNT(*) FROM membership'),
    occurrences: runScalarNum(db, 'SELECT COUNT(*) FROM occurrence'),
    papers: runScalarNum(db, 'SELECT COUNT(*) FROM paper'),
    healthAnnotations: runScalarNum(
      db,
      "SELECT COUNT(*) FROM health WHERE kind = 'health'",
    ),
    ghsAnnotations: runScalarNum(
      db,
      "SELECT COUNT(*) FROM health WHERE kind = 'ghs'",
    ),
    totalHealthEffects: runScalarNum(
      db,
      'SELECT COUNT(id) FROM health_effects WHERE id IS NOT NULL',
    ),
    healthEffectChemicals: runScalarNum(
      db,
      'SELECT COUNT(DISTINCT cas) FROM health_effects WHERE id IS NOT NULL',
    ),
    pictogramChemicals: runScalarNum(
      db,
      'SELECT COUNT(DISTINCT cas) FROM pictograms',
    ),
    ppeChemicals: runScalarNum(
      db,
      "SELECT COUNT(DISTINCT cas) FROM annotation WHERE kind = 'ppe'",
    ),
  };

  if (verifyExpectedCounts) {
    const expected = APPROVED_DATASET.expectedCounts;
    const mismatches: string[] = [];
    for (const key of Object.keys(expected) as Array<keyof DatasetCounts>) {
      if (counts[key] !== expected[key]) {
        mismatches.push(`${key}: expected ${expected[key]}, found ${counts[key]}`);
      }
    }
    if (mismatches.length > 0) {
      throw new Error(
        `Database record counts do not match the verified snapshot (${mismatches.slice(0, 3).join('; ')}).`,
      );
    }
  }

  const metaRows = runAll(db, 'SELECT key, value FROM metadata ORDER BY key');
  const metadata: Record<string, string> = {};
  for (const r of metaRows) {
    const k = strReq(r.key);
    if (k) metadata[k] = strReq(r.value);
  }

  const snapshotDate =
    metadata.snapshot_date ||
    metadata.built_at ||
    metadata.build_date ||
    metadata.generated_at ||
    metadata.created_at ||
    metadata.date ||
    metadata.snapshot ||
    'Verified Stage 1–2 Snapshot';

  return { counts, metadata, snapshotDate };
}

/**
 * Typed allowlist SQLite adapter. Keeps one read-only connection, uses only
 * parameterized SELECT queries, releases every prepared statement, and never
 * accepts raw SQL strings from callers.
 */
export class SalonQueryAdapter {
  private readonly db: Database;
  readonly validation: DatabaseValidationResult;
  private readonly pageSize = APP_CONFIG.pageSize;

  constructor(db: Database, options: ValidationOptions = {}) {
    this.db = db;
    this.validation = validateOpenedDatabase(db, options);
  }

  close(): void {
    this.db.close();
  }

  private fetchCitationsByCas(
    cas: string,
    cache?: Map<string, CitationRecord[]>,
  ): CitationRecord[] {
    if (cache?.has(cas)) return cache.get(cas)!;
    const rows = runAll(
      this.db,
      `SELECT ci.id, ci.title, ci.url
       FROM support s
       JOIN citation ci ON ci.id = s.id
       WHERE s.cas = ?
       ORDER BY ci.id`,
      [cas],
    );
    const result: CitationRecord[] = rows.map((r) => ({
      id: numReq(r.id),
      title: strReq(r.title),
      url: strOrNull(r.url),
    }));
    cache?.set(cas, result);
    return result;
  }

  private fetchPictogramsByCas(
    cas: string,
    cache?: Map<string, PictogramRecord[]>,
  ): PictogramRecord[] {
    if (cache?.has(cas)) return cache.get(cas)!;
    const rows = runAll(
      this.db,
      `SELECT cas, code, label, asset, url
       FROM pictograms
       WHERE cas = ?
       ORDER BY code`,
      [cas],
    );
    const result: PictogramRecord[] = rows.map((r) => ({
      cas: strReq(r.cas),
      code: strReq(r.code),
      label: strReq(r.label),
      asset: strOrNull(r.asset),
      url: strOrNull(r.url),
    }));
    cache?.set(cas, result);
    return result;
  }

  private fetchChemicalHealthSummary(
    cas: string,
    summaryCache: Map<string, IngredientEffectsSummary>,
    citationCache: Map<string, CitationRecord[]>,
    pictogramCache: Map<string, PictogramRecord[]>,
  ): IngredientEffectsSummary | null {
    if (summaryCache.has(cas)) {
      return summaryCache.get(cas)!;
    }

    const rows = runAll(
      this.db,
      'SELECT * FROM health_effects WHERE cas = ? ORDER BY kind, heading, id',
      [cas],
    );
    if (rows.length === 0) return null;

    const first = rows[0];
    const effects: HealthEffectAnnotation[] = [];
    for (const r of rows) {
      if (r.id !== null && r.id !== undefined) {
        effects.push({
          id: numReq(r.id),
          cas: strReq(r.cas),
          kind: strReq(r.kind),
          heading: strReq(r.heading),
          body: strReq(r.body),
          ref: numOrNull(r.ref),
          contributor: strOrNull(r.contributor),
          source_url: strOrNull(r.source_url),
          citation: strOrNull(r.citation),
        });
      }
    }

    const summary: IngredientEffectsSummary = {
      cas: strReq(first.cas),
      name: strReq(first.name),
      stage1_concern: strOrNull(first.stage1_concern),
      evidence: strOrNull(first.evidence),
      pubchem_url: strOrNull(first.pubchem_url),
      effects,
      citations: this.fetchCitationsByCas(cas, citationCache),
      pictograms: this.fetchPictogramsByCas(cas, pictogramCache),
    };
    summaryCache.set(cas, summary);
    return summary;
  }

  /**
   * Hydrates complete findings for a product using product_health_effects,
   * caching per-CAS citation/pictogram lookups across a results page.
   */
  private fetchProductHealthIngredients(
    productId: number,
    summaryCache: Map<string, IngredientEffectsSummary>,
    citationCache: Map<string, CitationRecord[]>,
    pictogramCache: Map<string, PictogramRecord[]>,
  ): IngredientEffectsSummary[] {
    const rows = runAll(
      this.db,
      'SELECT * FROM product_health_effects WHERE product_id = ? ORDER BY cas, kind, heading, id',
      [productId],
    );

    const byCas = new Map<string, IngredientEffectsSummary>();
    for (const r of rows) {
      const cas = strReq(r.cas);
      let entry = byCas.get(cas);
      if (!entry) {
        const cached = summaryCache.get(cas);
        if (cached) {
          byCas.set(cas, cached);
          continue;
        }
        entry = {
          cas,
          name: strReq(r.name),
          stage1_concern: strOrNull(r.stage1_concern),
          evidence: strOrNull(r.evidence),
          pubchem_url: strOrNull(r.pubchem_url),
          effects: [],
          citations: this.fetchCitationsByCas(cas, citationCache),
          pictograms: this.fetchPictogramsByCas(cas, pictogramCache),
        };
        byCas.set(cas, entry);
      }

      if (!summaryCache.has(cas) && r.id !== null && r.id !== undefined) {
        entry.effects.push({
          id: numReq(r.id),
          cas,
          kind: strReq(r.kind),
          heading: strReq(r.heading),
          body: strReq(r.body),
          ref: numOrNull(r.ref),
          contributor: strOrNull(r.contributor),
          source_url: strOrNull(r.source_url),
          citation: strOrNull(r.citation),
        });
      }
    }

    for (const [cas, entry] of byCas.entries()) {
      if (!summaryCache.has(cas)) {
        summaryCache.set(cas, entry);
      }
    }

    return Array.from(byCas.values()).sort((a, b) =>
      a.name.localeCompare(b.name) || a.cas.localeCompare(b.cas),
    );
  }

  private hydrateProductRows(rows: RowObj[]): ProductSummary[] {
    const summaryCache = new Map<string, IngredientEffectsSummary>();
    const citationCache = new Map<string, CitationRecord[]>();
    const pictogramCache = new Map<string, PictogramRecord[]>();

    return rows.map((r) => {
      const id = numReq(r.id);
      const ingredients = this.fetchProductHealthIngredients(
        id,
        summaryCache,
        citationCache,
        pictogramCache,
      );
      return {
        id,
        source: strOrNull(r.source),
        title: strOrNull(r.title),
        subtitle: strOrNull(r.subtitle),
        name: strReq(r.name),
        kind: strOrNull(r.kind),
        category: strOrNull(r.category),
        family: strOrNull(r.family),
        product_type: strOrNull(r.product_type),
        classification: strOrNull(r.classification),
        trackedIngredientCount: ingredients.length,
        ingredients,
      };
    });
  }

  /**
   * Mode 1: Product search on product.norm using Unicode NFKD token matching.
   */
  searchProducts(
    query: string,
    page = 1,
    personalCareOnly = false,
  ): PaginatedResponse<ProductSummary> {
    const normRes = normalizeTokenQuery(query);
    if (normRes.error) {
      throw new Error(normRes.error);
    }
    const safePage = Math.max(1, Math.floor(page));
    const offset = (safePage - 1) * this.pageSize;

    const whereClauses = normRes.tokens.map(() => 'instr(p.norm, ?) > 0');
    const whereParams: SqlValue[] = [...normRes.tokens];

    if (personalCareOnly) {
      whereClauses.push(
        "instr(lower(coalesce(p.category, '')), 'personal care') > 0",
      );
    }

    const whereSql = whereClauses.join(' AND ');
    const total = runScalarNum(
      this.db,
      `SELECT COUNT(*) FROM product p WHERE ${whereSql}`,
      whereParams,
    );

    const rows = runAll(
      this.db,
      `SELECT p.id, p.source, p.title, p.subtitle, p.name, p.kind,
              p.category, p.family, p.product_type, p.classification
       FROM product p
       WHERE ${whereSql}
       ORDER BY
         CASE
           WHEN p.norm = ? THEN 0
           WHEN instr(p.norm, ?) = 1 THEN 1
           ELSE 2
         END,
         length(p.name),
         p.name,
         p.id
       LIMIT ? OFFSET ?`,
      [
        ...whereParams,
        normRes.normalized,
        normRes.normalized,
        this.pageSize,
        offset,
      ],
    );

    return {
      items: this.hydrateProductRows(rows),
      total,
      page: safePage,
      pageSize: this.pageSize,
    };
  }

  /**
   * Mode 3: Product use search on product.context using the same token logic.
   */
  searchProductUse(
    query: string,
    page = 1,
    personalCareOnly = false,
  ): PaginatedResponse<ProductSummary> {
    const normRes = normalizeTokenQuery(query);
    if (normRes.error) {
      throw new Error(normRes.error);
    }
    const safePage = Math.max(1, Math.floor(page));
    const offset = (safePage - 1) * this.pageSize;

    const whereClauses = normRes.tokens.map(
      () => "instr(coalesce(p.context, ''), ?) > 0",
    );
    const whereParams: SqlValue[] = [...normRes.tokens];

    if (personalCareOnly) {
      whereClauses.push(
        "instr(lower(coalesce(p.category, '')), 'personal care') > 0",
      );
    }

    const whereSql = whereClauses.join(' AND ');
    const total = runScalarNum(
      this.db,
      `SELECT COUNT(*) FROM product p WHERE ${whereSql}`,
      whereParams,
    );

    const rows = runAll(
      this.db,
      `SELECT p.id, p.source, p.title, p.subtitle, p.name, p.kind,
              p.category, p.family, p.product_type, p.classification
       FROM product p
       WHERE ${whereSql}
       ORDER BY
         CASE
           WHEN p.context = ? THEN 0
           WHEN instr(coalesce(p.context, ''), ?) = 1 THEN 1
           ELSE 2
         END,
         length(p.name),
         p.name,
         p.id
       LIMIT ? OFFSET ?`,
      [
        ...whereParams,
        normRes.normalized,
        normRes.normalized,
        this.pageSize,
        offset,
      ],
    );

    return {
      items: this.hydrateProductRows(rows),
      total,
      page: safePage,
      pageSize: this.pageSize,
    };
  }

  /**
   * Mode 2: Ingredient search across chemical.cas, chemical.name, and alias.norm.
   * Preserves hyphenated CAS strings, matches full CAS exactly, requires exact normalized
   * matching for origin "Depositor-Supplied Synonyms", and groups strictly by CAS.
   */
  searchIngredients(
    query: string,
    page = 1,
  ): PaginatedResponse<IngredientSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new Error('Enter an ingredient name, synonym, or CAS number.');
    }
    const safePage = Math.max(1, Math.floor(page));
    const offset = (safePage - 1) * this.pageSize;

    interface Candidate {
      cas: string;
      name: string;
      rank: number;
      matchedTerms: Array<{ term: string; origin: string }>;
      seenTermKeys: Set<string>;
    }

    const candidates = new Map<string, Candidate>();
    const addCandidate = (
      cas: string,
      name: string,
      rank: number,
      term: string,
      origin: string,
    ) => {
      let c = candidates.get(cas);
      if (!c) {
        c = {
          cas,
          name,
          rank,
          matchedTerms: [],
          seenTermKeys: new Set(),
        };
        candidates.set(cas, c);
      } else if (rank < c.rank) {
        c.rank = rank;
      }
      const key = `${origin}\0${term}`;
      if (!c.seenTermKeys.has(key)) {
        c.seenTermKeys.add(key);
        c.matchedTerms.push({ term, origin });
      }
    };

    if (isFullCasNumber(trimmed)) {
      const exactRows = runAll(
        this.db,
        'SELECT cas, name FROM chemical WHERE cas = ?',
        [trimmed],
      );
      for (const r of exactRows) {
        addCandidate(
          strReq(r.cas),
          strReq(r.name),
          0,
          strReq(r.cas),
          'Exact CAS Registry Number',
        );
      }
    } else {
      const normRes = normalizeTokenQuery(trimmed);
      if (normRes.error) {
        throw new Error(normRes.error);
      }

      // 1. Check chemical.cas and chemical.name (only 50 rows, all parameterized)
      const chemRows = runAll(
        this.db,
        'SELECT cas, name FROM chemical ORDER BY name, cas',
      );
      for (const r of chemRows) {
        const cas = strReq(r.cas);
        const name = strReq(r.name);
        if (cas.toLowerCase() === trimmed.toLowerCase()) {
          addCandidate(cas, name, 0, cas, 'Exact CAS Registry Number');
          continue;
        }
        if (cas.toLowerCase().includes(trimmed.toLowerCase())) {
          addCandidate(cas, name, 4, cas, 'CAS Registry Number');
        }
        const nameNorm = normalizeTokenQuery(name).normalized;
        if (nameNorm === normRes.normalized) {
          addCandidate(cas, name, 1, name, 'Tracked Chemical Name');
        } else if (nameNorm.startsWith(normRes.normalized)) {
          addCandidate(cas, name, 3, name, 'Tracked Chemical Name');
        } else if (normRes.tokens.every((t) => nameNorm.includes(t))) {
          addCandidate(cas, name, 5, name, 'Tracked Chemical Name');
        }
      }

      // 2. Check alias.norm:
      // Exact normalized matching ONLY for origin = 'Depositor-Supplied Synonyms';
      // token/substring matching for other origins.
      const nonDepTokenClauses = normRes.tokens
        .map(() => 'instr(a.norm, ?) > 0')
        .join(' AND ');

      const aliasRows = runAll(
        this.db,
        `SELECT a.cas, c.name, a.term, a.norm, a.origin
         FROM alias a
         JOIN chemical c ON c.cas = a.cas
         WHERE (a.origin = 'Depositor-Supplied Synonyms' AND a.norm = ?)
            OR (a.origin <> 'Depositor-Supplied Synonyms' AND (${nonDepTokenClauses}))
         ORDER BY
           CASE
             WHEN a.norm = ? THEN 0
             WHEN instr(a.norm, ?) = 1 THEN 1
             ELSE 2
           END,
           length(a.term),
           a.term`,
        [
          normRes.normalized,
          ...normRes.tokens,
          normRes.normalized,
          normRes.normalized,
        ],
      );

      for (const r of aliasRows) {
        const cas = strReq(r.cas);
        const name = strReq(r.name);
        const term = strReq(r.term);
        const aliasNorm = strReq(r.norm);
        const origin = strReq(r.origin) || 'Alias';
        const rank =
          aliasNorm === normRes.normalized
            ? 2
            : aliasNorm.startsWith(normRes.normalized)
              ? 4
              : 6;
        addCandidate(cas, name, rank, term, origin);
      }
    }

    const sorted = Array.from(candidates.values()).sort(
      (a, b) =>
        a.rank - b.rank ||
        a.name.localeCompare(b.name) ||
        a.cas.localeCompare(b.cas),
    );

    const total = sorted.length;
    const paged = sorted.slice(offset, offset + this.pageSize);

    const summaryCache = new Map<string, IngredientEffectsSummary>();
    const citationCache = new Map<string, CitationRecord[]>();
    const pictogramCache = new Map<string, PictogramRecord[]>();

    const items: IngredientSearchResult[] = paged.map((cand) => {
      const summary = this.fetchChemicalHealthSummary(
        cand.cas,
        summaryCache,
        citationCache,
        pictogramCache,
      );
      const productCount = runScalarNum(
        this.db,
        'SELECT COUNT(*) FROM membership WHERE cas = ?',
        [cand.cas],
      );
      return {
        cas: cand.cas,
        name: summary?.name ?? cand.name,
        stage1_concern: summary?.stage1_concern ?? null,
        evidence: summary?.evidence ?? null,
        pubchem_url: summary?.pubchem_url ?? null,
        productCount,
        matchedTerms: cand.matchedTerms.slice(0, 8),
        effects: summary?.effects ?? [],
        citations: summary?.citations ?? [],
        pictograms: summary?.pictograms ?? [],
      };
    });

    return {
      items,
      total,
      page: safePage,
      pageSize: this.pageSize,
    };
  }

  /**
   * Mode 4: Chemical function search on functions view by case-insensitive substring.
   */
  searchChemicalFunction(
    query: string,
    page = 1,
  ): PaginatedResponse<FunctionSearchResult> {
    const phraseRes = normalizePhraseQuery(query);
    if (phraseRes.error) {
      throw new Error(phraseRes.error);
    }
    const safePage = Math.max(1, Math.floor(page));
    const offset = (safePage - 1) * this.pageSize;

    const total = runScalarNum(
      this.db,
      `SELECT COUNT(DISTINCT f.cas)
       FROM functions f
       WHERE instr(lower(f.function), lower(?)) > 0`,
      [phraseRes.phrase],
    );

    const casRows = runAll(
      this.db,
      `SELECT DISTINCT f.cas, c.name
       FROM functions f
       JOIN chemical c ON c.cas = f.cas
       WHERE instr(lower(f.function), lower(?)) > 0
       ORDER BY c.name, f.cas
       LIMIT ? OFFSET ?`,
      [phraseRes.phrase, this.pageSize, offset],
    );

    const summaryCache = new Map<string, IngredientEffectsSummary>();
    const citationCache = new Map<string, CitationRecord[]>();
    const pictogramCache = new Map<string, PictogramRecord[]>();

    const items: FunctionSearchResult[] = casRows.map((row) => {
      const cas = strReq(row.cas);
      const fnRows = runAll(
        this.db,
        `SELECT cas, heading, function, contributor, source_url
         FROM functions
         WHERE cas = ? AND instr(lower(function), lower(?)) > 0
         ORDER BY heading, function`,
        [cas, phraseRes.phrase],
      );
      const matchedFunctions: ChemicalFunctionRecord[] = fnRows.map((fr) => ({
        cas: strReq(fr.cas),
        heading: strReq(fr.heading),
        function: strReq(fr.function),
        contributor: strOrNull(fr.contributor),
        source_url: strOrNull(fr.source_url),
      }));
      const summary = this.fetchChemicalHealthSummary(
        cas,
        summaryCache,
        citationCache,
        pictogramCache,
      );
      const productCount = runScalarNum(
        this.db,
        'SELECT COUNT(*) FROM membership WHERE cas = ?',
        [cas],
      );
      return {
        cas,
        name: summary?.name ?? strReq(row.name),
        stage1_concern: summary?.stage1_concern ?? null,
        evidence: summary?.evidence ?? null,
        pubchem_url: summary?.pubchem_url ?? null,
        productCount,
        matchedFunctions,
        effects: summary?.effects ?? [],
        citations: summary?.citations ?? [],
        pictograms: summary?.pictograms ?? [],
      };
    });

    return {
      items,
      total,
      page: safePage,
      pageSize: this.pageSize,
    };
  }

  /**
   * Mode 5: Health effect search using the exact contract SQL.
   * Selects matching chemicals only — NEVER restricts returned findings to the matched term.
   */
  searchHealthEffects(
    query: string,
    page = 1,
  ): PaginatedResponse<EffectSearchResult> {
    const phraseRes = normalizePhraseQuery(query);
    if (phraseRes.error) {
      throw new Error(phraseRes.error);
    }
    const safePage = Math.max(1, Math.floor(page));
    const offset = (safePage - 1) * this.pageSize;
    const term = phraseRes.phrase;
    const termLower = term.toLowerCase();

    const total = runScalarNum(
      this.db,
      `SELECT COUNT(DISTINCT cas) FROM health_effects
       WHERE instr(lower(body), lower(?))
          OR instr(lower(heading), lower(?))
          OR instr(lower(stage1_concern), lower(?))`,
      [term, term, term],
    );

    // Exact parameterized query from Section 5 (term bound 3 times, offset last)
    const casRows = runAll(
      this.db,
      `SELECT DISTINCT cas, name FROM health_effects
       WHERE instr(lower(body), lower(?))
          OR instr(lower(heading), lower(?))
          OR instr(lower(stage1_concern), lower(?))
       ORDER BY name, cas LIMIT 30 OFFSET ?`,
      [term, term, term, offset],
    );

    const summaryCache = new Map<string, IngredientEffectsSummary>();
    const citationCache = new Map<string, CitationRecord[]>();
    const pictogramCache = new Map<string, PictogramRecord[]>();

    const items: EffectSearchResult[] = casRows.map((row) => {
      const cas = strReq(row.cas);
      // Fetch EVERY finding for this CAS (never filtered by the matched term)
      const summary = this.fetchChemicalHealthSummary(
        cas,
        summaryCache,
        citationCache,
        pictogramCache,
      );
      const productCount = runScalarNum(
        this.db,
        'SELECT COUNT(*) FROM membership WHERE cas = ?',
        [cas],
      );

      const matchedPassages: EffectMatchPassage[] = [];
      if (
        summary?.stage1_concern &&
        summary.stage1_concern.toLowerCase().includes(termLower)
      ) {
        matchedPassages.push({
          sourceType: 'stage1_concern',
          id: null,
          kind: 'review_note',
          heading: 'Stage 1 review note',
          body: summary.stage1_concern,
          contributor: 'Stage 1 review',
          source_url: summary.pubchem_url,
        });
      }

      if (summary) {
        for (const eff of summary.effects) {
          if (
            eff.body.toLowerCase().includes(termLower) ||
            eff.heading.toLowerCase().includes(termLower)
          ) {
            matchedPassages.push({
              sourceType: 'annotation',
              id: eff.id,
              kind: eff.kind,
              heading: eff.heading,
              body: eff.body,
              contributor: eff.contributor,
              source_url: eff.source_url,
            });
          }
        }
      }

      return {
        cas,
        name: summary?.name ?? strReq(row.name),
        stage1_concern: summary?.stage1_concern ?? null,
        evidence: summary?.evidence ?? null,
        pubchem_url: summary?.pubchem_url ?? null,
        productCount,
        matchedPassages,
        effects: summary?.effects ?? [],
        citations: summary?.citations ?? [],
        pictograms: summary?.pictograms ?? [],
      };
    });

    return {
      items,
      total,
      page: safePage,
      pageSize: this.pageSize,
    };
  }

  /**
   * Product detail: loads membership + chemical, then child tables separately
   * without multiplying joins. Loads related products via the exact overlap CTE.
   */
  getProductDetail(productId: number, relatedPage = 1): ProductDetail | null {
    const prodRow = runOne(
      this.db,
      `SELECT id, source, title, subtitle, name, kind, category, family,
              product_type, classification, context
       FROM product
       WHERE id = ?`,
      [productId],
    );
    if (!prodRow) return null;

    // 1. Tracked ingredients (keep every tracked chemical even if child tables are empty)
    const memberRows = runAll(
      this.db,
      `SELECT m.product_id, m.cas, m.records,
              c.name, c.alias, c.stage1_concern, c.evidence,
              c.record_id, c.pubchem_title, c.pubchem_url, c.data_url, c.agency_urls
       FROM membership m
       JOIN chemical c ON c.cas = m.cas
       WHERE m.product_id = ?
       ORDER BY c.name, c.cas`,
      [productId],
    );

    // 2. Health effects for this product via product_health_effects
    const effectRows = runAll(
      this.db,
      'SELECT * FROM product_health_effects WHERE product_id = ? ORDER BY cas, kind, heading, id',
      [productId],
    );
    const effectsByCas = new Map<string, HealthEffectAnnotation[]>();
    for (const r of effectRows) {
      const cas = strReq(r.cas);
      let list = effectsByCas.get(cas);
      if (!list) {
        list = [];
        effectsByCas.set(cas, list);
      }
      if (r.id !== null && r.id !== undefined) {
        list.push({
          id: numReq(r.id),
          cas,
          kind: strReq(r.kind),
          heading: strReq(r.heading),
          body: strReq(r.body),
          ref: numOrNull(r.ref),
          contributor: strOrNull(r.contributor),
          source_url: strOrNull(r.source_url),
          citation: strOrNull(r.citation),
        });
      }
    }

    // 3. Occurrence rows for provenance (flag differing nonblank raw_cas vs curated cas)
    const occRows = runAll(
      this.db,
      `SELECT source_row, product_id, cas, method, raw_name, raw_cas,
              dtxsid, curated_name, provisional, min_raw, max_raw, central_raw
       FROM occurrence
       WHERE product_id = ?
       ORDER BY cas, source_row`,
      [productId],
    );
    const occByCas = new Map<string, OccurrenceRecord[]>();
    for (const r of occRows) {
      const cas = strReq(r.cas);
      const rawCas = strOrNull(r.raw_cas);
      const rawCasDiffers =
        rawCas !== null && rawCas.trim() !== '' && rawCas.trim() !== cas.trim();
      const rec: OccurrenceRecord = {
        source_row: numReq(r.source_row),
        product_id: numReq(r.product_id),
        cas,
        method: strOrNull(r.method),
        raw_name: strOrNull(r.raw_name),
        raw_cas: rawCas,
        dtxsid: strOrNull(r.dtxsid),
        curated_name: strOrNull(r.curated_name),
        provisional: strOrNull(r.provisional),
        min_raw: strOrNull(r.min_raw),
        max_raw: strOrNull(r.max_raw),
        central_raw: strOrNull(r.central_raw),
        rawCasDiffers,
      };
      const list = occByCas.get(cas) ?? [];
      list.push(rec);
      occByCas.set(cas, list);
    }

    const citationCache = new Map<string, CitationRecord[]>();
    const pictogramCache = new Map<string, PictogramRecord[]>();
    const casNameMap = new Map<string, string>();

    const ingredients: ProductIngredientDetail[] = memberRows.map((m) => {
      const cas = strReq(m.cas);
      const name = strReq(m.name);
      casNameMap.set(cas, name);

      const prevRows = runAll(
        this.db,
        `SELECT id, cas, kind, heading, body, ref, contributor, source_url, citation
         FROM prevention
         WHERE cas = ?
         ORDER BY kind, heading, id`,
        [cas],
      );
      const prevention: PreventionRecord[] = [];
      const ppe: PreventionRecord[] = [];
      for (const pr of prevRows) {
        const rec: PreventionRecord = {
          id: numReq(pr.id),
          cas: strReq(pr.cas),
          kind: strReq(pr.kind),
          heading: strReq(pr.heading),
          body: strReq(pr.body),
          ref: numOrNull(pr.ref),
          contributor: strOrNull(pr.contributor),
          source_url: strOrNull(pr.source_url),
          citation: strOrNull(pr.citation),
        };
        if (rec.kind === 'ppe') ppe.push(rec);
        else prevention.push(rec);
      }

      const fnRows = runAll(
        this.db,
        `SELECT cas, heading, function, contributor, source_url
         FROM functions
         WHERE cas = ?
         ORDER BY heading, function`,
        [cas],
      );
      const functions: ChemicalFunctionRecord[] = fnRows.map((fr) => ({
        cas: strReq(fr.cas),
        heading: strReq(fr.heading),
        function: strReq(fr.function),
        contributor: strOrNull(fr.contributor),
        source_url: strOrNull(fr.source_url),
      }));

      return {
        cas,
        name,
        alias: strOrNull(m.alias),
        stage1_concern: strOrNull(m.stage1_concern),
        evidence: strOrNull(m.evidence),
        record_id: strOrNull(m.record_id),
        pubchem_title: strOrNull(m.pubchem_title),
        pubchem_url: strOrNull(m.pubchem_url),
        data_url: strOrNull(m.data_url),
        agency_urls: strOrNull(m.agency_urls),
        membershipRecords: numReq(m.records),
        effects: effectsByCas.get(cas) ?? [],
        citations: this.fetchCitationsByCas(cas, citationCache),
        pictograms: this.fetchPictogramsByCas(cas, pictogramCache),
        prevention,
        ppe,
        functions,
        occurrences: occByCas.get(cas) ?? [],
      };
    });

    // 4. Related products sharing tracked ingredients (exact overlap CTE contract)
    const safeRelatedPage = Math.max(1, Math.floor(relatedPage));
    const relatedOffset = (safeRelatedPage - 1) * this.pageSize;

    const relatedTotal = runScalarNum(
      this.db,
      `WITH overlap AS (
         SELECT b.product_id
         FROM membership a
         JOIN membership b ON b.cas = a.cas
         WHERE a.product_id = ? AND b.product_id <> a.product_id
         GROUP BY b.product_id
       )
       SELECT COUNT(*) FROM overlap`,
      [productId],
    );

    const relatedRows = runAll(
      this.db,
      `WITH overlap AS (
         SELECT b.product_id, COUNT(*) shared_count, GROUP_CONCAT(b.cas, '|') shared_cas
         FROM membership a
         JOIN membership b ON b.cas = a.cas
         WHERE a.product_id = ? AND b.product_id <> a.product_id
         GROUP BY b.product_id
       )
       SELECT p.id, p.name, p.source, p.family, p.product_type, o.shared_count, o.shared_cas
       FROM overlap o
       JOIN product p ON p.id = o.product_id
       ORDER BY o.shared_count DESC, p.name, p.id
       LIMIT 30 OFFSET ?`,
      [productId, relatedOffset],
    );

    const summaryCache = new Map<string, IngredientEffectsSummary>();
    for (const ing of ingredients) {
      summaryCache.set(ing.cas, {
        cas: ing.cas,
        name: ing.name,
        stage1_concern: ing.stage1_concern,
        evidence: ing.evidence,
        pubchem_url: ing.pubchem_url,
        effects: ing.effects,
        citations: ing.citations,
        pictograms: ing.pictograms,
      });
    }

    const relatedProducts: RelatedProductItem[] = relatedRows.map((rr) => {
      const relId = numReq(rr.id);
      const sharedCasList = strReq(rr.shared_cas)
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      const sharedIngredients = sharedCasList.map((cas) => ({
        cas,
        name: casNameMap.get(cas) ?? cas,
      }));
      const relIngredients = this.fetchProductHealthIngredients(
        relId,
        summaryCache,
        citationCache,
        pictogramCache,
      );
      return {
        id: relId,
        name: strReq(rr.name),
        source: strOrNull(rr.source),
        family: strOrNull(rr.family),
        product_type: strOrNull(rr.product_type),
        shared_count: numReq(rr.shared_count),
        sharedIngredients,
        ingredients: relIngredients,
      };
    });

    return {
      product: {
        id: numReq(prodRow.id),
        source: strOrNull(prodRow.source),
        title: strOrNull(prodRow.title),
        subtitle: strOrNull(prodRow.subtitle),
        name: strReq(prodRow.name),
        kind: strOrNull(prodRow.kind),
        category: strOrNull(prodRow.category),
        family: strOrNull(prodRow.family),
        product_type: strOrNull(prodRow.product_type),
        classification: strOrNull(prodRow.classification),
        context: strOrNull(prodRow.context),
      },
      ingredients,
      relatedTotal,
      relatedPage: safeRelatedPage,
      relatedProducts,
    };
  }

  /**
   * Chemical detail page (works even when linked product count is 0, e.g. CAS 444-27-9).
   */
  getChemicalDetail(
    cas: string,
    productsPage = 1,
    personalCareOnly = false,
  ): ChemicalDetail | null {
    const chemRow = runOne(
      this.db,
      `SELECT cas, name, alias, stage1_concern, evidence, record_id,
              pubchem_title, pubchem_url, data_url, agency_urls
       FROM chemical
       WHERE cas = ?`,
      [cas],
    );
    if (!chemRow) return null;

    const summaryCache = new Map<string, IngredientEffectsSummary>();
    const citationCache = new Map<string, CitationRecord[]>();
    const pictogramCache = new Map<string, PictogramRecord[]>();

    const summary = this.fetchChemicalHealthSummary(
      cas,
      summaryCache,
      citationCache,
      pictogramCache,
    );

    const aliasRows = runAll(
      this.db,
      `SELECT term, norm, origin
       FROM alias
       WHERE cas = ?
       ORDER BY origin, term`,
      [cas],
    );
    const aliases: AliasRecord[] = aliasRows.map((r) => ({
      term: strReq(r.term),
      norm: strReq(r.norm),
      origin: strReq(r.origin),
    }));

    const prevRows = runAll(
      this.db,
      `SELECT id, cas, kind, heading, body, ref, contributor, source_url, citation
       FROM prevention
       WHERE cas = ?
       ORDER BY kind, heading, id`,
      [cas],
    );
    const prevention: PreventionRecord[] = [];
    const ppe: PreventionRecord[] = [];
    for (const pr of prevRows) {
      const rec: PreventionRecord = {
        id: numReq(pr.id),
        cas: strReq(pr.cas),
        kind: strReq(pr.kind),
        heading: strReq(pr.heading),
        body: strReq(pr.body),
        ref: numOrNull(pr.ref),
        contributor: strOrNull(pr.contributor),
        source_url: strOrNull(pr.source_url),
        citation: strOrNull(pr.citation),
      };
      if (rec.kind === 'ppe') ppe.push(rec);
      else prevention.push(rec);
    }

    const fnRows = runAll(
      this.db,
      `SELECT cas, heading, function, contributor, source_url
       FROM functions
       WHERE cas = ?
       ORDER BY heading, function`,
      [cas],
    );
    const functions: ChemicalFunctionRecord[] = fnRows.map((fr) => ({
      cas: strReq(fr.cas),
      heading: strReq(fr.heading),
      function: strReq(fr.function),
      contributor: strOrNull(fr.contributor),
      source_url: strOrNull(fr.source_url),
    }));

    // Reverse membership lookup for associated products
    const safePage = Math.max(1, Math.floor(productsPage));
    const offset = (safePage - 1) * this.pageSize;
    const filterSql = personalCareOnly
      ? " AND instr(lower(coalesce(p.category, '')), 'personal care') > 0"
      : '';

    const productTotal = runScalarNum(
      this.db,
      `SELECT COUNT(*)
       FROM membership m
       JOIN product p ON p.id = m.product_id
       WHERE m.cas = ?${filterSql}`,
      [cas],
    );

    const productRows = runAll(
      this.db,
      `SELECT p.id, p.source, p.title, p.subtitle, p.name, p.kind,
              p.category, p.family, p.product_type, p.classification
       FROM membership m
       JOIN product p ON p.id = m.product_id
       WHERE m.cas = ?${filterSql}
       ORDER BY p.name, p.id
       LIMIT ? OFFSET ?`,
      [cas, this.pageSize, offset],
    );

    const products: ProductSummary[] = productRows.map((r) => {
      const pid = numReq(r.id);
      const ings = this.fetchProductHealthIngredients(
        pid,
        summaryCache,
        citationCache,
        pictogramCache,
      );
      return {
        id: pid,
        source: strOrNull(r.source),
        title: strOrNull(r.title),
        subtitle: strOrNull(r.subtitle),
        name: strReq(r.name),
        kind: strOrNull(r.kind),
        category: strOrNull(r.category),
        family: strOrNull(r.family),
        product_type: strOrNull(r.product_type),
        classification: strOrNull(r.classification),
        trackedIngredientCount: ings.length,
        ingredients: ings,
      };
    });

    const literatureCount = runScalarNum(
      this.db,
      'SELECT COUNT(*) FROM hit WHERE scope = ?',
      [cas],
    );

    return {
      chemical: {
        cas: strReq(chemRow.cas),
        name: strReq(chemRow.name),
        alias: strOrNull(chemRow.alias),
        stage1_concern: strOrNull(chemRow.stage1_concern),
        evidence: strOrNull(chemRow.evidence),
        record_id: strOrNull(chemRow.record_id),
        pubchem_title: strOrNull(chemRow.pubchem_title),
        pubchem_url: strOrNull(chemRow.pubchem_url),
        data_url: strOrNull(chemRow.data_url),
        agency_urls: strOrNull(chemRow.agency_urls),
      },
      aliases,
      pictograms: summary?.pictograms ?? [],
      effects: summary?.effects ?? [],
      prevention,
      ppe,
      functions,
      citations: summary?.citations ?? [],
      productTotal,
      productPage: safePage,
      products,
      literatureCount,
    };
  }

  /**
   * Loads literature on demand for a CAS or for general reading (scope = 'context').
   * Never reads paper.record_json or paper.abstract_json.
   */
  getLiteratureByScope(scope: string): LiteratureResponse {
    const runRow = runOne(
      this.db,
      'SELECT scope, query, n, warnings FROM search_run WHERE scope = ?',
      [scope],
    );

    const hitRows = runAll(
      this.db,
      `SELECT h.scope, h.pmid, h.basis, h.review,
              p.title, p.pub_date, p.journal, p.url
       FROM hit h
       JOIN paper p ON p.pmid = h.pmid
       WHERE h.scope = ?
       ORDER BY p.pub_date DESC, p.pmid`,
      [scope],
    );

    const hits: LiteratureHit[] = hitRows.map((r) => ({
      scope: strReq(r.scope),
      pmid: strReq(r.pmid),
      basis: strOrNull(r.basis),
      review: strOrNull(r.review),
      title: strReq(r.title),
      pub_date: strOrNull(r.pub_date),
      journal: strOrNull(r.journal),
      url: strOrNull(r.url),
    }));

    return {
      scope,
      query: runRow ? strOrNull(runRow.query) : null,
      totalHits: hits.length,
      warnings: runRow ? strOrNull(runRow.warnings) : null,
      hits,
    };
  }

  /**
   * Lists all 50 tracked chemicals with their coverage summary (used on About / Index).
   */
  getTrackedChemicalCoverage(): Array<{
    cas: string;
    name: string;
    products: number;
    icons: number;
    ppe: number;
    prevention: number;
    functions: number;
    health: number;
    papers: number;
  }> {
    const rows = runAll(
      this.db,
      'SELECT cas, name, products, icons, ppe, prevention, functions, health, papers FROM coverage ORDER BY name, cas',
    );
    return rows.map((r) => ({
      cas: strReq(r.cas),
      name: strReq(r.name),
      products: numReq(r.products),
      icons: numReq(r.icons),
      ppe: numReq(r.ppe),
      prevention: numReq(r.prevention),
      functions: numReq(r.functions),
      health: numReq(r.health),
      papers: numReq(r.papers),
    }));
  }
}
