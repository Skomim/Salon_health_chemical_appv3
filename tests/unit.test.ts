import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { zipSync } from 'fflate';
import initSqlJs from 'sql.js';
import {
  classifyHazardDomain,
  groupIdenticalStatements,
  isFullCasNumber,
  normalizePhraseQuery,
  normalizeTokenQuery,
  validateExternalHttpsUrl,
} from '../src/lib/normalize';
import { sha256Pure } from '../src/lib/sha256';
import { SalonQueryAdapter } from '../src/lib/sqlQueries';
import { sanitizeSvgMarkup } from '../src/lib/svgSanitizer';
import {
  DatasetImportError,
  parseAndVerifyDatasetBytes,
} from '../src/lib/zipImporter';

const EXACT_APPENDIX_SCHEMA = `
CREATE TABLE chemical(cas TEXT PRIMARY KEY,name TEXT,alias TEXT,stage1_concern TEXT,evidence TEXT,record_id TEXT,pubchem_title TEXT,pubchem_url TEXT,data_url TEXT,agency_urls TEXT);
CREATE TABLE citation(id INTEGER PRIMARY KEY,title TEXT,url TEXT);
CREATE TABLE support(cas TEXT REFERENCES chemical,id INTEGER REFERENCES citation,PRIMARY KEY(cas,id));
CREATE TABLE alias(cas TEXT REFERENCES chemical,term TEXT,norm TEXT,origin TEXT,PRIMARY KEY(cas,term,origin));
CREATE TABLE product(id INTEGER PRIMARY KEY,source TEXT,title TEXT,subtitle TEXT,name TEXT,kind TEXT,category TEXT,family TEXT,product_type TEXT,classification TEXT,norm TEXT,context TEXT);
CREATE TABLE occurrence(source_row INTEGER PRIMARY KEY,product_id INTEGER REFERENCES product,cas TEXT REFERENCES chemical,method TEXT,raw_name TEXT,raw_cas TEXT,dtxsid TEXT,curated_name TEXT,provisional TEXT,min_raw TEXT,max_raw TEXT,central_raw TEXT);
CREATE TABLE membership(product_id INTEGER REFERENCES product,cas TEXT REFERENCES chemical,records INTEGER,PRIMARY KEY(product_id,cas));
CREATE TABLE annotation(id INTEGER PRIMARY KEY,cas TEXT REFERENCES chemical,kind TEXT,heading TEXT,body TEXT,ref INTEGER,contributor TEXT,source_url TEXT,citation TEXT,UNIQUE(cas,kind,heading,body,ref));
CREATE TABLE icon(cas TEXT REFERENCES chemical,code TEXT,label TEXT,asset TEXT,url TEXT,ref INTEGER,PRIMARY KEY(cas,code,ref));
CREATE TABLE paper(pmid TEXT PRIMARY KEY,title TEXT,pub_date TEXT,journal TEXT,url TEXT,abstract_json TEXT,record_json TEXT);
CREATE TABLE search_run(scope TEXT PRIMARY KEY,query TEXT,n INTEGER,warnings TEXT);
CREATE TABLE hit(scope TEXT REFERENCES search_run,pmid TEXT REFERENCES paper,basis TEXT,review TEXT,PRIMARY KEY(scope,pmid));
CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT);
CREATE INDEX alias_norm ON alias(norm);
CREATE INDEX pname ON product(norm);
CREATE INDEX occ_product ON occurrence(product_id,cas);
CREATE INDEX reverse_membership ON membership(cas,product_id);
CREATE INDEX by_annotation ON annotation(cas,kind);
CREATE INDEX by_kind ON annotation(kind,body);
CREATE VIEW product_chemical AS SELECT m.product_id,p.name product_name,m.records,c.* FROM membership m JOIN product p ON p.id=m.product_id JOIN chemical c USING(cas);
CREATE VIEW functions AS SELECT DISTINCT cas,heading,body AS function,contributor,source_url FROM annotation WHERE kind='function';
CREATE VIEW pictograms AS SELECT DISTINCT cas,code,label,asset,url FROM icon;
CREATE VIEW prevention AS SELECT * FROM annotation WHERE kind IN ('ppe','prevention');
CREATE VIEW health AS SELECT * FROM annotation WHERE kind IN ('health','ghs');
CREATE VIEW coverage AS SELECT c.cas,c.name,(SELECT count(*) FROM membership m WHERE m.cas=c.cas) products,(SELECT count(distinct code) FROM icon i WHERE i.cas=c.cas) icons,(SELECT count(*) FROM annotation a WHERE a.cas=c.cas AND kind='ppe') ppe,(SELECT count(*) FROM annotation a WHERE a.cas=c.cas AND kind='prevention') prevention,(SELECT count(*) FROM annotation a WHERE a.cas=c.cas AND kind='function') functions,(SELECT count(*) FROM health h WHERE h.cas=c.cas) health,(SELECT count(*) FROM hit WHERE scope=c.cas) papers FROM chemical c;
CREATE VIEW health_effects AS SELECT c.cas,c.name,c.stage1_concern,c.evidence,c.pubchem_url,h.id,h.kind,h.heading,h.body,h.ref,h.contributor,h.source_url,h.citation FROM chemical c LEFT JOIN health h USING(cas);
CREATE VIEW product_health_effects AS SELECT m.product_id,e.* FROM membership m JOIN health_effects e USING(cas);
`;

