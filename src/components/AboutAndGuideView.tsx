import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import {
  APP_CONFIG,
  EVIDENCE_CATEGORIES,
  REQUIRED_NOTICES,
} from '../config/datasetConfig';
import type { DatasetInfo, LiteratureResponse } from '../types/salon';
import { ExternalLink } from './ExternalLink';

interface CoverageRow {
  cas: string;
  name: string;
  products: number;
  icons: number;
  ppe: number;
  prevention: number;
  functions: number;
  health: number;
  papers: number;
}

interface AboutAndGuideViewProps {
  initialSection: 'guide' | 'about';
  datasetInfo: DatasetInfo | null;
  onBack: () => void;
  onSelectChemical: (cas: string) => void;
  onLoadCoverage: () => Promise<CoverageRow[]>;
  onLoadContextLiterature: () => Promise<LiteratureResponse>;
}

export const AboutAndGuideView: React.FC<AboutAndGuideViewProps> = ({
  initialSection,
  datasetInfo,
  onBack,
  onSelectChemical,
  onLoadCoverage,
  onLoadContextLiterature,
}) => {
  const [coverage, setCoverage] = useState<CoverageRow[] | null>(null);
  const [contextLit, setContextLit] = useState<LiteratureResponse | null>(null);
  const [loadingLit, setLoadingLit] = useState(false);

  useEffect(() => {
    if (!datasetInfo) return;
    let cancelled = false;
    onLoadCoverage()
      .then((rows) => {
        if (!cancelled) setCoverage(rows);
      })
      .catch(() => {
        // Handled silently if DB is closed
      });
    return () => {
      cancelled = true;
    };
  }, [datasetInfo, onLoadCoverage]);

  const handleLoadContextReading = async () => {
    setLoadingLit(true);
    try {
      const res = await onLoadContextLiterature();
      setContextLit(res);
    } finally {
      setLoadingLit(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 -ml-3 rounded-lg text-sm font-medium text-[#0F5A5F] hover:bg-[#EEF6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to search</span>
        </button>
      </div>

      {/* How to read results */}
      <section
        id="how-to-read"
        aria-labelledby="heading-how-to-read"
        className={`space-y-4 ${initialSection === 'guide' ? '' : ''}`}
      >
        <h1
          id="heading-how-to-read"
          className="text-2xl sm:text-3xl font-semibold text-[#182026] tracking-tight"
        >
          How to read results
        </h1>

        <div className="rounded-xl border border-[#E5E0D6] bg-white p-5 space-y-5 text-sm text-[#182026] leading-relaxed">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold">
              1. Tracked scope, not a complete product scanner
            </h2>
            <p className="text-[#374151]">
              {REQUIRED_NOTICES.trackedOnly} This snapshot tracks 50 specific
              chemicals selected in Stage 1 and their retained product
              relationships from Stage 2. {REQUIRED_NOTICES.noSafetyClaim}
            </p>
          </div>

          <div className="space-y-1.5 border-t border-[#ECE7DF] pt-4">
            <h2 className="text-base font-semibold">
              2. Product use vs. Chemical function
            </h2>
            <p className="text-[#374151]">
              <strong>Product use</strong> searches the product category and
              type — for example, searching <em>“hair bleach”</em> returns
              matching product records. <strong>Chemical function</strong>{' '}
              searches reported general uses of a chemical (such as{' '}
              <em>“preservative”</em>) and returns matching tracked chemicals.{' '}
              {REQUIRED_NOTICES.functionDisclaimer}
            </p>
          </div>

          <div className="space-y-2 border-t border-[#ECE7DF] pt-4">
            <h2 className="text-base font-semibold">
              3. Evidence categories (A–F) are not a severity scale
            </h2>
            <p className="text-[#374151]">
              Stage 1 evidence letters indicate what kind of evidence was
              recorded when a chemical was selected. A letter does not rank a
              chemical as “more” or “less” dangerous:
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {Object.values(EVIDENCE_CATEGORIES).map((item) => (
                <div
                  key={item.code}
                  className="rounded-lg border border-[#ECE7DF] bg-[#FAF8F4] p-3"
                >
                  <dt className="font-semibold text-[#0F5A5F]">
                    Category {item.code} — {item.label}
                  </dt>
                  <dd className="text-xs text-[#4C5760] mt-1">
                    {item.description}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="space-y-1.5 border-t border-[#ECE7DF] pt-4">
            <h2 className="text-base font-semibold">
              4. Reading health statements, counts, pictograms, and PPE
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-[#374151]">
              <li>
                <strong>All reported effects shown equally:</strong> Search
                modes never hide or cap other recorded findings for a chemical.
                Counts reflect recorded database annotations, not distinct
                diseases or a personal risk score.
              </li>
              <li>
                <strong>Irritation vs. sensitization:</strong> Respiratory
                irritation and respiratory sensitization (such as occupational
                asthma) are distinct outcomes and are preserved under their
                original source wording.
              </li>
              <li>
                <strong>Pictograms:</strong>{' '}
                {REQUIRED_NOTICES.pictogramDisclaimer}
              </li>
              <li>
                <strong>Prevention &amp; PPE:</strong>{' '}
                {REQUIRED_NOTICES.ppeDisclaimer}
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* About, Scope, Rights, and Missing Information */}
      <section
        id="about-app"
        aria-labelledby="heading-about"
        className="space-y-4 border-t border-[#E5E0D6] pt-8"
      >
        <h2
          id="heading-about"
          className="text-2xl font-semibold text-[#182026] tracking-tight"
        >
          About {APP_CONFIG.title}
        </h2>

        <div className="rounded-xl border border-[#E5E0D6] bg-white p-5 space-y-4 text-sm text-[#374151] leading-relaxed">
          <div>
            <h3 className="text-base font-semibold text-[#182026]">
              Scope and offline architecture
            </h3>
            <p className="mt-1">
              {APP_CONFIG.title} runs entirely on your device using a local
              SQLite database verified by SHA-256 checksum. No search terms,
              product lookups, or personal data leave your device, and zero
              third-party network requests occur during ordinary searches.
            </p>
          </div>

          <div className="border-t border-[#ECE7DF] pt-4">
            <h3 className="text-base font-semibold text-[#182026]">
              Source rights, review status, and missing data
            </h3>
            <p className="mt-1">
              Product and chemical annotations come from the verified Stage 1
              and Stage 2 research snapshot (including PubChem chemical records,
              GHS hazard statements, and public product-composition sources).
              Not every tracked chemical has pictograms (48 of 50 in the
              verified snapshot), dedicated PPE text (42 of 50), health
              annotations (49 of 50), or linked Stage 2 product records. Missing
              entries are labeled explicitly and never mean “safe.”
            </p>
            <p className="mt-2">
              Before any public distribution of the bundled database, confirm
              third-party database licensing, clinical content review, and
              current product formulation accuracy.
            </p>
          </div>

          {datasetInfo && (
            <div className="border-t border-[#ECE7DF] pt-4 text-xs text-[#4C5760] space-y-1">
              <p>
                <strong className="text-[#182026]">Active snapshot:</strong>{' '}
                {datasetInfo.snapshotDate} ({datasetInfo.sourceFilename})
              </p>
              <p className="tabular-nums">
                {datasetInfo.counts.chemicals} chemicals ·{' '}
                {datasetInfo.counts.products.toLocaleString()} product records (
                {datasetInfo.counts.distinctProductNames.toLocaleString()}{' '}
                distinct exact names) ·{' '}
                {datasetInfo.counts.memberships.toLocaleString()} membership
                pairs · {datasetInfo.counts.occurrences.toLocaleString()}{' '}
                occurrence rows · {datasetInfo.counts.papers.toLocaleString()}{' '}
                papers
              </p>
            </div>
          )}
        </div>
      </section>

      {/* General Reading (hit.scope = 'context') */}
      {datasetInfo && (
        <section
          aria-labelledby="heading-general-reading"
          className="space-y-3 border-t border-[#E5E0D6] pt-8"
        >
          <div className="space-y-1">
            <h2
              id="heading-general-reading"
              className="text-xl font-semibold text-[#182026]"
            >
              General reading (salon context literature)
            </h2>
            <p className="text-xs text-[#4C5760]">
              Background PubMed references indexed under scope “context”.{' '}
              {REQUIRED_NOTICES.literatureDisclaimer}
            </p>
          </div>

          {!contextLit ? (
            <button
              type="button"
              disabled={loadingLit}
              onClick={() => void handleLoadContextReading()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#D8D1C5] bg-white text-sm font-medium text-[#0F5A5F] hover:bg-[#EEF6F6] print:hidden"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>
                {loadingLit
                  ? 'Loading general reading…'
                  : 'Load general reading references'}
              </span>
            </button>
          ) : contextLit.hits.length === 0 ? (
            <p className="text-sm text-[#4C5760]">
              No context literature entries recorded in this snapshot.
            </p>
          ) : (
            <ul className="rounded-xl border border-[#E5E0D6] bg-white divide-y divide-[#ECE7DF]">
              {contextLit.hits.map((hit) => (
                <li key={hit.pmid} className="p-4 space-y-1">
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
                      hit.basis ? `Basis: ${hit.basis}` : null,
                      hit.review ? `Review: ${hit.review}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Tracked Chemical Coverage Index */}
      {coverage && coverage.length > 0 && (
        <section
          aria-labelledby="heading-coverage-index"
          className="space-y-3 border-t border-[#E5E0D6] pt-8"
        >
          <div className="space-y-1">
            <h2
              id="heading-coverage-index"
              className="text-xl font-semibold text-[#182026]"
            >
              All {coverage.length} tracked chemicals in this snapshot
            </h2>
            <p className="text-xs text-[#4C5760]">
              Select any chemical to view its synonyms, pictograms, reported
              effects, prevention references, and linked products.
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5E0D6] bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E5E0D6] bg-[#FAF8F4] text-[#4C5760]">
                  <th className="py-2.5 px-3 font-semibold">Chemical</th>
                  <th className="py-2.5 px-3 font-semibold">CAS</th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Products
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Effects
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Icons
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">PPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE7DF]">
                {coverage.map((row) => (
                  <tr key={row.cas} className="hover:bg-[#FAF8F4]">
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectChemical(row.cas)}
                        className="text-left font-medium text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42]"
                      >
                        {row.name}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#4C5760] whitespace-nowrap">
                      {row.cas}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#182026]">
                      {row.products.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#182026]">
                      {row.health.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#182026]">
                      {row.icons}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#182026]">
                      {row.ppe}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
