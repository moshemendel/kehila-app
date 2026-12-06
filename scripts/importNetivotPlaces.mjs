/**
 * Imports Netivot's synagogues and women's mikvehs from docs/netivot-import/
 * (netivot-synagogues.xlsx, netivot-mikvaot.xlsx) exactly the way the console's
 * Excel import would: same columns, same fields, plus the city's neighbourhood
 * list gets the new neighbourhood names.
 *
 *   node scripts/importNetivotPlaces.mjs --city <cityId>          # dry run
 *   node scripts/importNetivotPlaces.mjs --city <cityId> --write  # writes
 *
 * Re-runnable: a synagogue/mikveh already in the city with the same name + address
 * is skipped. Nothing is ever deleted or overwritten.
 */
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const arg = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const WRITE = process.argv.includes('--write');
const CITY = arg('--city');
if (!CITY) { console.error('Missing --city <cityId>'); process.exit(1); }

const XLSX = createRequire('C:/Users/MosheMendelovich/kehila-admin/package.json')('xlsx');
const read = (f) => {
  const wb = XLSX.readFile(join(__dirname, '../docs/netivot-import/', f));
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
};
const norm = (s) => String(s ?? '').replace(/["'׳״]/g, '').replace(/\s+/g, ' ').trim();
const str = (v) => String(v ?? '').trim();
const num = (v) => parseFloat(v) || undefined;
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

const syns = read('netivot-synagogues.xlsx').map((r) => clean({
  name: str(r['שם']),
  neighborhood: str(r['שכונה']),
  address: str(r['כתובת']) ? { he: str(r['כתובת']) } : undefined,
  phone: str(r['טלפון']),
  rabbi: str(r['שם הרב']),
  rabbiPhone: str(r['טלפון רב']),
  gabbaiName: str(r['שם גבאי']),
  gabbaiPhone: str(r['טלפון גבאי']),
  latitude: num(r['קו רוחב']),
  longitude: num(r['קו אורך']),
  notes: str(r['הערות']),
})).filter((r) => r.name);

const mikvaot = read('netivot-mikvaot.xlsx').map((r) => clean({
  name: str(r['שם']),
  type: ['women', 'men', 'both'].includes(str(r['סוג'])) ? str(r['סוג']) : 'women',
  neighborhood: str(r['שכונה']),
  address: str(r['כתובת']),
  phone: str(r['טלפון']),
  latitude: num(r['קו רוחב']),
  longitude: num(r['קו אורך']),
  notes: str(r['הערות']),
})).filter((r) => r.name && r.address);

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(JSON.parse(readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8'))) });
const db = getFirestore();

const city = await db.collection('cities').doc(CITY).get();
if (!city.exists) { console.error('City not found:', CITY); process.exit(1); }
const knownHoods = new Set(city.data().neighborhoods ?? []);

const existingSyn = await db.collection('synagogues').where('cityId', '==', CITY).get();
const haveSyn = new Set(existingSyn.docs.map((d) => norm(d.data().name) + '|' + norm(d.data().address?.he)));
const existingMk = await db.collection('mikvaot').where('cityId', '==', CITY).get();
const haveMk = new Set(existingMk.docs.map((d) => norm(d.data().name) + '|' + norm(d.data().address)));

const newSyn = syns.filter((r) => !haveSyn.has(norm(r.name) + '|' + norm(r.address?.he)));
const newMk = mikvaot.filter((r) => !haveMk.has(norm(r.name) + '|' + norm(r.address)));
const newHoods = [...new Set([...newSyn, ...newMk].map((r) => r.neighborhood).filter(Boolean))].filter((n) => !knownHoods.has(n));

console.log(`synagogues: ${syns.length} in file · already in city ${syns.length - newSyn.length} · to add ${newSyn.length}`);
console.log(`mikvaot:    ${mikvaot.length} in file · already in city ${mikvaot.length - newMk.length} · to add ${newMk.length}`);
console.log(`new neighbourhoods for the city list: ${newHoods.join(' · ') || '—'}`);

if (!WRITE) { console.log('Dry run. Add --write to apply.'); process.exit(0); }

const batch = db.batch();
for (const r of newSyn) {
  const ref = db.collection('synagogues').doc();
  batch.set(ref, { ...r, id: ref.id, cityId: CITY, weeklySchedule: { shacharit: [], mincha: [], maariv: [] }, updatedAt: FieldValue.serverTimestamp() });
}
for (const r of newMk) {
  const ref = db.collection('mikvaot').doc();
  batch.set(ref, { ...r, id: ref.id, cityId: CITY, hoursSchedule: [], requiresAppointment: false, updatedAt: FieldValue.serverTimestamp() });
}
if (newHoods.length) batch.update(db.collection('cities').doc(CITY), { neighborhoods: FieldValue.arrayUnion(...newHoods) });
await batch.commit();
console.log(`Wrote ${newSyn.length} synagogues, ${newMk.length} mikvaot, ${newHoods.length} neighbourhoods.`);
