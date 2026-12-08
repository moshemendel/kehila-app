/**
 * Asks the translate functions to fill `translations` on documents that were
 * saved before they were deployed. It only marks each document as changed; the
 * function does the translating. Safe to re-run: documents that already have
 * English text are skipped.
 *
 *   node scripts/backfill-translations.mjs                 # dry run, counts only
 *   node scripts/backfill-translations.mjs --write
 *   node scripts/backfill-translations.mjs --write --city <cityId> --only mikvaot,halls
 *
 * Needs scripts/serviceAccount.json, the functions deployed and the
 * ANTHROPIC_API_KEY secret set.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i === -1 ? null : argv[i + 1]; };
const WRITE = argv.includes('--write');
const CITY = opt('--city');
// The collections functions/src/translateContent.ts listens to.
const ALL = ['synagogues', 'businesses', 'events', 'kashrutUpdates', 'mikvaot', 'gemachs', 'cemeteries', 'halls'];
const COLS = opt('--only')?.split(',') ?? ALL;
// Slow enough that the function's calls stay inside the API rate limit.
const BATCH = 10, PAUSE_MS = 15000;

initializeApp({ credential: cert(JSON.parse(readFileSync(new URL('./serviceAccount.json', import.meta.url), 'utf8'))) });
const db = getFirestore();

for (const col of COLS) {
  const ref = CITY ? db.collection(col).where('cityId', '==', CITY) : db.collection(col);
  const todo = (await ref.get()).docs.filter((d) => !Object.keys(d.data().translations?.en ?? {}).length);
  console.log(`${col}: ${todo.length} without translations`);
  if (!WRITE) continue;
  for (let i = 0; i < todo.length; i += BATCH) {
    await Promise.all(todo.slice(i, i + BATCH).map((d) => d.ref.update({ 'translations._requested': Date.now() })));
    console.log(`  ${Math.min(i + BATCH, todo.length)} / ${todo.length}`);
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
}
if (!WRITE) console.log('\nDry run. Add --write to request the translations.');
