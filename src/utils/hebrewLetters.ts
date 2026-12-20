import { HebrewDateFormatter } from 'kosher-zmanim';

const fmt = new HebrewDateFormatter();
fmt.setHebrewFormat(true);
fmt.setUseGershGershayim(false);

/** A chapter or verse number as it is written in Hebrew books: 15 is טו. */
export const hebrewLetters = (n: number) => fmt.formatHebrewNumber(n);
