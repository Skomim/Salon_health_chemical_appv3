import React from 'react';
import { GHS_FALLBACK_LABELS, REQUIRED_NOTICES } from '../config/datasetConfig';
import type { PictogramRecord } from '../types/salon';

interface PictogramStripProps {
  pictograms: PictogramRecord[];
  iconDataUrls: Record<string, string>;
  importMode: 'kit' | 'sqlite-only';
  compact?: boolean;
  onAttachKit?: () => void;
}

/**
 * Renders GHS pictograms grouped by unique code using sanitized SVG data URLs inside <img>.
 * Preserves original GHS red diamond artwork. Shows explicit missing-icon wording when absent,
 * or text-only pictogram descriptions when only salon.sqlite was imported.
 */
export const PictogramStrip: React.FC<PictogramStripProps> = ({
  pictograms,
  iconDataUrls,
  importMode,
  compact = false,
  onAttachKit,
}) => {
  if (!pictograms || pictograms.length === 0) {
    return (
      <p className="text-sm text-[#4C5760]">
        {REQUIRED_NOTICES.noPictogram}
      </p>
    );
  }

  // Deduplicate by code just in case multiple assets/urls map to one code
  const byCode = new Map<string, PictogramRecord>();
  for (const p of pictograms) {
    if (!byCode.has(p.code)) {
      byCode.set(p.code, p);
    }
  }
  const uniquePictograms = Array.from(byCode.values());

  return (
    <div className="space-y-2">
      <ul
        className={`flex flex-wrap items-start ${compact ? 'gap-2.5' : 'gap-4'}`}
        aria-label="GHS hazard pictograms for this tracked chemical"
      >
        {uniquePictograms.map((pic) => {
          const assetFile = pic.asset
            ? pic.asset.split('/').pop() ?? `${pic.code}.svg`
            : `${pic.code}.svg`;
          const dataUrl =
            iconDataUrls[assetFile] ?? iconDataUrls[`${pic.code}.svg`];
          const label =
            pic.label || GHS_FALLBACK_LABELS[pic.code] || pic.code;
          const altText = `${pic.code}: ${label}`;

          return (
            <li
              key={pic.code}
              className="flex items-center gap-2.5 bg-white border border-[#E5E0D6] rounded-lg px-2.5 py-2"
            >
              {dataUrl ? (
                <img
                  src={dataUrl}
                  alt={altText}
                  referrerPolicy="no-referrer"
                  className={
                    compact
                      ? 'h-9 w-9 shrink-0 object-contain'
                      : 'h-12 w-12 shrink-0 object-contain'
                  }
                />
              ) : (
                <span
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#C82829] bg-[#FFF5F5] text-xs font-mono font-semibold text-[#9B1C1C]"
                  role="img"
                  aria-label={altText}
                >
                  {pic.code}
                </span>
              )}
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-[#182026]">
                  {pic.code}
                </div>
                <div className="text-xs text-[#4C5760] leading-snug max-w-[16ch]">
                  {label}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {importMode === 'sqlite-only' && onAttachKit && (
        <p className="text-xs text-[#4C5760]">
          Showing text labels because only salon.sqlite was opened.{' '}
          <button
            type="button"
            onClick={onAttachKit}
            className="text-[#0F5A5F] underline underline-offset-2 hover:text-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          >
            Attach full Salon-Database-Kit.zip for GHS artwork
          </button>
        </p>
      )}
    </div>
  );
};
