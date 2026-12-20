/**
 * Builds the weekday prayers and Torah readings bundled in src/data/tefilot/.
 *
 *   node scripts/build-tefilot.mjs <cache-dir>
 *
 * Sources (downloaded into <cache-dir> once, outside the repo):
 *  - Edot HaMizrach: Sefaria, "Shaliehsaboo Edition" (CC0).
 *  - Ashkenaz: Sefaria, "The Metsudah siddur, 1981" (CC BY) and
 *    "Daat Siddur Ashkenaz" (public domain; Rosh Chodesh).
 *  - Torah text: src/data/tanach (tanach.us), see build-tanach.mjs.
 *  - Which verses are read on which date, in Israel: hebcal.com.
 *  - Yemen (Baladi): Hebrew Wikisource, "סידור/נוסח תימן בלדי" (CC BY-SA).
 * The all-*.json files hold the whole siddur for browsing, the others the weekday flow.
 * Do not edit the JSON by hand: fix it here and build again.
 */
import fs from 'node:fs';
import path from 'node:path';

const cache = process.argv[2];
if (!cache) throw new Error('usage: node scripts/build-tefilot.mjs <cache-dir>');
fs.mkdirSync(cache, { recursive: true });
const OUT = path.join(import.meta.dirname, '..', 'src', 'data', 'tefilot');
fs.mkdirSync(OUT, { recursive: true });

