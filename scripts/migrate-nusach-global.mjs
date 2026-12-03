/**
 * One-off: move every city's own nusach list onto one shared list,
 * config/nusach, and rewrite each synagogue's `nusach` onto it.
 *
 *   node scripts/migrate-nusach-global.mjs           # dry run: prints what would change
 *   node scripts/migrate-nusach-global.mjs --apply   # writes
 *
 * Why: each council grew its own list from free text ("מרוקו" and "מרוקאי",
 * "ספרד" and "ספרדי", "בבל" for Iraqi), plus values that are not a nusach at
 * all ("חדש", "מקלט", "לפי חזן"). The app's filter listed every spelling.
 *
 * Decisions (2026-12-03, with the product owner):
 *  - "ספרד" is nusach Sefard (Hasidic) and stays apart from Sephardi / Edot
 *    HaMizrach; councils correct a shul that meant the latter.
 *  - Community nusachim stay separate, in adjective form.
 *  - Values that are not a nusach are removed; such a shul has no nusach
 *    until its gabbai picks one.
 *
 * Each city's own `nusachOptions` is set to the shared list too, so app builds
 * from before the change (which read the city's list) show the same choices.
 * Idempotent: running it again changes nothing.
 */
import { readFileSync } from 'fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const NUSACH_LIST = [
  'אשכנז',
  'ספרד (חסידי)',
  'ספרדי – עדות המזרח',
  'מרוקאי',
  'תימני',
  'ירושלמי',
  'עיראקי',
  'בוכרי',
  'טוניסאי',
  'לובי',
  'פרסי',
  'טורקי',
  'אתיופי',
  'הודי',
  'גרוזיני',
];

/** Old value → new value; null removes it. Values already on the list map to themselves. */
const MAP = {
  'ספרד': 'ספרד (חסידי)',
  'ברסלב': 'ספרד (חסידי)',
  'ספרדי': 'ספרדי – עדות המזרח',
  'עדות המזרח': 'ספרדי – עדות המזרח',
  'מרוקו': 'מרוקאי',
  'תימן': 'תימני',
  'בבל': 'עיראקי',
  'בוכרה': 'בוכרי',
  'טוניס': 'טוניסאי',
  'לוב': 'לובי',
  'פרס': 'פרסי',
  'תורכים': 'טורקי',
  'הודו': 'הודי',
  'גרוזיה': 'גרוזיני',
  'חדש': null,
  'מקלט': null,
  'כללי': null,
  'אחיד': null,
  'לפי חזן': null,
};

const apply = process.argv.includes('--apply');
initializeApp({ credential: cert(JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'))) });
const db = getFirestore();

const toArr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const unknown = new Map();

function mapNusach(values) {
  const out = [];
  for (const raw of values) {
    const v = String(raw).trim();
    let to;
    if (NUSACH_LIST.includes(v)) to = v;
    else if (v in MAP) to = MAP[v];
    else { unknown.set(v, (unknown.get(v) ?? 0) + 1); to = v; }   // left as is, reported
    if (to && !out.includes(to)) out.push(to);
  }
  return out;
}

const syns = await db.collection('synagogues').get();
const writes = [];
for (const d of syns.docs) {
  const before = toArr(d.data().nusach);
  const after = mapNusach(before);
  if (JSON.stringify(before) !== JSON.stringify(after)) writes.push({ ref: d.ref, before, after, name: d.data().name, city: d.data().cityId });
}

console.log(`${syns.size} synagogues, ${writes.length} to rewrite`);
for (const w of writes.slice(0, 40)) console.log(`  ${w.city} · ${w.name}: [${w.before.join(', ')}] → [${w.after.join(', ')}]`);
if (writes.length > 40) console.log(`  … and ${writes.length - 40} more`);
if (unknown.size) {
  console.log('Values with no mapping (left as they are — add them to MAP or the list):');
  for (const [v, n] of unknown) console.log(`  ${v} (${n})`);
}

const cities = await db.collection('cities').get();
const cityOptions = NUSACH_LIST.map((l) => ({ key: l, label: l }));
const citiesToSet = cities.docs.filter((c) => c.data().nusachOptions);
console.log(`config/nusach ← ${NUSACH_LIST.length} options; ${citiesToSet.length} cities' nusachOptions ← the same list`);

if (!apply) {
  console.log('\nDry run — nothing written. Re-run with --apply.');
  process.exit(0);
}

await db.doc('config/nusach').set({ options: NUSACH_LIST, updatedAt: FieldValue.serverTimestamp(), updatedBy: 'migrate-nusach-global' });
for (let i = 0; i < writes.length; i += 400) {
  const batch = db.batch();
  writes.slice(i, i + 400).forEach((w) => batch.update(w.ref, { nusach: w.after }));
  await batch.commit();
}
for (const c of citiesToSet) await c.ref.update({ nusachOptions: cityOptions });
console.log(`Done: config/nusach written, ${writes.length} synagogues and ${citiesToSet.length} cities updated.`);
