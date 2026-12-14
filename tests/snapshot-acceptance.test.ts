/**
 * Real-database snapshot acceptance harness (Section 7).
 *
 * Looks for Salon-Database-Kit.zip or salon.sqlite in:
 *   1. process.env.SALON_KIT_PATH
 *   2. local-data/Salon-Database-Kit.zip
 *   3. local-data/salon.sqlite
 *   4. Salon-Database-Kit.zip
 *   5. salon.sqlite
 *
 * If the verified database file is not yet present in the workspace, these tests
 * are explicitly marked skipped (pending real database import) rather than faked.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import initSqlJs from 'sql.js';
import { APPROVED_DATASET } from '../src/config/datasetConfig';
import { SalonQueryAdapter } from '../src/lib/sqlQueries';
import { parseAndVerifyDatasetBytes } from '../src/lib/zipImporter';

function locateKitFile(): string | null {
  const candidates = [
    process.env.SALON_KIT_PATH,
    'local-data/Salon-Database-Kit.zip',
    'local-data/salon.sqlite',
    'Salon-Database-Kit.zip',
    'salon.sqlite',
  ].filter((p): p is string => Boolean(p));

  for (const rel of candidates) {
    const full = path.resolve(process.cwd(), rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full;
    }
  }
  return null;
}

const kitPath = locateKitFile();

test(
  'Real snapshot acceptance suite (Section 7)',
  {
    skip: kitPath
      ? false
      : 'PENDING: Place Salon-Database-Kit.zip (or salon.sqlite) in local-data/ or set SALON_KIT_PATH to run real-database acceptance checks.',
  },
  async (t) => {
    const rawBytes = new Uint8Array(fs.readFileSync(kitPath!));
    const parsed = await parseAndVerifyDatasetBytes(
      rawBytes,
      path.basename(kitPath!),
    );

    assert.equal(parsed.sha256, APPROVED_DATASET.sqliteSha256);

    const SQL = await initSqlJs();
    const db = new SQL.Database(parsed.sqliteBytes);
    const adapter = new SalonQueryAdapter(db, { verifyExpectedCounts: true });

    try {
      await t.test('verifies exact snapshot counts', () => {
        const c = adapter.validation.counts;
        assert.equal(c.chemicals, 50);
        assert.equal(c.products, 13109);
        assert.equal(c.distinctProductNames, 12898);
        assert.equal(c.memberships, 20751);
        assert.equal(c.occurrences, 28990);
        assert.equal(c.papers, 1135);
        assert.equal(c.totalHealthEffects, 2171);
        assert.equal(c.healthEffectChemicals, 49);
        assert.equal(c.healthAnnotations, 748);
        assert.equal(c.ghsAnnotations, 1423);
        assert.equal(c.pictogramChemicals, 48);
        assert.equal(c.ppeChemicals, 42);
      });

      await t.test(
        'compares returned annotation IDs against health view for every CAS including empty sets',
        () => {
          const cov = adapter.getTrackedChemicalCoverage();
          assert.equal(cov.length, 50);
          let totalReturned = 0;
          for (const row of cov) {
            const chem = adapter.getChemicalDetail(row.cas, 1, false);
            assert.ok(chem, `Expected chemical ${row.cas}`);
            assert.equal(chem.effects.length, row.health);
            totalReturned += chem.effects.length;
          }
          assert.equal(totalReturned, 2171);
        },
      );

      await t.test(
        'Health effect mode ("skin" and "H319") retains all non-matching findings too',
        () => {
          for (const term of ['skin', 'H319']) {
            const res = adapter.searchHealthEffects(term, 1);
            assert.ok(res.total > 0, `Expected matches for ${term}`);
            const hasNonMatchingToo = res.items.some((item) =>
              item.effects.some(
                (eff) =>
                  !eff.body.toLowerCase().includes(term.toLowerCase()) &&
                  !eff.heading.toLowerCase().includes(term.toLowerCase()),
              ),
            );
            assert.ok(
              hasNonMatchingToo,
              `Expected non-matching findings to remain available for ${term}`,
            );
          }
        },
      );

      await t.test(
        'Wella Blondor Freelights shows multiple records with separate hazards for ID 4 and ID 80',
        () => {
          const res = adapter.searchProducts(
            'Wella Blondor Freelights',
            1,
            false,
          );
          assert.ok(res.total > 1);

          const p4 = adapter.getProductDetail(4, 1);
          assert.ok(p4);
          assert.match(p4.product.name, /White Lightening Powder/i);
          assert.deepEqual(
            p4.ingredients.map((i) => i.cas).sort(),
            ['7727-21-1', '7727-54-0'],
          );

          const p80 = adapter.getProductDetail(80, 1);
          assert.ok(p80);
          assert.deepEqual(
            p80.ingredients.map((i) => i.cas),
            ['7722-84-1'],
          );
        },
      );

      await t.test(
        'Diammonium peroxydisulfate resolves to 7727-54-0 (GHS03/07/08, H334) and benzalkonium chloride returns both CAS',
        () => {
          const diam = adapter.searchIngredients(
            'Diammonium peroxydisulfate',
            1,
          );
          assert.ok(diam.items.some((i) => i.cas === '7727-54-0'));
          const aps = adapter.getChemicalDetail('7727-54-0', 1, false);
          assert.ok(aps);
          const codes = aps.pictograms.map((p) => p.code);
          assert.ok(codes.includes('GHS03'));
          assert.ok(codes.includes('GHS07'));
          assert.ok(codes.includes('GHS08'));
          assert.ok(aps.effects.some((e) => e.body.includes('H334')));

          const bzk = adapter.searchIngredients('benzalkonium chloride', 1);
          const bzkCas = bzk.items.map((i) => i.cas);
          assert.ok(bzkCas.includes('8001-54-5'));
          assert.ok(bzkCas.includes('63449-41-2'));
        },
      );

      await t.test(
        '61789-40-0 shows missing-icon state and 444-27-9 retains its chemical page with 0 products',
        () => {
          const c1 = adapter.getChemicalDetail('61789-40-0', 1, false);
          assert.ok(c1);
          assert.equal(c1.pictograms.length, 0);

          const c2 = adapter.getChemicalDetail('444-27-9', 1, false);
          assert.ok(c2);
          assert.equal(c2.productTotal, 0);
        },
      );

      await t.test(
        'Product use "hair bleach" and Chemical function "preservative" return different result types',
        () => {
          const useRes = adapter.searchProductUse('hair bleach', 1, false);
          assert.ok(useRes.total > 0);
          assert.equal(typeof useRes.items[0].id, 'number');

          const fnRes = adapter.searchChemicalFunction('preservative', 1);
          assert.ok(fnRes.total > 0);
          assert.equal(typeof fnRes.items[0].cas, 'string');
          assert.ok(fnRes.items[0].matchedFunctions.length > 0);
        },
      );

      await t.test(
        'Related products share a listed CAS, never equal selected product, and have no duplicate IDs',
        () => {
          const detail = adapter.getProductDetail(4, 1);
          assert.ok(detail);
          const parentCas = new Set(detail.ingredients.map((i) => i.cas));
          const seenIds = new Set<number>();
          for (const rel of detail.relatedProducts) {
            assert.notEqual(rel.id, 4);
            assert.equal(seenIds.has(rel.id), false);
            seenIds.add(rel.id);
            assert.ok(rel.sharedIngredients.length > 0);
            assert.ok(
              rel.sharedIngredients.every((si) => parentCas.has(si.cas)),
            );
          }
        },
      );
    } finally {
      adapter.close();
    }
  },
);