async function cached(name, url) {
  const file = path.join(cache, name);
  if (!fs.existsSync(file)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const text = await res.text();
    JSON.parse(text);
    fs.writeFileSync(file, text);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const sefaria = (name, title, version) => cached(name,
  `https://www.sefaria.org/download/version/${encodeURIComponent(`${title} - he - ${version}.json`)}`);

const index = (name, title) => cached(name,
  `https://www.sefaria.org/api/v2/raw/index/${title.replaceAll(' ', '_')}`);

const BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'];
const YEARS = { from: '2026-12-01', to: '2036-12-31' };

function chunks() {
  const out = [];
  const d = new Date(`${YEARS.from}T12:00:00Z`);
  const end = new Date(`${YEARS.to}T12:00:00Z`);
  const iso = (x) => x.toISOString().slice(0, 10);
  while (d <= end) {
    const s = iso(d);
    d.setUTCDate(d.getUTCDate() + 170);
    out.push([s, iso(d < end ? d : end)]);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const [edot, mets, daat, books, calendar] = await Promise.all([
  sefaria('edot.json', 'Siddur Edot HaMizrach', 'Shaliehsaboo Edition'),
  sefaria('ashk-metsudah.json', 'Siddur Ashkenaz', 'The Metsudah siddur, 1981'),
  sefaria('ashk-daat.json', 'Siddur Ashkenaz', 'Daat Siddur Ashkenaz'),
  // The Torah text with its cantillation marks, built by build-tanach.mjs.
  Promise.all(BOOKS.map((b) => JSON.parse(fs.readFileSync(new URL(`../src/data/tanach/${b}.dat`, import.meta.url))))),
  Promise.all(chunks().map(([s, e]) => cached(`leyning-${s}.json`,
    `https://www.hebcal.com/leyning?cfg=json&i=on&triennial=off&start=${s}&end=${e}`))),
]);

// Where the Sefaria edition differs from the Kavanat HaLev siddur, the siddur
// wins (compared page by page: the weekday Amidah, pp. 152-181).
const marks = '[\\u0591-\\u05C7]*';
const words = (w) => [...w].map((c) => (c === ' ' ? '[\\s\\u05BE]+' : c + marks)).join('');
const KAVANAT = [
  [new RegExp(`(${words('ומכניע')}\\s+)${words('מינים')}`, 'g'), '$1זֵדִים'],
  [new RegExp(`(${words('עמך בית ישראל')},?\\s*)(?=${words('ועל פליטת')})`, 'g'), '$1וְעַל זִקְנֵיהֶם, '],
];
const amend = (node) => (typeof node === 'string'
  ? KAVANAT.reduce((t, [from, to]) => t.replace(from, to), node)
  : Array.isArray(node) ? node.map(amend)
    : Object.fromEntries(Object.entries(node).map(([k, v]) => [k, amend(v)])));
edot.text = amend(edot.text);

// ─── Text cleaning ───────────────────────────────────────────────────────────

const bare = (s) => s.replace(/<[^>]+>/g, '').replace(/[\u0591-\u05C7]/g, '').trim();

/** Footnotes out, markup other than <small> out. */
function tidy(s) {
  return String(s)
    .replace(/<sup[^>]*>.*?<\/sup>/g, '')
    .replace(/<i class="footnote">.*?<\/i>/g, '')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<(?!\/?small>)[^>]+>/g, '')
    .replace(/&nbsp;|&thinsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const isAllSmall = (s) => {
  if (!s.startsWith('<small>') || !s.endsWith('</small>')) return false;
  let depth = 0;
  for (const m of s.matchAll(/<\/?small>/g)) {
    depth += m[0] === '<small>' ? 1 : -1;
    if (depth === 0) return m.index + m[0].length === s.length;
  }
  return false;
};

/** Vowelled text, as opposed to a direction. */
const pointed = (s) => (s.match(/[\u05B0-\u05BC]/g) || []).length > bare(s).length / 2;

/** Small print inside a line is a direction: keep the short ones, in brackets. */
const inline = (s) => {
  let out = s;
  const inner = /<small>((?:(?!<\/?small>).)*)<\/small>/g;
  while (inner.test(out)) {
    // Long unpointed print is a law to read; pointed print is said, however small.
    out = out.replace(inner, (_, t) => (bare(t).length > 70 && !pointed(t) ? '' : ` (${t.trim().replace(/^[({]|[)}]$/g, '')}) `));
  }
  return out.replace(/<\/?small>/g, '').replace(/\s+/g, ' ').trim();
};

/** A conditional passage set wholly in small print: the outer print and its
 *  leading "on Rosh Chodesh:" label go, the condition says it instead. */
const unwrap = (s) => {
  let t = isAllSmall(s) ? s.slice(7, -8).trim() : s;
  t = t.replace(/^<small>(?:(?!<\/?small>).)*<\/small>\s*/, '');
  return inline(t);
};

/** null: leave the segment out. */
function plain(raw) {
  const s = tidy(raw);
  if (!bare(s)) return null;
  if (isAllSmall(s)) {
    const t = bare(s);
    if (t.length > 110 && !pointed(s)) return null; // kavanot and long laws
    if (t.length > 110) return unwrap(s);
    return `(${inline(s).replace(/^\(|\)$/g, '')})`;
  }
  return inline(s);
}

// ─── The whole siddur, section by section ────────────────────────────────────

const enTitle = (n) => n.title || n.sharedTitle || n.key || n.titles.find((t) => t.lang === 'en' && t.primary)?.text;
const heTitle = (n) => n.heTitle || n.titles?.find((t) => t.lang === 'he' && t.primary)?.text || n.sharedTitle || n.title;

/** A line of the browsable siddur: nothing that is said is dropped for its small print. */
function libraryLine(raw) {
  const s = tidy(raw);
  if (!bare(s)) return null;
  const vowels = (s.match(/[\u05B0-\u05BC]/g) || []).length;
  return isAllSmall(s) && vowels > bare(s).length / 3 ? unwrap(s) : plain(raw);
}

/** Every section of the siddur's index, taken from the first edition that has it. */
function library(schema, books) {
  const groups = [];
  const walk = (node, texts, path) => {
    if (node.nodes) {
      for (const c of node.nodes) {
        const own = c.key === 'default';
        walk(c, texts.map((t) => (own ? t?.[''] ?? t : t?.[enTitle(c)])), own ? path : [...path, heTitle(c)]);
      }
      return;
    }
    for (const t of texts) {
      const out = [t ?? []].flat(9).map(libraryLine).filter((x) => x && bare(x));
      if (!out.length) continue;
      const title = path.slice(0, -1).join(' · ') || path[0];
      let group = groups.find((g) => g.title === title);
      if (!group) groups.push((group = { title, sections: [] }));
      group.sections.push({ title: path.at(-1), lines: out });
      return;
    }
  };
  walk(schema, books.map((b) => b.text), []);
  return { groups };
}

// ─── Yemen (Baladi): Hebrew Wikisource, CC BY-SA ─────────────────────────────

const TEIMAN = 'סידור/נוסח תימן בלדי';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The siddur's pages, one at a time: Wikisource limits how fast they may be asked for. */
async function teimanPages() {
  const dir = path.join(cache, 'teiman');
  fs.mkdirSync(dir, { recursive: true });
  const get = async (query) => {
    for (let i = 0; i < 8; i++) {
      const res = await fetch(`https://he.wikisource.org/w/api.php?format=json&formatversion=2&${query}`,
        { headers: { 'User-Agent': 'siddur-build/1.0 (low rate)' }, signal: AbortSignal.timeout(60000) });
      const text = await res.text();
      if (res.ok && text.startsWith('{')) return JSON.parse(text);
      await sleep(Math.max(Number(res.headers.get('retry-after')) || 0, 30) * 1000);
    }
    throw new Error(`Wikisource refused ${query}`);
  };
  const list = path.join(dir, 'titles.json');
  if (!fs.existsSync(list)) {
    const j = await get(`action=query&list=allpages&aplimit=500&apprefix=${encodeURIComponent(TEIMAN)}`);
    fs.writeFileSync(list, JSON.stringify(j.query.allpages.map((p) => p.title)));
  }
  const pages = [];
  for (const [n, title] of JSON.parse(fs.readFileSync(list, 'utf8')).entries()) {
    const file = path.join(dir, `${String(n).padStart(3, '0')}.json`);
    if (!fs.existsSync(file)) {
      const j = await get(`action=parse&prop=text|wikitext|revid&page=${encodeURIComponent(title)}`);
      fs.writeFileSync(file, JSON.stringify(j.parse));
      await sleep(5000);
    }
    pages.push(JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return pages;
}

const ENTITIES = { nbsp: ' ', thinsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>' };

function wikiLine(raw) {
  let t = raw.replace(/\s+/g, ' ').trim();
  if (!bare(t)) return null;
  const small = isAllSmall(t);
  const inner = /<small>((?:(?!<\/?small>).)*)<\/small>/g;
  while (inner.test(t)) t = t.replace(inner, (_, x) => (small || /[\u05B0-\u05BC]/.test(x) ? x : ` (${x.trim()}) `));
  t = t.replace(/<\/?small>/g, '').replace(/\s+/g, ' ').trim();
  return small ? `(${t.replace(/^\(|\)$/g, '')})` : t;
}

/** A rendered page, cut at its headings into sections of paragraphs. */
function wikiSections(html, pageTitle) {
  const clean = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, '')
    .replace(/<div id="toc"[\s\S]*?<\/ul>\s*<\/div>/g, '')
    .replace(/<span class="mw-editsection">[\s\S]*?\]<\/span><\/span>/g, '')
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '')
    .replace(/<ol class="references">[\s\S]*?<\/ol>/g, '')
    .replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(Number(c)))
    .replace(/&(\w+);/g, (m, e) => ENTITIES[e] ?? m);
  const sections = [{ title: pageTitle, lines: [] }];
  const pieces = clean.split(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/);
  pieces.forEach((piece, i) => {
    if (i % 2) {
      sections.push({ title: piece.replace(/<[^>]+>/g, '').trim(), lines: [] });
      return;
    }
    const blocks = piece
      .replace(/\n/g, ' ')
      .replace(/<br[^>]*>|<\/(p|div|dd|dt|li|tr|center)>/g, '\n')
      .replace(/<\/t[dh]>/g, ' ')
      .replace(/<(?!\/?small[ >])[^>]+>/g, '')
      .replace(/<small [^>]*>/g, '<small>')
      .split('\n');
    sections.at(-1).lines.push(...blocks.map(wikiLine).filter(Boolean));
  });
  return sections.filter((x) => x.lines.length);
}

function buildTeiman(pages) {
  const skip = ['', '/ברכות', '/מפתח הפיוטים'];
  return {
    groups: pages
      .filter((p) => !skip.includes(p.title.slice(TEIMAN.length)))
      .map((p) => {
        const title = p.title.slice(TEIMAN.length + 1).replaceAll('/', ' · ');
        return { title, sections: wikiSections(p.text, title) };
      })
      .filter((g) => g.sections.length),
  };
}

// ─── Sections ────────────────────────────────────────────────────────────────

const at = (book, p) => {
  let n = book.text;
  for (const k of p.split('/')) n = n?.[k];
  if (!n) throw new Error(`missing section ${p}`);
  return Array.isArray(n) ? n.flat(9) : Object.values(n).flatMap((v) => [v].flat(9));
};

const TEN_DAYS = /^(.*?)<small><small>[^<]*(?:תְּשׁוּבָה|תשובה)[^<]*<\/small>\s*([^<]+)<\/small>\s*(.*)$/;

/**
 * The lines of one source section.
 * rules: [indexes, condition, how] — how: 'text' (small print that is said),
 * 'drop', or a function from the raw segment to a list of lines.
 */
function lines(book, p, rules = []) {
  const src = at(book, p);
  const by = new Map();
  for (const [idx, w, how] of rules) {
    for (const i of Array.isArray(idx) ? range(...idx) : [idx]) {
      if (i >= src.length) throw new Error(`${p}: no segment ${i}`);
      by.set(i, { w, how });
    }
  }
  const out = [];
  src.forEach((raw, i) => {
    const r = by.get(i);
    if (r?.how === 'drop') return;
    // A word or two that replaces the ending stays in its line, under its label.
    let tenDays = !r?.how && tidy(raw).match(TEN_DAYS);
    if (tenDays && bare(tenDays[2]).length < 20) tenDays = null;
    const got = tenDays ? [plain(tenDays[1]), ['aseret', unwrap(tenDays[2])], tenDays[3] ? plain(tenDays[3]) : null]
      : typeof r?.how === 'function' ? r.how(tidy(raw))
      : r?.how === 'text' ? [/[\u05B0-\u05BC]/.test(raw) ? unwrap(tidy(raw)) : plain(raw)]
        : [plain(raw)];
    for (const item of got) {
      const [w, text] = Array.isArray(item) ? item : [r?.w, item];
      if (!text || !bare(text)) continue;
      out.push(w ? [w, text] : text);
    }
  });
  return out;
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** "{in summer:} ... {in winter:} ..." inside one segment. */
const rainLine = () => [['!geshem', 'מוֹרִיד הַטָּל.'], ['geshem', 'מַשִּׁיב הָרוּחַ וּמוֹרִיד הַגֶּשֶׁם.']];

const sec = (title, parts, w) => ({ title, parts, ...(w ? { w } : {}) });
const torahMark = { torah: true };

// ─── The Amidah ──────────────────────────────────────────────────────────────

const BLESSINGS = [
  ['ברכת אבות', /^ברוך אתה יהוה אלהינו ואלהי אבותינו אלהי/], ['מחיה המתים', /^אתה גבור לעולם/],
  ['קדושת השם', /^אתה קדוש ושמך/], ['ברכת הדעת', /^אתה חונן /], ['תשובה', /^השיבנו אבינו/], ['סליחה', /^סלח לנו/],
  ['גאולה', /^ראה (נא )?בענינו/], ['רפואה', /^רפאנו/], ['ברכת השנים', /^(ברכנו יהוה אלהינו בכל מעשי|ברך עלינו)/],
  ['קיבוץ גלויות', /^תקע בשופר/], ['השבת המשפט', /^השיבה שופטינו/], ['ברכת המינים', /^ו?למינים|^ולמלשינים/],
  ['על הצדיקים', /^על הצדיקים/], ['בניין ירושלים', /^(תשכון בתוך ירושלים|ולירושלים עירך)/],
  ['מלכות בית דוד', /^את צמח דוד/], ['שומע תפלה', /^שמע קולנו/], ['עבודה', /^רצה יהוה/],
  ['הודאה', /^מודים אנחנו לך/], ['שלום', /^(לתענית ציבור )?שים שלום טובה|^שלום רב/],
];
const NUMBERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'י״א', 'י״ב', 'י״ג', 'י״ד', 'ט״ו', 'ט״ז', 'י״ז', 'י״ח', 'י״ט']
  .map((n) => (n.length > 1 ? n : `${n}׳`));

const flat = (l) => bare(String(Array.isArray(l) ? l[1] : l).replace(/\u05BE/g, ' ')).replace(/[,.:;׃|]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Puts a small heading over each blessing, and marks what belongs to the
 * chazan's repetition ("@chazan") or only to the silent prayer ("@lachash"), so
 * the app can show one or the other. `birkat` conditions the priests' blessing.
 */
function amidah(parts, { repeat, birkat, anenu } = {}) {
  const out = [];
  let zone = null;
  let named = 0;
  let modim = 0;
  const close = () => { if (zone) { out.push('@end'); zone = null; } };
  const open = (name) => { if (zone !== name) { close(); out.push('@chazan'); zone = name; } };
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const t = typeof part === 'string' || Array.isArray(part) ? flat(part) : '';
    if (zone === 'kedusha' && /^(אתה קדוש ושמך|אתה חונן )/.test(t)) close();
    if (zone === 'anenu' && /^רפאנו/.test(t)) close();
    if (zone === 'birkat' && BLESSINGS[18][1].test(t)) close();
    if (/^\(?(קדושה|בחזרת הש"?ץ אומרים\)?$|קדושה בחזרת|קהל וחזן)/.test(t) && !modim) open('kedusha');
    else if (/^\(?בתענית ציבור (השליח|אומר כאן)/.test(t) && named === 7) open('anenu');
    else if (modim && /^\(?(ברכת כהנים|בתענית ציבור כשמתפללים|בחזרת הש"?ץ אומרים ברכת|שליח ציבור|אלהינו ואלהי אבותינו ברכנו|כשעוקר)/.test(t)) open('birkat');
    if (/^\(?בתענית אומר היחיד עננו/.test(t)) {
      const next = parts[++i];
      out.push('@lachash', part, anenu ? (Array.isArray(next) ? [next[0], anenu] : anenu) : next, '@end');
      continue;
    }
    if (!zone && named < BLESSINGS.length && BLESSINGS[named][1].test(t)) {
      out.push(`### ${NUMBERS[named]} · ${BLESSINGS[named][0]}`);
      named++;
    }
    if (/^מודים אנחנו לך/.test(t)) modim++;
    // The congregation's own "Modim", while the chazan says his.
    if (!zone && (/^\(?מודים דרבנן/.test(t) || (modim === 2 && /^מודים אנחנו לך/.test(t)))) {
      out.push('@chazan', part, '@end');
      continue;
    }
    // "למען יחלצון" is said right after "למען קדושתך"; the note about a verse
    // for one's own name then stands alone, before "יהיו לרצון".
    if (/^\(?סגולה לומר/.test(t) && /יחלצון/.test(t) && typeof out.at(-1) === 'string') {
      const [, note, verse] = part.match(/^(\([^)]*\))\s*(.*)$/);
      out.push(`${out.pop()} ${verse}`, note);
      continue;
    }
    // The source's long "Anenu" gives way to the wording in Kavanat HaLev (p. 269).
    if (anenu && /עננו אבינו/.test(t) && /על כל אשר חטאנו/.test(t)) out.push(Array.isArray(part) ? [part[0], anenu] : anenu);
    else if (zone === 'birkat' && birkat) out.push(birkat(part));
    else out.push(part);
  }
  close();
  if (named !== BLESSINGS.length) throw new Error(`amidah: found ${named} blessings, stopped before ${BLESSINGS[named]?.[0]}`);
  if (repeat) out.push(repeat);
  return out;
}

// ─── Edot HaMizrach ──────────────────────────────────────────────────────────

function buildEdot() {
  const S = 'Weekday Shacharit';
  const E = (p, r) => lines(edot, p, r);

  const yaale = (from) => [
    [from, 'yaale', 'drop'],
    [from + 1, 'yaale', 'text'], [from + 2, 'roshChodesh', 'text'], [from + 3, 'pesach', 'text'],
    [from + 4, 'sukkot', 'text'], [from + 5, 'yaale', 'text'],
  ];
  const nisim = (from) => [
    [from, 'hanisim', 'drop'], [from + 1, 'hanisim', 'text'],
    [from + 2, 'chanukah', 'text'], [from + 3, 'purim', 'text'],
  ];
  const years = (from) => [
    [from, null, 'drop'], [from + 1, '!tal'], [from + 2, null, 'drop'], [from + 3, 'tal'],
  ];

  const shAmidah = E(`${S}/Amida`, [
    [0, null, 'drop'], [4, null, rainLine], [[6, 8], null, 'text'],
    [[14, 16], 'fast', 'text'], ...years(18),
    [29, 'fast', 'text'], [30, 'fast', 'text'],
    ...yaale(33), [40, null, 'drop'], [42, null, 'drop'], [43, null, 'drop'], [44, null, 'text'],
    ...nisim(45), [[50, 64], null, 'text'], [72, null, 'drop'],
    [73, 'aseret', 'drop'], [[74, 105], 'aseret', 'text'],
    [106, 'noTachanun'], [107, 'noTachanun'],
  ]);
  const minAmidah = E('Weekday Mincha/Amida', [
    [0, null, 'drop'], [4, null, rainLine], [[6, 7], null, 'text'],
    [[13, 15], 'fast', 'text'], ...years(17),
    [[26, 27], 'av9', 'text'],
    [31, 'fast', 'text'], [32, 'fast', 'text'],
    ...yaale(35), [42, null, 'drop'], [44, null, 'text'],
    ...nisim(45), [50, 'fast'], [51, null, 'drop'], [[52, 62], 'fast', 'text'],
    [[68, 69], null, 'drop'], [72, 'aseret', 'drop'], [[73, 104], 'aseret', 'text'],
    [105, 'noTachanun'], [106, 'noTachanun'],
  ]);
  const arAmidah = E('Weekday Arvit/Amidah', [
    [0, null, 'drop'], [4, null, rainLine], [8, 'motzash', 'drop'], [9, 'motzash', 'text'],
    ...years(15), [[26, 27], null, 'drop'],
    ...yaale(30), [37, null, 'drop'], ...nisim(39),
    [52, null, 'drop'], [54, 'motzash', 'drop'], [[55, 60], 'motzash', 'text'],
  ]);

  const hallel = E('Rosh Hodesh/Hallel', [
    [0, null, 'drop'], [[1, 4], 'hallelFull', 'text'],
    [7, null, 'drop'], [8, 'hallelFull', 'text'], [10, null, 'drop'], [11, 'hallelFull', 'text'],
    [23, null, 'drop'],
    // On half Hallel the Eastern communities leave out the closing blessing.
    [24, null, (raw) => {
      const t = inline(raw.replace(/^<small>|<\/small>$/g, ''));
      const words = t.split(' ');
      const n = words.map(bare).lastIndexOf('ברוך');
      const i = n < 0 ? -1 : words.slice(0, n).join(' ').length + 1;
      if (i < 0) throw new Error('hallel closing blessing not found');
      return [t.slice(0, i), ['hallelFull', t.slice(i)]];
    }],
    [[30, 43], null, 'drop'],
  ]);

  const torah = E(`${S}/Torah Reading`, [
    [0, null, 'drop'], [1, null, 'drop'], [[2, 3], 'tachanun'], [4, null, 'drop'], [5, 'noTachanun'],
    [6, null, 'text'], [18, null, 'drop'],
  ]);
  const afterBlessing = torah.findIndex((l) => bare(Array.isArray(l) ? l[1] : l).startsWith('(אחר הקריאה'));
  if (afterBlessing < 0) throw new Error('torah reading place not found');
  torah.splice(afterBlessing, 0, torahMark);

  const byDow = (first) => range(0, 5).flatMap((d) => [[first + 2 * d, `dow${d}`], [first + 2 * d + 1, `dow${d}`, 'text']]);
  const song = E(`${S}/Song of the Day`, [
    [0, null, 'drop'], [1, null, 'drop'], ...byDow(2),
    [14, 'gedalia|tevet', 'drop'], [15, 'gedalia|tevet', 'text'],
    [16, 'afterYomKippur', 'drop'], [17, 'afterYomKippur', 'text'],
    [18, 'chanukah', 'drop'], [19, 'chanukah', 'text'],
    [20, 'esther|purim', 'drop'], [21, 'esther|purim', 'text'],
    [22, 'tammuz', 'drop'], [23, 'tammuz', 'text'],
    [[24, 26], null, 'drop'],
  ]);
  const songRC = E('Rosh Hodesh/Song of the Day', [
    [0, null, 'drop'], ...byDow(1), [13, 'chanukah', 'text'], [16, null, 'text'], // לשם יחוד of Musaf
  ]);

  const musaf = E('Rosh Hodesh/Mussaf', [
    [0, null, 'drop'], [1, null, 'drop'], [5, null, rainLine], [7, null, 'text'],
    [14, null, 'drop'], [16, null, 'text'],
    [17, 'chanukah', 'drop'], [[18, 19], 'chanukah', 'text'],
    [[22, 33], null, 'text'],
  ]);

  const selichot = (name) => {
    const n = at(edot, `Fast Days and Mourning/${name}`).length;
    // The source's own "after the repetition" note and repeated title are left
    // out: the day's page already has everything in order under its heading.
    return E(`Fast Days and Mourning/${name}`, [[0, null, 'drop'], [n - 1, null, 'drop']])
      .filter((l) => !/^\(?(אחר החזרה|סליחות ל)/.test(Array.isArray(l) ? l[1] : l));
  };

  // Kavanat HaLev (pp. 714-724): on a fast, confession and falling on the face
  // come before the selichot, which hold Monday and Thursday's own prayers, and
  // the half Kaddish follows them.
  const tachanun = E(`${S}/Vidui`, [
    [0, null, 'drop'], [10, null, 'drop'], [11, null, 'drop'], [12, '!monThu', 'text'],
    [13, 'monThu', 'drop'], [[14, 32], 'monThu'], [33, 'monThu', 'text'],
  ]);
  const split = tachanun.findIndex((l) => Array.isArray(l) && l[0] === '!monThu');
  const tachanunEnd = tachanun.slice(split).map((l, i, rest) => {
    if (i === 0) return ['!monThu|fast', l[1]];
    return ['monThu&!fast', l[1]];
  });

  // "Ma nomar" and the "yehi ratzon" after it, on Monday, Thursday and fasts:
  // some say them straight after the confession, before "El erech apayim"
  // (Kavanat HaLev p. 183), others further on, after "Eloheinu... al taas"
  // (p. 192) or near the end of a fast's selichot (p. 721).
  const textOf = (l) => (Array.isArray(l) ? l[1] : l);
  const mahAt = (parts) => {
    const i = parts.findIndex((l) =>
      /^מה ?נאמר לפניך/.test(textOf(l).replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '').replace(/\u05BE/g, ' ')));
    if (i < 0) throw new Error('mahNomar: passage not found');
    return i;
  };
  // The later place: left out there when the reader says it earlier.
  const mahLater = (parts) => {
    const i = mahAt(parts);
    return parts.map((l, n) => (n !== i && n !== i + 1 ? l
      : [Array.isArray(l) ? l[0] + '&!mahEarly' : '!mahEarly', textOf(l)]));
  };
  // The earlier place, after the confession, with the button that moves it.
  const mahEarlier = (parts) => {
    const at2 = mahAt(tachanunEnd);
    return [
      parts[0], ['monThu|fast', '@choice'],
      ...tachanunEnd.slice(at2, at2 + 2).map((l) => ['monThu&mahEarly|fast&mahEarly', textOf(l)]),
      ...parts.slice(1),
    ];
  };

  // One Amidah serves the three prayers: the morning's, with what only Mincha
  // or Arvit add. What follows it is each prayer's own.
  const end = (list) => {
    const i = list.findIndex((l) => flat(l).startsWith('יהי רצון מלפניך'));
    if (i < 0) throw new Error('end of the Amidah not found');
    return i + 1;
  };
  const tail = (list) => list.slice(end(list));
  const found = shAmidah.find((l) => flat(l).startsWith('עננו אבינו') && !flat(l).includes('חטאנו'));
  if (!found) throw new Error('anenu not found');
  const short = Array.isArray(found) ? found[1] : found;
  // "Anenu" is for the day of a fast, Tisha B'Av too, not for the evening before.
  const core = shAmidah.slice(0, end(shAmidah)).map((l) => (Array.isArray(l) && l[0] === 'fast'
    ? ['fast&!arvit|av9&!arvit', l[1]] : l));
  const place = (start) => {
    const i = core.findIndex((l) => flat(l).startsWith(start));
    if (i < 0) throw new Error(`amidah: no line ${start}`);
    return i;
  };
  // The individual's own, in "Shema Kolenu": the source's direction for it is a
  // long law that the day's prayer leaves out, so a short one stands here.
  const alone = place('שמע קולנו') + 1;
  if (!flat(core[alone]).startsWith('עננו')) throw new Error('the individual\'s anenu moved');
  const [on] = core[alone];
  core.splice(alone, 1, '@lachash', [on, '(בתענית ציבור היחיד אומר כאן עננו)'], [on, short], '@end');
  // On Saturday night "Ata chonantanu" goes inside the fourth blessing.
  const k = arAmidah.findIndex((l) => flat(l).startsWith('אתה חונן '));
  const daat = place('אתה חונן ');
  core.splice(daat, 1, ['!motzash|!arvit', core[daat]],
    ...[arAmidah[k], arAmidah[k + 1], arAmidah[k + 2]].map((l) => ['motzash&arvit', Array.isArray(l) ? l[1] : l]));
  // On Tisha B'Av the blessing for Jerusalem ends with "Nachem": everywhere at
  // Mincha, and by Rav Ovadia Yosef in the evening and morning too.
  const zion = minAmidah.findIndex((l) => flat(l).startsWith('תשכון בתוך ירושלים'));
  if (zion < 0 || !Array.isArray(minAmidah[zion + 1])) throw new Error('nachem moved');
  const usual = place('תשכון בתוך ירושלים');
  const [city, ...nachem] = minAmidah.slice(zion, zion + 3).map((l) => ['av9', Array.isArray(l) ? l[1] : l]);
  core.splice(usual, 1, ['!av9', core[usual]], city,
    ['av9&shacharit|av9&arvit', '(לפי הרב עובדיה אומרים נחם גם בערבית ובשחרית)'], ...nachem);
  // Except on Tisha B'Av's own evening, when some say it.
  core.splice(place('כי אתה שומע תפלת'), 0, ...['(בתשעה באב יש אומרים)', short].map((l) => ['av9&arvit', l]));
  // Some say "Nachem" in "Retzeh" instead (so the Yerushalmi): behind a button.
  const nachemLine = minAmidah[zion + 1][1];
  const from = nachemLine.search(new RegExp(words('נחם יהוה')));
  if (from < 0) throw new Error('nachem text not found');
  core.splice(place('ואתה ברחמיך הרבים'), 0,
    ...passage('נחם ברצה', [nachemLine.slice(from)]).map((l) => ['av9&mincha', l]));
  const shared = amidah(core, {
    anenu: short,
    repeat: ['shacharit|mincha', '@chazanButton'],
    // The priests bless in the morning, and at Mincha only on a fast.
    birkat: (l) => (Array.isArray(l) ? [`${l[0]}&shacharit|${l[0]}&mincha&fast|${l[0]}&mincha&av9`, l[1]] : ['shacharit|mincha&fast|mincha&av9', l]),
  });

  const sections = {
    talit: sec('עטיפת ציצית', E(`${S}/Order of Talit`)),
    tefillin: sec('הנחת תפילין', E(`${S}/Order of Tefillin`), '!av9&!cholHamoed'),
    morning: sec('תפילת שחרית', E(`${S}/Morning Prayer`)),
    ketoret: sec('פטום הקטורת', E(`${S}/Incense Offering`)),
    hodu: sec('הודו', E(`${S}/Hodu`, [[[6, 7], 'aseret', 'text'], [12, null, 'drop']])),
    zimra: sec('פסוקי דזמרה', E(`${S}/Pesukei D'Zimra`, [[19, 'aseret', 'drop'], [20, 'aseret', 'text']])),
    shema: sec('קריאת שמע וברכותיה', E(`${S}/The Shema`)),
    amidah: sec('עמידה', shared),
    amidahEnd: sec('', tail(shAmidah)),
    selGedalia: sec('תוספת: סליחות לצום גדליה', mahLater(selichot('Fast of Gedalya')), 'gedalia'),
    selTevet: sec('תוספת: סליחות לעשרה בטבת', mahLater(selichot('Tenth of Tevet')), 'tevet'),
    selEsther: sec('תוספת: סליחות לתענית אסתר', mahLater(selichot('Fast of Esther')), 'esther'),
    selTammuz: sec('תוספת: סליחות לשבעה עשר בתמוז', mahLater(selichot('Seventeenth of Tammuz')), 'tammuz'),
    hallel: sec('הלל', hallel, 'hallel'),
    vidui: sec('וידוי ותחנון', mahEarlier(tachanun.slice(0, split)), 'tachanun'),
    tachanunEnd: sec('', mahLater(tachanunEnd), 'tachanun'),
    torah: sec('קריאת התורה', torah, 'torah'),
    ashrei: sec('אשרי', E(`${S}/Ashrei`, [[4, null, 'drop'], [5, 'tachanun']])),
    uva: sec('ובא לציון', E(`${S}/Uva LeSion`, [[[4, 7], null, 'text'], [[8, 9], 'torah', 'text']]), '!roshChodesh'),
    beitYaakov: sec('בית יעקב', E(`${S}/Beit Yaakov`, [[0, null, 'drop'], [1, null, 'drop'], [2, 'tachanun']]), '!roshChodesh'),
    song: sec('שיר של יום', song, '!roshChodesh'),
    uvaRC: sec('ובא לציון', E('Rosh Hodesh/Uva LeSion', [[0, null, 'drop']]), 'roshChodesh'),
    songRC: sec('שיר של יום', songRC, 'roshChodesh'),
    musaf: sec('מוסף של ראש חודש', musaf, 'roshChodesh'),
    barchi: sec('ברכי נפשי', E('Rosh Hodesh/Barchi Nafshi', [[0, null, 'drop'], [4, null, 'text']]), 'roshChodesh'),
    kaveh: sec('קוה', E(`${S}/Kaveh`, [[0, null, 'drop']])),
    alenu: sec('עלינו לשבח', E(`${S}/Alenu`)),
    korbanot: sec('קרבנות', E('Weekday Mincha/Offerings')),
    minEnd: sec('', tail(minAmidah)),
    minVidui: sec('וידוי, קדיש ומזמור', E('Weekday Mincha/Vidui', [
      [0, null, 'drop'], [[1, 9], 'tachanun'], [[12, 14], null, 'text'], [15, null, 'drop'],
      // On Friday psalm 93 is said in place of Lamnatzeach; on a fast, 102 too.
      [16, '!dow5'], [17, null, 'drop'], [18, 'dow5', 'text'], [19, 'fast', 'text'], [20, 'fast', 'text'], [23, null, 'text'],
    ])),
    minAlenu: sec('עלינו לשבח', E('Weekday Mincha/Alenu')),
    barchu: sec('ברכו', E('Weekday Arvit/Barchu', [[0, null, 'drop'], [1, 'roshChodesh', 'drop'], [2, 'roshChodesh', 'text'],
      // לשם יחוד of Arvit, set in small print in the source; its closing note goes in brackets.
      [3, null, (s) => [unwrap(s).replace(/שתי פעמים$/, '(שתי פעמים)')]]])),
    arShema: sec('קריאת שמע וברכותיה', E('Weekday Arvit/The Shema', [[0, null, 'drop']])),
    arEnd: sec('', tail(arAmidah)),
    arAlenu: sec('עלינו לשבח', E('Weekday Arvit/Alenu', [[0, null, 'drop']])),
  };
  // Each prayer opens under its own name, ahead of the name of its first part.
  const korbanot = sections.korbanot.parts;
  if (!bare(korbanot[0]).startsWith('תפילת מנחה')) throw new Error('mincha title moved');
  sections.minOpen = sec('תפילת מנחה לימי החול', korbanot.splice(0, 2).slice(1));
  const barchu = sections.barchu.parts;
  const call = barchu.findIndex((p) => typeof p === 'string' && bare(p).includes('ברכו את'));
  if (call < 0 || !Array.isArray(barchu[0])) throw new Error('arvit opening moved');
  const opening = barchu.splice(0, call);
  sections.arOpen = sec('תפילת ערבית לימי החול', []);
  // Barchi Nafshi is said by some: it waits behind a button.
  sections.arBarchi = sec('', passage('ברכי נפשי', [opening.shift()[1]]), 'roshChodesh');
  sections.arYichud = sec('', opening);
  sections.barchi = sec('', passage('ברכי נפשי', sections.barchi.parts), 'roshChodesh');

  return {
    sections,
    services: {
      shacharit: ['talit', 'tefillin', 'morning', 'ketoret', 'hodu', 'zimra', 'shema', 'amidah', 'amidahEnd',
        'hallel', 'vidui',
        'selGedalia', 'selTevet', 'selEsther', 'selTammuz', 'tachanunEnd', 'torah', 'ashrei',
        'uva', 'beitYaakov', 'song', 'uvaRC', 'songRC', 'musaf', 'barchi', 'kaveh', 'alenu'],
      mincha: ['minOpen', 'korbanot', 'torah', 'amidah', 'minEnd', 'minVidui', 'minAlenu'],
      arvit: ['arOpen', 'arBarchi', 'arYichud', 'barchu', 'arShema', 'amidah', 'arEnd', 'arAlenu'],
    },
  };
}

// ─── Ashkenaz ────────────────────────────────────────────────────────────────

function buildAshkenaz() {
  const names = (book, p) => {
    let n = book.text;
    for (const k of p.split('/')) n = n?.[k];
    if (!n) throw new Error(`missing section ${p}`);
    return n;
  };
  const A = (p, r) => lines(mets, p, r);
  /** All the parts under a heading, in the book's order. */
  const all = (p, rules = {}) => {
    const n = names(mets, p);
    if (Array.isArray(n)) return A(p, rules['']);
    for (const k of Object.keys(rules)) if (k && !(k in n) && !Object.keys(n).some((x) => k.startsWith(`${x}/`))) throw new Error(`${p}: no part ${k}`);
    const walk = (node, rel) => Array.isArray(node)
      ? (rules[rel] === 'drop' ? [] : A(`${p}/${rel}`, rules[rel]))
      : Object.entries(node).flatMap(([k, v]) => walk(v, rel ? `${rel}/${k}` : k));
    return walk(n, '');
  };

  const aseretInline = null;
  const common = {
    Patriarchs: (o) => [[2 + o, aseretInline], [3 + o, 'aseret', 'text'], [4 + o, null, 'drop']],
    'Divine Might': [[1, null, 'drop'], [2, '!geshem'], [3, null, 'drop'], [4, 'geshem'], [5, null, 'drop'],
      [7, 'aseret', 'text'], [8, null, 'drop'], [10, null, 'drop']],
    Prosperity: [[1, null, 'drop'], [2, '!tal'], [3, null, 'drop'], [4, 'tal'], [6, null, 'drop']],
    Justice: [[1, '!aseret'], [2, 'aseret', 'text'], [3, null, 'drop']],
    'Temple Service': [[1, 'yaale', 'drop'], [2, 'yaale', 'text'], [3, null, 'drop']],
    Thanksgiving: [[0, null, 'drop'], [2, null, 'drop'], [3, null, 'text'], [4, null, 'drop'],
      [5, 'hanisim'], [6, 'chanukah', 'text'], [7, 'purim', 'text'], [9, 'aseret', 'text'], [10, null, 'drop']],
  };
  const shAmidah = all('Weekday/Shacharit/Amidah', {
    ...common,
    Patriarchs: common.Patriarchs(0),
    'Holiness of God': [[1, '!aseret'], [2, 'aseret', 'text'], [3, null, 'drop']],
    Redemption: [[1, 'fast', 'text']],
    Healing: [[[1, 2], null, 'drop']],
    'Birkat Kohanim': [[0, null, 'drop']],
    Peace: [[1, 'aseret', 'text'], [2, null, 'drop']],
    'Concluding Passage': [[4, null, 'drop']],
  });
  const minAmidah = all('Weekday/Minchah/Amida', {
    ...common,
    Patriarchs: common.Patriarchs(1),
    'Holiness of God': [[1, '!aseret'], [2, 'aseret', 'text'], [3, null, 'drop']],
    Redemption: [[1, 'fast', 'text']],
    Healing: [[[1, 2], null, 'drop']],
    'Rebuilding Jerusalem': [[1, null, 'drop'], [2, 'av9', 'text']],
    'Response to Prayer': [[1, null, 'drop'], [2, 'fast', 'text']],
    'Birkat Kohanim': [[0, null, 'drop'], [[1, 2], 'fast', 'text']],
    Peace: [[0, '!fast'], [1, 'fast', 'text'], [2, 'aseret', 'text'], [3, null, 'drop']],
    'Concluding Passage': [[4, null, 'drop']],
  });
  const splitRain = (raw) => [inline(raw.replace(/^<small>(?:(?!<\/?small>).)*<\/small>/, ''))];
  const arAmidah = all('Weekday/Maariv/Amidah', {
    Patriarchs: [[3, 'aseret', 'text'], [4, null, 'drop']],
    'Divine Might': common['Divine Might'].filter(([i]) => i < 10),
    'Holiness of God': [[0, null, 'drop'], [3, 'aseret', 'text'], [4, null, 'drop']],
    Knowledge: [[1, 'motzash', 'text']],
    Prosperity: [[1, '!tal', splitRain], [2, 'tal', splitRain], [4, null, 'drop']],
    Justice: [[2, 'aseret', 'text'], [3, null, 'drop']],
    'Temple Service': [[1, 'yaale', 'drop']],
    Thanksgiving: [[0, null, 'drop'], [2, null, 'drop'], [4, 'chanukah', 'text'], [5, 'purim', 'text'],
      [7, 'aseret', 'text'], [8, null, 'drop']],
    Peace: [[1, 'aseret', 'text'], [2, null, 'drop']],
  });

  // Daat prints verse numbers as letters with no vowels: take them out.
  const noNumbers = (raw) => [inline(raw).split(' ').map((t) => t.replace(/^[א-ת]{1,3}(?=[א-ת][\u05B0-\u05BC\u05C1\u05C2])/, '')).filter((t) => !/^[א-ת]{1,3}$/.test(t)).join(' ')];
  /** On half Hallel psalms 115 and 116 begin at their twelfth verse. */
  const halfFrom = (word) => (raw) => {
    const t = noNumbers(raw)[0];
    const words = t.split(' ');
    const i = words.findIndex((w, n) => bare(`${w}${words[n + 1] ?? ''}`).replace(/[\s־-]/g, '').startsWith(word.replace(' ', '')));
    if (i <= 0) throw new Error(`hallel: ${word} not found`);
    return [['hallelFull', words.slice(0, i).join(' ')], words.slice(i).join(' ')];
  };
  const H = 'Festivals/Rosh Chodesh/Hallel';
  const hallel = Object.keys(names(daat, H)).flatMap((k) => lines(daat, `${H}/${k}`, [
    [[0, at(daat, `${H}/${k}`).length - 1], null,
      k === 'Psalm 115' ? halfFrom('יהוה זכרנו') : k === 'Psalm 116' ? halfFrom('מה אשיב') : noNumbers],
  ]));
  const M = 'Festivals/Rosh Chodesh/Musaf Amidah for Rosh Chodesh';
  const musaf = [];
  const walkMusaf = (node, p) => {
    if (!Array.isArray(node)) return Object.entries(node).forEach(([k, v]) => walkMusaf(v, `${p}/${k}`));
    const rules = p.endsWith('Gevurot') ? [[1, null, () => [['!geshem', 'מוֹרִיד הַטָּל:']]], [2, null, () => [['geshem', 'מַשִּׁיב הָרוּחַ וּמוֹרִיד הַגֶּשֶׁם:']]]]
      : p.endsWith('Hodayah') ? [[[7, 12], 'chanukah']] : [];
    musaf.push(...lines(daat, p, rules));
  };
  walkMusaf(names(daat, M), M);

  // One Amidah for the three prayers: Mincha's, with what only Shacharit or
  // Arvit has, each under its condition.
  const text = (l) => (Array.isArray(l) ? l[1] : l);
  const find = (list, re, from = 0) => {
    const i = list.findIndex((l, n) => n >= from && re.test(flat(l)));
    if (i < 0) throw new Error(`ashkenaz amidah: no line ${re}`);
    return i;
  };
  const shared = [...minAmidah];
  const put = (re, count, ...by) => shared.splice(find(shared, re), count, ...by);
  const under = (w, re) => { const i = find(shared, re); shared[i] = [w, text(shared[i])]; };
  under('mincha', /^כי שם יהוה אקרא/);
  under('fast&!arvit|av9&!arvit', /בתענית ציבור אומר כאן/);
  under('av9&mincha', /^נחם /);
  // Tisha B'Av's Mincha has what a fast's has.
  under('fast&mincha|av9&mincha', /^עננו יהוה עננו/);
  const knowledge = find(arAmidah, /^אתה חונן /);
  const weekly = shared[find(shared, /^אתה חונן /)];
  put(/^אתה חונן /, 1, ['!motzash|!arvit', text(weekly)],
    ...arAmidah.slice(knowledge, knowledge + 3).map((l) => ['motzash&arvit', text(l)]));
  // The priests' blessing as Shacharit prints it, also at Mincha of a fast.
  const from = find(shAmidah, /^אלהינו ואלהי אבותינו ברכנו/) - 1;
  const to = find(shAmidah, /^ישא יהוה פניו/, from);
  const kohanim = find(shared, /^אלהינו ואלהי אבותינו ברכנו/) - 1;
  shared.splice(kohanim, 2, ...shAmidah.slice(from, to + 1).map((l) => ['shacharit|mincha&fast|mincha&av9', text(l)]));
  under('mincha&!fast&!av9|arvit', /^שלום רב/);
  put(/^לתענית ציבור שים שלום/, 1, ['shacharit|mincha&fast|mincha&av9', text(shAmidah[find(shAmidah, /^שים שלום טובה/)])]);

  const P = 'Weekday/Shacharit/Post Amidah';
  const amRules = [[0, null, 'drop'], [[1, 3], null, 'text'], [4, 'aseret', 'text'], [5, 'fast&!aseret', 'text'],
    [[6, 19], null], [[20, 25], 'aseret', 'text'], [26, null, 'drop'], [[27, 31], 'fast&!aseret', 'text']];
  const avinu = (p) => lines(mets, p, at(mets, p).length > 53 ? [...amRules, [53, null, 'drop']] : amRules);

  const T = 'Weekday/Shacharit/Torah Reading';
  const torahKeys = Object.entries(names(mets, T));
  const torah = [];
  for (const [group, node] of torahKeys) {
    for (const [k, v] of Object.entries(node)) {
      const p = `${T}/${group}/${k}`;
      if (!v.flat(9).filter(Boolean).length || k === 'Birkat Hagomel') continue;
      if (k === 'El Erech Appayim') torah.push(...A(p).map((l) => ['tachanun', Array.isArray(l) ? l[1] : l]));
      else torah.push(...A(p));
      if (k === 'Birkat Hatorah') torah.push(torahMark);
    }
  }

  const C = 'Weekday/Shacharit/Concluding Prayers';
  const song = lines(mets, `${C}/Song of the Day`, [
    [0, null, 'drop'],
    ...range(0, 5).flatMap((d) => [[1 + 3 * d, `dow${d}`, 'drop'], [[2 + 3 * d, 3 + 3 * d], `dow${d}`, 'text']]),
  ]);

  const PP = 'Weekday/Shacharit/Preparatory Prayers';
  const sections = {
    talit: sec('טלית', A(`${PP}/Tzitzit`).concat(A(`${PP}/Tallit`))),
    tefillin: sec('תפילין', A(`${PP}/Tefillin`), '!av9&!cholHamoed'),
    korbanot: sec('קרבנות', all(`${PP}/Korbanot`)),
    zimra: sec('פסוקי דזמרה', all('Weekday/Shacharit/Pesukei Dezimra')),
    shema: sec('קריאת שמע וברכותיה', all('Weekday/Shacharit/Blessings of the Shema')),
    amidah: sec('עמידה', amidah(shared, { repeat: ['shacharit|mincha', '@chazanButton'] })),
    hallel: sec('הלל', hallel, 'hallel'),
    avinu: sec('אבינו מלכנו', avinu(`${P}/Avinu Malkenu`), 'aseret|fast'),
    vidui: sec('וידוי וי״ג מידות (יש הנוהגים)', A(`${P}/Vidui and 13 Middot`, [[0, null, 'drop']]), 'monThu&tachanun'),
    vehuRachum: sec('והוא רחום', A(`${P}/Tachanun/For Monday and Thursday`), 'monThu&tachanun'),
    nefilat: sec('תחנון', A(`${P}/Tachanun/Nefilat Apayim`)
      .concat(lines(mets, `${P}/Tachanun/God of Israel`).map((l) => ['monThu', l]))
      .concat(A(`${P}/Tachanun/Shomer Yisrael`)), 'tachanun'),
    halfKaddish: sec('חצי קדיש', A(`${P}/Tachanun/Half Kaddish`)),
    torah: sec('קריאת התורה', torah, 'torah'),
    ashrei: sec('אשרי', A(`${C}/Ashrei`)),
    lamnatzeach: sec('למנצח', A(`${C}/Lamenatze'ach`), 'tachanun'),
    uva: sec('ובא לציון', A(`${C}/Uva Letzion`).concat(A(`${C}/Kaddish Shalem`))),
    musaf: sec('מוסף של ראש חודש', musaf, 'roshChodesh'),
    pitum: sec('אין כאלהינו ופטום הקטורת', all(`${C}/Korbanot (Israel)`)),
    alenu: sec('עלינו לשבח', A(`${C}/Alenu`).concat(A(`${C}/Mourner's Kaddish`))),
    song: sec('שיר של יום', song),
    barchi: sec('ברכי נפשי', A(`${C}/Barchi Nafshi`, [[0, null, 'drop']]), 'roshChodesh'),
    ledavid: sec('לדוד ה׳ אורי', A(`${C}/LeDavid`), 'ledavid'),
    minAshrei: sec('אשרי', A('Weekday/Minchah/Ashrei')),
    minAvinu: sec('אבינו מלכנו', avinu('Weekday/Minchah/Post Amidah/Avinu Malkenu'), 'aseret|fast'),
    minTachanun: sec('תחנון', all('Weekday/Minchah/Post Amidah/Tachanun'), 'tachanun'),
    minKaddish: sec('קדיש', A('Weekday/Minchah/Post Amidah/Kaddish Shalem')),
    minAlenu: sec('עלינו לשבח', all('Weekday/Minchah/Concluding Prayers')),
    vehu: sec('והוא רחום', A('Weekday/Maariv/Vehu Rachum')),
    barchu: sec('ברכו', A('Weekday/Maariv/Barchu')),
    arShema: sec('קריאת שמע וברכותיה', all('Weekday/Maariv/Blessings of the Shema')),
    arKaddish: sec('קדיש', A('Weekday/Maariv/Kaddish Shalem', [[0, null, 'drop']])),
    arAlenu: sec('עלינו לשבח', A('Weekday/Maariv/Alenu').concat(A("Weekday/Maariv/Mourner's Kaddish"))),
    arLedavid: sec('לדוד ה׳ אורי', A('Weekday/Maariv/LeDavid'), 'ledavid'),
  };
  return {
    sections,
    services: {
      shacharit: ['talit', 'tefillin', 'korbanot', 'zimra', 'shema', 'amidah', 'hallel', 'avinu', 'vidui',
        'vehuRachum', 'nefilat', 'halfKaddish', 'torah', 'ashrei', 'lamnatzeach', 'uva', 'musaf', 'pitum',
        'alenu', 'song', 'barchi', 'ledavid'],
      mincha: ['minAshrei', 'torah', 'amidah', 'minAvinu', 'minTachanun', 'minKaddish', 'minAlenu'],
      arvit: ['vehu', 'barchu', 'arShema', 'amidah', 'arKaddish', 'arAlenu', 'arLedavid'],
    },
  };
}

// ─── Torah readings ──────────────────────────────────────────────────────────

function verses(ref) {
  const [book, b, e] = ref;
  const chapters = books[BOOKS.indexOf(book)];
  const [bc, bv] = b.split(':').map(Number);
  const [ec, ev] = e.split(':').map(Number);
  const out = [];
  for (let c = bc; c <= ec; c++) {
    const list = chapters[c - 1];
    for (let v = c === bc ? bv : 1; v <= (c === ec ? ev : list.length); v++) {
      const text = list[v - 1];
      if (!text) throw new Error(`no verse ${book} ${c}:${v}`);
      out.push(text);
    }
  }
  return out;
}

function buildTorah() {
  const readings = [];
  const ids = new Map();
  const texts = {};
  const days = {};
  const intern = (aliyot) => {
    const refs = Object.entries(aliyot)
      .filter(([k]) => /^(\d|M)$/.test(k))
      .sort(([a], [b]) => (a === 'M' ? 9 : +a) - (b === 'M' ? 9 : +b))
      .map(([, a]) => [a.k, a.b, a.e]);
    const key = JSON.stringify(refs);
    if (!ids.has(key)) {
      ids.set(key, readings.length);
      readings.push(refs.map((r) => {
        const id = `${r[0]} ${r[1]}-${r[2]}`;
        texts[id] ??= verses(r);
        return id;
      }));
    }
    return ids.get(key);
  };
  const items = calendar.flatMap((c) => c.items);
  // A festival day's reading takes the place of the Monday and Thursday one.
  const ordered = [...items.filter((i) => i.type === 'weekday'), ...items.filter((i) => i.type !== 'weekday')];
  for (const it of ordered) {
    const dow = new Date(`${it.date}T12:00:00Z`).getUTCDay();
    if (dow === 6 || it.type === 'shabbat') continue;
    const en = it.name.en;
    // Independence and Jerusalem Day readings are not a settled custom.
    if (/Shushan|Erev|Atzma|Yerushalayim/.test(en)) continue;
    const aliyot = it.weekday ?? it.fullkriyah;
    if (!aliyot) continue;
    const mincha = en.includes('(Mincha)');
    days[it.date] ??= {};
    days[it.date][mincha ? 'm' : 's'] = intern(aliyot);
  }
  // Shushan Purim outside walled cities (and Independence Day) reads as an ordinary day: on a Monday or
  // Thursday it has the week's reading, which hebcal lists only for the other.
  for (const it of items.filter((i) => /^Shushan|Atzma/.test(i.name.en))) {
    const date = new Date(`${it.date}T12:00:00Z`);
    const dow = date.getUTCDay();
    if (dow !== 1 && dow !== 4) continue;
    date.setUTCDate(date.getUTCDate() + (dow === 1 ? 3 : -3));
    const other = days[date.toISOString().slice(0, 10)];
    if (!other) throw new Error(`no week reading for ${it.date}`);
    days[it.date] = { s: other.s };
  }
  return { from: YEARS.from, to: YEARS.to, readings, texts, days };
}

/** A title's letters only, for telling that a first line just repeats it. */
const titleKey = (s) => bare(s).replace(/[^א-ת ]/g, '').replace(/^סדר /, '').replace(/^קש /, 'קריאת שמע ').trim();

/** Brackets as the sources leave them: empty ones, one inside another, and
 *  one missing at an end. Asterisks round a word are left-over markup. */
function brackets(text) {
  let s = text.replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\*([א-ת\u0591-\u05C7]+)\*/g, '$1')
    .replace(/\(\s*\(([^()]*)\)\s*\)/g, '($1)')
    .replace(/\(\s*\(([^()]*?):?\)\s*([^()]*)\)/g, '($1: $2)')
    // "(in the Ten Days say:) השלום)" lost its opening bracket in the source.
    .replace(/\(([^()]*:)\) ([^() ]{1,20})\)/g, '($1 $2)')
    .replace(/[ \t]{2,}/g, ' ').trim()
    // A psalm printed small inside brackets is still said: under its number, in the text's own size.
    .replace(/^(\([^()]*תה[^()]*\)) \(([^()]{120,})\)$/, '$1 $2');
  const extra = (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length;
  if (extra === 1 && s.startsWith('(')) s += ')';
  if (extra === -1 && s.endsWith(')')) s = s.slice(0, -1);
  // A closing note to a passage, left bare by the source.
  return paired(s).replace(/(׃|:) שתי פעמים$/, '$1 (שתי פעמים)');
}

/** Drops a bracket that has no partner. */
function paired(s) {
  const open = [];
  const lone = new Set();
  [...s].forEach((c, i) => {
    if (c === '(') open.push(i);
    else if (c === ')' && open.pop() === undefined) lone.add(i);
  });
  open.forEach((i) => lone.add(i));
  return lone.size ? [...s].filter((_, i) => !lone.has(i)).join('') : s;
}

const AMEN = /([\[(](?:ועונים:?\s*)?א[\u0591-\u05C7]*מ[\u0591-\u05C7]*ן[\u0591-\u05C7]*[\])][.:,׃]?)[ \t]+(?=\S)/g;

/** One amen bracket is enough, and in a Kaddish each part the chazan says,
 *  up to the answer, starts a line of its own. */
function spoken(text) {
  const s = brackets(text.replace(/\(\s*(\[[^\]()]*\])\s*\)/g, '$1'));
  return /שמה רבא|שמיה רבא|צלותנא|שלמא רבא/.test(bare(s)) ? s.replace(AMEN, '$1\n') : s;
}

/** A passage only some say: the app shows a button in its place. */
function passage(name, lines) {
  return [`@opt ${name}`, ...lines, '@end'];
}

// The directions after which one paragraph is said by some, and its button's name.
const OPTIONAL = [
  [/^\(יש נוהגים לומר את הקטע הבא/, 'קטע נוסף'],
  [/^\(טוב לומר מזמור אלהים יחננו/, 'מזמור אלהים יחננו'],
  [/^\(לפני "שובה" יש נוהגים/, 'בקשה לפני ״שובה״'],
  [/^\(בליל ראש חודש יש הנוהגים לומר\)/, 'ברכי נפשי'],
];

/** Puts the paragraph after such a direction behind a button, under the same
 *  condition, if it has one. */
function tuck(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const text = Array.isArray(lines[i]) ? lines[i][1] : lines[i];
    const hit = typeof text === 'string' && i + 1 < lines.length
      && OPTIONAL.find(([re]) => re.test(text.replace(/[\u0591-\u05C7]/g, '')));
    if (!hit) { out.push(lines[i]); continue; }
    const next = lines[++i];
    const marks = passage(hit[1], []).map((m) => (Array.isArray(next) ? [next[0], m] : m));
    out.push(marks[0], next, marks[1]);
  }
  return out;
}

/** Where the whole siddur prints Lamnatzeach and what replaces or joins it,
 *  only what belongs to today is shown. */
function byDay(lines) {
  const plainText = (l) => (typeof l === 'string' ? l.replace(/[\u0591-\u05C7]/g, '') : '');
  const i = lines.findIndex((l) => plainText(l).startsWith('(בערב שבת אומרים מזמור'));
  if (i < 1 || !plainText(lines[i + 2]).startsWith('(בתענית ציבור אומרים')) return lines;
  const when = (w, part) => [`@when ${w}`, ...part, '@end'];
  return [
    ...lines.slice(0, i - 1), ...when('!dow5', [lines[i - 1]]), ...when('dow5', lines.slice(i, i + 2)),
    ...when('fast', lines.slice(i + 2, i + 4)), ...lines.slice(i + 4),
  ];
}

// ─── Said words in small print ───────────────────────────────────────────────
// The sources print some prayers small, and so they come out in brackets, as a
// direction. These are said: they are printed as text, and only the direction
// before them stays a direction.
const SAID = /^(תתקבל צלותנא|עושה שלום|עשה שלום|ברוך |ובתורתך |יהי רצון |מודים אנחנו|לשם יחוד|בימי |עננו יי |רחם יי )/;
const LABEL = /^(בלחש:|נשים אומרות:|בעשי"ת אומר:|למוצאי שבת ויו"ט-|תפלה לאחר הדלקת נרות)\s*/;

/** The text cut into its bracketed groups (without the brackets) and the rest. */
function groupsOf(s) {
  const out = [];
  let depth = 0;
  let from = 0;
  [...s].forEach((c, i) => {
    if (c === '(' && depth++ === 0) { out.push({ text: s.slice(from, i) }); from = i + 1; }
    if (c === ')' && --depth === 0) { out.push({ text: s.slice(from, i), bracketed: true }); from = i + 1; }
  });
  out.push({ text: s.slice(from) });
  return out.filter((x) => x.text.trim());
}

/** A line wholly in brackets that holds said words, as direction and text lines. */
function aloud(line) {
  if (!line.startsWith('(') || !line.endsWith(')')) return [line];
  const out = [];
  let found = false;
  let note = [];
  const flush = () => {
    // One direction gets one pair of brackets; several keep their own inside.
    if (note.length) out.push(`(${note.length === 1 ? note[0][0] : note.map(([t, own]) => (own ? `(${t})` : t)).join(' ')})`);
    note = [];
  };
  const say = (t) => { flush(); out.push(t.trim()); found = true; };
  const pointed = (t) => (t.match(/[\u05B0-\u05BB]/g) || []).length > (t.match(/[א-ת]/g) || []).length * 0.45;
  const read = (part) => {
    const t = part.text.trim();
    const words = bare(t).replace(/\u05BE/g, ' ');
    const label = words.match(LABEL);
    // Pointed text standing between two bracketed directions is said.
    if (pointed(t) && (SAID.test(words) || (!part.bracketed && words.split(' ').length > 2))) return say(t);
    if (label && pointed(t)) {
      // The label is unpointed or not; cut the text after as many words.
      const n = label[1].split(' ').length;
      const all = t.split(' ');
      note.push([all.slice(0, n).join(' '), false]);
      return say(all.slice(n).join(' '));
    }
    if (part.bracketed && /\(/.test(t)) return groupsOf(t).forEach(read);
    note.push([t, !!part.bracketed]);
  };
  groupsOf(line).forEach(read);
  flush();
  return found ? out : [line];
}

/** What every built text gets: no repeated title, and the Kaddish laid out. */
function polish(node) {
  if (typeof node === 'string') return spoken(node);
  if (Array.isArray(node)) return node.map(polish).filter((x) => x !== '');
  if (!node || typeof node !== 'object') return node;
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, k === 'title' || k === 'w' ? v : polish(v)]));
  for (const list of ['parts', 'lines']) {
    const first = out[list]?.[0];
    if (out.title && typeof first === 'string' && titleKey(first) === titleKey(out.title)) out[list] = out[list].slice(1);
    if (out[list]) {
      out[list] = tuck(out[list].flatMap((l) => (typeof l === 'string' ? aloud(l)
        : Array.isArray(l) ? aloud(l[1]).map((t) => [l[0], t]) : [l])));
    }
    if (list === 'lines' && out[list]) out[list] = byDay(out[list]);
  }
  return out;
}

// ─── Weekdays only ───────────────────────────────────────────────────────────
// The app is closed on Shabbat and Yom Tov, so of their prayers only what is
// said around them is kept: candle lighting, the Song of Songs and Havdalah.
// An Amidah in the whole siddur is not a copy of its own: a section with "ref"
// takes its lines from the one Amidah of its nusach.

/** Drops groups and parts. keep(group) answers false to drop the group, or a
 *  test of which of its parts stay. */
function prune(library, keep) {
  return library.groups.flatMap((group) => {
    const test = keep(group.title);
    if (test === false) return [];
    const sections = test === true ? group.sections : group.sections.filter((x) => test(x.title));
    if (!sections.length) throw new Error(`weekdays: nothing left of ${group.title}`);
    return [{ ...group, sections }];
  });
}
const rename = (groups, from, to) => {
  const group = groups.find((g) => g.title === from);
  if (!group) throw new Error(`weekdays: no group ${from}`);
  group.title = to;
};

function weekdaysEdot(library) {
  const gone = /^(קבלת שבת|ערבית של שבת|סדר ליל שבת|שחרית של שבת|מוסף של שבת|מנחה של שבת|סדר סעודה שניה|סעודה שלישית|משניות לשבת)$/;
  const groups = prune(library, (g) => !gone.test(g) && (g === 'מוצאי שבת' ? (s) => s === 'סדר הבדלה'
    : g === 'תפילה לשלש רגלים' ? (s) => /^(מזמור לפסח|מזמור לסוכות|מוסף)$/.test(s)
      : g === 'פורים' ? (s) => s !== 'שבת זכור' : true));
  rename(groups, 'מוצאי שבת', 'הבדלה');
  rename(groups, 'תפילה לשלש רגלים', 'חול המועד');
  const amidot = [['שחרית לימי החול', 'shacharit', 'amidahEnd'], ['מנחה לימי החול', 'mincha', 'minEnd'], ['ערבית לימי החול', 'arvit', 'arEnd']];
  for (const [title, service, tail] of amidot) {
    const group = groups.find((g) => g.title === title);
    const i = group.sections.findIndex((x) => x.title === 'עמידה');
    if (i < 0) throw new Error(`weekdays: no Amidah in ${title}`);
    group.sections[i] = { title: 'עמידה', ref: ['amidah', tail], service };
  }
  return { groups };
}

function weekdaysAshkenaz(library) {
  const gone = /^(שבת · |חגים$|חגים · תפילות לשלוש רגלים · עמידה)/;
  const groups = prune(library, (g) => !gone.test(g));
  rename(groups, 'שבת', 'הבדלה');
  rename(groups, 'חגים · תפילות לשלוש רגלים · מוסף', 'חול המועד · מוסף');
  const amidot = [['ימי חול · תפילת שחרית · עמידה', 'shacharit'], ['ימי חול · תפילת מנחה · עמידה', 'mincha'], ['ימי חול · מעריב · עמידה', 'arvit']];
  for (const [title, service] of amidot) {
    const group = groups.find((g) => g.title === title);
    if (!group) throw new Error(`weekdays: no group ${title}`);
    group.sections = [{ title: 'עמידה', ref: ['amidah'], service }];
  }
  return { groups };
}

function weekdaysTeiman(library) {
  const groups = prune(library, (g) => !/^(שחרית לשבת|שחרית לחול · תפילת עמידה)$/.test(g)
    && (g === 'קבלת שבת' ? (s) => /^(הדלקת הנר|שיר השירים)$/.test(s)
      : g === 'זמירות' ? (s) => !/^(מזמורי שבת|מזמור שיר ליום השבת)$/.test(s) : true));
  rename(groups, 'קבלת שבת', 'הדלקת הנר ושיר השירים');
  const run = (title) => {
    const group = groups.find((g) => g.title === title);
    const i = group?.sections.findIndex((x) => x.title === 'אבות') ?? -1;
    const j = group?.sections.findIndex((x, n) => n > i && x.title === 'יהיו לרצון') ?? -1;
    if (i < 0 || j < 0) throw new Error(`weekdays: no Amidah in ${title}`);
    return { group, i, count: j - i + 1 };
  };
  const main = run('עמידה');
  const shared = main.group.sections.slice(main.i, main.i + main.count);
  // Arvit's blessing of knowledge also has what Saturday night adds.
  const arvit = run('ערבית לחול');
  const knowledge = arvit.group.sections.slice(arvit.i, arvit.i + arvit.count).find((x) => x.title === 'חונן הדעת');
  shared[shared.findIndex((x) => x.title === 'חונן הדעת')] = knowledge;
  for (const [title, skip] of [['עמידה'], ['שחרית לחול'], ['מנחה לחול'], ['ערבית לחול', ['עננו', 'ברכת כהנים']]]) {
    const { group, i, count } = run(title);
    group.sections.splice(i, count, { title: 'עמידה', ref: ['amidah'], ...(skip ? { skip } : {}) });
  }
  return { groups, amidah: shared };
}

// ─── One Kaddish ─────────────────────────────────────────────────────────────
// Each nusach has its Kaddish once, in pieces; where it is said there is only
// "@kaddish" and its kind, and the app puts the pieces together.
const KINDS = {
  half: ['core'], full: ['core', 'titkabal', 'shalma', 'oseh'],
  yatom: ['core', 'shalma', 'oseh'], rabanan: ['core', 'rabanan', 'shalma', 'oseh'],
};
const letters = (l) => bare(String(Array.isArray(l) ? l[1] : l).replace(/\u05BE/g, ' ')).replace(/[^א-ת]/g, '');
function pieceOf(l) {
  const t = letters(l);
  if (t.startsWith('תתקבל')) return 'titkabal';
  if (t.startsWith('עלישראלועלרבנן')) return 'rabanan';
  if (t.startsWith('יהאשלמארבא')) return 'shalma';
  if (/^(יפסעשלשפסיעותלאחור|פוסעיםשלושפסיעותלאחור|קהלושץ)?(עושה|עשה).{0,20}במרומיו/.test(t)) return 'oseh';
  return null;
}
/** Every list of lines in a built text. */
const listsOf = (data) => [
  ...Object.values(data.sections ?? {}).map((x) => x.parts),
  ...(data.groups ?? []).flatMap((g) => g.sections.map((x) => x.lines).filter(Boolean)),
];
const isStart = (l) => (typeof l === 'string' || Array.isArray(l)) && letters(l).startsWith('יתגדלויתקדש');

/** "Oseh Shalom" printed on the line of "Yehe Shlama" gets a line of its own. */
function splitOseh(list) {
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    if (!(typeof l === 'string' || Array.isArray(l)) || !letters(l).startsWith('יהאשלמארבא')) continue;
    const words = (Array.isArray(l) ? l[1] : l).split(/(?<=\s)/);
    const at = words.findIndex((w, k) => k > 0 && /^(עושה|עשה)$/.test(letters(w)) && letters(words.slice(k).join('')).includes('במרומיו'));
    if (at < 0) continue;
    const cut = [words.slice(0, at), words.slice(at)].map((x) => x.join('').trim());
    list.splice(i, 1, ...cut.map((t) => (Array.isArray(l) ? [l[0], t] : t)));
  }
}

/** The pieces, taken from the first full Kaddish and the first of the rabbis. */
function kaddishOf(data, teiman) {
  const out = {};
  const text = (l) => (Array.isArray(l) ? l[1] : l);
  for (const list of listsOf(data)) {
    list.forEach((l, i) => {
      if (!isStart(l)) return;
      let j = i + 1;
      while (j < list.length && j < i + 7 && !pieceOf(list[j])) j++;
      const next = j < list.length ? pieceOf(list[j]) : null;
      if (next === 'titkabal' && !out.core) {
        const ending = {};
        for (let k = j; k < list.length && pieceOf(list[k]); k++) ending[pieceOf(list[k])] ??= [text(list[k])];
        // A source that stops short of the last line is not the one to copy.
        // Yemen says "Yehe Shlama" on the line of "Titkabal".
        if ((ending.shalma || teiman) && ending.oseh) Object.assign(out, ending, { core: list.slice(i, j).map(text) });
      }
      if (next === 'rabanan') out.rabanan ??= [text(list[j])];
    });
  }
  if (teiman) Object.assign(out, { shalma: [], rabanan: [] });
  for (const piece of KINDS.full.concat('rabanan')) if (!out[piece]) throw new Error(`kaddish: no ${piece}`);
  // The step back is a direction, not part of what is said.
  out.oseh = out.oseh.flatMap((l) => {
    const step = l.match(/^(יִפְסַע[^)]*?לְאָחוֹר|\S+ שָׁלֹ?שׁ פְּסִיעוֹת לְאָחוֹר)\s+(.*)$/) ?? (bare(l).startsWith('יפסע') ? l.match(/^((?:\S+\s+){4})(.*)$/) : null);
    return step ? [`(${step[1].trim()})`, step[2]] : [l];
  });
  return out;
}

/** Puts the mark where a Kaddish is printed. One that reads otherwise is left. */
function shareKaddish(data, pieces, name) {
  const whole = letters(pieces.core.join(' '));
  let shared = 0;
  const left = [];
  for (const list of listsOf(data)) {
    for (let i = 0; i < list.length; i++) {
      if (!isStart(list[i])) continue;
      const w = Array.isArray(list[i]) ? list[i][0] : undefined;
      const same = (l) => l !== undefined && (typeof l === 'string' || Array.isArray(l)) && (Array.isArray(l) ? l[0] : undefined) === w;
      let j = i;
      let core = '';
      while (same(list[j]) && !pieceOf(list[j]) && whole.startsWith(core + letters(list[j]))) core += letters(list[j++]);
      if (core !== whole) { left.push(letters(list[i]).slice(0, 40)); continue; }
      const found = [];
      // An ending worded differently stays as printed, and so does its Kaddish.
      let differs = false;
      while (same(list[j]) && pieceOf(list[j])) {
        const piece = pieceOf(list[j]);
        const said = (x) => letters(x).replace(/^(יפסעשלשפסיעותלאחור|פוסעיםשלושפסיעותלאחור)/, '');
        differs ||= said(list[j]) !== said(pieces[piece].at(-1) ?? '');
        found.push(piece);
        j++;
      }
      if (differs) { left.push(`ending: ${letters(list[i]).slice(0, 30)}`); continue; }
      const kind = found.includes('titkabal') ? 'full' : found.includes('rabanan') ? 'rabanan' : found.includes('shalma') ? 'yatom' : 'half';
      const mark = `@kaddish ${kind}`;
      list.splice(i, j - i, w ? [w, mark] : mark);
      shared++;
    }
  }
  console.log(name, 'kaddish:', shared, 'shared,', left.length, 'left as printed');
  return data;
}

/** "(Twice)" printed on a line of its own goes back to the words it is about. */
function hug(list) {
  const NOTE = /^\((שתי|שלש|שבע|עשר|[בגז]['׳]) פעמים\.?\)$/;
  for (let i = list.length - 1; i > 0; i--) {
    const [note, before] = [list[i], list[i - 1]];
    if (typeof note === 'string' && NOTE.test(bare(note)) && typeof before === 'string' && !before.startsWith('(') && !before.startsWith('@')) {
      list.splice(i - 1, 2, `${before} ${note}`);
    }
  }
}

// ─── Prayers said from start to end ──────────────────────────────────────────
// They open straight on their text ("flow"); the others are collections, and
// open on a list to pick from.
const FLOW = new Set([
  'סדר השכמת הבוקר', 'סדר תיקון חצות', 'שחרית לימי החול', 'תוספות לשחרית', 'מנחה לימי החול', 'ערבית לימי החול', 'סדר ראש חודש',
  'תפילת שחרית', 'תפילת מנחה', 'מעריב', 'חגים · ראש חודש · הלל', 'חגים · ראש חודש · מוסף עמידה לראש חודש', 'חול המועד · מוסף',
  'ברכות השחר', 'זמירות', 'קריאת שמע שחרית', 'קריאת שמע ערבית', 'קריאת שמע שעל המיטה', 'שחרית לחול', 'מנחה לחול', 'ערבית לחול',
]);
// Ashkenaz lists a prayer in several pieces; each prayer is made one.
const JOINED = [['ימי חול · תפילת שחרית', 'תפילת שחרית'], ['ימי חול · תפילת מנחה', 'תפילת מנחה'], ['ימי חול · מעריב', 'מעריב']];
const MUSAF = 'חגים · ראש חודש · מוסף עמידה לראש חודש';
function flowing(groups) {
  const out = [];
  for (const g of groups) {
    const title = JOINED.find(([from]) => g.title.startsWith(from))?.[1] ?? g.title;
    const last = out.at(-1);
    if (last?.title === title) last.sections.push(...g.sections);
    // The Kedusha of Musaf is printed apart; it is said after the second blessing.
    else if (g.title === `${MUSAF} · קדושה` && last?.title === MUSAF) {
      last.sections.splice(last.sections.findIndex((x) => x.title === 'גבורות') + 1, 0, ...g.sections);
    } else out.push({ ...g, title, sections: [...g.sections] });
  }
  return out.map((g) => (FLOW.has(g.title) ? { ...g, flow: true } : g));
}

const kaddish = {};
const write = (name, raw) => {
  let data = name === 'torah.json' ? raw : polish(raw);
  // The whole siddur of a nusach takes its Kaddish from the day's file.
  const nusach = name.replace(/^all-/, '').replace('.json', '');
  if (['edot', 'ashkenaz', 'teiman'].includes(nusach)) {
    listsOf(data).forEach(splitOseh);
    listsOf(data).forEach(hug);
    if (data.groups) data.groups = flowing(data.groups);
    kaddish[nusach] ??= kaddishOf(data, nusach === 'teiman');
    data = shareKaddish(data, kaddish[nusach], name);
    if (name === `${nusach}.json` || nusach === 'teiman') data.kaddish = kaddish[nusach];
  }
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data));
  console.log(name, Math.round(fs.statSync(path.join(OUT, name)).size / 1024), 'KB');
};
const builtEdot = buildEdot();
write('edot.json', builtEdot);
write('ashkenaz.json', buildAshkenaz());
write('torah.json', buildTorah());
const [edotIndex, ashkIndex, teiman] = await Promise.all([
  index('idx-edot.json', 'Siddur Edot HaMizrach'),
  index('idx-ashk.json', 'Siddur Ashkenaz'),
  teimanPages(),
]);
const allEdot = library(edotIndex.schema, [edot]);
const allAshkenaz = library(ashkIndex.schema, [mets, daat]);
const allTeiman = buildTeiman(teiman);
write('all-edot.json', weekdaysEdot(allEdot));
write('all-ashkenaz.json', weekdaysAshkenaz(allAshkenaz));
write('all-teiman.json', weekdaysTeiman(allTeiman));

// ─── The Omer count, Edot HaMizrach, for its own screen ──────────────────────

{
  const text = JSON.parse(fs.readFileSync(path.join(cache, 'edot.json'), 'utf8')).text['Counting of the Omer'];
  const clean = (i) => text[i].replace(/<[^>]+>/g, '').replace(/[\u0591-\u05AF\u05BD]/g, '').replace(/\s+/g, ' ').trim();
  const at = (start) => {
    const i = text.findIndex((l) => bare(l).startsWith(start));
    if (i < 0) throw new Error('omer: no line ' + start);
    return i;
  };
  const yichud = at('לשם יחוד');
  const blessing = at('ברוך אתה');
  const harachaman = at('הרחמן');
  const ana = at('אנא בכח');
  // Each night has three lines: its date, the count, and its kavanot.
  const counts = Array.from({ length: 49 }, (_, n) => clean(blessing + 2 + 3 * n));
  if (!bare(counts[48]).startsWith('תשעה וארבעים')) throw new Error('omer: the counts are out of step');
  const parts = clean(yichud).split('קצרה');
  if (parts.length !== 2) throw new Error('omer: no short LeShem Yichud');
  const shortYichud = parts[1].trim();
  write('omer.json', {
    // The source prints a long LeShem Yichud and then a short one; the short one.
    before: [shortYichud, clean(yichud + 1)],
    // The source ends the blessing with the count's first word; it goes with the count.
    blessing: clean(blessing).replace(/\s+\S+$/, ''),
    counts,
    after: [clean(harachaman), clean(harachaman + 1).replace(/\([^)]*תהי?לים[^)]*\)\s*/, '')],
    ana: Array.from({ length: 8 }, (_, n) => clean(ana + n).replace(/\s*\([^)]*"[^)]*\)$/, ''))
      .flatMap((l) => (l.startsWith('ואומר בלחש:') ? ['(ואומר בלחש)', l.slice('ואומר בלחש:'.length).trim()] : [l])),
  });
}
