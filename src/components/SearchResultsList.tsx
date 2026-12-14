import React from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { APP_CONFIG, REQUIRED_NOTICES } from '../config/datasetConfig';
import type {
  DatasetInfo,
  EffectSearchResult,
  FunctionSearchResult,
  IngredientSearchResult,
  PaginatedResponse,
  ProductSummary,
  SearchMode,
} from '../types/salon';
import { InlineIngredientEffectsRow } from './EffectsPanel';
import { ExternalLink } from './ExternalLink';
import { PictogramStrip } from './PictogramStrip';

export type SearchResultsPayload =
  | { mode: 'product' | 'use'; data: PaginatedResponse<ProductSummary> }
  | { mode: 'ingredient'; data: PaginatedResponse<IngredientSearchResult> }
  | { mode: 'function'; data: PaginatedResponse<FunctionSearchResult> }
  | { mode: 'effect'; data: PaginatedResponse<EffectSearchResult> };

interface SearchResultsListProps {
  query: string;
  mode: SearchMode;
  results: SearchResultsPayload | null;
  loading: boolean;
  error: string | null;
  personalCareOnly: boolean;
  datasetInfo: DatasetInfo;
  iconDataUrls: Record<string, string>;
  onSelectProduct: (productId: number) => void;
  onSelectChemical: (cas: string) => void;
  onChangePage: (page: number) => void;
  onResetSearch: () => void;
  onClearPersonalCare: () => void;
  onAttachKit: () => void;
}

