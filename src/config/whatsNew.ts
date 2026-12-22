import type { Lang } from '../i18n';

/**
 * What the next OTA update brings, shown once as "האפליקציה עודכנה" after it
 * loads. It ships inside the update itself, so the text always matches what
 * arrived.
 *
 * Before `eas update`: give a new `id` (any string not used before, such as
 * the date) and write the text. For a small fix nobody needs to hear about,
 * set it to `null` and no notice is shown.
 *
 * Hebrew is required; a language without its own text gets the Hebrew.
 */
export type WhatsNew = { id: string; text: { he: string } & Partial<Record<Exclude<Lang, 'he'>, string>> };

export const WHATS_NEW: WhatsNew | null = {
  id: '2026-12-22-shiurim-map',
  text: {
    he: 'במסך השיעורים נוספה מפה, ואפשר למיין לפי השיעור הקרוב אליך.',
    en: 'The Torah classes screen now has a map, and you can sort by the class nearest to you.',
    fr: 'L’écran des cours de Torah a maintenant une carte, et vous pouvez trier par le cours le plus proche.',
    es: 'La pantalla de clases de Torá ahora tiene un mapa y puedes ordenar por la clase más cercana.',
  },
};
