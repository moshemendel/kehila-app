/**
 * READ-ONLY audit: does each listing's saved GPS match its street address?
 *
 *   node scripts/auditLocations.mjs [--city <cityId>] [--cols synagogues,businesses,mikvaot] [--out report.json]
 *
 * For every listing with an address and coordinates it reverse-geocodes the
 * saved point (OpenStreetMap, ~1 request/second) and compares the nearest road
 * with the address's street. Also flags points far from the city centre, and
 * listings missing coordinates. Writes nothing to Firestore.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync } from 'fs';

const argv = process.argv.slice(2);
const opt = (n, d = null) => { const i = argv.indexOf(n); return i === -1 ? d : argv[i + 1]; };
const ONLY_CITY = opt('--city');
const COLS = (opt('--cols') ?? 'synagogues,businesses,mikvaot').split(',');
const OUT = opt('--out');
const MAX_KM = 12;

initializeApp({ credential: cert(JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'))) });
const db = getFirestore();

const loose = (s) => String(s ?? '').replace(/["'`׳״\-–.,()]/g, ' ').replace(/\s+/g, ' ').trim()
  .split(' ').map((w) => (w.length > 3 && w.startsWith('ה') ? w.slice(1) : w)).join(' ')
  .replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ך/g, 'כ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
  .replace(/^(רחוב|רח|שדרות|שד)\s+/, '');
const streetOf = (a) => String(a ?? '')
  .replace(/\s*[-–]?\s*(מקלט|כיתת ממד).*$/, '').replace(/\s+פינת\s.*$/, '')
  .replace(/\s+\d+\s*[א-ת]?(\/\d+)?\s*$/, '').trim();
const km = (a, b, c, d) => {
  const R = 6371, r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cityDocs = ONLY_CITY ? [await db.collection('cities').doc(ONLY_CITY).get()] : (await db.collection('cities').get()).docs;
const cities = new Map(cityDocs.filter((d) => d.exists).map((d) => {
  const c = d.data();
  return [d.id, { name: c.name?.he ?? c.name ?? d.id, lat: c.latitude, lon: c.longitude }];
}));

const cache = new Map();
async function reverse(lat, lon) {
  const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  if (cache.has(key)) return cache.get(key);
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&accept-language=he&zoom=18`;
  let out = null;
  for (let t = 0; t < 3 && !out; t++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'kehila-location-audit/1.0', Accept: 'application/json' } });
      if (res.ok) out = (await res.json())?.address ?? {};
    } catch { /* retry */ }
    await sleep(1100);
  }
  cache.set(key, out);
  return out;
}

const rows = [];
for (const col of COLS) {
  const snap = ONLY_CITY ? await db.collection(col).where('cityId', '==', ONLY_CITY).get() : await db.collection(col).get();
  for (const d of snap.docs) {
    const x = d.data();
    if (x.deleted || x.status === 'deleted') continue;
    const name = x.name?.he ?? x.name ?? '';
    const address = (typeof x.address === 'string' ? x.address : x.address?.he) ?? '';
    const city = cities.get(x.cityId);
    const base = { col, id: d.id, cityId: x.cityId, name, address, latitude: x.latitude ?? null, longitude: x.longitude ?? null };
    if (!city) { rows.push({ ...base, status: 'no-city' }); continue; }
    const hasGps = Number.isFinite(x.latitude) && Number.isFinite(x.longitude);
    if (!hasGps) { rows.push({ ...base, status: address.trim() ? 'no-gps' : 'no-gps-no-address' }); continue; }
    if (Number.isFinite(city.lat) && km(city.lat, city.lon, x.latitude, x.longitude) > MAX_KM) {
      rows.push({ ...base, status: 'far-from-city', km: +km(city.lat, city.lon, x.latitude, x.longitude).toFixed(1) });
      continue;
    }
    const street = streetOf(address);
    if (!street) { rows.push({ ...base, status: 'gps-no-address' }); continue; }
    const a = await reverse(x.latitude, x.longitude);
    const road = a?.road ?? a?.pedestrian ?? a?.footway ?? '';
    if (!a || !road) { rows.push({ ...base, status: 'unknown', road }); continue; }
    const s = loose(street), r = loose(road);
    const ok = s === r || r.includes(s) || s.includes(r);
    rows.push({ ...base, status: ok ? 'ok' : 'mismatch', road, street });
  }
}

const by = (st) => rows.filter((r) => r.status === st);
const order = ['mismatch', 'far-from-city', 'no-gps', 'unknown', 'gps-no-address', 'no-gps-no-address', 'no-city', 'ok'];
console.log(`\n${rows.length} listings`);
for (const st of order) console.log(`  ${st.padEnd(20)} ${by(st).length}`);
for (const st of ['mismatch', 'far-from-city']) {
  console.log(`\n── ${st} ──`);
  for (const r of by(st)) console.log(`  [${r.col}] ${r.name} | ${r.address} | GPS ${r.latitude},${r.longitude} | ${st === 'mismatch' ? `map says: ${r.road}` : `${r.km} km from centre`} | ${r.id}`);
}
if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
