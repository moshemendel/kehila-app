/**
 * The books of the Tanach. Each is loaded when first opened: chapters of
 * verses with vowels and cantillation marks (built by scripts/build-tanach.mjs).
 */
import { readText } from './textFile';

type Book = { id: string; name: string; load: () => Promise<string[][]> };

export const TANACH: { group: string; books: Book[] }[] = [
  {
    group: 'תורה',
    books: [
      { id: 'Genesis', name: 'בראשית', load: () => readText<string[][]>(require('../data/tanach/Genesis.dat')) },
      { id: 'Exodus', name: 'שמות', load: () => readText<string[][]>(require('../data/tanach/Exodus.dat')) },
      { id: 'Leviticus', name: 'ויקרא', load: () => readText<string[][]>(require('../data/tanach/Leviticus.dat')) },
      { id: 'Numbers', name: 'במדבר', load: () => readText<string[][]>(require('../data/tanach/Numbers.dat')) },
      { id: 'Deuteronomy', name: 'דברים', load: () => readText<string[][]>(require('../data/tanach/Deuteronomy.dat')) },
    ],
  },
  {
    group: 'נביאים',
    books: [
      { id: 'Joshua', name: 'יהושע', load: () => readText<string[][]>(require('../data/tanach/Joshua.dat')) },
      { id: 'Judges', name: 'שופטים', load: () => readText<string[][]>(require('../data/tanach/Judges.dat')) },
      { id: 'Samuel_1', name: 'שמואל א', load: () => readText<string[][]>(require('../data/tanach/Samuel_1.dat')) },
      { id: 'Samuel_2', name: 'שמואל ב', load: () => readText<string[][]>(require('../data/tanach/Samuel_2.dat')) },
      { id: 'Kings_1', name: 'מלכים א', load: () => readText<string[][]>(require('../data/tanach/Kings_1.dat')) },
      { id: 'Kings_2', name: 'מלכים ב', load: () => readText<string[][]>(require('../data/tanach/Kings_2.dat')) },
      { id: 'Isaiah', name: 'ישעיהו', load: () => readText<string[][]>(require('../data/tanach/Isaiah.dat')) },
      { id: 'Jeremiah', name: 'ירמיהו', load: () => readText<string[][]>(require('../data/tanach/Jeremiah.dat')) },
      { id: 'Ezekiel', name: 'יחזקאל', load: () => readText<string[][]>(require('../data/tanach/Ezekiel.dat')) },
      { id: 'Hosea', name: 'הושע', load: () => readText<string[][]>(require('../data/tanach/Hosea.dat')) },
      { id: 'Joel', name: 'יואל', load: () => readText<string[][]>(require('../data/tanach/Joel.dat')) },
      { id: 'Amos', name: 'עמוס', load: () => readText<string[][]>(require('../data/tanach/Amos.dat')) },
      { id: 'Obadiah', name: 'עובדיה', load: () => readText<string[][]>(require('../data/tanach/Obadiah.dat')) },
      { id: 'Jonah', name: 'יונה', load: () => readText<string[][]>(require('../data/tanach/Jonah.dat')) },
      { id: 'Micah', name: 'מיכה', load: () => readText<string[][]>(require('../data/tanach/Micah.dat')) },
      { id: 'Nahum', name: 'נחום', load: () => readText<string[][]>(require('../data/tanach/Nahum.dat')) },
      { id: 'Habakkuk', name: 'חבקוק', load: () => readText<string[][]>(require('../data/tanach/Habakkuk.dat')) },
      { id: 'Zephaniah', name: 'צפניה', load: () => readText<string[][]>(require('../data/tanach/Zephaniah.dat')) },
      { id: 'Haggai', name: 'חגי', load: () => readText<string[][]>(require('../data/tanach/Haggai.dat')) },
      { id: 'Zechariah', name: 'זכריה', load: () => readText<string[][]>(require('../data/tanach/Zechariah.dat')) },
      { id: 'Malachi', name: 'מלאכי', load: () => readText<string[][]>(require('../data/tanach/Malachi.dat')) },
    ],
  },
  {
    group: 'כתובים',
    books: [
      { id: 'Psalms', name: 'תהלים', load: () => readText<string[][]>(require('../data/tanach/Psalms.dat')) },
      { id: 'Proverbs', name: 'משלי', load: () => readText<string[][]>(require('../data/tanach/Proverbs.dat')) },
      { id: 'Job', name: 'איוב', load: () => readText<string[][]>(require('../data/tanach/Job.dat')) },
      { id: 'Song_of_Songs', name: 'שיר השירים', load: () => readText<string[][]>(require('../data/tanach/Song_of_Songs.dat')) },
      { id: 'Ruth', name: 'רות', load: () => readText<string[][]>(require('../data/tanach/Ruth.dat')) },
      { id: 'Lamentations', name: 'איכה', load: () => readText<string[][]>(require('../data/tanach/Lamentations.dat')) },
      { id: 'Ecclesiastes', name: 'קהלת', load: () => readText<string[][]>(require('../data/tanach/Ecclesiastes.dat')) },
      { id: 'Esther', name: 'אסתר', load: () => readText<string[][]>(require('../data/tanach/Esther.dat')) },
      { id: 'Daniel', name: 'דניאל', load: () => readText<string[][]>(require('../data/tanach/Daniel.dat')) },
      { id: 'Ezra', name: 'עזרא', load: () => readText<string[][]>(require('../data/tanach/Ezra.dat')) },
      { id: 'Nehemiah', name: 'נחמיה', load: () => readText<string[][]>(require('../data/tanach/Nehemiah.dat')) },
      { id: 'Chronicles_1', name: 'דברי הימים א', load: () => readText<string[][]>(require('../data/tanach/Chronicles_1.dat')) },
      { id: 'Chronicles_2', name: 'דברי הימים ב', load: () => readText<string[][]>(require('../data/tanach/Chronicles_2.dat')) },
    ],
  },
];
