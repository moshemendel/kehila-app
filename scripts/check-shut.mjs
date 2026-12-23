/**
 * End-to-end check of the שו"ת section against the DEPLOYED functions and rules.
 *
 *   node scripts/check-shut.mjs            (about 7 minutes: it waits for shutTick)
 *   node scripts/check-shut.mjs --quick    (skips the escalation wait)
 *
 * Works in temporary hidden cities with throwaway accounts that have no push
 * tokens, so nobody is notified, and removes all of it at the end, including
 * on failure. Same approach as check-delete-account.mjs.
 *
 * קהילה's national desk lives in config/shut, which is shared: for the run it
 * gets two test rabbis and is switched on, and is put back exactly as it was
 * at the end. While it runs, a dev build would show the section as active.
 *
 * What it proves:
 *   1. questions on different topics asked at the same moment go to different
 *      rabbis of the city (kashrut → council rabbi, Shabbat → kollel head,
 *      mourning → city rav)
 *   2. a tradition (shita) the city's rabbis on shift do not rule by goes to a
 *      קהילה rabbi who does; one a city rabbi rules by stays in the city, even
 *      over the topic's own rabbi; a city with no desk, or none on shift now,
 *      sends its questions to קהילה
 *   3. only the asker and the rabbis of the desks a question went through can
 *      read it
 *   4. answering, a follow-up going back to the same rabbi, claim, transfer
 *      (also to קהילה), and a topic change that routes the question afresh
 *   5. publishing names the asker only as they chose (never more than the
 *      rabbi allows), shows the tradition and who answered, and holds no uid;
 *      taking consent back removes it; without consent it cannot be published
 *   6. a follow-up asked on a published answer goes straight to the rabbi who
 *      wrote it, and is published under it
 *   7. the app's own reads and writes pass the rules: a desk's inbox query
 *      (by desks), and a super_admin saving config/shut and linking a קהילה
 *      rabbi — but not themselves, and nobody else may do either
 *   8. (without --quick) an overdue question moves to the shift's backup, and
 *      an overdue follow-up on an answer moves on to קהילה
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
const CITY = `shut-check-${stamp}`;          // the city with its own desk
const BARE = `shut-check-bare-${stamp}`;     // a city that has not joined
const NIGHT = `shut-check-night-${stamp}`;   // a desk with nobody on shift now
const K_GEN = `check-kgen-${stamp}`;         // קהילה: a general rabbi
const K_ASH = `check-kash-${stamp}`;         // קהילה: rules by the Ashkenazi tradition
const uids = [];
let failures = 0;

function check(label, pass, detail = '') {
  if (!pass) failures++;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
}

async function account(name, extra) {
  const u = await auth.createUser({ email: `shut-check-${uids.length}-${stamp}@kehila.test` });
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
const refused = (p) => p.then(() => false, () => true);

/** HTTP status of reading a document as this account (null = signed out). */
async function readAs(who, path) {
  const res = await fetch(`${FS}/${path}`, { headers: who ? { Authorization: `Bearer ${who.token}` } : {} });
  return res.status;
}

/** A collection query as this account, through the REST API (as the app's SDK sends it). */
async function queryAs(who, collectionId, field, op, value) {
  const res = await fetch(`${FS}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${who.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId }],
      where: { fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } } },
    } }),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, ids: res.status === 200 ? body.filter((r) => r.document).map((r) => r.document.name.split('/').pop()) : [] };
}

/** A JS value in the REST API's typed form. */
function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
}
/** Writes fields of a document as this account; mask = only those fields. HTTP status. */
async function writeAs(who, path, fields, mask) {
  const qs = mask ? `?${Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join('&')}` : '';
  const res = await fetch(`${FS}/${path}${qs}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${who.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, toValue(x)])) }),
  });
  return res.status;
}

const q = async (id) => (await db.collection('halachaQuestions').doc(id).get()).data();
const entry = async (id) => (await db.collection('shut').doc(id).get()).data();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const configRef = db.doc('config/shut');
const kehilaStateRef = db.collection('shutState').doc('kehila');
const configBefore = (await configRef.get()).data();
const kehilaStateBefore = (await kehilaStateRef.get()).data();
if (!configBefore?.topics?.length) { console.error('config/shut has no topics: seed it first'); process.exit(1); }

