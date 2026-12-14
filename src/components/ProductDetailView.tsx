import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Printer,
} from 'lucide-react';
import { APP_CONFIG, REQUIRED_NOTICES } from '../config/datasetConfig';
import { parseAgencyUrls } from '../lib/normalize';
import type { DatasetInfo, ProductDetail } from '../types/salon';
import { GroupedEffectsList, InlineIngredientEffectsRow } from './EffectsPanel';
import { EvidenceSummary } from './EvidenceLegend';
import { ExternalLink } from './ExternalLink';
import { PictogramStrip } from './PictogramStrip';
import { PreventionPpeSection } from './PreventionPpeSection';

interface ProductDetailViewProps {
  detail: ProductDetail;
  datasetInfo: DatasetInfo;
  iconDataUrls: Record<string, string>;
  onBack: () => void;
  onSelectChemical: (cas: string) => void;
  onSelectProduct: (productId: number) => void;
  onChangeRelatedPage: (page: number) => void;
  onAttachKit: () => void;
  loadingRelated: boolean;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  detail,
  datasetInfo,
  iconDataUrls,
  onBack,
  onSelectChemical,
  onSelectProduct,
  onChangeRelatedPage,
  onAttachKit,
  loadingRelated,
}) => {
  const { product, ingredients, relatedProducts, relatedTotal, relatedPage } =
    detail;
  const relatedTotalPages = Math.max(
    1,
    Math.ceil(relatedTotal / APP_CONFIG.pageSize),
  );

  const metaParts: string[] = [];
  if (product.source) metaParts.push(`Source: ${product.source}`);
  if (product.category) metaParts.push(product.category);
  if (product.family && product.family !== product.category)
    metaParts.push(product.family);
  if (product.product_type && product.product_type !== product.family)
    metaParts.push(product.product_type);
  if (product.classification) metaParts.push(product.classification);

  return (
    <article className="space-y-8" aria-labelledby="product-detail-heading">
      {/* Compact Header */}
      <header className="space-y-4 border-b border-[#E5E0D6] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 -ml-3 rounded-lg text-sm font-medium text-[#0F5A5F] hover:bg-[#EEF6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to results</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            <Printer className="h-4 w-4 text-[#0F5A5F]" aria-hidden="true" />
            <span>Print summary</span>
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[#4C5760] tabular-nums">
            Snapshot record #{product.id}
            {product.kind ? ` · ${product.kind}` : ''}
            {' · '}
            {ingredients.length}{' '}
            {ingredients.length === 1
              ? 'tracked ingredient'
              : 'tracked ingredients'}
          </p>

          <h1
            id="product-detail-heading"
            className="text-2xl sm:text-3xl font-semibold text-[#182026] tracking-tight leading-snug"
            style={{ textWrap: 'balance' }}
          >
            {product.name}
          </h1>

          {product.subtitle && (
            <p className="text-base text-[#374151]">{product.subtitle}</p>
          )}

          {product.title &&
            product.title.trim().toLowerCase() !==
              product.name.trim().toLowerCase() && (
              <p className="text-sm text-[#4C5760]">
                <span className="font-medium text-[#182026]">
                  Source document title:{' '}
                </span>
                {product.title}
              </p>
            )}

          {metaParts.length > 0 && (
            <p className="text-sm text-[#4C5760]">{metaParts.join(' · ')}</p>
          )}
        </div>

        {/* Formulation & snapshot reminder */}
        <div className="rounded-lg border border-[#E4C79B] bg-[#FDF6EC] px-4 py-3 text-xs text-[#6B3F0E] space-y-1">
          <p className="font-medium">{REQUIRED_NOTICES.trackedOnly}</p>
          <p>
            Snapshot date: {datasetInfo.snapshotDate}. Product record IDs
            identify source-specific entries in this snapshot only and may
            reflect an older formulation. {REQUIRED_NOTICES.noSafetyClaim}
          </p>
        </div>

        {/* Section jump anchors */}
        <nav
          aria-label="Product sections"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-sm print:hidden"
        >
          <a
            href="#section-tracked-ingredients"
            className="min-h-[40px] inline-flex items-center text-[#0F5A5F] underline underline-offset-4 hover:text-[#0A3E42]"
          >
            1. Tracked ingredients
          </a>
          <a
            href="#section-reported-effects"
            className="min-h-[40px] inline-flex items-center text-[#0F5A5F] underline underline-offset-4 hover:text-[#0A3E42]"
          >
            2. All reported effects
          </a>
          <a
            href="#section-prevention-ppe"
            className="min-h-[40px] inline-flex items-center text-[#0F5A5F] underline underline-offset-4 hover:text-[#0A3E42]"
          >
            3. Prevention &amp; PPE
          </a>
          <a
            href="#section-shared-products"
            className="min-h-[40px] inline-flex items-center text-[#0F5A5F] underline underline-offset-4 hover:text-[#0A3E42]"
          >
            4. Shared-ingredient products ({relatedTotal.toLocaleString()})
          </a>
          <a
            href="#section-sources"
            className="min-h-[40px] inline-flex items-center text-[#0F5A5F] underline underline-offset-4 hover:text-[#0A3E42]"
          >
            5. Sources
          </a>
        </nav>
      </header>

      {/* SECTION 1: Tracked ingredients */}
      <section
        id="section-tracked-ingredients"
        aria-labelledby="heading-tracked-ingredients"
        className="space-y-4 scroll-mt-20"
      >
        <div className="space-y-1">
          <h2
            id="heading-tracked-ingredients"
            className="text-xl font-semibold text-[#182026]"
          >
            Tracked ingredients ({ingredients.length})
          </h2>
          <p className="text-xs text-[#4C5760]">
            {REQUIRED_NOTICES.pictogramDisclaimer}
          </p>
        </div>

        {ingredients.length === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No tracked ingredients are linked to this product record in this
            snapshot.
          </p>
        ) : (
          <div className="space-y-4">
            {ingredients.map((ing) => (
              <div
                key={ing.cas}
                className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-lg font-semibold text-[#182026]">
                      <button
                        type="button"
                        onClick={() => onSelectChemical(ing.cas)}
                        className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                      >
                        {ing.name}
                      </button>
                    </h3>
                    <p className="text-xs text-[#4C5760] font-mono tabular-nums">
                      CAS {ing.cas}
                      {ing.membershipRecords > 1 && (
                        <span className="font-sans">
                          {' '}
                          · {ing.membershipRecords} source occurrence rows
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs print:hidden">
                    <a
                      href={`#effects-${ing.cas}`}
                      className="min-h-[40px] inline-flex items-center px-3 py-1.5 rounded-lg border border-[#D8D1C5] text-[#182026] hover:bg-[#FAF8F4]"
                    >
                      Jump to effects ({ing.effects.length})
                    </a>
                    <button
                      type="button"
                      onClick={() => onSelectChemical(ing.cas)}
                      className="min-h-[40px] inline-flex items-center px-3 py-1.5 rounded-lg bg-[#EEF6F6] text-[#0F5A5F] font-medium hover:bg-[#DFEEEE]"
                    >
                      Open ingredient page
                    </button>
                  </div>
                </div>

                {/* Upfront pictograms per tracked chemical */}
                <PictogramStrip
                  pictograms={ing.pictograms}
                  iconDataUrls={iconDataUrls}
                  importMode={datasetInfo.importMode}
                  onAttachKit={onAttachKit}
                />

                {/* Stage 1 review note, evidence categories, and citations */}
                <EvidenceSummary
                  evidence={ing.evidence}
                  stage1Concern={ing.stage1_concern}
                  citations={ing.citations}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: All reported effects grouped by ingredient */}
      <section
        id="section-reported-effects"
        aria-labelledby="heading-reported-effects"
        className="space-y-5 scroll-mt-20 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-reported-effects"
            className="text-xl font-semibold text-[#182026]"
          >
            All reported effects grouped by ingredient
          </h2>
          <p className="text-xs text-[#4C5760]">
            Showing all recorded health and GHS hazard statements in this
            snapshot with equal priority. {REQUIRED_NOTICES.countsNote}
          </p>
        </div>

        {ingredients.length === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No tracked ingredients to display effects for.
          </p>
        ) : (
          <div className="space-y-6">
            {ingredients.map((ing) => (
              <div
                key={ing.cas}
                id={`effects-${ing.cas}`}
                className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-4 scroll-mt-20"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECE7DF] pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#182026]">
                      {ing.name}{' '}
                      <span className="font-mono text-xs font-normal text-[#4C5760]">
                        (CAS {ing.cas})
                      </span>
                    </h3>
                  </div>
                  <span className="text-xs text-[#4C5760] tabular-nums">
                    {ing.effects.length}{' '}
                    {ing.effects.length === 1
                      ? 'recorded annotation'
                      : 'recorded annotations'}
                  </span>
                </div>

                <GroupedEffectsList
                  effects={ing.effects}
                  pubchemUrl={ing.pubchem_url}
                  chemicalName={ing.name}
                  cas={ing.cas}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 3: Prevention and PPE references */}
      <section
        id="section-prevention-ppe"
        aria-labelledby="heading-prevention-ppe"
        className="space-y-5 scroll-mt-20 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-prevention-ppe"
            className="text-xl font-semibold text-[#182026]"
          >
            Prevention and PPE references
          </h2>
          <p className="text-xs text-[#4C5760]">
            Source-specific prevention statements are listed separately from
            professional-review PPE quotations. Always follow the current
            product Safety Data Sheet (Sections 2 and 8).
          </p>
        </div>

        <div className="space-y-6">
          {ingredients.map((ing) => (
            <div
              key={ing.cas}
              className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-[#182026] border-b border-[#ECE7DF] pb-2">
                {ing.name}{' '}
                <span className="font-mono text-xs font-normal text-[#4C5760]">
                  (CAS {ing.cas})
                </span>
              </h3>
              <PreventionPpeSection
                chemicalName={ing.name}
                cas={ing.cas}
                pubchemUrl={ing.pubchem_url}
                prevention={ing.prevention}
                ppe={ing.ppe}
              />
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 4: Other products with shared tracked ingredients */}
      <section
        id="section-shared-products"
        aria-labelledby="heading-shared-products"
        className="space-y-4 scroll-mt-20 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-shared-products"
            className="text-xl font-semibold text-[#182026]"
          >
            Other products with shared tracked ingredients (
            <span className="tabular-nums">
              {relatedTotal.toLocaleString()}
            </span>
            )
          </h2>
          <p className="text-xs text-[#4C5760]">
            Listed by exact shared tracked CAS identity in this snapshot, not
            structural similarity. These products are not safer alternatives.
          </p>
        </div>

        {loadingRelated ? (
          <p className="text-sm text-[#4C5760]" role="status">
            Loading related products…
          </p>
        ) : relatedProducts.length === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No other product records in this snapshot share a tracked CAS entry
            with this product.
          </p>
        ) : (
          <div className="space-y-3">
            {relatedProducts.map((rel) => (
              <div
                key={rel.id}
                className="rounded-xl border border-[#E5E0D6] bg-white p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-base font-semibold text-[#182026]">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(rel.id)}
                        className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                      >
                        {rel.name}
                      </button>
                    </h3>
                    <p className="text-xs text-[#4C5760]">
                      {[
                        rel.source ? `Source: ${rel.source}` : null,
                        rel.family,
                        rel.product_type,
                        `Record #${rel.id}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  <span className="text-xs font-medium text-[#0F5A5F] tabular-nums shrink-0">
                    Shares {rel.shared_count}{' '}
                    {rel.shared_count === 1
                      ? 'tracked ingredient'
                      : 'tracked ingredients'}
                  </span>
                </div>

                {/* Exact overlapping tracked ingredients */}
                <p className="text-xs text-[#182026] bg-[#FAF8F4] border border-[#ECE7DF] rounded-lg px-3 py-2">
                  <strong className="font-semibold">
                    Overlapping tracked ingredients:{' '}
                  </strong>
                  {rel.sharedIngredients.map((si, idx) => (
                    <React.Fragment key={si.cas}>
                      {idx > 0 && <span aria-hidden="true"> · </span>}
                      <span>
                        {si.name}{' '}
                        <span className="font-mono text-[#4C5760]">
                          ({si.cas})
                        </span>
                      </span>
                    </React.Fragment>
                  ))}
                </p>

                {/* Complete findings disclosure for every tracked ingredient on this related product */}
                <div className="space-y-2 pt-1">
                  {rel.ingredients.map((ri) => (
                    <InlineIngredientEffectsRow
                      key={`${rel.id}-${ri.cas}`}
                      ingredient={ri}
                      onSelectChemical={onSelectChemical}
                    />
                  ))}
                </div>
              </div>
            ))}

            {/* Pagination for related products */}
            {relatedTotalPages > 1 && (
              <nav
                aria-label="Related products pagination"
                className="flex items-center justify-between gap-4 pt-2 print:hidden"
              >
                <button
                  type="button"
                  disabled={relatedPage <= 1 || loadingRelated}
                  onClick={() => onChangeRelatedPage(relatedPage - 1)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="text-xs text-[#4C5760] tabular-nums">
                  Page {relatedPage} of {relatedTotalPages}
                </span>
                <button
                  type="button"
                  disabled={relatedPage >= relatedTotalPages || loadingRelated}
                  onClick={() => onChangeRelatedPage(relatedPage + 1)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </div>
        )}
      </section>

      {/* SECTION 5: Sources and occurrence provenance */}
      <section
        id="section-sources"
        aria-labelledby="heading-sources"
        className="space-y-5 scroll-mt-20 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-sources"
            className="text-xl font-semibold text-[#182026]"
          >
            Sources and record provenance
          </h2>
          <p className="text-xs text-[#4C5760]">
            Raw composition strings from source rows are shown verbatim and are
            never converted into a dose or percentage.
          </p>
        </div>

        <div className="space-y-5">
          {ingredients.map((ing) => {
            const agencyUrls = parseAgencyUrls(ing.agency_urls);
            return (
              <div
                key={ing.cas}
                className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-4"
              >
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#182026]">
                    {ing.name}{' '}
                    <span className="font-mono text-xs font-normal text-[#4C5760]">
                      (CAS {ing.cas})
                    </span>
                  </h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {ing.pubchem_url && (
                      <ExternalLink href={ing.pubchem_url}>
                        {ing.pubchem_title || 'PubChem compound record'}
                      </ExternalLink>
                    )}
                    {ing.data_url && (
                      <ExternalLink href={ing.data_url}>
                        PubChem data source
                      </ExternalLink>
                    )}
                    {agencyUrls.map((url, idx) => (
                      <ExternalLink key={url} href={url}>
                        Agency reference {idx + 1}
                      </ExternalLink>
                    ))}
                  </div>
                </div>

                {/* Occurrence provenance rows */}
                {ing.occurrences.length > 0 ? (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-[#182026]">
                      Source occurrence rows ({ing.occurrences.length})
                    </h4>
                    <div className="space-y-2">
                      {ing.occurrences.map((occ) => (
                        <div
                          key={occ.source_row}
                          className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5 ${
                            occ.rawCasDiffers
                              ? 'border-[#E4C79B] bg-[#FDF6EC]'
                              : 'border-[#ECE7DF] bg-[#FAF8F4]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[#182026]">
                            <span className="font-mono font-medium tabular-nums">
                              Source row #{occ.source_row}
                            </span>
                            {occ.method && (
                              <span className="text-[#4C5760]">
                                Match method: {occ.method}
                              </span>
                            )}
                          </div>

                          {occ.rawCasDiffers && (
                            <p className="flex items-start gap-1.5 font-medium text-[#7A440A]">
                              <AlertTriangle
                                className="h-3.5 w-3.5 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>
                                Review flag: raw source CAS ({occ.raw_cas})
                                differs from curated CAS ({occ.cas}).
                              </span>
                            </p>
                          )}

                          <div className="text-[#4C5760] flex flex-wrap gap-x-3 gap-y-1">
                            {occ.raw_name && (
                              <span>Raw name: {occ.raw_name}</span>
                            )}
                            {occ.curated_name && (
                              <span>Curated name: {occ.curated_name}</span>
                            )}
                            {occ.raw_cas && (
                              <span className="font-mono">
                                Raw CAS: {occ.raw_cas}
                              </span>
                            )}
                            {occ.dtxsid && (
                              <span className="font-mono">
                                DTXSID: {occ.dtxsid}
                              </span>
                            )}
                            {occ.provisional && (
                              <span>Provisional: {occ.provisional}</span>
                            )}
                          </div>

                          {(occ.min_raw || occ.max_raw || occ.central_raw) && (
                            <div className="text-[#4C5760]">
                              <span className="font-medium text-[#182026]">
                                Raw source composition text (verbatim, not a
                                calculated dose):{' '}
                              </span>
                              {[
                                occ.min_raw ? `min: ${occ.min_raw}` : null,
                                occ.central_raw
                                  ? `central: ${occ.central_raw}`
                                  : null,
                                occ.max_raw ? `max: ${occ.max_raw}` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#4C5760]">
                    No occurrence detail rows recorded for this chemical link.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </article>
  );
};
