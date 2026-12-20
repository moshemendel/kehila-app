/**
 * Builds src/data/tanach/*.dat, one file per book: chapters of verses, with
 * vowels and cantillation marks.
 *
 *   node scripts/build-tanach.mjs <dir holding Books/*.xml>
 *
 * Source: the Unicode/XML Leningrad Codex, https://tanach.us/Books/Tanach.xml.zip
 * (the text may be copied without restriction). Where the reading differs from
 * the writing, the written word stands in parentheses before the read one.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Samuel_1', 'Samuel_2', 'Kings_1', 'Kings_2', 'Isaiah', 'Jeremiah', 'Ezekiel',
  'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai',
  'Zechariah', 'Malachi', 'Psalms', 'Proverbs', 'Job', 'Song_of_Songs', 'Ruth', 'Lamentations',
  'Ecclesiastes', 'Esther', 'Daniel', 'Ezra', 'Nehemiah', 'Chronicles_1', 'Chronicles_2'];

const [dir] = process.argv.slice(2);
const out = new URL('../src/data/tanach/', import.meta.url);
mkdirSync(out, { recursive: true });

/** A word's letters: transcription notes dropped, special letters unwrapped. */
const letters = (inner) => inner.replace(/<x>[^<]*<\/x>/g, '').replace(/<\/?s\b[^>]*>/g, '').trim();

function verse(body) {
  let text = '';
  for (const [, tag, inner] of body.matchAll(/<(w|k|q)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const word = letters(inner);
    if (!word || /[<>]/.test(word)) throw new Error(`unreadable word: ${inner}`);
    const shown = tag === 'k' ? `(${word})` : word;
    // Words joined by a maqaf have no space between them.
    text += text && !text.endsWith('\u05BE') ? ` ${shown}` : shown;
  }
  return text;
}

// The verses are numbered as printed chumashim (and the Targum, Rashi and the
// reading tables) number them, where the Leningrad transcription differs: the
// short commandments are one verse, and Numbers 25:19 opens chapter 26.
const join2 = (list) => list.join(' ');
const merge = (chapter, from, to) => chapter.splice(from - 1, to - from + 1, join2(chapter.slice(from - 1, to)));
const RENUMBER = {
  Exodus: (c) => merge(c[19], 13, 16),
  Deuteronomy: (c) => merge(c[4], 17, 20),
  Numbers: (c) => { c[25][0] = join2([c[24].pop(), c[25][0]]); },
};

let total = 0;
for (const book of BOOKS) {
  const xml = readFileSync(join(dir, 'Books', `${book}.xml`), 'utf8');
  const chapters = [...xml.matchAll(/<c n="(\d+)">([\s\S]*?)<\/c>/g)].map(([, , c]) =>
    [...c.matchAll(/<v n="(\d+)">([\s\S]*?)<\/v>/g)].map(([, , v]) => verse(v)));
  if (!chapters.length || chapters.some((c) => !c.length || c.some((v) => !v))) throw new Error(`gaps in ${book}`);
  RENUMBER[book]?.(chapters);
  total += chapters.reduce((n, c) => n + c.length, 0);
  writeFileSync(new URL(`${book}.dat`, out), JSON.stringify(chapters));
}
console.log(`${BOOKS.length} books, ${total} verses`);
