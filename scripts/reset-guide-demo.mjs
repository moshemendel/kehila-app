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
