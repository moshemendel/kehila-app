/**
 * Imports Netivot's kosher businesses from docs/netivot-import/netivot-businesses.xlsx
 * (made from netivot.md.gov.il) as full business documents — what the console's
 * Excel import cannot do: category keys + categories[], businessType, and a
 * local-rabbanut certificate carrying the kashrut level (mehadrin / regular).
 *
 *   node scripts/importNetivotBusinesses.mjs --city <cityId>           # dry run, prints the plan
 *   node scripts/importNetivotBusinesses.mjs --city <cityId> --write   # writes to Firestore
 *   optional: --valid-until 2027-12-31   (certificate end date; default 2027-12-31)
 *
 * Re-runnable: a business already in the city with the same name + address is
 * skipped, so nothing is duplicated or overwritten. Nothing is ever deleted.
 * Needs scripts/serviceAccount.json. Reads the xlsx through kehila-admin's xlsx.
 */
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { randomUUID } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const arg = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const WRITE = process.argv.includes('--write');
const CITY = arg('--city');
const VALID_UNTIL = arg('--valid-until') ?? '2027-12-31';
if (!CITY) { console.error('Missing --city <cityId>'); process.exit(1); }

const XLSX = createRequire('C:/Users/MosheMendelovich/kehila-admin/package.json')('xlsx');
const wb = XLSX.readFile(join(__dirname, '../docs/netivot-import/netivot-businesses.xlsx'));
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });

const CAT_KEY = { 'בשרי': 'meat', 'חלבי': 'dairy', 'פרווה': 'pareve' };
const TYPE_KEY = { 'מסעדה / מזון מהיר': 'serving', 'חנות מזון': 'store', 'קייטרינג': 'catering', 'אולם אירועים': 'hall', 'מפעל': 'factory' };
const LEVEL_KEY = { 'מהדרין': 'mehadrin', 'רגילה': 'regular' };
const norm = (s) => String(s ?? '').replace(/["'׳״]/g, '').replace(/\s+/g, ' ').trim();

function categoriesOf(r) {
  const out = [];
  const name = r['שם'];
  if (/מאפ|אופה|בייקרי|לחם|קונדיטוריה/.test(name)) out.push('bakery');
  if (/קפה/.test(name)) out.push('cafe');
  if (/פיצה/.test(name)) out.push('pizza');
  if (/גלידה|גלידר/.test(name) || /גלידריות/.test(r['ענף (לא מיובא)'])) out.push('icecream');
  if (/איטליז|קצבית/.test(name)) out.push('butcher');
  if (/אוכל מוכן/.test(name)) out.push('prepared');
  if (/יקב/.test(name)) out.push('wine');
  for (const [w, k] of Object.entries(CAT_KEY)) if (String(r['סיווג מלא (לא מיובא)']).includes(w)) out.push(k);
  return [...new Set(out)];
}

const today = new Date().toISOString().slice(0, 10);
const docs = rows.map((r) => {
  const categories = categoriesOf(r);
  const level = LEVEL_KEY[r['רמת כשרות (לא מיובא)']] ?? 'regular';
  return {
    cityId: CITY,
    name: String(r['שם']).trim(),
    category: categories[0] ?? 'meat',
    categories,
    businessType: TYPE_KEY[r['סוג עסק מוצע (לא מיובא)']] ?? 'serving',
    address: String(r['כתובת']).trim(),
    openingHours: {},
    kosherCertificates: [{
      id: randomUUID(),
      certifierType: 'local_rabbanut',
      issuedBy: 'רבנות נתיבות',
      kosherLevel: [level],
      validFrom: today,
      validUntil: VALID_UNTIL,
      isActive: true,
      notes: 'יובא מאתר המועצה הדתית נתיבות – לאמת מול המחלקה',
    }],
  };
});

const missingCat = docs.filter((d) => !d.categories.length);
console.log(`${docs.length} businesses · mehadrin ${docs.filter((d) => d.kosherCertificates[0].kosherLevel[0] === 'mehadrin').length} · no category found: ${missingCat.length}`);
missingCat.forEach((d) => console.log('  no category (defaults to meat):', d.name));

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(JSON.parse(readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8'))) });
const db = getFirestore();

const existing = await db.collection('businesses').where('cityId', '==', CITY).get();
const have = new Set(existing.docs.map((d) => norm(d.data().name) + '|' + norm(d.data().address)));
const todo = docs.filter((d) => !have.has(norm(d.name) + '|' + norm(d.address)));
console.log(`already in city: ${docs.length - todo.length} · to add: ${todo.length}`);

if (!WRITE) { console.log('Dry run. Add --write to apply.'); process.exit(0); }
for (let i = 0; i < todo.length; i += 400) {
  const batch = db.batch();
  for (const d of todo.slice(i, i + 400)) {
    const ref = db.collection('businesses').doc();
    batch.set(ref, { ...d, id: ref.id, updatedAt: FieldValue.serverTimestamp() });
  }
  await batch.commit();
}
console.log(`Wrote ${todo.length} businesses.`);
