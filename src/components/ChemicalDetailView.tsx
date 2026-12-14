import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Printer,
} from 'lucide-react';
import { APP_CONFIG, REQUIRED_NOTICES } from '../config/datasetConfig';
import { parseAgencyUrls } from '../lib/normalize';
import type {
  ChemicalDetail,
  DatasetInfo,
  LiteratureResponse,
} from '../types/salon';
import { GroupedEffectsList, InlineIngredientEffectsRow } from './EffectsPanel';
import { EvidenceSummary } from './EvidenceLegend';
import { ExternalLink } from './ExternalLink';
import { PictogramStrip } from './PictogramStrip';
import { PreventionPpeSection } from './PreventionPpeSection';

interface ChemicalDetailViewProps {
  detail: ChemicalDetail;
  datasetInfo: DatasetInfo;
  iconDataUrls: Record<string, string>;
  personalCareOnly: boolean;
  onTogglePersonalCare: (next: boolean) => void;
  onBack: () => void;
  onSelectProduct: (productId: number) => void;
  onSelectChemical: (cas: string) => void;
  onChangeProductsPage: (page: number) => void;
  onLoadLiterature: (cas: string) => Promise<LiteratureResponse>;
  onAttachKit: () => void;
  loadingProducts: boolean;
}

export const ChemicalDetailView: React.FC<ChemicalDetailViewProps> = ({
  detail,
  datasetInfo,
  iconDataUrls,
  personalCareOnly,
  onTogglePersonalCare,
  onBack,
  onSelectProduct,
  onSelectChemical,
  onChangeProductsPage,
  onLoadLiterature,
  onAttachKit,
  loadingProducts,
}) => {
  const {
    chemical,
    aliases,
    pictograms,
    effects,
    prevention,
    ppe,
    functions,
    citations,
    productTotal,
    productPage,
    products,
    literatureCount,
  } = detail;

  const [showAllAliases, setShowAllAliases] = useState(false);
  const [literature, setLiterature] = useState<LiteratureResponse | null>(null);
  const [loadingLit, setLoadingLit] = useState(false);
  const [litError, setLitError] = useState<string | null>(null);

  const aliasesByOrigin = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of aliases) {
      const origin = a.origin || 'Other synonyms';
      const arr = map.get(origin) ?? [];
      arr.push(a.term);
      map.set(origin, arr);
    }
    return Array.from(map.entries());
  }, [aliases]);

  const agencyUrls = useMemo(
    () => parseAgencyUrls(chemical.agency_urls),
    [chemical.agency_urls],
  );

  const totalPages = Math.max(1, Math.ceil(productTotal / APP_CONFIG.pageSize));

  const handleFetchLiterature = async () => {
    setLoadingLit(true);
    setLitError(null);
    try {
      const res = await onLoadLiterature(chemical.cas);
      setLiterature(res);
    } catch (err) {
      setLitError(
        err instanceof Error ? err.message : 'Unable to load literature.',
      );
    } finally {
      setLoadingLit(false);
    }
  };

  return (
    <article className="space-y-8" aria-labelledby="chemical-detail-heading">
      {/* Header */}
      <header className="space-y-4 border-b border-[#E5E0D6] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 -ml-3 rounded-lg text-sm font-medium text-[#0F5A5F] hover:bg-[#EEF6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            <Printer className="h-4 w-4 text-[#0F5A5F]" aria-hidden="true" />
            <span>Print chemical sheet</span>
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-mono text-[#4C5760] tabular-nums">
            Tracked chemical · CAS {chemical.cas}
            {chemical.record_id ? ` · PubChem CID ${chemical.record_id}` : ''}
          </p>
          <h1
            id="chemical-detail-heading"
            className="text-2xl sm:text-3xl font-semibold text-[#182026] tracking-tight leading-snug"
            style={{ textWrap: 'balance' }}
          >
            {chemical.name}
          </h1>
          {chemical.pubchem_title &&
            chemical.pubchem_title.toLowerCase() !==
              chemical.name.toLowerCase() && (
              <p className="text-sm text-[#4C5760]">
                PubChem title: {chemical.pubchem_title}
              </p>
            )}
        </div>

        <div className="rounded-lg border border-[#E4C79B] bg-[#FDF6EC] px-4 py-3 text-xs text-[#6B3F0E] space-y-1">
          <p className="font-medium">{REQUIRED_NOTICES.trackedOnly}</p>
          <p>
            Snapshot date: {datasetInfo.snapshotDate}.{' '}
            {REQUIRED_NOTICES.noSafetyClaim}
          </p>
        </div>

        {/* Pictograms upfront */}
        <div className="space-y-2 pt-1">
          <h2 className="text-sm font-semibold text-[#182026]">
            GHS pictograms for CAS {chemical.cas}
          </h2>
          <PictogramStrip
            pictograms={pictograms}
            iconDataUrls={iconDataUrls}
            importMode={datasetInfo.importMode}
            onAttachKit={onAttachKit}
          />
          <p className="text-xs text-[#4C5760]">
            {REQUIRED_NOTICES.pictogramDisclaimer}
          </p>
        </div>

        {/* Stage 1 review note, evidence codes, and citations */}
        <div className="rounded-xl border border-[#E5E0D6] bg-white p-4">
          <EvidenceSummary
            evidence={chemical.evidence}
            stage1Concern={chemical.stage1_concern}
            citations={citations}
          />
        </div>
      </header>

      {/* Synonyms and aliases */}
      <section aria-labelledby="heading-synonyms" className="space-y-3">
        <h2
          id="heading-synonyms"
          className="text-xl font-semibold text-[#182026]"
        >
          Synonyms and label names ({aliases.length})
        </h2>
        {aliasesByOrigin.length === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No additional synonyms recorded in this snapshot.
          </p>
        ) : (
          <div className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-4">
            {aliasesByOrigin.map(([origin, terms]) => {
              const visibleTerms = showAllAliases ? terms : terms.slice(0, 12);
              return (
                <div key={origin} className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#0F5A5F]">
                    {origin}{' '}
                    <span className="font-normal text-[#4C5760] tabular-nums">
                      ({terms.length})
                    </span>
                  </h3>
                  <p className="text-sm text-[#182026] leading-relaxed">
                    {visibleTerms.join(' · ')}
                    {!showAllAliases && terms.length > 12 && (
                      <span className="text-[#4C5760]">
                        {' '}
                        … and {terms.length - 12} more
                      </span>
                    )}
                  </p>
                </div>
              );
            })}
            {aliases.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllAliases((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-lg border border-[#D8D1C5] text-xs font-medium text-[#182026] hover:bg-[#FAF8F4] print:hidden"
              >
                {showAllAliases ? (
                  <>
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    <span>Show fewer synonyms</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    <span>Show all {aliases.length} synonyms</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </section>

      {/* All reported effects */}
      <section
        aria-labelledby="heading-chem-effects"
        className="space-y-4 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-chem-effects"
            className="text-xl font-semibold text-[#182026]"
          >
            All reported health and hazard effects ({effects.length})
          </h2>
          <p className="text-xs text-[#4C5760]">
            {REQUIRED_NOTICES.countsNote}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5">
          <GroupedEffectsList
            effects={effects}
            pubchemUrl={chemical.pubchem_url}
            chemicalName={chemical.name}
            cas={chemical.cas}
          />
        </div>
      </section>

      {/* Prevention and PPE */}
      <section
        aria-labelledby="heading-chem-prevention"
        className="space-y-4 border-t border-[#E5E0D6] pt-8"
      >
        <h2
          id="heading-chem-prevention"
          className="text-xl font-semibold text-[#182026]"
        >
          Prevention and PPE references
        </h2>
        <div className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5">
          <PreventionPpeSection
            chemicalName={chemical.name}
            cas={chemical.cas}
            pubchemUrl={chemical.pubchem_url}
            prevention={prevention}
            ppe={ppe}
          />
        </div>
      </section>

      {/* Reported chemical functions */}
      <section
        aria-labelledby="heading-chem-functions"
        className="space-y-3 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-chem-functions"
            className="text-xl font-semibold text-[#182026]"
          >
            Reported chemical functions ({functions.length})
          </h2>
          <p className="text-xs text-[#6B3F0E] bg-[#FDF6EC] border border-[#E4C79B] rounded-lg px-3 py-2">
            {REQUIRED_NOTICES.functionDisclaimer}
          </p>
        </div>

        {functions.length === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No reported chemical function entries recorded for this chemical in
            this dataset.
          </p>
        ) : (
          <ul className="rounded-xl border border-[#E5E0D6] bg-white divide-y divide-[#ECE7DF]">
            {functions.map((fn, idx) => (
              <li key={`${fn.heading}-${idx}`} className="p-4 space-y-1">
                <div className="text-sm font-medium text-[#182026]">
                  {fn.function}
                </div>
                <div className="text-xs text-[#4C5760] flex flex-wrap gap-x-2 gap-y-1">
                  <span>{fn.heading}</span>
                  {fn.contributor && (
                    <>
                      <span aria-hidden="true">·</span>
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
        )}
      </section>

      {/* Products listing this chemical (reverse membership lookup) */}
      <section
        aria-labelledby="heading-chem-products"
        className="space-y-4 border-t border-[#E5E0D6] pt-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2
              id="heading-chem-products"
              className="text-xl font-semibold text-[#182026]"
            >
              Products listing this tracked ingredient (
              <span className="tabular-nums">
                {productTotal.toLocaleString()}
              </span>
              )
            </h2>
            <p className="text-xs text-[#4C5760]">
              Source-specific product records linked to CAS {chemical.cas} in
              this snapshot.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-lg border border-[#D8D1C5] bg-white text-xs font-medium text-[#182026] cursor-pointer print:hidden">
            <input
              type="checkbox"
              checked={personalCareOnly}
              onChange={(e) => onTogglePersonalCare(e.target.checked)}
              className="h-4 w-4 accent-[#0F5A5F]"
            />
            <span>Personal care only</span>
          </label>
        </div>

        {loadingProducts ? (
          <p className="text-sm text-[#4C5760]" role="status">
            Loading products…
          </p>
        ) : products.length === 0 ? (
          <div className="rounded-xl border border-[#E5E0D6] bg-white p-5 text-sm text-[#4C5760] space-y-1">
            <p className="font-medium text-[#182026]">
              No linked products in this snapshot
              {personalCareOnly ? ' matching the Personal care filter' : ''}.
            </p>
            <p className="text-xs">
              This tracked Stage 1 chemical record remains available even when
              no Stage 2 product records are linked.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {products.map((prod) => (
              <div
                key={prod.id}
                className="rounded-xl border border-[#E5E0D6] bg-white p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-base font-semibold text-[#182026]">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(prod.id)}
                        className="text-left text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                      >
                        {prod.name}
                      </button>
                    </h3>
                    {prod.subtitle && (
                      <p className="text-xs text-[#374151]">{prod.subtitle}</p>
                    )}
                    <p className="text-xs text-[#4C5760]">
                      {[
                        prod.source ? `Source: ${prod.source}` : null,
                        prod.category,
                        prod.family && prod.family !== prod.category
                          ? prod.family
                          : null,
                        prod.product_type,
                        `Record #${prod.id}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <span className="text-xs text-[#4C5760] tabular-nums shrink-0">
                    {prod.trackedIngredientCount} tracked{' '}
                    {prod.trackedIngredientCount === 1
                      ? 'ingredient'
                      : 'ingredients'}
                  </span>
                </div>

                <div className="space-y-2 pt-1">
                  {prod.ingredients.map((ing) => (
                    <InlineIngredientEffectsRow
                      key={`${prod.id}-${ing.cas}`}
                      ingredient={ing}
                      onSelectChemical={onSelectChemical}
                    />
                  ))}
                </div>
              </div>
            ))}

            {totalPages > 1 && (
              <nav
                aria-label="Chemical products pagination"
                className="flex items-center justify-between gap-4 pt-2 print:hidden"
              >
                <button
                  type="button"
                  disabled={productPage <= 1 || loadingProducts}
                  onClick={() => onChangeProductsPage(productPage - 1)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#182026] hover:bg-[#FAF8F4] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="text-xs text-[#4C5760] tabular-nums">
                  Page {productPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={productPage >= totalPages || loadingProducts}
                  onClick={() => onChangeProductsPage(productPage + 1)}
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

      {/* Supporting Literature (loaded on demand) */}
      <section
        aria-labelledby="heading-chem-literature"
        className="space-y-4 border-t border-[#E5E0D6] pt-8"
      >
        <div className="space-y-1">
          <h2
            id="heading-chem-literature"
            className="text-xl font-semibold text-[#182026]"
          >
            PubMed literature leads ({literatureCount})
          </h2>
          <p className="text-xs text-[#4C5760]">
            {REQUIRED_NOTICES.literatureDisclaimer}
          </p>
        </div>

        {literatureCount === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No PubMed search hits linked to CAS {chemical.cas} in this snapshot.
          </p>
        ) : !literature ? (
          <button
            type="button"
            disabled={loadingLit}
            onClick={() => void handleFetchLiterature()}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#0F5A5F] hover:bg-[#EEF6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F] print:hidden"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>
              {loadingLit
                ? 'Loading literature leads…'
                : `Load ${literatureCount} PubMed literature ${literatureCount === 1 ? 'lead' : 'leads'}`}
            </span>
          </button>
        ) : (
          <div className="space-y-3">
            {literature.warnings && (
              <p className="text-xs text-[#6B3F0E] bg-[#FDF6EC] border border-[#E4C79B] rounded-lg px-3 py-2">
                <strong>Search run note:</strong> {literature.warnings}
              </p>
            )}
            <ul className="rounded-xl border border-[#E5E0D6] bg-white divide-y divide-[#ECE7DF]">
              {literature.hits.map((hit) => (
                <li key={hit.pmid} className="p-4 space-y-1.5">
                  <div className="text-sm font-medium text-[#182026]">
                    {hit.url ? (
                      <ExternalLink href={hit.url}>{hit.title}</ExternalLink>
                    ) : (
                      <span>{hit.title}</span>
                    )}
                  </div>
                  <p className="text-xs text-[#4C5760]">
                    {[
                      hit.journal,
                      hit.pub_date,
                      `PMID ${hit.pmid}`,
                      hit.basis ? `Match basis: ${hit.basis}` : null,
                      hit.review ? `Review flag: ${hit.review}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {litError && (
          <p role="alert" className="text-sm text-[#8C2318]">
            {litError}
          </p>
        )}
      </section>

      {/* Sources */}
      <section
        aria-labelledby="heading-chem-sources"
        className="space-y-3 border-t border-[#E5E0D6] pt-8"
      >
        <h2
          id="heading-chem-sources"
          className="text-xl font-semibold text-[#182026]"
        >
          Source documents
        </h2>
        <div className="rounded-xl border border-[#E5E0D6] bg-white p-4 sm:p-5 space-y-3 text-sm">
          <ul className="space-y-2">
            {chemical.pubchem_url && (
              <li>
                <ExternalLink href={chemical.pubchem_url}>
                  PubChem compound page — {chemical.pubchem_title || chemical.name}
                </ExternalLink>
              </li>
            )}
            {chemical.data_url && (
              <li>
                <ExternalLink href={chemical.data_url}>
                  PubChem structured data record
                </ExternalLink>
              </li>
            )}
            {agencyUrls.map((url, idx) => (
              <li key={url}>
                <ExternalLink href={url}>
                  Agency reference link {idx + 1}
                </ExternalLink>
              </li>
            ))}
            {citations.map((ci) => (
              <li key={ci.id}>
                {ci.url ? (
                  <ExternalLink href={ci.url}>{ci.title}</ExternalLink>
                ) : (
                  <span className="text-[#4C5760]">{ci.title}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </article>
  );
};
