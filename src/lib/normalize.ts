import { APP_CONFIG } from '../config/datasetConfig';

export interface NormalizedTokensResult {
  normalized: string;
  tokens: string[];
  error?: string;
}

/**
 * Product, use, and alias normalization per data contract:
 * Unicode NFKD -> lowercase -> extract ASCII alphanumeric sequences -> join with spaces.
 * Enforces 1..16 tokens and <= 160 normalized characters.
 */
export function normalizeTokenQuery(input: string): NormalizedTokensResult {
  const nfkd = input
    .normalize('NFKD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase();
  const matches = nfkd.match(/[a-z0-9]+/g) ?? [];
  if (matches.length === 0) {
    return {
      normalized: '',
      tokens: [],
      error: 'Enter at least one letter or number to search.',
    };
  }
  if (matches.length > APP_CONFIG.maxQueryTokens) {
    return {
      normalized: '',
      tokens: [],
      error: `Please use ${APP_CONFIG.maxQueryTokens} or fewer search words.`,
    };
  }
  const normalized = matches.join(' ');
  if (normalized.length > APP_CONFIG.maxNormalizedChars) {
    return {
      normalized: '',
      tokens: [],
      error: `Please keep search terms under ${APP_CONFIG.maxNormalizedChars} characters.`,
    };
  }
  return { normalized, tokens: matches };
}

/**
 * Phrase normalization for Health effect and Chemical function modes:
 * Nonempty trimmed phrase up to 160 characters.
 */
export function normalizePhraseQuery(input: string): {
  phrase: string;
  error?: string;
} {
  const phrase = input.trim();
  if (!phrase) {
    return {
      phrase: '',
      error: 'Enter a phrase or hazard code to search.',
    };
  }
  if (phrase.length > APP_CONFIG.maxPhraseChars) {
    return {
      phrase: '',
      error: `Please keep your search under ${APP_CONFIG.maxPhraseChars} characters.`,
    };
  }
  return { phrase };
}

/**
 * Checks whether the trimmed input is a full hyphenated CAS Registry Number (e.g. 7727-54-0).
 */
export function isFullCasNumber(input: string): boolean {
  return /^\d{2,7}-\d{2}-\d$/.test(input.trim());
}

/**
 * Validates external links so only explicit https:// URLs are rendered as clickable links.
 * Blocks javascript:, data:, http:, file:, and relative paths.
 */
export function validateExternalHttpsUrl(
  raw: string | null | undefined,
): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Parses agency_urls stored as JSON array, newline-separated, or pipe/comma-separated URLs
 * and returns only validated https:// URLs.
 */
export function parseAgencyUrls(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  let candidates: string[] = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        candidates = parsed.map((item) =>
          typeof item === 'string'
            ? item
            : typeof item === 'object' && item && 'url' in item
              ? String((item as { url: unknown }).url)
              : '',
        );
      }
    } catch {
      candidates = trimmed.split(/[\s,|;]+/);
    }
  } else {
    candidates = trimmed.split(/[\s,|;]+/);
  }

  const valid: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const safe = validateExternalHttpsUrl(c);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      valid.push(safe);
    }
  }
  return valid;
}

/**
 * Parses evidence category letters (A-F) from chemical.evidence string.
 */
export function parseEvidenceCodes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const matches = raw.toUpperCase().match(/[A-F]/g) ?? [];
  return Array.from(new Set(matches));
}

/**
 * Deduplicates identical hazard sentences while preserving all contributors and differing wording.
 */
export interface GroupedStatement {
  body: string;
  heading: string;
  kind: string;
  entries: Array<{
    id: number;
    contributor: string | null;
    source_url: string | null;
    citation: string | null;
    ref: number | null;
  }>;
}

export function groupIdenticalStatements<
  T extends {
    id: number;
    kind: string;
    heading: string;
    body: string;
    contributor: string | null;
    source_url: string | null;
    citation: string | null;
    ref: number | null;
  },
>(items: T[]): GroupedStatement[] {
  const map = new Map<string, GroupedStatement>();
  for (const item of items) {
    const key = `${item.kind}\0${item.heading}\0${item.body}`;
    let group = map.get(key);
    if (!group) {
      group = {
        body: item.body,
        heading: item.heading,
        kind: item.kind,
        entries: [],
      };
      map.set(key, group);
    }
    group.entries.push({
      id: item.id,
      contributor: item.contributor,
      source_url: item.source_url,
      citation: item.citation,
      ref: item.ref,
    });
  }
  return Array.from(map.values());
}

/**
 * Classifies a GHS or health heading/statement into health vs physical/environmental
 * where explicitly identified by standard GHS H-codes or heading wording.
 */
export function classifyHazardDomain(
  kind: string,
  heading: string,
  body: string,
): 'health' | 'physical' | 'environmental' {
  const h = heading.toLowerCase();
  const b = body.trim();
  // Explicitly identified GHS physical hazard codes (H200-H299)
  if (/^H2\d{2}\b/i.test(b) || /\bphysical hazard/i.test(h)) {
    return 'physical';
  }
  // Explicitly identified GHS environmental hazard codes (H400-H499)
  if (/^H4\d{2}\b/i.test(b) || /\benvironmental hazard/i.test(h)) {
    return 'environmental';
  }
  if (kind === 'ghs' && /\benvironment/i.test(h)) {
    return 'environmental';
  }
  return 'health';
}
