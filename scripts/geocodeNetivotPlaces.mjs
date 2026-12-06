/**
 * Looks up coordinates for a city's synagogues and mikvehs that have none, with
 * OpenStreetMap's Nominatim (the same service the console's map picker uses).
 *
 *   node scripts/geocodeNetivotPlaces.mjs --city <cityId> [--out report.json]   # report only
 *   node scripts/geocodeNetivotPlaces.mjs --city <cityId> --write [--only house] # saves the hits
 *
 * Each hit is graded: "house" (the building), "street" (somewhere along the street —
 * a rough pin) or none. --write saves only the grades allowed by --only
 * (default: house + street); `--only house` saves exact buildings only.
 * Documents that already have coordinates are never touched.
 * Nominatim's policy: one request a second, identified client.
 */
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const arg = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const CITY = arg('--city');
const WRITE = process.argv.includes('--write');
const ONLY = arg('--only');
const OUT = arg('--out');
if (!CITY) { console.error('Missing --city <cityId>'); process.exit(1); }

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(JSON.parse(readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8'))) });
const db = getFirestore();

const city = (await db.collection('cities').doc(CITY).get()).data();
const cityName = city?.name?.he ?? city?.name ?? '';
const c = city?.coordinates ?? city?.center ?? {};
const lat0 = c.latitude ?? c.lat ?? city?.latitude;
const lon0 = c.longitude ?? c.lng ?? c.lon ?? city?.longitude;
console.log('city:', cityName, lat0, lon0);

const targets = [];
for (const col of (arg('--cols') ?? 'synagogues,mikvaot').split(',')) {
  const snap = await db.collection(col).where('cityId', '==', CITY).get();
  for (const d of snap.docs) {
    const x = d.data();
    if (x.latitude && x.longitude) continue;
    const addr = (typeof x.address === 'string' ? x.address : x.address?.he) ?? '';
    targets.push({ col, id: d.id, name: x.name, addr });
  }
}
console.log('without coordinates:', targets.length);

const clean = (a) => a.replace(/\s*[-–]?\s*מקלט.*$/, '').replace(/כיתת ממד.*$/, '').replace(/\s+פינת\s.*$/, '').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lookup(q) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('countrycodes', 'il');
  url.searchParams.set('limit', '1');
  url.searchParams.set('accept-language', 'he');
  if (Number.isFinite(lat0) && Number.isFinite(lon0)) {
    const d = 0.05;
    url.searchParams.set('viewbox', `${lon0 - d},${lat0 + d},${lon0 + d},${lat0 - d}`);
    url.searchParams.set('bounded', '1');
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'kehila-geocode-check/1.0', Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return (await res.json())[0] ?? null;
}

const results = [];
for (const t of targets) {
  const a = clean(t.addr);
  let grade = 'none', hit = null;
  if (a) {
    hit = await lookup(`${a}, ${cityName}`).catch(() => null);
    await sleep(1100);
    if (hit) grade = hit.category === 'building' || /^\d/.test(String(hit.address?.house_number ?? '')) || hit.addresstype === 'house' ? 'house' : 'street';
  }
  results.push({ ...t, query: a, grade, latitude: hit ? +hit.lat : null, longitude: hit ? +hit.lon : null, found: hit?.display_name ?? '' });
}

const count = (g) => results.filter((r) => r.grade === g).length;
console.log(`house ${count('house')} · street ${count('street')} · none ${count('none')}`);
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1));
if (!WRITE) { console.log('Report only. Add --write to save.'); process.exit(0); }

const allowed = ONLY === 'house' ? ['house'] : ['house', 'street'];
const save = results.filter((r) => allowed.includes(r.grade));
for (const r of save) {
  await db.collection(r.col).doc(r.id).update({ latitude: r.latitude, longitude: r.longitude, updatedAt: FieldValue.serverTimestamp() });
}
console.log(`Saved coordinates for ${save.length}.`);