try {
  // ── Desks: a city with three rabbis on shift today and tomorrow, and קהילה ──
  const today = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }).format(new Date()));
  const days = [today, (today + 1) % 7];
  const shift = (id, day, rabbiId, extra = {}) => ({ id: `${id}${day}`, day, from: '00:00', to: '24:00', rabbiId, ...extra });
  const city = (name, shutSettings, halachaRabbis = []) => ({
    name, hidden: true, country: 'IL', timezone: 'Asia/Jerusalem', latitude: 31.4, longitude: 34.6,
    halachaRabbis, ...(shutSettings ? { shutSettings } : {}),
  });
  await db.collection('cities').doc(CITY).set(city('בדיקה', {
    enabled: true, targetMinutes: 60, topics: [],
    rabbis: [
      { rabbiId: 'rav', topicIds: 'all', shitaIds: ['sefaradi-yy'] },
      { rabbiId: 'kollel', topicIds: ['shabbat'] },
      { rabbiId: 'council', topicIds: ['kashrut'] },
    ],
    schedule: days.flatMap((d) => [
      shift('r', d, 'rav'), shift('k', d, 'kollel', { backupRabbiId: 'rav' }), shift('c', d, 'council'),
    ]),
    fallbackRabbiId: 'rav',
  }, [
    { id: 'rav', name: 'הרב העיר (בדיקה)' },
    { id: 'kollel', name: 'ראש הכולל (בדיקה)' },
    { id: 'council', name: 'רב המועצה (בדיקה)' },
  ]));
  await db.collection('cities').doc(BARE).set(city('עיר בלי מדור', null));
  // On shift only the day after tomorrow: nobody now.
  await db.collection('cities').doc(NIGHT).set(city('עיר בלילה', {
    enabled: true, targetMinutes: 60, topics: [], rabbis: [{ rabbiId: 'nrav', topicIds: 'all' }],
    schedule: [shift('n', (today + 2) % 7, 'nrav')],
  }, [{ id: 'nrav', name: 'רב עיר בלילה (בדיקה)' }]));
  await configRef.set({
    ...configBefore,
    kehilaRabbis: [...(configBefore.kehilaRabbis ?? []),
      { id: K_GEN, name: 'רב קהילה כללי (בדיקה)' }, { id: K_ASH, name: 'רב קהילה אשכנזי (בדיקה)' }],
    kehila: {
      ...(configBefore.kehila ?? {}), enabled: true, targetMinutes: 60, schedule: [], topics: [],
      rabbis: [...(configBefore.kehila?.rabbis ?? []),
        { rabbiId: K_GEN, topicIds: 'all' }, { rabbiId: K_ASH, topicIds: 'all', shitaIds: ['ashkenazi'] }],
    },
  });

  // Three askers: the server allows five questions a day each.
  const asker = await account('יצחק כהן');
  const asker2 = await account('יעקב אברהם');
  const asker3 = await account('שרה');
  const outsider = await account('שכן');
  const bare = await account('דוד לוי', { cityId: BARE, homeCityId: BARE });
  const nightAsker = await account('משה', { cityId: NIGHT, homeCityId: NIGHT });
  const rav = await account('rav', { role: 'halacha_rabbi', roles: ['halacha_rabbi'], halachaRabbiIds: ['rav'] });
  const kollel = await account('kollel', { role: 'halacha_rabbi', roles: ['halacha_rabbi'], halachaRabbiIds: ['kollel'] });
  const council = await account('council', { role: 'halacha_rabbi', roles: ['halacha_rabbi'], halachaRabbiIds: ['council'] });
  const kgen = await account('kgen', { cityId: BARE, homeCityId: BARE, kehilaRabbiId: K_GEN });
  const kash = await account('kash', { cityId: BARE, homeCityId: BARE, kehilaRabbiId: K_ASH });

  const ask = (who, topicId, text, extra = {}) => call(who, 'askHalachaQuestion', {
    topicId, text, shitaId: 'any', publishConsent: true, ...extra,
  });

  // ── 1. Routing by topic, at the same moment ──────────────────────────────
  console.log('\n1. routing by topic, in the city');
  const [kashQ, shab, avel] = await Promise.all([
    ask(asker, 'kashrut', 'נשפך חלב חם על סיר בשרי נקי, מה דינו?'),
    ask(asker, 'shabbat', 'האם מותר לחמם עוגה על הפלטה בשבת?'),
    ask(asker, 'avelut', 'עד מתי אומרים קדיש על אב?'),
  ]);
  check('kashrut → council rabbi', (await q(kashQ.id)).assignedRabbiId === 'council', (await q(kashQ.id)).assignedRabbiId);
  check('Shabbat → kollel head', (await q(shab.id)).assignedRabbiId === 'kollel', (await q(shab.id)).assignedRabbiId);
  check('mourning (nobody\'s own topic) → city rav', (await q(avel.id)).assignedRabbiId === 'rav', (await q(avel.id)).assignedRabbiId);
  check('all three held by the city\'s desk', [kashQ, shab, avel].every((r) => r.deskId === CITY));
  check('the asker is told when to expect an answer', typeof kashQ.dueAt === 'number' && kashQ.status === 'assigned');
  check('the Shabbat question carries its shift\'s backup', (await q(shab.id)).backupRabbiId === 'rav');

  // ── 2. Tradition, and the national desk ──────────────────────────────────
  console.log('\n2. by tradition, and to קהילה');
  const ash = await ask(asker2, 'shabbat', 'לפי פסקי המשנה ברורה, מותר לחמם עוגה?', { shitaId: 'ashkenazi' });
  const ashQ = await q(ash.id);
  check('Ashkenazi, no city rabbi rules so → קהילה\'s Ashkenazi rabbi', ashQ.deskId === 'kehila' && ashQ.assignedRabbiId === K_ASH, `${ashQ.deskId}/${ashQ.assignedRabbiId}`);
  const sef = await ask(asker2, 'kashrut', 'לפי מרן, האם צריך להמתין שש שעות?', { shitaId: 'sefaradi-yy' });
  const sefQ = await q(sef.id);
  check('Sephardi → the city rav who rules so, over the kashrut rabbi', sefQ.deskId === CITY && sefQ.assignedRabbiId === 'rav', `${sefQ.deskId}/${sefQ.assignedRabbiId}`);
  const viaMinhag = await call(asker2, 'askHalachaQuestion', { topicId: 'shabbat', text: 'שאלה מגרסה קודמת של האפליקציה', minhag: 'ashkenazi' });
  check('an older app\'s minhag still counts', (await q(viaMinhag.id)).shitaId === 'ashkenazi' && (await q(viaMinhag.id)).deskId === 'kehila');
  const fromBare = await ask(bare, 'shabbat', 'מעיר שעוד לא הצטרפה: מותר לחמם תבשיל?');
  const bareQ = await q(fromBare.id);
  check('a city that has not joined → קהילה', bareQ.deskId === 'kehila' && [K_GEN, K_ASH].includes(bareQ.assignedRabbiId), `${bareQ.deskId}/${bareQ.assignedRabbiId}`);
  check('it still records the asker\'s city', bareQ.cityId === BARE);
  const fromNight = await ask(nightAsker, 'tefila', 'שכחתי יעלה ויבוא, מה עושים?');
  const nightQ = await q(fromNight.id);
  check('a city with nobody on shift now → קהילה', nightQ.deskId === 'kehila', `${nightQ.deskId}/${nightQ.assignedRabbiId}`);

  // ── 3. Who can read a question ───────────────────────────────────────────
  console.log('\n3. privacy');
  check('the asker reads it', await readAs(asker, `halachaQuestions/${kashQ.id}`) === 200);
  check('a rabbi of the city reads it', await readAs(kollel, `halachaQuestions/${kashQ.id}`) === 200);
  check('a קהילה rabbi reads one that reached קהילה', await readAs(kgen, `halachaQuestions/${fromBare.id}`) === 200);
  check('a קהילה rabbi cannot read one that stayed in the city', await readAs(kgen, `halachaQuestions/${kashQ.id}`) === 403);
  check('a city rabbi cannot read another city\'s question at קהילה', await readAs(rav, `halachaQuestions/${fromBare.id}`) === 403);
  check('another resident cannot', await readAs(outsider, `halachaQuestions/${kashQ.id}`) === 403);
  check('signed out cannot', await readAs(null, `halachaQuestions/${kashQ.id}`) === 403);
  check('another resident cannot answer it',
    await refused(call(outsider, 'halachaQuestionAction', { questionId: kashQ.id, action: 'answer', text: 'x x' })));
  check('a קהילה rabbi cannot answer a city\'s question',
    await refused(call(kgen, 'halachaQuestionAction', { questionId: kashQ.id, action: 'answer', text: 'x x' })));

  // ── 4. Answer, follow-up, claim, transfer, topic change ──────────────────
  console.log('\n4. answering and passing on');
  await call(council, 'halachaQuestionAction', { questionId: kashQ.id, action: 'answer', text: 'אם הסיר היה נקי וצונן, ידיחנו ומותר.' });
  let k = await q(kashQ.id);
  check('answered, and the asker has an unread answer', k.status === 'answered' && k.askerUnread === true);
  check('the answer is signed with the rabbi\'s name', k.messages.at(-1).rabbiName === 'רב המועצה (בדיקה)');
  await call(asker, 'halachaQuestionAction', { questionId: kashQ.id, action: 'followUp', text: 'והסיר היה חם?' });
  k = await q(kashQ.id);
  check('a follow-up goes back to the rabbi who answered', k.status === 'assigned' && k.assignedRabbiId === 'council');
  await call(council, 'halachaQuestionAction', { questionId: kashQ.id, action: 'answer', text: 'אם היה חם, יש לשאול שוב עם פרטים.' });

  await call(rav, 'halachaQuestionAction', { questionId: avel.id, action: 'claim' });
  check('claim stops the question moving on', !!(await q(avel.id)).claimedAt);
  await call(rav, 'halachaQuestionAction', { questionId: avel.id, action: 'transfer', rabbiId: 'kollel' });
  check('transfer hands it to the other rabbi', (await q(avel.id)).assignedRabbiId === 'kollel');
  await call(kollel, 'halachaQuestionAction', { questionId: avel.id, action: 'setTopic', topicId: 'kashrut' });
  const a = await q(avel.id);
  check('a corrected topic routes it afresh', a.topicId === 'kashrut' && a.assignedRabbiId === 'council', `${a.topicId} → ${a.assignedRabbiId}`);
  await call(council, 'halachaQuestionAction', { questionId: avel.id, action: 'transfer', deskId: 'kehila', rabbiId: K_GEN });
  const t = await q(avel.id);
  check('a city rabbi can pass it to קהילה', t.deskId === 'kehila' && t.assignedRabbiId === K_GEN && t.desks.includes(CITY));
  check('…and the city still sees it', await readAs(rav, `halachaQuestions/${avel.id}`) === 200);
  check('…and קהילה now sees it', await readAs(kgen, `halachaQuestions/${avel.id}`) === 200);

  // ── 5. Publishing ────────────────────────────────────────────────────────
  console.log('\n5. publishing');
  const pub = await call(council, 'halachaQuestionAction', {
    questionId: kashQ.id, action: 'publish', topicIds: ['kashrut'], tags: ['בשר וחלב'],
    question: 'נשפך חלב חם על סיר בשרי. מה הדין?', answer: 'אם הסיר היה נקי וצונן, ידיחנו ומותר.',
  });
  let e = await entry(pub.id);
  check('a public entry exists', !!e);
  check('it holds no uid of the asker', e && !JSON.stringify(e).includes(asker.uid) && !('askerUid' in e));
  check('the asker by name and initial, with the city', e?.askerLabel === 'יצחק כ. מבדיקה', e?.askerLabel);
  check('it names the rabbi, his desk and the topic',
    e?.rabbiName === 'רב המועצה (בדיקה)' && e?.deskLabel === 'בדיקה' && e?.topicNames?.[0] === 'כשרות ובשר וחלב');
  check('anyone can read it, signed out', await readAs(null, `shut/${pub.id}`) === 200);
  await call(asker, 'halachaQuestionAction', { questionId: kashQ.id, action: 'setDisplay', askerDisplay: 'initials' });
  e = await entry(pub.id);
  check('the asker can switch to initials afterwards', e?.askerLabel === 'י.כ. מבדיקה', e?.askerLabel);
  await call(council, 'halachaQuestionAction', {
    questionId: kashQ.id, action: 'publish', topicIds: ['kashrut'], askerDisplay: 'anon',
    question: 'נשפך חלב חם על סיר בשרי. מה הדין?', answer: 'אם הסיר היה נקי וצונן, ידיחנו ומותר.',
  });
  e = await entry(pub.id);
  check('the rabbi can make it anonymous', e?.askerLabel === '' && e?.askerDisplay === 'anon');
  await call(asker, 'halachaQuestionAction', { questionId: kashQ.id, action: 'setDisplay', askerDisplay: 'name' });
  check('…and the asker cannot undo the rabbi\'s choice', (await entry(pub.id))?.askerLabel === '');
  await call(council, 'halachaQuestionAction', {
    questionId: kashQ.id, action: 'publish', topicIds: ['kashrut'],
    question: 'נשפך חלב חם על סיר בשרי. מה הדין?', answer: 'אם הסיר היה נקי וצונן, ידיחנו ומותר.',
  });

  await call(kash, 'halachaQuestionAction', { questionId: ash.id, action: 'answer', text: 'לפי המשנה ברורה, עוגה יבשה מותר.' });
  const pubAsh = await call(kash, 'halachaQuestionAction', {
    questionId: ash.id, action: 'publish', topicIds: ['shabbat'], question: 'האם מותר לחמם עוגה יבשה על הפלטה?', answer: 'לפי המשנה ברורה, עוגה יבשה מותר.',
  });
  const eAsh = await entry(pubAsh.id);
  check('a קהילה answer names קהילה and the tradition', eAsh?.deskId === 'kehila' && eAsh?.deskLabel === 'קהילה' && eAsh?.shitaName?.startsWith('אשכנזי'), `${eAsh?.deskLabel} / ${eAsh?.shitaName}`);

  const tah = await ask(asker3, 'tahara', 'שאלה בטהרה');
  check('a sensitive topic defaults to anonymous', (await q(tah.id)).askerDisplay === 'anon');
  const tahNamed = await ask(asker3, 'tahara', 'שאלה בטהרה, בשמי', { askerDisplay: 'initials' });
  check('…unless the asker chose otherwise', (await q(tahNamed.id)).askerDisplay === 'initials');

  const priv = await ask(asker3, 'shabbat', 'שאלה פרטית שלא לפרסום', { publishConsent: false });
  await call(kollel, 'halachaQuestionAction', { questionId: priv.id, action: 'answer', text: 'תשובה' });
  check('without consent it cannot be published', await refused(call(kollel, 'halachaQuestionAction', {
    questionId: priv.id, action: 'publish', question: 'שאלה שאלה', answer: 'תשובה', topicIds: [],
  })));

  // ── 6. A follow-up on a published answer ─────────────────────────────────
  console.log('\n6. a follow-up on a published answer');
  const chain = await ask(bare, '', 'ואם הסיר היה חם כשנשפך החלב?', { parentShutId: pub.id });
  const c = await q(chain.id);
  check('it goes to the rabbi who wrote the answer, in his city', c.deskId === CITY && c.assignedRabbiId === 'council', `${c.deskId}/${c.assignedRabbiId}`);
  check('it takes the answer\'s topic', c.topicId === 'kashrut');
  check('that rabbi may read it, though the asker is from elsewhere', await readAs(council, `halachaQuestions/${chain.id}`) === 200);
  await call(council, 'halachaQuestionAction', { questionId: chain.id, action: 'answer', text: 'אם היה חם, צריך הגעלה.' });
  const pubChain = await call(council, 'halachaQuestionAction', {
    questionId: chain.id, action: 'publish', topicIds: ['kashrut'], question: 'ואם הסיר היה חם?', answer: 'אם היה חם, צריך הגעלה.',
  });
  const eChain = await entry(pubChain.id);
  check('it is published under the original answer', eChain?.parentId === pub.id);
  check('its asker is named from his own city', eChain?.askerLabel === 'דוד ל. מעיר בלי מדור', eChain?.askerLabel);

  await call(asker, 'halachaQuestionAction', { questionId: kashQ.id, action: 'setConsent', publishConsent: false });
  check('taking consent back removes the entry', !(await db.collection('shut').doc(pub.id).get()).exists);

  // ── 7. The app's own reads and writes ────────────────────────────────────
  console.log('\n7. the app\'s queries and the super_admin\'s settings');
  const cityInbox = await queryAs(kollel, 'halachaQuestions', 'desks', 'ARRAY_CONTAINS', CITY);
  check('a city rabbi\'s inbox query is allowed and finds the city\'s questions',
    cityInbox.status === 200 && cityInbox.ids.includes(shab.id) && cityInbox.ids.includes(avel.id), `${cityInbox.status}, ${cityInbox.ids.length}`);
  check('…including one it passed on to קהילה', cityInbox.ids.includes(avel.id));
  const kInbox = await queryAs(kgen, 'halachaQuestions', 'desks', 'ARRAY_CONTAINS', 'kehila');
  check('a קהילה rabbi\'s inbox query is allowed and finds קהילה\'s',
    kInbox.status === 200 && kInbox.ids.includes(fromBare.id) && !kInbox.ids.includes(shab.id), `${kInbox.status}, ${kInbox.ids.length}`);
  check('a city rabbi cannot list קהילה\'s questions', (await queryAs(rav, 'halachaQuestions', 'desks', 'ARRAY_CONTAINS', 'kehila')).status === 403);
  check('a resident cannot list the city\'s', (await queryAs(outsider, 'halachaQuestions', 'desks', 'ARRAY_CONTAINS', CITY)).status === 403);

  const sup = await account('super', { role: 'super_admin', roles: ['super_admin'] });
  const live = (await configRef.get()).data();
  const cfgFields = { topics: live.topics, shitot: live.shitot, kehilaRabbis: live.kehilaRabbis, kehila: live.kehila, updatedAt: new Date(), updatedBy: sup.uid };
  check('a super_admin saves config/shut as the app does', await writeAs(sup, 'config/shut', cfgFields) === 200);
  check('…with no other keys', await writeAs(sup, 'config/shut', { ...cfgFields, extra: 1 }) === 403);
  check('a city admin cannot', await writeAs(kollel, 'config/shut', cfgFields) === 403);
  check('a super_admin links a קהילה rabbi', await writeAs(sup, `users/${outsider.uid}`, { kehilaRabbiId: K_GEN }, true) === 200);
  check('…but not their own account', await writeAs(sup, `users/${sup.uid}`, { kehilaRabbiId: K_GEN }, true) === 403);
  check('nobody links themselves', await writeAs(outsider, `users/${outsider.uid}`, { kehilaRabbiId: K_ASH }, true) === 403);
  const linked = await queryAs(sup, 'users', 'kehilaRabbiId', 'NOT_EQUAL', '');
  check('the super_admin lists the linked accounts', linked.status === 200 && linked.ids.includes(outsider.uid), `${linked.status}`);

  // ── 8. Escalation ────────────────────────────────────────────────────────
  if (!QUICK) {
    console.log('\n8. escalation (waiting for shutTick, up to 6 minutes)');
    const chain2 = await ask(bare, '', 'שאלת המשך שהרב לא יספיק לענות עליה', { parentShutId: pubChain.id });
    check('a second follow-up also goes to the rabbi who answered', (await q(chain2.id)).assignedRabbiId === 'council');
    const past = Timestamp.fromMillis(Date.now() - 60_000);
    await db.collection('halachaQuestions').doc(shab.id).update({ dueAt: past });
    await db.collection('halachaQuestions').doc(chain2.id).update({ dueAt: past });
    let s = null, f = null;
    for (let i = 0; i < 36 && !(s && f); i++) {
      await sleep(10_000);
      const s1 = await q(shab.id); if (s1.assignedRabbiId !== 'kollel') s = s1;
      const f1 = await q(chain2.id); if (f1.assignedRabbiId !== 'council') f = f1;
    }
    check('an overdue question moves to the shift\'s backup', s?.assignedRabbiId === 'rav', s?.assignedRabbiId ?? 'did not move');
    check('the move is recorded', s?.escalations?.some((x) => x.reason === 'overdue'));
    check('an overdue follow-up moves on as a new question would (→ קהילה)', f?.deskId === 'kehila', f ? `${f.deskId}/${f.assignedRabbiId}` : 'did not move');
  }
} catch (err) {
  failures++;
  console.error('\n  ERROR', err.message);
} finally {
  // ── Clean up everything this run made, and put config/shut back ─────────
  const cities = [CITY, BARE, NIGHT];
  const qs = await db.collection('halachaQuestions').where('cityId', 'in', cities).get();
  const es = await db.collection('shut').where('cityId', 'in', cities).get();
  await Promise.all([...qs.docs, ...es.docs].map((d) => d.ref.delete()));
  await Promise.all(uids.map((u) => db.collection('users').doc(u).delete()));
  await Promise.all(uids.map((u) => auth.deleteUser(u).catch(() => undefined)));
  await Promise.all(cities.map((id) => db.collection('shutState').doc(id).delete().catch(() => undefined)));
  await Promise.all(cities.map((id) => db.collection('cities').doc(id).delete()));
  await configRef.set(configBefore);
  if (kehilaStateBefore) await kehilaStateRef.set(kehilaStateBefore);
  else await kehilaStateRef.delete().catch(() => undefined);
  console.log(`\ncleaned up: ${qs.size} questions, ${es.size} entries, ${uids.length} accounts, 3 test cities; config/shut restored`);
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
}
