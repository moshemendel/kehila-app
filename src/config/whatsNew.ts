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
    id: '2026-12-23-reading-chanukat-habayit',
    date: '2026-12-23',
    text: {
      he: 'סדר חנוכת הבית, עם חלוקת הלימוד בין המשתתפים.\nקריאה נוחה יותר בסידור ובתנ"ך: טקסט מיושר, פס התקדמות ושמירת המקום בשינוי גודל הגופן.\nמסך נפרד למודעות אבל.\nתוקנה שעת הנץ הנראה לפי מיקום המכשיר.',
      en: 'Order of Chanukat HaBayit, with the study shared among the participants.\nEasier reading in the Siddur and Tanach: justified text, a progress bar, and your place is kept when the font size changes.\nA separate screen for mourning notices.\nFixed the visible sunrise time when using the device’s location.',
      fr: 'Ordre de la \'Hanoukat Habayit, avec partage de l’étude entre les participants.\nLecture plus confortable dans le Sidour et le Tanakh : texte justifié, barre de progression, et votre place est conservée quand la taille du texte change.\nUn écran à part pour les avis de deuil.\nHeure du lever du soleil visible corrigée avec la position de l’appareil.',
      es: 'Orden de Janukat HaBait, con el estudio repartido entre los participantes.\nLectura más cómoda en el Sidur y el Tanaj: texto justificado, barra de progreso, y se conserva su lugar al cambiar el tamaño de la letra.\nUna pantalla aparte para los avisos de duelo.\nCorregida la hora de la salida del sol visible con la ubicación del dispositivo.',
    },
  },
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
