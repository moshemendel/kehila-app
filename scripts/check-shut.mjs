/**
 * End-to-end check of the שו"ת section against the DEPLOYED functions and rules.
 *
 *   node scripts/check-shut.mjs            (about 7 minutes: it waits for shutTick)
 *   node scripts/check-shut.mjs --quick    (skips the escalation wait)
 *
 * Works in a temporary hidden city with throwaway accounts that have no push
 * tokens, so nobody is notified, and removes all of it at the end, including
 * on failure. Same approach as check-delete-account.mjs.
 *
 * What it proves:
 *   1. questions on different topics asked at the same moment go to different
 *      rabbis (kashrut → council rabbi, Shabbat → kollel head, mourning → city rav)
 *   2. only the asker and the city's rabbis can read a question
 *   3. answering, a follow-up going back to the same rabbi, claim, transfer,
 *      and a topic change that routes the question afresh
 *   4. publishing writes a public entry with no trace of the asker; taking
 *      consent back removes it
 *   5. (without --quick) an overdue question moves to the shift's backup
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';

const QUICK = process.argv.includes('--quick');
const sa = JSON.parse(readFileSync('scripts/serviceAccount.json', 'utf8'));
initializeApp({ credential: cert(sa) });
const db = getFirestore();
const auth = getAuth();
const apiKey = readFileSync('src/services/firebase.ts', 'utf8').match(/apiKey:\s*"([^"]+)"/)[1];
const FN = (name) => `https://europe-west1-${sa.project_id}.cloudfunctions.net/${name}`;
const FS = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;

const stamp = Date.now();
const CITY = `shut-check-${stamp}`;
const uids = [];
let failures = 0;

function check(label, pass, detail = '') {
  if (!pass) failures++;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
}

async function account(name, extra) {
  const u = await auth.createUser({ email: `shut-check-${name}-${stamp}@kehila.test` });
  uids.push(u.uid);
  await db.collection('users').doc(u.uid).set({
    uid: u.uid, email: u.email, displayName: name, role: 'user', roles: ['user'],
    cityId: CITY, homeCityId: CITY, isTestAccount: true, createdAt: new Date(), ...extra,
  });
  const custom = await auth.createCustomToken(u.uid);
  const { idToken } = await (await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: custom, returnSecureToken: true }) })).json();
  return { uid: u.uid, token: idToken };
}

async function call(who, name, data) {
  const res = await fetch(FN(name), {
    method: 'POST',
    headers: { Authorization: `Bearer ${who.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  const body = await res.json().catch(() => null);
  if (res.status !== 200) throw new Error(`${name} ${res.status}: ${JSON.stringify(body?.error ?? body)}`);
  return body.result;
}

/** HTTP status of reading a document as this account (null = signed out). */
async function readAs(who, path) {
  const res = await fetch(`${FS}/${path}`, { headers: who ? { Authorization: `Bearer ${who.token}` } : {} });
  return res.status;
}

