/**
 * Builds the data of "Shnayim Mikra ve-echad Targum":
 *   src/data/targum/<Book>.dat     per verse: [Onkelos, Rashi's comments]
 *   src/data/targum/weeks.json     the portion of each week, its seven parts and
 *                                  its haftarah (Ashkenaz, and Sephardi if other)
 *
 *   node scripts/build-targum.mjs <dir of Sefaria files> <dir of leyning-*.json>
 *
 * Sources, from sefaria.org/download/version:
 *  - "Targum Onkelos, vocalized according to the Yemenite Taj" (CC BY-SA).
 *  - Rashi: Rosenbaum and Silbermann, 1929-1934 (public domain).
 *  - The portions: hebcal.com/leyning, as cached by build-tefilot.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

const [dir, leyning] = process.argv.slice(2);
const BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'];
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const out = new URL('../src/data/targum/', import.meta.url);
fs.mkdirSync(out, { recursive: true });

// Only the bold opening words are kept as markup.
const clean = (t) => t.replace(/<(?!\/?b>)[^>]*>/g, '').replace(/\s+/g, ' ').trim();

for (const book of BOOKS) {
  const torah = read(new URL(`../src/data/tanach/${book}.dat`, import.meta.url));
  const onkelos = read(path.join(dir, `onkelos-${book}.json`)).text;
  const rashi = read(path.join(dir, `rashi-${book}.json`)).text;
  const chapters = torah.map((chapter, c) => {
    if (onkelos[c].length !== chapter.length) throw new Error(`verses differ: ${book} ${c + 1}`);
    return chapter.map((_, v) => [clean(onkelos[c][v]), (rashi[c]?.[v] ?? []).map(clean).filter(Boolean)]);
  });
  fs.writeFileSync(new URL(`${book}.dat`, out), JSON.stringify(chapters));
}

const weeks = {};

/** hebcal's "II Kings" is our file Kings_2; every verse named has to be there. */
const passage = (a) => {
  const book = a.k.replace(/^(I+) (.*)$/, (_, n, name) => `${name}_${n.length}`).replaceAll(' ', '_');
  const text = read(new URL(`../src/data/tanach/${book}.dat`, import.meta.url));
  for (const at of [a.b, a.e]) {
    const [c, v] = at.split(':').map(Number);
    if (!text[c - 1]?.[v - 1]) throw new Error(`no such verse: ${book} ${at}`);
  }
  return [book, a.b, a.e];
};
const haftarah = (h) => [h].flat().map(passage);
for (const file of fs.readdirSync(leyning).filter((f) => f.startsWith('leyning-'))) {
  for (const item of read(path.join(leyning, file)).items) {
    const simchatTorah = /^Simchat Torah/.test(item.name.en);
    if (!item.fullkriyah || !(item.type === 'shabbat' || simchatTorah)) continue;
    const parts = Object.entries(item.fullkriyah)
      .filter(([k]) => /^\d$/.test(k) && (!simchatTorah || item.fullkriyah[k].k === 'Deuteronomy'))
      .sort(([a], [b]) => a - b)
      .map(([, a]) => [a.k, a.b, a.e]);
    const name = simchatTorah ? 'וזאת הברכה' : item.name.he.replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '');
    if (parts.length) {
      weeks[item.date] = [name, parts, haftarah(item.haft), ...(item.seph ? [haftarah(item.seph)] : [])];
    }
  }
}
fs.writeFileSync(new URL('weeks.json', out), JSON.stringify(Object.fromEntries(Object.entries(weeks).sort())));
console.log(Object.keys(weeks).length, 'weeks');
