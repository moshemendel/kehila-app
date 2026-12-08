/**
 * Creates one training account per staff role in the hidden demo city, for the
 * how-to videos. Emails are @kehila.test (undeliverable by design); passwords
 * are random and written to assets/guides/credentials.local.json (gitignored).
 *
 *   node scripts/make-demo-staff.mjs            dry run
 *   node scripts/make-demo-staff.mjs --apply    create
 *
 * Tier-3 roles are bound to demo-city objects: a gabbai to one synagogue, an
 * attendant to one mikveh, a business manager / mashgiach to one business.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { randomBytes } from 'crypto';

const CITY = 'demo-maale-adumim';
const apply = process.argv.includes('--apply');
initializeApp({ credential: cert(JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'))) });
const db = getFirestore(); const auth = getAuth();

const first = async (col, extra) => {
  const s = await db.collection(col).where('cityId', '==', CITY).limit(1).get();
  return s.docs[0]?.id;
};
const syn = await first('synagogues'), mik = await first('mikvaot'), biz = await first('businesses');

const STAFF = [
  ['city_admin', 'מנהל עיר הדגמה', {}],
  ['gabbai', 'גבאי הדגמה', { managedSynagogueIds: [syn] }],
  ['mikveh_attendant', 'בלנית הדגמה', { managedMikvehIds: [mik] }],
  ['business_manager', 'בעל עסק הדגמה', { managedRestaurantIds: [biz] }],
  ['mashgiach', 'משגיח הדגמה', { supervisedBusinessIds: [biz] }],
  ['kosher_manager', 'מנהל כשרות הדגמה', {}],
  ['mikveh_manager', 'מנהל מקוואות הדגמה', {}],
  ['eruv_manager', 'ממונה עירוב הדגמה', {}],
  ['event_manager', 'מנהל אירועים הדגמה', {}],
  ['synagogue_manager', 'מנהל בתי כנסת הדגמה', {}],
  ['content_admin', 'מנהל תוכן הדגמה', {}],
];
console.log(apply ? 'CREATING' : 'DRY RUN', 'in', CITY, { syn, mik, biz });
const out = existsSync('assets/guides/credentials.local.json')
  ? JSON.parse(readFileSync('assets/guides/credentials.local.json', 'utf8')) : {};
for (const [role, name, extra] of STAFF) {
  const email = `demo-${role.replace(/_/g, '-')}@kehila.test`;
  console.log(' ', role, email);
  if (!apply) continue;
  try { await auth.getUserByEmail(email); console.log('    exists, skipped'); continue; } catch {}
  const password = randomBytes(9).toString('base64url');
  const u = await auth.createUser({ email, password, displayName: name });
  await db.collection('users').doc(u.uid).set({
    uid: u.uid, email, displayName: name, photoURL: null, cityId: CITY, homeCityId: CITY,
    role, roles: [role], managedSynagogueIds: [], managedRestaurantIds: [], ...extra,
    createdAt: new Date(),
  });
  out[role] = { email, password };
}
if (apply) writeFileSync('assets/guides/credentials.local.json', JSON.stringify(out, null, 1));
console.log(apply ? 'done.' : 'dry run only.');
