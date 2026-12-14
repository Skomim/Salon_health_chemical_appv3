export type SearchMode =
  | 'product'
  | 'ingredient'
  | 'use'
  | 'function'
  | 'effect';

export interface CitationRecord {
  id: number;
  title: string;
  url: string | null;
}

export interface HealthEffectAnnotation {
  id: number;
  cas: string;
  kind: string; // 'health' | 'ghs'
  heading: string;
  body: string;
  ref: number | null;
  contributor: string | null;
  source_url: string | null;
  citation: string | null;
}

export interface PictogramRecord {
  cas: string;
  code: string;
  label: string;
  asset: string | null;
  url: string | null;
}

export interface PreventionRecord {
  id: number;
  cas: string;
  kind: 'prevention' | 'ppe' | string;
  heading: string;
  body: string;
  ref: number | null;
  contributor: string | null;
  source_url: string | null;
  citation: string | null;
}

export interface ChemicalFunctionRecord {
  cas: string;
  heading: string;
  function: string;
  contributor: string | null;
  source_url: string | null;
}

export interface AliasRecord {
  term: string;
  norm: string;
  origin: string;
}

export interface OccurrenceRecord {
  source_row: number;
  product_id: number;
  cas: string;
  method: string | null;
  raw_name: string | null;
  raw_cas: string | null;
  dtxsid: string | null;
  curated_name: string | null;
  provisional: string | null;
  min_raw: string | null;
  max_raw: string | null;
  central_raw: string | null;
  rawCasDiffers: boolean;
}

export interface IngredientEffectsSummary {
  cas: string;
  name: string;
  stage1_concern: string | null;
  evidence: string | null;
  pubchem_url: string | null;
  effects: HealthEffectAnnotation[];
  citations: CitationRecord[];
  pictograms: PictogramRecord[];
}

export interface ProductSummary {
  id: number;
  source: string | null;
  title: string | null;
  subtitle: string | null;
  name: string;
  kind: string | null;
  category: string | null;
  family: string | null;
  product_type: string | null;
  classification: string | null;
  trackedIngredientCount: number;
  ingredients: IngredientEffectsSummary[];
}

export interface IngredientSearchResult {
  cas: string;
  name: string;
  stage1_concern: string | null;
  evidence: string | null;
  pubchem_url: string | null;
  productCount: number;
  matchedTerms: Array<{ term: string; origin: string }>;
  effects: HealthEffectAnnotation[];
  citations: CitationRecord[];
  pictograms: PictogramRecord[];
}

export interface FunctionSearchResult {
  cas: string;
  name: string;
  stage1_concern: string | null;
  evidence: string | null;
  pubchem_url: string | null;
  productCount: number;
  matchedFunctions: ChemicalFunctionRecord[];
  effects: HealthEffectAnnotation[];
  citations: CitationRecord[];
  pictograms: PictogramRecord[];
}

export interface EffectMatchPassage {
  sourceType: 'annotation' | 'stage1_concern';
  id: number | null;
  kind: string | null;
  heading: string;
  body: string;
  contributor: string | null;
  source_url: string | null;
}

export interface EffectSearchResult {
  cas: string;
  name: string;
  stage1_concern: string | null;
  evidence: string | null;
  pubchem_url: string | null;
  productCount: number;
  matchedPassages: EffectMatchPassage[];
  effects: HealthEffectAnnotation[];
  citations: CitationRecord[];
  pictograms: PictogramRecord[];
}

export interface RelatedProductItem {
  id: number;
  name: string;
  source: string | null;
  family: string | null;
  product_type: string | null;
  shared_count: number;
  sharedIngredients: Array<{ cas: string; name: string }>;
  ingredients: IngredientEffectsSummary[];
}

export interface ProductIngredientDetail extends IngredientEffectsSummary {
  alias: string | null;
  record_id: string | null;
  pubchem_title: string | null;
  data_url: string | null;
  agency_urls: string | null;
  membershipRecords: number;
  prevention: PreventionRecord[];
  ppe: PreventionRecord[];
  functions: ChemicalFunctionRecord[];
  occurrences: OccurrenceRecord[];
}

export interface ProductDetail {
  product: {
    id: number;
    source: string | null;
    title: string | null;
    subtitle: string | null;
    name: string;
    kind: string | null;
    category: string | null;
    family: string | null;
    product_type: string | null;
    classification: string | null;
    context: string | null;
  };
  ingredients: ProductIngredientDetail[];
  relatedTotal: number;
  relatedPage: number;
  relatedProducts: RelatedProductItem[];
}

export interface ChemicalDetail {
  chemical: {
    cas: string;
    name: string;
    alias: string | null;
    stage1_concern: string | null;
    evidence: string | null;
    record_id: string | null;
    pubchem_title: string | null;
    pubchem_url: string | null;
    data_url: string | null;
    agency_urls: string | null;
  };
  aliases: AliasRecord[];
  pictograms: PictogramRecord[];
  effects: HealthEffectAnnotation[];
  prevention: PreventionRecord[];
  ppe: PreventionRecord[];
  functions: ChemicalFunctionRecord[];
  citations: CitationRecord[];
  productTotal: number;
  productPage: number;
  products: ProductSummary[];
  literatureCount: number;
}

export interface LiteratureHit {
  scope: string;
  pmid: string;
  basis: string | null;
  review: string | null;
  title: string;
  pub_date: string | null;
  journal: string | null;
  url: string | null;
}

export interface LiteratureResponse {
  scope: string;
  query: string | null;
  totalHits: number;
  warnings: string | null;
  hits: LiteratureHit[];
}

export interface DatasetCounts {
  chemicals: number;
  products: number;
  distinctProductNames: number;
  memberships: number;
  occurrences: number;
  papers: number;
  healthAnnotations: number;
  ghsAnnotations: number;
  totalHealthEffects: number;
  healthEffectChemicals: number;
  pictogramChemicals: number;
  ppeChemicals: number;
}

export interface DatasetInfo {
  sha256: string;
  sourceFilename: string;
  importMode: 'kit' | 'sqlite-only';
  importedAt: string;
  snapshotDate: string;
  metadata: Record<string, string>;
  counts: DatasetCounts;
  iconCount: number;
  persisted: boolean;
  storageMessage: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
