import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import { REQUIRED_NOTICES } from '../config/datasetConfig';
import { groupIdenticalStatements } from '../lib/normalize';
import type { PreventionRecord } from '../types/salon';
import { ExternalLink } from './ExternalLink';

interface PreventionPpeSectionProps {
  chemicalName: string;
  cas: string;
  pubchemUrl: string | null;
  prevention: PreventionRecord[];
  ppe: PreventionRecord[];
}

export const PreventionPpeSection: React.FC<PreventionPpeSectionProps> = ({
  chemicalName,
  cas,
  pubchemUrl,
  prevention,
  ppe,
}) => {
  const [ppeOpen, setPpeOpen] = useState(false);

  const groupedPrevention = useMemo(
    () => groupIdenticalStatements(prevention),
    [prevention],
  );
  const groupedPpe = useMemo(() => groupIdenticalStatements(ppe), [ppe]);

  const ppePanelId = `ppe-panel-${cas.replace(/[^a-zA-Z0-9-]/g, '')}`;

  return (
    <div className="space-y-4">
      {/* Source-specific prevention (kind = 'prevention') */}
      <div className="space-y-2.5">
        <h4 className="text-sm font-semibold text-[#182026]">
          Source-specific prevention ({prevention.length}{' '}
          {prevention.length === 1 ? 'record' : 'records'})
        </h4>
        {groupedPrevention.length === 0 ? (
          <p className="text-sm text-[#4C5760]">
            No source-specific prevention entries recorded for {chemicalName}{' '}
            (CAS {cas}) in this dataset.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {groupedPrevention.map((st, idx) => (
              <li
                key={`prev-${idx}-${st.entries[0]?.id ?? idx}`}
                className="rounded-lg border border-[#E5E0D6] bg-[#FAF8F4] px-3.5 py-2.5 space-y-1.5"
              >
                <div className="text-xs font-semibold text-[#0F5A5F]">
                  {st.heading}
                </div>
                <p className="text-sm text-[#182026] leading-relaxed whitespace-pre-line">
                  {st.body}
                </p>
                <div className="text-xs text-[#4C5760] flex flex-wrap gap-x-2 gap-y-1">
                  <span>
                    <strong className="font-medium text-[#182026]">
                      Source:
                    </strong>{' '}
                    {st.entries.map((entry, eIdx) => {
                      const label =
                        entry.contributor ||
                        entry.citation ||
                        `Reference${entry.ref ? ` #${entry.ref}` : ''}`;
                      return (
                        <React.Fragment key={entry.id}>
                          {eIdx > 0 && <span aria-hidden="true"> · </span>}
                          {entry.source_url ? (
                            <ExternalLink href={entry.source_url}>
                              {label}
                            </ExternalLink>
                          ) : (
                            <span>{label}</span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </span>
                  {pubchemUrl && (
                    <>
                      <span aria-hidden="true">·</span>
                      <ExternalLink href={pubchemUrl}>
                        PubChem record
                      </ExternalLink>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Separately expandable PPE source references (kind = 'ppe') */}
      <div className="rounded-xl border border-[#E4C79B] bg-[#FDF6EC] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPpeOpen((v) => !v)}
            aria-expanded={ppeOpen}
            aria-controls={ppePanelId}
            className="flex items-center justify-between gap-2 w-full text-left min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-[#7A440A]">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                PPE source references — professional review needed (
                <span className="tabular-nums">{ppe.length}</span>)
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7A440A] shrink-0 print:hidden">
              <span>{ppeOpen ? 'Collapse' : 'Expand'}</span>
              {ppeOpen ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </button>
        </div>

        <p className="text-xs text-[#6B3F0E] leading-relaxed">
          {REQUIRED_NOTICES.ppeDisclaimer}
        </p>

        <div
          id={ppePanelId}
          className={ppeOpen ? 'space-y-2.5 pt-1' : 'hidden print:block print:space-y-2.5 print:pt-1'}
        >
          {groupedPpe.length === 0 ? (
            <p className="text-sm text-[#6B3F0E]">
              No dedicated PPE source references recorded for {chemicalName}{' '}
              (CAS {cas}) in this dataset. Check the product Safety Data Sheet
              (Sections 2 and 8).
            </p>
          ) : (
            <ul className="space-y-2.5">
              {groupedPpe.map((st, idx) => (
                <li
                  key={`ppe-${idx}-${st.entries[0]?.id ?? idx}`}
                  className="rounded-lg border border-[#E4C79B] bg-white px-3.5 py-2.5 space-y-1.5"
                >
                  <div className="text-xs font-semibold text-[#7A440A]">
                    {st.heading}
                  </div>
                  <p className="text-sm text-[#182026] leading-relaxed whitespace-pre-line">
                    {st.body}
                  </p>
                  <div className="text-xs text-[#4C5760] flex flex-wrap gap-x-2 gap-y-1">
                    <span>
                      <strong className="font-medium text-[#182026]">
                        Contributor:
                      </strong>{' '}
                      {st.entries.map((entry, eIdx) => {
                        const label =
                          entry.contributor ||
                          entry.citation ||
                          `Reference${entry.ref ? ` #${entry.ref}` : ''}`;
                        return (
                          <React.Fragment key={entry.id}>
                            {eIdx > 0 && <span aria-hidden="true"> · </span>}
                            {entry.source_url ? (
                              <ExternalLink href={entry.source_url}>
                                {label}
                              </ExternalLink>
                            ) : (
                              <span>{label}</span>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </span>
                    {pubchemUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <ExternalLink href={pubchemUrl}>
                          PubChem record
                        </ExternalLink>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
