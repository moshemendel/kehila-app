import type { Lang } from '../i18n';
import { currentLang } from '../i18n';

/**
 * What changed, newest first. It ships inside each update, so it always
 * matches what the phone runs.
 *
 * - The top entry is shown once, as "האפליקציה עודכנה", the first time an OTA
 *   update carrying it loads (see services/whatsNew.ts).
 * - The About screen lists them all under "מה חדש".
 *
 * Before `eas update`: add an entry at the top with a new `id` (the date plus
 * a word is enough). For a small fix nobody needs to hear about, add nothing:
 * the top entry is unchanged, so no notice is shown.
 *
 * Hebrew is required; a language without its own text gets the Hebrew.
 */
export type WhatsNewEntry = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  text: { he: string } & Partial<Record<Exclude<Lang, 'he'>, string>>;
};

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: '2026-12-22-shiurim-map',
    date: '2026-12-22',
    text: {
      he: 'במסך השיעורים נוספה מפה, ואפשר למיין לפי השיעור הקרוב אליך.',
      en: 'The Torah classes screen now has a map, and you can sort by the class nearest to you.',
      fr: 'L’écran des cours de Torah a maintenant une carte, et vous pouvez trier par le cours le plus proche.',
      es: 'La pantalla de clases de Torá ahora tiene un mapa y puedes ordenar por la clase más cercana.',
    },
  },
];

/** An entry's text in the app's language, or the Hebrew. */
export function whatsNewText(entry: WhatsNewEntry): string {
  const lang = currentLang();
  return (lang === 'he' ? undefined : entry.text[lang]) ?? entry.text.he;
}
