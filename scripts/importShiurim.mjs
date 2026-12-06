/**
 * Imports the Maale Adumim council's shiurim list (data/maale-shiurim-source.json,
 * made by scripts/shiurim-xlsx-to-json.py) into each synagogue's `shiurim` array.
 *
 *   node scripts/importShiurim.mjs                  # dry run — offline, prints the plan
 *   node scripts/importShiurim.mjs --report out.json # ...and saves it in full
 *   node scripts/importShiurim.mjs --write          # applies it to Firestore
 *
 * The dry run never touches Firestore: it matches against the local mirror
 * data/synagogues.json (city-1). It only tells you what the write WOULD do.
 *
 * What the write does, per synagogue: reads the live document, appends the
 * shiurim it does not already have, and updates ONLY the `shiurim` field. A shiur
 * already there — same id, or same rabbi + days + time + title — is left alone,
 * so a shiur the gabbai edited by hand is never overwritten and a re-run adds
 * nothing. Nothing is ever removed.
 *
 * Interpretation (the council writes free text):
 *   time   "19:00-20:00" / "20:30:00" -> start time; the end goes in endTime.
 *          "שעה לפני צאת שבת", "50 דקות לפני צאת שבת", "צאת שבת ..."
 *          -> anchor tzeit with an offset. Anything relative to a minyan
 *          ("אחרי ערבית", "שעה לפני מנחה") has no fixed time we can compute, so
 *          it is imported with no time and the council's wording in `description`.
 *          The synagogue page shows it; the city-wide list skips it until a
 *          gabbai sets a time.
 *   days   א..ו = 1..6, ש = 7; "א-ה" is a range, "א,ב,ד" a list.
 *   title  the council's topic column; a blank one becomes "שיעור".
 *   audience  "women" when the topic names נשים / מדרשה / בנות / רווקות / נשואות.
 * Shabbat shiurim (days = [7]) keep days [7]; the app splits Shabbat from weekday
 * on that field (see the synagogue-schedule conventions).
 */
import { readFileSync, writeFileSync } from 'fs';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '../data');
const WRITE = process.argv.includes('--write');
const reportIdx = process.argv.indexOf('--report');
const REPORT = reportIdx > -1 ? process.argv[reportIdx + 1] : null;