const q = async (id) => (await db.collection('halachaQuestions').doc(id).get()).data();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  // ── A city with three rabbis, each on shift today and tomorrow ──────────
  const today = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }).format(new Date()));
  const days = [today, (today + 1) % 7];
  const shift = (id, day, rabbiId, extra = {}) => ({ id: `${id}${day}`, day, from: '00:00', to: '24:00', rabbiId, ...extra });
  await db.collection('cities').doc(CITY).set({
    name: 'בדיקת שו"ת', hidden: true, country: 'IL', timezone: 'Asia/Jerusalem', latitude: 31.4, longitude: 34.6,
    halachaRabbis: [
      { id: 'rav', name: 'הרב העיר (בדיקה)' },
      { id: 'kollel', name: 'ראש הכולל (בדיקה)' },
      { id: 'council', name: 'רב המועצה (בדיקה)' },
    ],
    shutSettings: {
      enabled: true, targetMinutes: 60,
      topics: [
        { id: 'shabbat', name: 'שבת' }, { id: 'kashrut', name: 'כשרות' },
        { id: 'avelut', name: 'אבלות' }, { id: 'tahara', name: 'טהרה', sensitive: true },
      ],
      rabbis: [
        { rabbiId: 'rav', topicIds: 'all' },
        { rabbiId: 'kollel', topicIds: ['shabbat'] },
        { rabbiId: 'council', topicIds: ['kashrut'] },
      ],
      schedule: days.flatMap((d) => [
        shift('r', d, 'rav'), shift('k', d, 'kollel', { backupRabbiId: 'rav' }), shift('c', d, 'council'),
      ]),
      fallbackRabbiId: 'rav',
    },
  });

  const asker = await account('asker');
  const outsider = await account('outsider');
  const rav = await account('rav', { role: 'halacha_rabbi', roles: ['halacha_rabbi'], halachaRabbiIds: ['rav'] });
  const kollel = await account('kollel', { role: 'halacha_rabbi', roles: ['halacha_rabbi'], halachaRabbiIds: ['kollel'] });
  const council = await account('council', { role: 'halacha_rabbi', roles: ['halacha_rabbi'], halachaRabbiIds: ['council'] });

  // ── 1. Routing by topic, at the same moment ──────────────────────────────
  console.log('\n1. routing by topic');
  const ask = (topicId, text) => call(asker, 'askHalachaQuestion', {
    cityId: CITY, topicId, text, minhag: 'sefaradi', publishConsent: true,
  });
  const [kash, shab, avel] = await Promise.all([
    ask('kashrut', 'נשפך חלב חם על סיר בשרי נקי, מה דינו?'),
    ask('shabbat', 'האם מותר לחמם עוגה על הפלטה בשבת?'),
    ask('avelut', 'עד מתי אומרים קדיש על אב?'),
  ]);
  check('kashrut → council rabbi', (await q(kash.id)).assignedRabbiId === 'council', (await q(kash.id)).assignedRabbiId);
  check('Shabbat → kollel head', (await q(shab.id)).assignedRabbiId === 'kollel', (await q(shab.id)).assignedRabbiId);
  check('mourning (nobody\'s own topic) → city rav', (await q(avel.id)).assignedRabbiId === 'rav', (await q(avel.id)).assignedRabbiId);
  check('the asker is told when to expect an answer', typeof kash.dueAt === 'number' && kash.status === 'assigned');
  check('the Shabbat question carries its shift\'s backup', (await q(shab.id)).backupRabbiId === 'rav');

  // ── 2. Who can read a question ───────────────────────────────────────────
  console.log('\n2. privacy');
  check('the asker reads it', await readAs(asker, `halachaQuestions/${kash.id}`) === 200);
  check('a rabbi of the city reads it', await readAs(kollel, `halachaQuestions/${kash.id}`) === 200);
  check('another resident cannot', await readAs(outsider, `halachaQuestions/${kash.id}`) === 403);
  check('signed out cannot', await readAs(null, `halachaQuestions/${kash.id}`) === 403);
  let refused = false;
  try { await call(outsider, 'halachaQuestionAction', { questionId: kash.id, action: 'answer', text: 'x x' }); }
  catch { refused = true; }
  check('another resident cannot answer it', refused);

  // ── 3. Answer, follow-up, claim, transfer, topic change ──────────────────
  console.log('\n3. answering and passing on');
  await call(council, 'halachaQuestionAction', { questionId: kash.id, action: 'answer', text: 'אם הסיר היה נקי וצונן, ידיחנו ומותר.' });
  let k = await q(kash.id);
  check('answered, and the asker has an unread answer', k.status === 'answered' && k.askerUnread === true);
  check('the answer is signed with the rabbi\'s name', k.messages.at(-1).rabbiName === 'רב המועצה (בדיקה)');
  await call(asker, 'halachaQuestionAction', { questionId: kash.id, action: 'followUp', text: 'והסיר היה חם?' });
  k = await q(kash.id);
  check('a follow-up goes back to the rabbi who answered', k.status === 'assigned' && k.assignedRabbiId === 'council');
  await call(council, 'halachaQuestionAction', { questionId: kash.id, action: 'answer', text: 'אם היה חם, יש לשאול שוב עם פרטים.' });

  await call(rav, 'halachaQuestionAction', { questionId: avel.id, action: 'claim' });
  check('claim stops the question moving on', !!(await q(avel.id)).claimedAt);
  await call(rav, 'halachaQuestionAction', { questionId: avel.id, action: 'transfer', rabbiId: 'kollel' });
  check('transfer hands it to the other rabbi', (await q(avel.id)).assignedRabbiId === 'kollel');
  await call(kollel, 'halachaQuestionAction', { questionId: avel.id, action: 'setTopic', topicId: 'kashrut' });
  const a = await q(avel.id);
  check('a corrected topic routes it afresh', a.topicId === 'kashrut' && a.assignedRabbiId === 'council', `${a.topicId} → ${a.assignedRabbiId}`);

  // ── 4. Publishing ────────────────────────────────────────────────────────
  console.log('\n4. publishing');
  const pub = await call(council, 'halachaQuestionAction', {
    questionId: kash.id, action: 'publish', topicIds: ['kashrut'], tags: ['בשר וחלב'],
    question: 'נשפך חלב חם על סיר בשרי. מה הדין?', answer: 'אם הסיר היה נקי וצונן, ידיחנו ומותר.',
  });
  const entry = (await db.collection('shut').doc(pub.id).get()).data();
  check('a public entry exists', !!entry);
  check('it holds no trace of the asker', entry && !JSON.stringify(entry).includes(asker.uid) && !('askerUid' in entry));
  check('it names the rabbi and the topic', entry?.rabbiName === 'רב המועצה (בדיקה)' && entry?.topicNames?.[0] === 'כשרות');
  check('anyone can read it, signed out', await readAs(null, `shut/${pub.id}`) === 200);
  let noConsent = false;
  await call(asker, 'askHalachaQuestion', { cityId: CITY, topicId: 'shabbat', text: 'שאלה פרטית שלא לפרסום', minhag: 'any', publishConsent: false })
    .then(async (r) => {
      await call(kollel, 'halachaQuestionAction', { questionId: r.id, action: 'answer', text: 'תשובה' });
      try { await call(kollel, 'halachaQuestionAction', { questionId: r.id, action: 'publish', question: 'שאלה שאלה', answer: 'תשובה', topicIds: [] }); }
      catch { noConsent = true; }
    });
  check('without consent it cannot be published', noConsent);
  await call(asker, 'halachaQuestionAction', { questionId: kash.id, action: 'setConsent', publishConsent: false });
  check('taking consent back removes the entry', !(await db.collection('shut').doc(pub.id).get()).exists);

  // ── 5. Escalation ────────────────────────────────────────────────────────
  if (!QUICK) {
    console.log('\n5. escalation (waiting for shutTick, up to 6 minutes)');
    await db.collection('halachaQuestions').doc(shab.id).update({ dueAt: Timestamp.fromMillis(Date.now() - 60_000) });
    let moved = null;
    for (let i = 0; i < 36 && !moved; i++) {
      await sleep(10_000);
      const s = await q(shab.id);
      if (s.assignedRabbiId !== 'kollel') moved = s;
    }
    check('an overdue question moves to the shift\'s backup', moved?.assignedRabbiId === 'rav', moved?.assignedRabbiId ?? 'did not move');
    check('the move is recorded', moved?.escalations?.some((e) => e.reason === 'overdue'));
  }
} catch (e) {
  failures++;
  console.error('\n  ERROR', e.message);
} finally {
  // ── Clean up everything this run made ────────────────────────────────────
  const qs = await db.collection('halachaQuestions').where('cityId', '==', CITY).get();
  const es = await db.collection('shut').where('cityId', '==', CITY).get();
  await Promise.all([...qs.docs, ...es.docs].map((d) => d.ref.delete()));
  await Promise.all(uids.map((u) => db.collection('users').doc(u).delete()));
  await Promise.all(uids.map((u) => auth.deleteUser(u).catch(() => undefined)));
  await db.collection('shutState').doc(CITY).delete().catch(() => undefined);
  await db.collection('cities').doc(CITY).delete();
  console.log(`\ncleaned up: ${qs.size} questions, ${es.size} entries, ${uids.length} accounts, the test city`);
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
}
