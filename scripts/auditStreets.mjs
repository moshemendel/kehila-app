/**
 * READ-ONLY: checks every listing's street against data.gov.il's official street
 * list for the city, and suggests the registry spelling for near-misses.
 *
 *   node scripts/auditStreets.mjs --city <cityId> --cbs <סמל ישוב> [--out report.json]
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync } from 'fs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i === -1 ? null : argv[i + 1]; };
const CITY = opt('--city'), CBS = Number(opt('--cbs')), OUT = opt('--out');
const COLS = ['synagogues', 'businesses', 'mikvaot', 'gemachs', 'events'];

const API = 'https://data.gov.il/api/3/action/datastore_search';
const RESOURCE = '9ad3862c-8391-4b2f-84a4-2d4c68625f4b';
const registry = [];
for (let off = 0; ; off += 1000) {
  const j = await (await fetch(`${API}?resource_id=${RESOURCE}&filters=${encodeURIComponent(JSON.stringify({ סמל_ישוב: CBS }))}&limit=1000&offset=${off}`)).json();
  const recs = j.result.records;
  registry.push(...recs.map((r) => String(r['שם_רחוב']).trim()));
  if (recs.length < 1000) break;
}
const official = [...new Set(registry.filter((n) => n && !n.startsWith('שכ ')))];

const TITLES = new Set(['דר', 'ד', 'ר', 'רחוב', 'רח', 'שדרות', 'שד', 'דרך', 'כיכר', 'ככר', 'הרב', 'רבי']);
const FIN = { ם: 'מ', ן: 'נ', ך: 'כ', ף: 'פ', ץ: 'צ' };
const toks = (s) => String(s).replace(/["'`׳״]/g, '').replace(/[-–.,()]/g, ' ').replace(/[םןךףץ]/g, (c) => FIN[c])
  .split(/\s+/).filter(Boolean).map((w) => (w.length > 3 && w.startsWith('ה') ? w.slice(1) : w)).filter((w) => !TITLES.has(w)).sort();
const key = (s) => toks(s).join('');
const lev = (a, b) => { const m = [...Array(a.length + 1)].map((_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length]; };
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
const index = official.map((o) => ({ o, k: key(o) }));

const streetOf = (a) => String(a ?? '').replace(/\([^)]*\)/g, '').replace(/\s*[-–]?\s*(מקלט|כיתת ממד|ביס |בי"ס).*$/, '')
  .replace(/\s+פינת\s.*$/, '').replace(/\s+\d+\s*[א-ת]?(\/\d+)?\s*$/, '').replace(/\s+/g, ' ').trim();

initializeApp({ credential: cert(JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'))) });
const db = getFirestore();

const groups = new Map();
for (const col of COLS) {
  const snap = await db.collection(col).where('cityId', '==', CITY).get();
  for (const d of snap.docs) {
    const x = d.data();
    const addr = (typeof x.address === 'string' ? x.address : x.address?.he) ?? '';
    const street = streetOf(addr);
    if (!street) continue;
    const g = groups.get(street) ?? { street, listings: [] };
    g.listings.push({ col, id: d.id, name: x.name?.he ?? x.name ?? '', address: addr });
    groups.set(street, g);
  }
}

const out = { exact: [], suggest: [], unknown: [] };
for (const g of groups.values()) {
  const k = key(g.street);
  const exact = index.find((e) => e.k === k);
  if (exact) { out.exact.push({ ...g, official: exact.o, same: exact.o === g.street }); continue; }
  const best = index.map((e) => ({ o: e.o, s: sim(k, e.k) })).sort((a, b) => b.s - a.s)[0];
  (best && best.s >= 0.8 ? out.suggest : out.unknown).push({ ...g, closest: best?.o, score: +(best?.s ?? 0).toFixed(2) });
}
const n = (a) => a.reduce((t, g) => t + g.listings.length, 0);
console.log(`registry: ${official.length} streets | distinct streets in listings: ${groups.size}`);
console.log(`matches registry: ${out.exact.length} streets (${n(out.exact)} listings), of which spelled differently: ${out.exact.filter((g) => !g.same).length}`);
console.log(`near-miss with a suggestion: ${out.suggest.length} (${n(out.suggest)} listings)`);
console.log(`no match: ${out.unknown.length} (${n(out.unknown)} listings)`);
console.log('\n── spelled differently from the registry (auto-fixable) ──');
for (const g of out.exact.filter((g) => !g.same)) console.log(`  "${g.street}" → "${g.official}"  (${g.listings.length})`);
console.log('\n── near-miss: probably a typo ──');
for (const g of out.suggest) console.log(`  "${g.street}" → "${g.closest}"  [${g.score}]  (${g.listings.length}) ${g.listings.slice(0, 2).map((l) => l.name).join(', ')}`);
console.log('\n── no match in the registry ──');
for (const g of out.unknown) console.log(`  "${g.street}"  closest: "${g.closest}" [${g.score}]  (${g.listings.length}) ${g.listings.slice(0, 2).map((l) => l.name).join(', ')}`);
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