test('sha256Pure matches Node crypto across empty, short, and multi-block inputs', () => {
  const samples = [
    new Uint8Array(0),
    new TextEncoder().encode('abc'),
    new TextEncoder().encode('Salon Ingredient Guide — offline SQLite test'),
    crypto.randomBytes(4096),
  ];
  for (const sample of samples) {
    const expected = crypto.createHash('sha256').update(sample).digest('hex');
    assert.equal(sha256Pure(new Uint8Array(sample)), expected);
  }
});

test('normalizeTokenQuery follows Unicode NFKD, ASCII alnum, token & length limits', () => {
  const res = normalizeTokenQuery('  L’Oréal — Blondor! Freelights®  ');
  assert.equal(res.error, undefined);
  assert.equal(res.normalized, 'l oreal blondor freelights');
  assert.deepEqual(res.tokens, ['l', 'oreal', 'blondor', 'freelights']);

  assert.ok(normalizeTokenQuery('   ---   ').error);
  assert.ok(
    normalizeTokenQuery(Array.from({ length: 17 }, (_, i) => `t${i}`).join(' '))
      .error,
  );
  assert.ok(normalizeTokenQuery('a'.repeat(161)).error);

  assert.equal(isFullCasNumber('7727-54-0'), true);
  assert.equal(isFullCasNumber('7727-54'), false);

  assert.equal(normalizePhraseQuery('  H319  ').phrase, 'H319');
  assert.ok(normalizePhraseQuery('   ').error);
  assert.ok(normalizePhraseQuery('x'.repeat(161)).error);
});

test('validateExternalHttpsUrl strictly allows https and blocks dangerous schemes', () => {
  assert.equal(
    validateExternalHttpsUrl('https://pubchem.ncbi.nlm.nih.gov/compound/62648'),
    'https://pubchem.ncbi.nlm.nih.gov/compound/62648',
  );
  assert.equal(validateExternalHttpsUrl('http://example.com'), null);
  assert.equal(validateExternalHttpsUrl('javascript:alert(1)'), null);
  assert.equal(validateExternalHttpsUrl('data:text/html,<script>1</script>'), null);
  assert.equal(validateExternalHttpsUrl('/relative/path'), null);
});

