import React from 'react';
import { ExternalLink as ExternalLinkIcon } from 'lucide-react';
import { validateExternalHttpsUrl } from '../lib/normalize';

interface ExternalLinkProps {
  href: string | null | undefined;
  children: React.ReactNode;
  className?: string;
  showPrintUrl?: boolean;
}

/**
 * Renders an external link ONLY if it passes strict https:// validation.
 * Always opens in a new tab on deliberate user click with noopener noreferrer.
 */
export const ExternalLink: React.FC<ExternalLinkProps> = ({
  href,
  children,
  className = '',
  showPrintUrl = true,
}) => {
  const safeHref = validateExternalHttpsUrl(href);
  if (!safeHref) {
    return <span className={className}>{children}</span>;
  }

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className={`inline-flex items-center gap-1 text-[#0F5A5F] underline decoration-[#0F5A5F]/40 underline-offset-2 hover:text-[#0A3E42] hover:decoration-[#0A3E42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F] ${className}`}
    >
      <span>{children}</span>
      <ExternalLinkIcon
        className="h-3.5 w-3.5 shrink-0 print:hidden"
        aria-hidden="true"
      />
      <span className="sr-only"> (opens external link in new tab)</span>
      {showPrintUrl && (
        <span className="hidden print:inline text-[10px] text-[#4C5760] break-all">
          {' '}
          ({safeHref})
        </span>
      )}
    </a>
  );
};
