import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { REQUIRED_NOTICES } from '../config/datasetConfig';
import {
  classifyHazardDomain,
  groupIdenticalStatements,
  type GroupedStatement,
} from '../lib/normalize';
import type {
  HealthEffectAnnotation,
  IngredientEffectsSummary,
} from '../types/salon';
import { ExternalLink } from './ExternalLink';

interface HeadingCount {
  kind: string;
  heading: string;
  count: number;
}

function summarizeHeadings(effects: HealthEffectAnnotation[]): HeadingCount[] {
  const map = new Map<string, HeadingCount>();
  for (const eff of effects) {
    const key = `${eff.kind}\0${eff.heading}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { kind: eff.kind, heading: eff.heading, count: 1 });
    }
  }
  return Array.from(map.values());
}

interface GroupedEffectsListProps {
  effects: HealthEffectAnnotation[];
  pubchemUrl: string | null;
  chemicalName: string;
  cas: string;
  highlightTerm?: string;
}

/**
 * Renders every non-null health and GHS annotation grouped by domain
 * (GHS Health, Exposure & Other Health Text, Physical/Environmental Hazards)
 * and by original source heading. Duplicate identical statements are rendered once
 * with all contributors cited; differing statements remain separate.
 */
export const GroupedEffectsList: React.FC<GroupedEffectsListProps> = ({
  effects,
  pubchemUrl,
  chemicalName,
  cas,
}) => {
  const sections = useMemo(() => {
    const ghsHealth: HealthEffectAnnotation[] = [];
    const otherHealth: HealthEffectAnnotation[] = [];
    const physicalEnv: HealthEffectAnnotation[] = [];

    for (const eff of effects) {
      const domain = classifyHazardDomain(eff.kind, eff.heading, eff.body);
      if (domain === 'physical' || domain === 'environmental') {
        physicalEnv.push(eff);
      } else if (eff.kind === 'ghs') {
        ghsHealth.push(eff);
      } else {
        otherHealth.push(eff);
      }
    }

    const groupByHeading = (list: HealthEffectAnnotation[]) => {
      const byHeading = new Map<string, GroupedStatement[]>();
      const grouped = groupIdenticalStatements(list);
      for (const item of grouped) {
        const arr = byHeading.get(item.heading) ?? [];
        arr.push(item);
        byHeading.set(item.heading, arr);
      }
      return Array.from(byHeading.entries());
    };

    return [
      {
        key: 'ghs-health',
        title: 'GHS hazard statements (health)',
        totalRaw: ghsHealth.length,
        headings: groupByHeading(ghsHealth),
      },
      {
        key: 'other-health',
        title: 'Exposure routes and other recorded health text',
        totalRaw: otherHealth.length,
        headings: groupByHeading(otherHealth),
      },
      {
        key: 'physical-env',
        title: 'Physical and environmental hazard statements',
        totalRaw: physicalEnv.length,
        headings: groupByHeading(physicalEnv),
      },
    ].filter((sec) => sec.totalRaw > 0);
  }, [effects]);

  if (effects.length === 0) {
    return (
      <p className="text-sm text-[#4C5760] py-1">
        {REQUIRED_NOTICES.noHealthAnnotations}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {sections.map((section) => (
        <div key={section.key} className="space-y-3">
          <h4 className="text-sm font-semibold text-[#182026] border-b border-[#E5E0D6] pb-1.5 flex items-baseline justify-between gap-2">
            <span>{section.title}</span>
            <span className="text-xs font-normal text-[#4C5760] tabular-nums">
              {section.totalRaw}{' '}
              {section.totalRaw === 1 ? 'record' : 'records'}
            </span>
          </h4>

          <div className="space-y-4">
            {section.headings.map(([heading, statements]) => (
              <div key={heading} className="space-y-2">
                <h5 className="text-xs font-semibold text-[#0F5A5F] tracking-normal">
                  {heading}
                </h5>
                <ul className="space-y-2.5">
                  {statements.map((st, idx) => (
                    <li
                      key={`${heading}-${idx}-${st.entries[0]?.id ?? idx}`}
                      className="rounded-lg border border-[#E5E0D6] bg-[#FAF8F4] px-3.5 py-2.5 space-y-1.5"
                    >
                      <p className="text-sm text-[#182026] leading-relaxed whitespace-pre-line">
                        {st.body}
                      </p>
                      <div className="text-xs text-[#4C5760] flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          <strong className="font-medium text-[#182026]">
                            {st.entries.length > 1
                              ? `Contributors (${st.entries.length}):`
                              : 'Contributor:'}
                          </strong>{' '}
                          {st.entries.map((entry, eIdx) => {
                            const label =
                              entry.contributor ||
                              entry.citation ||
                              `PubChem record reference${entry.ref ? ` #${entry.ref}` : ''}`;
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
                              PubChem ({chemicalName}, CAS {cas})
                            </ExternalLink>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

interface InlineIngredientEffectsRowProps {
  ingredient: IngredientEffectsSummary;
  onSelectChemical?: (cas: string) => void;
  defaultExpanded?: boolean;
}

/**
 * Compact result-list summary showing headings and counts per tracked ingredient
 * with an accessible inline disclosure control to read EVERY recorded statement.
 */
export const InlineIngredientEffectsRow: React.FC<
  InlineIngredientEffectsRowProps
> = ({ ingredient, onSelectChemical, defaultExpanded = false }) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const headingCounts = useMemo(
    () => summarizeHeadings(ingredient.effects),
    [ingredient.effects],
  );
  const panelId = `effects-panel-${ingredient.cas.replace(/[^a-zA-Z0-9-]/g, '')}`;

  return (
    <div className="border-t border-[#ECE7DF] pt-3 first:border-t-0 first:pt-0 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          {onSelectChemical ? (
            <button
              type="button"
              onClick={() => onSelectChemical(ingredient.cas)}
              className="text-left text-sm font-semibold text-[#0F5A5F] hover:text-[#0A3E42] underline decoration-[#0F5A5F]/40 underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
            >
              {ingredient.name}
            </button>
          ) : (
            <span className="text-sm font-semibold text-[#182026]">
              {ingredient.name}
            </span>
          )}
          <span className="ml-2 font-mono text-xs text-[#4C5760] tabular-nums">
            CAS {ingredient.cas}
          </span>
          {ingredient.evidence && (
            <span className="ml-2 text-xs text-[#4C5760]">
              · Evidence {ingredient.evidence}
            </span>
          )}
        </div>

        <span className="text-xs text-[#4C5760] tabular-nums shrink-0">
          {ingredient.effects.length}{' '}
          {ingredient.effects.length === 1
            ? 'recorded annotation'
            : 'recorded annotations'}
        </span>
      </div>

      {ingredient.stage1_concern && (
        <p className="text-xs text-[#4C5760] leading-relaxed">
          <span className="font-semibold text-[#182026]">Review note: </span>
          {ingredient.stage1_concern}
        </p>
      )}

      {ingredient.effects.length === 0 ? (
        <p className="text-xs text-[#4C5760]">
          {REQUIRED_NOTICES.noHealthAnnotations}
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-[#4C5760] leading-relaxed">
            {headingCounts.map((hc, idx) => (
              <React.Fragment key={`${hc.kind}-${hc.heading}`}>
                {idx > 0 && <span aria-hidden="true"> · </span>}
                <span>
                  {hc.heading}{' '}
                  <span className="tabular-nums">({hc.count})</span>
                </span>
              </React.Fragment>
            ))}
          </p>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls={panelId}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D8D1C5] bg-white text-xs font-medium text-[#182026] hover:bg-[#FAF8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F] print:hidden"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-4 w-4 text-[#0F5A5F]" aria-hidden="true" />
                <span>Hide all {ingredient.effects.length} statements</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4 text-[#0F5A5F]" aria-hidden="true" />
                <span>
                  Read all {ingredient.effects.length} recorded statements
                </span>
              </>
            )}
          </button>

          <div
            id={panelId}
            className={expanded ? 'pt-2' : 'hidden print:block print:pt-2'}
          >
            <GroupedEffectsList
              effects={ingredient.effects}
              pubchemUrl={ingredient.pubchem_url}
              chemicalName={ingredient.name}
              cas={ingredient.cas}
            />
          </div>
        </div>
      )}
    </div>
  );
};
