/** Undoes what the how-to recordings add to the demo city, so they can be re-recorded. */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';
initializeApp({ credential: cert(JSON.parse(readFileSync(new URL('./serviceAccount.json', import.meta.url), 'utf8'))) });
const ref = getFirestore().collection('synagogues').doc('0qYP9JsoDI6wXMolCVRe');   // gabbai demo shul
const ws = (await ref.get()).data().weeklySchedule;
for (const k of Object.keys(ws)) if (Array.isArray(ws[k])) ws[k] = ws[k].filter((t) => !['17:05','17:00','16:55'].includes(t.time));
const d = (await ref.get()).data();
await ref.update({
  weeklySchedule: ws,
  shiurim: (d.shiurim || []).filter((x) => x.title !== 'דף יומי'),
  synagogueEvents: (d.synagogueEvents || []).filter((x) => x.title !== 'סעודה שלישית לכל הקהילה'),
});
console.log('reset gabbai demo shul');
const pend = await getFirestore().collection('pending_events').where('title', '==', 'סעודה שלישית לכל הקהילה').get();
for (const d of pend.docs) await d.ref.delete();
console.log('removed', pend.size, 'pending events');

// City-wide events: what events-manager-1 publishes, and what approving the gabbai's event copies there.
for (const title of ['ערב קהילתי לתושבים', 'סעודה שלישית לכל הקהילה']) {
  const q = await getFirestore().collection('events').where('title', '==', title).get();
  for (const e of q.docs) if (e.data().cityId === 'demo-maale-adumim') await e.ref.delete();
}

// events-manager-1 needs one event waiting for approval.  node scripts/reset-guide-demo.mjs --seed-pending
if (process.argv.includes('--seed-pending')) {
  const when = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) + 'T17:00';
  await getFirestore().collection('pending_events').add({
    cityId: 'demo-maale-adumim', status: 'pending', title: 'סעודה שלישית לכל הקהילה',
    description: 'כולם מוזמנים, הכניסה חופשית', category: 'community', startDate: when, endDate: when,
    location: 'אולם בית הכנסת', organizer: 'מעלות לדוד', isAlert: false, audience: 'all',
    synagogueId: ref.id, synagogueName: 'מעלות לדוד', submittedBy: '', submittedByName: 'גבאי הדגמה',
    createdAt: new Date(),
  });
  console.log('seeded one pending event');
}
