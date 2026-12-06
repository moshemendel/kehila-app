/**
 * Fills the missing cbsCode on DEFAULT areas (a plain city's one area, seeded
 * from the city by backfillDefaultAreas.mjs, which never wrote a code), by
 * looking the area's name up in data.gov.il's locality registry. The code is
 * what the street autocomplete (AddressField) keys on.
 *
 *   node scripts/backfillAreaCbsCodes.mjs              # dry run
 *   node scripts/backfillAreaCbsCodes.mjs --write
 *
 * Only fills an ABSENT cbsCode on isDefault areas; never overwrites. A name
 * with no single registry match is reported and left alone.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';

const API = 'https://data.gov.il/api/3/action/datastore_search';
const RESOURCE_ID = '9ad3862c-8391-4b2f-84a4-2d4c68625f4b';
const WRITE = process.argv.includes('--write');
const norm = (n) => n.replace(/["'׳״\-–]/g, ' ').replace(/\s+/g, ' ').trim();

async function lookup(name) {
  const key = norm(name);
  for (const url of [
    `${API}?resource_id=${RESOURCE_ID}&filters=${encodeURIComponent(JSON.stringify({ שם_ישוב: name.trim() }))}&limit=1`,
    `${API}?resource_id=${RESOURCE_ID}&q=${encodeURIComponent(name.trim())}&limit=200`,
  ]) {
    const json = await (await fetch(url)).json();
    const rows = json?.result?.records ?? [];
    const hits = [...new Set(rows.filter((r) => norm(r['שם_ישוב'] ?? '') === key).map((r) => r['סמל_ישוב']))];
    if (hits.length === 1) return String(hits[0]);
    if (hits.length > 1) return null;
  }
  return null;
}

initializeApp({ credential: cert(JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'))) });
const db = getFirestore();

const snap = await db.collection('areas').where('isDefault', '==', true).get();
let fix = 0, skip = 0;
for (const d of snap.docs) {
  const a = d.data();
  if (a.cbsCode) { console.log(`  ok       ${d.id}  ${a.name}  ${a.cbsCode}`); continue; }
  const code = await lookup(a.name ?? '');
  if (!code) { skip++; console.log(`  NO MATCH ${d.id}  "${a.name}"  (cityId ${a.cityId}) — set by hand`); continue; }
  fix++;
  console.log(`  ${WRITE ? 'set     ' : 'would set'} ${d.id}  "${a.name}"  → ${code}`);
  if (WRITE) await d.ref.update({ cbsCode: code, updatedAt: FieldValue.serverTimestamp() });
}
console.log(`\n${fix} to fill, ${skip} unmatched.${WRITE ? '' : '  Dry run — re-run with --write.'}`);