const norm = (s) => String(s ?? '').replace(/["'׳״()]/g, '').replace(/\s+/g, ' ').trim();
// The council's name -> our name, where they differ.
const ALIAS = {
  'אמרי פי': 'היכל רחל ואסתר (אמרי פי)',
  'עלי עשור': 'עלי עשור ועלי נבל',
};

const DAY = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ש': 7 };
function parseDays(s) {
  s = norm(s);
  if (!s) return null;
  const range = s.match(/^([א-ש])\s*-\s*([א-ש])$/);
  if (range) {
    const a = DAY[range[1]], b = DAY[range[2]];
    if (!a || !b || a > b) return null;
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  const parts = s.split(/\s*,\s*/);
  const out = parts.map((p) => DAY[p]);
  return out.every(Boolean) ? [...new Set(out)].sort() : null;
}

const hhmm = (h, m) => `${String(h).padStart(2, '0')}:${m}`;
function parseTime(raw) {
  const s = norm(raw);
  let m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*-\s*(\d{1,2}):(\d{2})$/);
  if (m) return { time: hhmm(m[1], m[2]), end: hhmm(m[3], m[4]) };
  m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) return { time: hhmm(m[1], m[2]) };
  // Relative to the end of Shabbat — a zman we can compute.
  if (/^חצי שעה לפני צאת שבת/.test(s)) return { time: '', anchor: 'tzeit', offsetMin: -30 };
  if (/^שעה לפני צאת שבת/.test(s)) return { time: '', anchor: 'tzeit', offsetMin: -60 };
  m = s.match(/^(\d+) דקות לפני צאת שבת/);
  if (m) return { time: '', anchor: 'tzeit', offsetMin: -Number(m[1]) };
  if (/^צאת שבת/.test(s)) return { time: '', anchor: 'tzeit', offsetMin: 0 };
  return null;
}

// The council often gives only a start. Default length: one hour, so the app can show a range.
const DEFAULT_MIN = 60;
function plusMinutes(hhmm, min) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = Math.min(h * 60 + m + min, 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

// ── Kollelim ─────────────────────────────────────────────────────────────────
// A kollel is not a shiur. Only kollelim for baalei batim (long study sessions for
// people who work or are retired) belong in the Torah-classes list. Kollel avrechim
// and the "midrashia" frameworks do not: they are set aside in
// data/maale-kollelim-not-shiurim.json until the app has a place for them.
// Classified by Moshe on 2026-12-05. Keyed by synagogue|days|time as the council wrote it.
const KOLLEL_DROP = {
  'אבני החושן|ו|08:30-11:00': 'כולל שישי לאברכים ובחורי ישיבות',
  'אור התורה|א-ה|21:00-23:00': 'כולל ערב לאברכים',
  'היכל עמרם|א-ה|09:00-13:15': 'סוג הכולל לא ידוע',
  'עלי עשור|א-ה|15:30-20:00': 'כולל מדרשיה - אין שיעורים, אברכים שלומדים פרטנית עם בעלי בתים',
};
// Kollelim for baalei batim are the same category as the midrashia (decided by Moshe,
// 2026-12-05): one "study frameworks" section on the synagogue page, not the shiurim list.
const KOLLEL_BAALEI_BATIM = [
  'אבני החושן|א-ה|09:45-15:15', 'אור התורה|א-ה|09:00-13:00', 'ברכת כהן|א-ה|09:15-13:00',
  'צור ישראל|א-ה|09:00-10:30', 'משכן יהודה|א,ה|19:00-20:00', 'משכן יהודה|ב|19:30-20:30',
];
for (const k of KOLLEL_BAALEI_BATIM) KOLLEL_DROP[k] = 'כולל בעלי בתים';
const kollelKey = (r) => `${r.synagogue}|${r.days}|${r.time}`;
const isKollelRow = (r) => /כולל/.test(r.topic);   // same slot can hold an ordinary shiur too

const WOMEN = /נשים|מדרשה|בנות|רווקות|נשואות/;
const id = (r) => 'xl_' + createHash('sha1').update([r.synagogue, r.rabbi, r.days, r.time, r.topic].join('|')).digest('hex').slice(0, 10);

const src = JSON.parse(readFileSync(join(dataDir, 'maale-shiurim-source.json'), 'utf8')).rows;
const mirror = JSON.parse(readFileSync(join(dataDir, 'synagogues.json'), 'utf8')).synagogues.filter((s) => s.cityId === 'city-1');
const byName = new Map(mirror.map((s) => [norm(s.name), s]));

const plan = new Map();            // synagogue id -> shiurim to add
const noSynagogue = [], needsHuman = [], notShiurim = [];
for (const r of src) {
  if (isKollelRow(r) && KOLLEL_DROP[kollelKey(r)]) { notShiurim.push({ ...r, why: KOLLEL_DROP[kollelKey(r)], shiurId: id(r) }); continue; }
  const syn = byName.get(norm(ALIAS[r.synagogue] ?? r.synagogue));
  if (!syn) { noSynagogue.push(r); continue; }
  const days = parseDays(r.days), t0 = parseTime(r.time);
  if (!days) { needsHuman.push({ ...r, why: 'days' }); continue; }
  // A time relative to a minyan ("אחרי ערבית") cannot be computed: the shiur is
  // kept with no time and the council's wording in `description`, so the
  // synagogue page shows it. The city-wide list skips timeless shiurim until a
  // gabbai gives them a time.
  const t = t0 ?? { time: '' };
  const shiur = {
    id: id(r),
    title: r.topic || 'שיעור',
    rabbi: r.rabbi,
    days,
    time: t.time,
    ...(t0 ? {} : { description: norm(r.time) }),
    ...(t.anchor ? { anchor: t.anchor, offsetMin: t.offsetMin } : {}),
    ...(t.time ? { endTime: t.end ?? plusMinutes(t.time, DEFAULT_MIN) } : {}),
    ...(WOMEN.test(r.topic) ? { audience: 'women' } : {}),
  };
  if (!plan.has(syn.id)) plan.set(syn.id, { name: syn.name, add: [] });
  plan.get(syn.id).add.push(shiur);
}

const same = (a, b) => a.id === b.id || (a.rabbi === b.rabbi && a.time === b.time && a.title === b.title &&
  JSON.stringify(a.days) === JSON.stringify(b.days));
let toAdd = 0, dupes = 0;
for (const [sid, p] of plan) {
  const have = mirror.find((s) => s.id === sid).shiurim ?? [];
  p.add = p.add.filter((n) => { const d = have.some((h) => same(h, n)); if (d) dupes++; return !d; });
  toAdd += p.add.length;
}

console.log(`rows in source: ${src.length}`);
console.log(`will add:       ${toAdd} shiurim in ${[...plan.values()].filter((p) => p.add.length).length} synagogues (${dupes} already present)`);
console.log(`needs a human:  ${needsHuman.length} (time relative to a minyan, or unreadable days)`);
console.log(`no synagogue:   ${noSynagogue.length}`);
if (noSynagogue.length) console.log('  ' + [...new Set(noSynagogue.map((r) => r.synagogue))].join(' | '));
for (const r of needsHuman.slice(0, 60)) console.log(`  [${r.why}] ${r.synagogue} · ${r.days} · ${r.time} · ${r.topic}`);
if (needsHuman.length > 60) console.log(`  ... and ${needsHuman.length - 60} more (use --report)`);
if (REPORT) {
  writeFileSync(REPORT, JSON.stringify({ plan: Object.fromEntries(plan), needsHuman, noSynagogue }, null, 1));
  console.log('report ->', REPORT);
}

const MIGRATE = process.argv.includes('--migrate-endtime');
const FIX_KOLLELIM = process.argv.includes('--fix-kollelim');
const FRAMEWORKS = process.argv.includes('--write-frameworks');
// data/maale-kollelim-not-shiurim.json is now hand-maintained (it also carries rows that never
// came from the spreadsheet), so this script only READS it — see --write-frameworks.
if (!WRITE && !MIGRATE && !FIX_KOLLELIM && !FRAMEWORKS) { console.log('\ndry run — nothing written. Add --write to apply.'); process.exit(0); }

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(JSON.parse(readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8'))) });
const db = getFirestore();

// Kollelim that are not shiurim (data/maale-kollelim-not-shiurim.json) -> the synagogue's
// `studyFrameworks`. Idempotent: ids are derived from the row, existing ones are skipped.
if (FRAMEWORKS) {
  const rows = JSON.parse(readFileSync(join(dataDir, 'maale-kollelim-not-shiurim.json'), 'utf8'));
  const AUD = (r) => r.audience === 'baalei-batim' ? 'baalei-batim' : /בעלי בתים/.test(r.why) ? 'baalei-batim' : /אברכים/.test(r.why) ? 'avrechim' : undefined;
  let added = 0;
  for (const r of rows) {
    const syn = byName.get(norm(ALIAS[r.synagogue] ?? r.synagogue));
    const days = parseDays(r.days), t = parseTime(r.time);
    if (!syn || !days || !t?.time) { console.warn('skipped:', r.synagogue, r.days, r.time); continue; }
    const kind = /מדרשיה/.test(r.topic + r.why) ? 'midrashia' : 'kollel';
    const fw = {
      id: 'fx_' + createHash('sha1').update([r.synagogue, r.days, r.time].join('|')).digest('hex').slice(0, 10),
      kind, days, time: t.time, ...(t.end ? { endTime: t.end } : {}),
      title: kind === 'midrashia' ? 'כולל מדרשיה' : (r.topic || 'כולל'),
      ...(r.rabbi ? { rabbi: r.rabbi } : {}),
      ...(AUD(r) ? { audience: AUD(r) } : {}),
      ...(kind === 'midrashia' ? { notes: 'אין שיעורים. אברכים זמינים ללמוד בחברותא עם בעלי בתים' } : {}),
      ...(/בחורי ישיבות/.test(r.why) ? { notes: 'לאברכים ובחורי ישיבות' } : {}),
    };
    const ref = db.collection('synagogues').doc(syn.id);
    const snap = await ref.get();
    if (!snap.exists) continue;
    const live = snap.data().studyFrameworks ?? [];
    if (live.some((x) => x.id === fw.id)) continue;
    await ref.update({ studyFrameworks: [...live, fw] });
    added++;
  }
  console.log(`study frameworks added: ${added}`);
  process.exit(0);
}

// One-off: kollelim imported before the classification above. Removes the ones that are not
// shiurim and renames/re-attributes the baalei-batim ones. Only touches ids this script wrote.
if (FIX_KOLLELIM) {
  const drop = new Set(notShiurim.map((n) => n.shiurId));
  let removed = 0;
  const synOf = (r) => byName.get(norm(ALIAS[r.synagogue] ?? r.synagogue))?.id;
  const sids = new Set(notShiurim.map(synOf).filter(Boolean));
  for (const sid of sids) {
    const ref = db.collection('synagogues').doc(sid);
    const snap = await ref.get();
    if (!snap.exists) continue;
    const live = snap.data().shiurim ?? [];
    const next = live.filter((h) => !drop.has(h.id));
    removed += live.length - live.filter((h) => !drop.has(h.id)).length;
    await ref.update({ shiurim: next });
  }
  console.log(`removed: ${removed}`);
  process.exit(0);
}

// One-off: the first import stored the end of a range as description "עד HH:MM".
// Moves it into endTime on shiurim this script wrote (id xl_…); nothing else is touched.
if (MIGRATE) {
  let moved = 0;
  for (const sid of plan.keys()) {
    const ref = db.collection('synagogues').doc(sid);
    const snap = await ref.get();
    if (!snap.exists) continue;
    const live = snap.data().shiurim ?? [];
    let changed = false;
    const next = live.map((h) => {
      if (!String(h.id).startsWith('xl_')) return h;
      const m = /^עד (\d{2}:\d{2})$/.exec(h.description ?? '');
      if (m) {
        changed = true; moved++;
        const { description, ...rest } = h;
        return { ...rest, endTime: m[1] };
      }
      // Fixed start, no end stated: default length.
      if (h.time && !h.anchor && !h.endTime) { changed = true; moved++; return { ...h, endTime: plusMinutes(h.time, DEFAULT_MIN) }; }
      return h;
    });
    if (changed) await ref.update({ shiurim: next });
  }
  console.log(`migrated: ${moved} shiurim`);
  process.exit(0);
}
let written = 0;
for (const [sid, p] of plan) {
  if (!p.add.length) continue;
  const ref = db.collection('synagogues').doc(sid);
  const snap = await ref.get();
  if (!snap.exists) { console.warn('missing in Firestore, skipped:', sid, p.name); continue; }
  const live = snap.data().shiurim ?? [];
  const fresh = p.add.filter((n) => !live.some((h) => same(h, n)));
  if (!fresh.length) continue;
  await ref.update({ shiurim: [...live, ...fresh] });
  written += fresh.length;
}
console.log(`written: ${written} shiurim`);
