/**
 * Takes a city's synagogues and/or businesses out of sight — app and console
 * alike — without deleting them, and brings them back.
 *
 *   node scripts/park-city-content.mjs <cityId> park   synagogues businesses   dry run
 *   node scripts/park-city-content.mjs <cityId> park   synagogues businesses --write
 *   node scripts/park-city-content.mjs <cityId> unpark synagogues businesses --write
 *
 * Every reader (the app's citySync, the console's pages) finds these documents
 * by `cityId`, so parking moves `cityId` to `<cityId>__parked`. The syncStamp
 * trigger treats that as "moved to another city" and writes a tombstone, so
 * phones that had cached them drop them too. Unparking moves them back and the
 * trigger re-stamps them, so phones pick them up again.
 *
 * Before parking, a JSON copy of every document goes to data/parked-<cityId>-<col>-<date>.json.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync } from 'fs';

const ALLOWED = ['synagogues', 'businesses', 'mikvaot', 'events', 'gemachs', 'cemeteries', 'eruvStatus'];
const args = process.argv.slice(2);
const write = args.includes('--write');
const [cityId, mode, ...cols] = args.filter((a) => a !== '--write');

if (!cityId || !['park', 'unpark'].includes(mode) || cols.length === 0 || cols.some((c) => !ALLOWED.includes(c))) {
  console.error('usage: node scripts/park-city-content.mjs <cityId> park|unpark <' + ALLOWED.join('|') + '>... [--write]');
  process.exit(1);
}

initializeApp({ credential: cert(JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'))) });
const db = getFirestore();

const parked = `${cityId}__parked`;
const from = mode === 'park' ? cityId : parked;
const to = mode === 'park' ? parked : cityId;
const today = new Date().toISOString().slice(0, 10);

for (const col of cols) {
  const snap = await db.collection(col).where('cityId', '==', from).get();
  console.log(`${col}: ${snap.size} documents ${from} → ${to}${write ? '' : '  (dry run)'}`);
  if (!write || snap.empty) continue;

  if (mode === 'park') {
    const file = `data/parked-${cityId}-${col}-${today}.json`;
    writeFileSync(file, JSON.stringify(snap.docs.map((d) => ({ id: d.id, ...d.data() })), null, 2));
    console.log(`  backup → ${file}`);
  }

  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { cityId: to }));
    await batch.commit();
  }
  const left = (await db.collection(col).where('cityId', '==', from).count().get()).data().count;
  console.log(`  done; ${left} left under ${from}`);
}
