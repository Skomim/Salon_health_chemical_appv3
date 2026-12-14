/**
 * Versioned configuration for Salon Ingredient Guide.
 * Update APPROVED_DATASET when shipping a newly verified snapshot.
 */

export const APP_CONFIG = {
  /** Configurable working title displayed across the interface and print views. */
  title: 'Salon Ingredient Guide',
  /** Short title for PWA home-screen icons (<= 12 characters). */
  shortTitle: 'Salon Guide',
  description:
    'Standalone reference guide for cosmetologists to look up tracked ingredients, reported health effects, GHS pictograms, prevention references, and shared-ingredient products offline.',
  appVersion: '1.0.0',
  pageSize: 30,
  maxQueryTokens: 16,
  maxNormalizedChars: 160,
  maxPhraseChars: 160,
} as const;

export const APPROVED_DATASET = {
  releaseId: 'stage1-stage2-verified-v1',
  /** SHA-256 hex digest of the extracted salon.sqlite bytes (not the ZIP). */
  sqliteSha256:
    'b784a70f69c89a6880dadcb822a53207e259dd107966b39e71fc35980ff03fba',
  sqliteFilename: 'salon.sqlite',
  sqliteHeaderText: 'SQLite format 3\0',
  expectedIcons: [
    'GHS01.svg',
    'GHS02.svg',
    'GHS03.svg',
    'GHS04.svg',
    'GHS05.svg',
    'GHS06.svg',
    'GHS07.svg',
    'GHS08.svg',
    'GHS09.svg',
  ] as readonly string[],
  zipLimits: {
    maxZipBytes: 150 * 1024 * 1024, // 150 MB compressed archive cap
    maxEntries: 250, // Maximum entries allowed in ZIP central directory
    maxSqliteBytes: 150 * 1024 * 1024, // 150 MB extracted salon.sqlite cap
    maxIconBytes: 256 * 1024, // 256 KB per SVG pictogram
    maxTotalExtractedBytes: 160 * 1024 * 1024,
  },
  requiredTables: [
    'chemical',
    'citation',
    'support',
    'alias',
    'product',
    'occurrence',
    'membership',
    'annotation',
    'icon',
    'paper',
    'search_run',
    'hit',
    'metadata',
  ] as readonly string[],
  requiredViews: [
    'product_chemical',
    'functions',
    'pictograms',
    'prevention',
    'health',
    'coverage',
    'health_effects',
    'product_health_effects',
  ] as readonly string[],
  expectedCounts: {
    chemicals: 50,
    products: 13109,
    distinctProductNames: 12898,
    memberships: 20751,
    occurrences: 28990,
    papers: 1135,
    healthAnnotations: 748,
    ghsAnnotations: 1423,
    totalHealthEffects: 2171,
    healthEffectChemicals: 49,
    pictogramChemicals: 48,
    ppeChemicals: 42,
  },
} as const;

export const EVIDENCE_CATEGORIES: Record<
  string,
  { code: string; label: string; description: string }
> = {
  A: {
    code: 'A',
    label: 'Clinical evidence in beauty work',
    description:
      'Clinical evidence in beauty work, sometimes for a chemical family or product formulation.',
  },
  B: {
    code: 'B',
    label: 'Occupational asthma or workplace evidence',
    description:
      'Occupational asthma hazard or other documented workplace evidence.',
  },
  C: {
    code: 'C',
    label: 'Irritation',
    description: 'Reported irritation concern.',
  },
  D: {
    code: 'D',
    label: 'Contact allergy',
    description: 'Reported contact allergy or skin sensitization concern.',
  },
  E: {
    code: 'E',
    label: 'Exposure record',
    description: 'Documented exposure record in salon or related settings.',
  },
  F: {
    code: 'F',
    label: 'Other systemic concern',
    description: 'Other systemic health concern noted in Stage 1 review.',
  },
};

export const GHS_FALLBACK_LABELS: Record<string, string> = {
  GHS01: 'Exploding Bomb (Explosive)',
  GHS02: 'Flame (Flammable)',
  GHS03: 'Flame Over Circle (Oxidizer)',
  GHS04: 'Gas Cylinder (Compressed Gas)',
  GHS05: 'Corrosion (Skin Corrosion / Eye Damage)',
  GHS06: 'Skull and Crossbones (Acute Toxicity)',
  GHS07: 'Exclamation Mark (Irritant / Harmful)',
  GHS08: 'Health Hazard (Respiratory Sensitizer / Systemic)',
  GHS09: 'Environment (Aquatic Toxicity)',
};

export const REQUIRED_NOTICES = {
  trackedOnly:
    'Only tracked ingredients reported in this source are shown. Formulas can change. Check the current label and safety data sheet.',
  noSafetyClaim:
    'Absence of a chemical or statement in this collection cannot establish personal safety.',
  noMatch:
    'No match in this collection. Try a shorter brand name or an ingredient from the label.',
  noHealthAnnotations:
    'No health or hazard annotations recorded for this ingredient.',
  noPictogram: 'No pictogram available in this dataset.',
  functionDisclaimer:
    'A reported application or function of a chemical is not evidence of its role in a specific product.',
  pictogramDisclaimer:
    'Pictograms are tied to the tracked chemical record, not an official classification for the finished product. An icon may reflect a different concentration or chemical form.',
  ppeDisclaimer:
    'Some references describe emergencies, industrial operations, or historical practices. Do not treat these quotations as automatic PPE or respirator instructions. Consult the current product Safety Data Sheet (Sections 2 and 8) and qualified workplace guidance. PPE alone does not make exposure safe.',
  literatureDisclaimer:
    'Literature search hits are research leads, not confirmed findings for a specific product or individual. Stored abstracts are not displayed by default.',
  countsNote:
    'Counts represent recorded annotation entries in this snapshot, not distinct diseases or a risk score.',
} as const;