test('sanitizeSvgMarkup preserves safe GHS SVG and blocks scripts, handlers, and external URLs', () => {
  const safeGhs = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70">
  <polygon points="50,5 95,50 50,95 5,50" style="fill:#ef2f32;fill-opacity:1;fill-rule:nonzero;stroke:none"/>
  <path d="M50 30 L50 70" stroke="#000000" stroke-width="4"/>
</svg>`;
  const sanitized = sanitizeSvgMarkup(safeGhs, 'GHS07.svg');
  assert.ok(sanitized.startsWith('<svg'));
  assert.ok(sanitized.includes('#ef2f32'));
  assert.ok(sanitized.includes('viewBox="0 0 70 70"'));

  assert.throws(() =>
    sanitizeSvgMarkup('<svg><script>alert(1)</script></svg>', 'bad.svg'),
  );
  assert.throws(() =>
    sanitizeSvgMarkup('<svg onload="alert(1)"><rect width="10" height="10"/></svg>', 'bad.svg'),
  );
  assert.throws(() =>
    sanitizeSvgMarkup('<svg><image href="https://evil.example/a.png"/></svg>', 'bad.svg'),
  );
  assert.throws(() =>
    sanitizeSvgMarkup('<svg><path fill="url(https://evil.example/x)"/></svg>', 'bad.svg'),
  );
  assert.throws(() =>
    sanitizeSvgMarkup('<svg><path style="fill:url(https://evil.example/x)"/></svg>', 'bad.svg'),
  );
  assert.throws(() =>
    sanitizeSvgMarkup('<svg><path style="background:red"/></svg>', 'bad.svg'),
  );
  assert.throws(() =>
    sanitizeSvgMarkup('<!DOCTYPE svg [<!ENTITY xxe "bad">]><svg/>', 'bad.svg'),
  );
});

test('zipImporter rejects invalid files, path traversal, encryption, missing sqlite, and wrong hashes', async () => {
  // Invalid file
  await assert.rejects(
    () => parseAndVerifyDatasetBytes(new TextEncoder().encode('hello'), 'bad.txt'),
    (err: unknown) =>
      err instanceof DatasetImportError && err.code === 'INVALID_FILE',
  );

  // ZIP missing salon.sqlite
  const noSqliteZip = zipSync({
    'readme.txt': new TextEncoder().encode('no db here'),
  });
  await assert.rejects(
    () => parseAndVerifyDatasetBytes(noSqliteZip, 'empty.zip'),
    (err: unknown) =>
      err instanceof DatasetImportError && err.code === 'ZIP_MISSING_SQLITE',
  );

  // ZIP with path traversal
  const traversalZip = zipSync({
    '../salon.sqlite': new TextEncoder().encode('SQLite format 3\0fake'),
  });
  await assert.rejects(
    () => parseAndVerifyDatasetBytes(traversalZip, 'traversal.zip'),
    (err: unknown) =>
      err instanceof DatasetImportError && err.code === 'ZIP_TRAVERSAL',
  );

  // ZIP with encrypted flag bit set in central directory
  const encryptedZip = new Uint8Array(
    zipSync({ 'salon.sqlite': new TextEncoder().encode('SQLite format 3\0fake') }),
  );
  // Flip general purpose bit 0 in central directory header (signature 0x02014b50)
  const dv = new DataView(encryptedZip.buffer);
  for (let i = 0; i < encryptedZip.length - 10; i++) {
    if (dv.getUint32(i, true) === 0x02014b50) {
      dv.setUint16(i + 8, dv.getUint16(i + 8, true) | 0x0001, true);
    }
  }
  await assert.rejects(
    () => parseAndVerifyDatasetBytes(encryptedZip, 'enc.zip'),
    (err: unknown) =>
      err instanceof DatasetImportError && err.code === 'ZIP_ENCRYPTED',
  );

  // Standalone SQLite with wrong SHA-256 hash
  const fakeSqlite = new TextEncoder().encode('SQLite format 3\0not-approved-bytes');
  await assert.rejects(
    () => parseAndVerifyDatasetBytes(fakeSqlite, 'salon.sqlite'),
    (err: unknown) =>
      err instanceof DatasetImportError && err.code === 'HASH_MISMATCH',
  );
});

test('groupIdenticalStatements deduplicates identical sentences with all contributors and separates hazard domains', () => {
  const grouped = groupIdenticalStatements([
    {
      id: 1,
      kind: 'ghs',
      heading: 'GHS Hazard Statements',
      body: 'H334: May cause allergy or asthma symptoms or breathing difficulties if inhaled',
      contributor: 'Source A',
      source_url: 'https://example.org/a',
      citation: null,
      ref: 1,
    },
    {
      id: 2,
      kind: 'ghs',
      heading: 'GHS Hazard Statements',
      body: 'H334: May cause allergy or asthma symptoms or breathing difficulties if inhaled',
      contributor: 'Source B',
      source_url: 'https://example.org/b',
      citation: null,
      ref: 2,
    },
    {
      id: 3,
      kind: 'ghs',
      heading: 'GHS Hazard Statements',
      body: 'H334 (different qualification): May cause respiratory sensitization',
      contributor: 'Source C',
      source_url: null,
      citation: null,
      ref: 3,
    },
  ]);

  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].entries.length, 2);
  assert.equal(grouped[1].entries.length, 1);

  assert.equal(classifyHazardDomain('ghs', 'GHS Hazard Statements', 'H272: May intensify fire'), 'physical');
  assert.equal(classifyHazardDomain('ghs', 'GHS Hazard Statements', 'H400: Very toxic to aquatic life'), 'environmental');
  assert.equal(classifyHazardDomain('ghs', 'GHS Hazard Statements', 'H334: Asthma symptoms'), 'health');
});

test('SalonQueryAdapter executes exact contract queries on Appendix schema in query_only mode', async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(EXACT_APPENDIX_SCHEMA);

  // Seed minimal synthetic fixture solely inside this unit test to verify SQL logic
  db.run(`
    INSERT INTO metadata VALUES ('snapshot_date', '2025-test');
    INSERT INTO chemical VALUES ('7727-54-0', 'Ammonium persulfate', NULL, 'Occupational asthma & skin irritation', 'A,B,C,D', '62648', 'Ammonium persulfate', 'https://pubchem.ncbi.nlm.nih.gov/compound/62648', NULL, NULL);
    INSERT INTO chemical VALUES ('8001-54-5', 'Benzalkonium chloride', NULL, 'Irritation and allergy', 'C,D', '15865', 'Benzalkonium chloride', 'https://pubchem.ncbi.nlm.nih.gov/compound/15865', NULL, NULL);
    INSERT INTO chemical VALUES ('63449-41-2', 'Benzalkonium chloride', NULL, 'Irritation and allergy (alternate CAS)', 'C,D', '62362', 'Benzalkonium chloride', 'https://pubchem.ncbi.nlm.nih.gov/compound/62362', NULL, NULL);
    INSERT INTO chemical VALUES ('444-27-9', 'Zero product test chemical', NULL, 'Tracked without Stage 2 product', 'E', '999', 'Zero product test chemical', NULL, NULL, NULL);

    INSERT INTO alias VALUES ('7727-54-0', 'Diammonium peroxydisulfate', 'diammonium peroxydisulfate', 'Depositor-Supplied Synonyms');
    INSERT INTO alias VALUES ('8001-54-5', 'Benzalkonium chloride', 'benzalkonium chloride', 'PubChem Name');
    INSERT INTO alias VALUES ('63449-41-2', 'Benzalkonium chloride', 'benzalkonium chloride', 'PubChem Name');

    INSERT INTO product VALUES (4, 'CPDat', 'Wella Blondor Freelights White Lightening Powder', 'Lightening Powder', 'Wella Blondor Freelights White Lightening Powder', 'SDS', 'Personal Care', 'Hair Care', 'Hair Bleach', 'Bleach', 'wella blondor freelights white lightening powder', 'personal care hair care hair bleach');
    INSERT INTO product VALUES (5, 'CPDat', 'Related Persulfate Powder', NULL, 'Related Persulfate Powder', 'SDS', 'Personal Care', 'Hair Care', 'Hair Bleach', 'Bleach', 'related persulfate powder', 'personal care hair care hair bleach');

    INSERT INTO membership VALUES (4, '7727-54-0', 1);
    INSERT INTO membership VALUES (5, '7727-54-0', 1);
    INSERT INTO occurrence VALUES (101, 4, '7727-54-0', 'cas_match', 'Ammonium persulfate', '9999-99-9', 'DTXSID1', 'Ammonium persulfate', NULL, '10', '30', NULL);

    INSERT INTO annotation VALUES (10, '7727-54-0', 'ghs', 'GHS Hazard Statements', 'H334: May cause allergy or asthma symptoms', 1, 'ECHA', 'https://echa.europa.eu', NULL);
    INSERT INTO annotation VALUES (11, '7727-54-0', 'ghs', 'GHS Hazard Statements', 'H319: Causes serious eye irritation', 1, 'ECHA', 'https://echa.europa.eu', NULL);
    INSERT INTO annotation VALUES (12, '7727-54-0', 'function', 'Use and Manufacturing', 'Oxidizing preservative test role', 2, 'PubChem', 'https://pubchem.ncbi.nlm.nih.gov', NULL);
    INSERT INTO annotation VALUES (13, '7727-54-0', 'ppe', 'Personal Protective Equipment', 'Use chemical goggles and gloves', 3, 'NIOSH', 'https://cdc.gov', NULL);
    INSERT INTO icon VALUES ('7727-54-0', 'GHS08', 'Health Hazard', 'icons/GHS08.svg', NULL, 1);
  `);

  const adapter = new SalonQueryAdapter(db, { verifyExpectedCounts: false });

  // Verify read-only PRAGMA blocks writes
  assert.throws(() => db.run("DELETE FROM chemical WHERE cas='444-27-9'"));

  // Product search returns expected product with hydrated effects
  const prodRes = adapter.searchProducts('Wella Blondor Freelights', 1, false);
  assert.equal(prodRes.total, 1);
  assert.equal(prodRes.items[0].id, 4);
  assert.equal(prodRes.items[0].ingredients[0].effects.length, 2);

  // Depositor-Supplied Synonyms requires exact normalized match (substring must NOT match!)
  const partialDep = adapter.searchIngredients('peroxydisulfate', 1);
  assert.equal(partialDep.total, 0);
  const exactDep = adapter.searchIngredients('Diammonium peroxydisulfate', 1);
  assert.equal(exactDep.total, 1);
  assert.equal(exactDep.items[0].cas, '7727-54-0');

  // Benzalkonium chloride groups strictly by CAS (both CAS entries returned separately)
  const bzk = adapter.searchIngredients('benzalkonium chloride', 1);
  assert.equal(bzk.total, 2);
  assert.deepEqual(
    bzk.items.map((i) => i.cas).sort(),
    ['63449-41-2', '8001-54-5'],
  );

  // Health effect search selects chemical for H319 AND keeps non-matching H334 finding!
  const effRes = adapter.searchHealthEffects('H319', 1);
  assert.equal(effRes.total, 1);
  assert.equal(effRes.items[0].cas, '7727-54-0');
  assert.equal(effRes.items[0].effects.length, 2);
  assert.ok(effRes.items[0].effects.some((e) => e.body.includes('H334')));

  // Product detail flags differing raw_cas vs curated cas and lists related product excluding self
  const detail = adapter.getProductDetail(4, 1);
  assert.ok(detail);
  assert.equal(detail.ingredients[0].occurrences[0].rawCasDiffers, true);
  assert.equal(detail.relatedProducts.length, 1);
  assert.equal(detail.relatedProducts[0].id, 5);
  assert.equal(detail.relatedProducts[0].sharedIngredients[0].name, 'Ammonium persulfate');

  // Zero-product chemical retains its chemical detail page and missing-icon state
  const zeroProd = adapter.getChemicalDetail('444-27-9', 1, false);
  assert.ok(zeroProd);
  assert.equal(zeroProd.productTotal, 0);
  assert.equal(zeroProd.pictograms.length, 0);
  assert.equal(zeroProd.effects.length, 0);

  // Product use vs Chemical function return distinct structures
  const useRes = adapter.searchProductUse('hair bleach', 1, false);
  assert.equal(useRes.total, 2);
  const fnRes = adapter.searchChemicalFunction('preservative', 1);
  assert.equal(fnRes.total, 1);
  assert.equal(fnRes.items[0].cas, '7727-54-0');

  adapter.close();
});
