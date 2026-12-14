import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { EVIDENCE_CATEGORIES } from '../config/datasetConfig';
import { parseEvidenceCodes } from '../lib/normalize';
import type { CitationRecord } from '../types/salon';
import { ExternalLink } from './ExternalLink';

interface EvidenceSummaryProps {
  evidence: string | null;
  stage1Concern: string | null;
  citations: CitationRecord[];
  compact?: boolean;
}

/**
 * Displays the Stage 1 review note, evidence category codes (A-F, explicitly not a severity scale),
 * and linked support citations.
 */
export const EvidenceSummary: React.FC<EvidenceSummaryProps> = ({
  evidence,
  stage1Concern,
  citations,
  compact = false,
}) => {
  const [showLegend, setShowLegend] = useState(false);
  const codes = parseEvidenceCodes(evidence);

  if (!stage1Concern && codes.length === 0 && citations.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2 text-sm text-[#182026]">
      {stage1Concern && (
        <p className="leading-relaxed">
          <span className="font-semibold text-[#182026]">
            Stage 1 review note:{' '}
          </span>
          <span>{stage1Concern}</span>
        </p>
      )}

      {codes.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4C5760]">
            <span>
              <strong className="font-semibold text-[#182026]">
                Evidence categories ({codes.join(', ')}):
              </strong>{' '}
              {codes
                .map((c) => `${c} — ${EVIDENCE_CATEGORIES[c]?.label ?? c}`)
                .join(' · ')}
            </span>
            {!compact && (
              <button
                type="button"
                onClick={() => setShowLegend((v) => !v)}
                aria-expanded={showLegend}
                className="inline-flex items-center gap-1 min-h-[32px] text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F] print:hidden"
              >
                <span>{showLegend ? 'Hide key' : 'What A–F mean'}</span>
                {showLegend ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {showLegend && (
            <div className="rounded-lg border border-[#E5E0D6] bg-[#FAF8F4] p-3 text-xs text-[#4C5760] space-y-1.5">
              <p className="font-semibold text-[#182026]">
                Evidence letters are categories of source information, not a severity scale:
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                {Object.values(EVIDENCE_CATEGORIES).map((item) => (
                  <div key={item.code}>
                    <dt className="inline font-semibold text-[#182026]">
                      {item.code}:{' '}
                    </dt>
                    <dd className="inline">{item.description}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}

      {citations.length > 0 && (
        <div className="text-xs text-[#4C5760]">
          <span className="font-semibold text-[#182026]">
            Review references:{' '}
          </span>
          {citations.map((ci, idx) => (
            <React.Fragment key={ci.id}>
              {idx > 0 && <span aria-hidden="true"> · </span>}
              {ci.url ? (
                <ExternalLink href={ci.url}>{ci.title}</ExternalLink>
              ) : (
                <span>{ci.title}</span>
              )}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