export const SearchResultsList: React.FC<SearchResultsListProps> = ({
  query,
  mode,
  results,
  loading,
  error,
  personalCareOnly,
  datasetInfo,
  iconDataUrls,
  onSelectProduct,
  onSelectChemical,
  onChangePage,
  onResetSearch,
  onClearPersonalCare,
  onAttachKit,
}) => {
  if (error) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-[#D9A7A2] bg-[#FFF5F5] p-5 space-y-2"
      >
        <p className="text-sm font-semibold text-[#8C2318]">
          Unable to run search
        </p>
        <p className="text-sm text-[#5C1710]">{error}</p>
        <button
          type="button"
          onClick={onResetSearch}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D9A7A2] bg-white text-xs font-medium text-[#8C2318] hover:bg-[#FFF5F5]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset search</span>
        </button>
      </div>
    );
  }

  if (loading && !results) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-[#E5E0D6] bg-white p-6 text-sm text-[#4C5760]"
      >
        Searching local database…
      </div>
    );
  }

  if (!results) return null;

  const { data } = results;
  const totalPages = Math.max(1, Math.ceil(data.total / APP_CONFIG.pageSize));
  const startItem = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const endItem = Math.min(data.total, data.page * data.pageSize);

  // Empty / No matches state (never uses a green checkmark!)
  if (data.items.length === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-[#E5E0D6] bg-white p-6 space-y-4"
      >
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-[#182026]">
            {REQUIRED_NOTICES.noMatch}
          </h2>
          <p className="text-sm text-[#4C5760]">
            {REQUIRED_NOTICES.noSafetyClaim}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {personalCareOnly && (mode === 'product' || mode === 'use') && (
            <button
              type="button"
              onClick={onClearPersonalCare}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#0F5A5F] text-sm font-medium text-white hover:bg-[#0B4549]"
            >
              Show all categories (turn off Personal care filter)
            </button>
          )}
          <button
            type="button"
            onClick={onResetSearch}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset search</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Search results" className="space-y-4">
      {/* Results status header */}
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[#4C5760]"
      >
        <p className="tabular-nums">
          Showing <strong className="text-[#182026]">{startItem}</strong>–
          <strong className="text-[#182026]">{endItem}</strong> of{' '}
          <strong className="text-[#182026]">
            {data.total.toLocaleString()}
          </strong>{' '}
          {results.mode === 'product' || results.mode === 'use'
            ? data.total === 1
              ? 'product record'
              : 'product records'
            : data.total === 1
              ? 'tracked chemical'
              : 'tracked chemicals'}{' '}
          for “{query.trim()}”
          {loading ? ' · Updating…' : ''}
        </p>
        <p>All reported effects shown · {REQUIRED_NOTICES.countsNote}</p>
      </div>

      {/* Mode-specific disclaimer for Chemical function */}
      {results.mode === 'function' && (
        <div className="rounded-lg border border-[#E4C79B] bg-[#FDF6EC] px-4 py-3 text-xs text-[#6B3F0E]">
          <strong>Important:</strong> {REQUIRED_NOTICES.functionDisclaimer}
        </div>
      )}

      {/* Mode-specific note for Health effect */}
      {results.mode === 'effect' && (
        <div className="rounded-lg border border-[#D8D1C5] bg-white px-4 py-3 text-xs text-[#4C5760]">
          Matching chemicals are shown with the passage that matched “
          <strong className="text-[#182026]">{query.trim()}</strong>” along with{' '}
          <strong className="text-[#182026]">
            all other recorded health and hazard statements
          </strong>{' '}
          for each chemical.
        </div>
      )}

      {/* PRODUCT & PRODUCT USE RESULTS */}
      {(results.mode === 'product' || results.mode === 'use') && (
        <ul className="space-y-4">
          {results.data.items.map((prod) => {
            const detailLine = [
              prod.source ? `Source: ${prod.source}` : null,
              prod.category,
              prod.family && prod.family !== prod.category ? prod.family : null,
              prod.product_type && prod.product_type !== prod.family
                ? prod.product_type
                : null,
              prod.classification,
              `Record #${prod.id}`,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <li
                key={prod.id}
                className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-base sm:text-lg font-semibold text-[#182026] leading-snug">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(prod.id)}
                        className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                      >
                        {prod.name}
                      </button>
                    </h2>

                    {prod.subtitle && (
                      <p className="text-sm text-[#374151]">{prod.subtitle}</p>
                    )}

                    {prod.title &&
                      prod.title.trim().toLowerCase() !==
                        prod.name.trim().toLowerCase() && (
                        <p className="text-xs text-[#4C5760]">
                          <span className="font-medium text-[#182026]">
                            Document title:{' '}
                          </span>
                          {prod.title}
                        </p>
                      )}

                    <p className="text-xs text-[#4C5760]">{detailLine}</p>
                  </div>

                  <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                    <span className="text-xs font-medium text-[#182026] tabular-nums">
                      {prod.trackedIngredientCount}{' '}
                      {prod.trackedIngredientCount === 1
                        ? 'tracked ingredient'
                        : 'tracked ingredients'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectProduct(prod.id)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EEF6F6] text-xs font-medium text-[#0F5A5F] hover:bg-[#DFEEEE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                    >
                      Open product details
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-[#6B3F0E]">
                  Snapshot source record only — formulation may have changed;
                  check current label and SDS.
                </p>

                {/* All tracked ingredients & inline complete findings disclosure */}
                <div className="space-y-3 border-t border-[#ECE7DF] pt-3">
                  {prod.ingredients.map((ing) => (
                    <InlineIngredientEffectsRow
                      key={`${prod.id}-${ing.cas}`}
                      ingredient={ing}
                      onSelectChemical={onSelectChemical}
                    />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* INGREDIENT RESULTS (grouped strictly by CAS) */}
      {results.mode === 'ingredient' && (
        <ul className="space-y-4">
          {results.data.items.map((chem) => (
            <li
              key={chem.cas}
              className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base sm:text-lg font-semibold text-[#182026]">
                    <button
                      type="button"
                      onClick={() => onSelectChemical(chem.cas)}
                      className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                    >
                      {chem.name}
                    </button>
                  </h2>
                  <p className="text-xs text-[#4C5760] font-mono tabular-nums">
                    CAS {chem.cas}
                    <span className="font-sans">
                      {' '}
                      · {chem.productCount.toLocaleString()}{' '}
                      {chem.productCount === 1
                        ? 'linked product'
                        : 'linked products'}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectChemical(chem.cas)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EEF6F6] text-xs font-medium text-[#0F5A5F] hover:bg-[#DFEEEE] shrink-0"
                >
                  Open ingredient &amp; products
                </button>
              </div>

              {/* Matched synonym/term and origin */}
              {chem.matchedTerms.length > 0 && (
                <div className="text-xs text-[#4C5760] bg-[#FAF8F4] border border-[#ECE7DF] rounded-lg px-3 py-2 space-y-1">
                  <div className="font-semibold text-[#182026]">
                    Matched terms
                  </div>
                  <ul className="space-y-0.5">
                    {chem.matchedTerms.map((mt, idx) => (
                      <li key={`${mt.origin}-${mt.term}-${idx}`}>
                        <span className="text-[#182026]">{mt.term}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Origin: {mt.origin}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <PictogramStrip
                pictograms={chem.pictograms}
                iconDataUrls={iconDataUrls}
                importMode={datasetInfo.importMode}
                compact
                onAttachKit={onAttachKit}
              />

              <InlineIngredientEffectsRow
                ingredient={{
                  cas: chem.cas,
                  name: chem.name,
                  stage1_concern: chem.stage1_concern,
                  evidence: chem.evidence,
                  pubchem_url: chem.pubchem_url,
                  effects: chem.effects,
                  citations: chem.citations,
                  pictograms: chem.pictograms,
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {/* CHEMICAL FUNCTION RESULTS */}
      {results.mode === 'function' && (
        <ul className="space-y-4">
          {results.data.items.map((item) => (
            <li
              key={item.cas}
              className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base sm:text-lg font-semibold text-[#182026]">
                    <button
                      type="button"
                      onClick={() => onSelectChemical(item.cas)}
                      className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42]"
                    >
                      {item.name}
                    </button>
                  </h2>
                  <p className="text-xs text-[#4C5760] font-mono tabular-nums">
                    CAS {item.cas}
                    <span className="font-sans">
                      {' '}
                      · {item.productCount.toLocaleString()} associated{' '}
                      {item.productCount === 1 ? 'product' : 'products'}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectChemical(item.cas)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EEF6F6] text-xs font-medium text-[#0F5A5F] hover:bg-[#DFEEEE] shrink-0"
                >
                  View chemical &amp; products
                </button>
              </div>

              <div className="rounded-lg border border-[#ECE7DF] bg-[#FAF8F4] px-3.5 py-2.5 space-y-2">
                <div className="text-xs font-semibold text-[#182026]">
                  Matching reported functions ({item.matchedFunctions.length})
                </div>
                <ul className="space-y-1.5 text-xs">
                  {item.matchedFunctions.map((fn, idx) => (
                    <li key={`${fn.heading}-${idx}`} className="space-y-0.5">
                      <div className="text-[#182026]">{fn.function}</div>
                      <div className="text-[#4C5760]">
                        {fn.heading}
                        {fn.contributor && (
                          <>
                            <span aria-hidden="true"> · </span>
                            {fn.source_url ? (
                              <ExternalLink href={fn.source_url}>
                                {fn.contributor}
                              </ExternalLink>
                            ) : (
                              <span>{fn.contributor}</span>
                            )}
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <InlineIngredientEffectsRow
                ingredient={{
                  cas: item.cas,
                  name: item.name,
                  stage1_concern: item.stage1_concern,
                  evidence: item.evidence,
                  pubchem_url: item.pubchem_url,
                  effects: item.effects,
                  citations: item.citations,
                  pictograms: item.pictograms,
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {/* HEALTH EFFECT RESULTS */}
      {results.mode === 'effect' && (
        <ul className="space-y-4">
          {results.data.items.map((item) => (
            <li
              key={item.cas}
              className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base sm:text-lg font-semibold text-[#182026]">
                    <button
                      type="button"
                      onClick={() => onSelectChemical(item.cas)}
                      className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42]"
                    >
                      {item.name}
                    </button>
                  </h2>
                  <p className="text-xs text-[#4C5760] font-mono tabular-nums">
                    CAS {item.cas}
                    <span className="font-sans">
                      {' '}
                      · {item.productCount.toLocaleString()} linked{' '}
                      {item.productCount === 1 ? 'product' : 'products'}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectChemical(item.cas)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EEF6F6] text-xs font-medium text-[#0F5A5F] hover:bg-[#DFEEEE] shrink-0"
                >
                  Open chemical &amp; linked products
                </button>
              </div>

              {/* Matching passages */}
              {item.matchedPassages.length > 0 && (
                <div className="rounded-lg border border-[#E4C79B] bg-[#FDF6EC] px-3.5 py-2.5 space-y-2">
                  <div className="text-xs font-semibold text-[#7A440A]">
                    Matching passages ({item.matchedPassages.length})
                  </div>
                  <ul className="space-y-2 text-xs">
                    {item.matchedPassages.slice(0, 4).map((mp, idx) => (
                      <li key={`${mp.id ?? 'note'}-${idx}`} className="space-y-0.5">
                        <div className="font-medium text-[#182026]">
                          {mp.heading}
                        </div>
                        <p className="text-[#374151] leading-relaxed">
                          {mp.body}
                        </p>
                        {mp.contributor && (
                          <div className="text-[#4C5760]">
                            Source:{' '}
                            {mp.source_url ? (
                              <ExternalLink href={mp.source_url}>
                                {mp.contributor}
                              </ExternalLink>
                            ) : (
                              <span>{mp.contributor}</span>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                    {item.matchedPassages.length > 4 && (
                      <li className="text-[#6B3F0E]">
                        + {item.matchedPassages.length - 4} additional matching
                        passages included in all statements below.
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* ALL recorded findings for this chemical (including non-matching findings!) */}
              <InlineIngredientEffectsRow
                ingredient={{
                  cas: item.cas,
                  name: item.name,
                  stage1_concern: item.stage1_concern,
                  evidence: item.evidence,
                  pubchem_url: item.pubchem_url,
                  effects: item.effects,
                  citations: item.citations,
                  pictograms: item.pictograms,
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <nav
          aria-label="Search results pagination"
          className="flex items-center justify-between gap-4 pt-2"
        >
          <button
            type="button"
            disabled={data.page <= 1 || loading}
            onClick={() => onChangePage(data.page - 1)}
            className="inline-flex items-center gap-1 min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <span className="text-xs text-[#4C5760] tabular-nums">
            Page {data.page} of {totalPages}
          </span>

          <button
            type="button"
            disabled={data.page >= totalPages || loading}
            onClick={() => onChangePage(data.page + 1)}
            className="inline-flex items-center gap-1 min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  );
};
