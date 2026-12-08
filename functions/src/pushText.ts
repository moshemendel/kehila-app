// Notifications whose words are fixed (kashrut, eruv) in the languages the app
// ships. Hebrew is what the publisher sends; these are for the other devices.
// Pure, so it can be checked without Firebase.

export const PUSH_LANGS = ['en', 'fr', 'es'] as const;
export type PushLang = (typeof PUSH_LANGS)[number];

export interface KashrutChange {
  certType: string;
  direction: 'up' | 'down';
  tags: string[];
  note?: string;
}

export type PushTemplate =
  | { type: 'kashrut'; businessId?: string; businessName: string; changes: KashrutChange[] }
  | { type: 'eruv'; status: 'valid' | 'invalid'; name: string; notes?: string };

const WORDS = {
  en: {
    kashrut: 'Kashrut update', rabbanut: 'the Rabbanut', and: ' and ',
    removedMany: (names: string) => `Kashrut removed: ${names}`,
    mehadrin: 'Rabbanut kashrut is now Mehadrin',
    regular: 'Rabbanut kashrut is now regular, not Mehadrin',
    rabRemoved: 'Rabbanut kashrut was removed',
    rabValid: 'Rabbanut kashrut is valid',
    removed: (n: string) => `${n} kashrut was removed`,
    added: (n: string) => `${n} kashrut was added`,
    eruv: 'Eruv', eruvValid: 'The eruv is valid', eruvInvalid: 'The eruv is invalid. Do not carry',
  },
  fr: {
    kashrut: 'Actualité cacheroute', rabbanut: 'le Rabbanout', and: ' et ',
    removedMany: (names: string) => `Cacheroute retirée : ${names}`,
    mehadrin: 'La cacheroute du Rabbanout est désormais Mehadrin',
    regular: 'La cacheroute du Rabbanout est désormais ordinaire, non Mehadrin',
    rabRemoved: 'La cacheroute du Rabbanout a été retirée',
    rabValid: 'La cacheroute du Rabbanout est valide',
    removed: (n: string) => `La cacheroute ${n} a été retirée`,
    added: (n: string) => `La cacheroute ${n} a été ajoutée`,
    eruv: 'Érouv', eruvValid: "L'érouv est valide", eruvInvalid: "L'érouv n'est pas valide. Il ne faut pas porter",
  },
  es: {
    kashrut: 'Novedad de kashrut', rabbanut: 'el Rabanato', and: ' y ',
    removedMany: (names: string) => `Se retiró la kashrut: ${names}`,
    mehadrin: 'La kashrut del Rabanato ahora es Mehadrín',
    regular: 'La kashrut del Rabanato ahora es regular, no Mehadrín',
    rabRemoved: 'Se retiró la kashrut del Rabanato',
    rabValid: 'La kashrut del Rabanato está vigente',
    removed: (n: string) => `Se retiró la kashrut ${n}`,
    added: (n: string) => `Se añadió la kashrut ${n}`,
    eruv: 'Eruv', eruvValid: 'El eruv es válido', eruvInvalid: 'El eruv no es válido. No se debe cargar',
  },
};

/** `businessName` is the business's name in that language, where it has one. */
export function renderPush(t: PushTemplate, lang: PushLang, businessName?: string): { title: string; body: string } {
  const w = WORDS[lang];
  if (t.type === 'eruv') {
    const ok = t.status === 'valid';
    return {
      title: `${ok ? '✅' : '⚠️'} ${w.eruv} ${t.name}`,
      body: [ok ? w.eruvValid : w.eruvInvalid, t.notes].filter(Boolean).join('. '),
    };
  }
  const isRab = (c: KashrutChange) => c.certType === 'local_rabbanut';
  const isGone = (c: KashrutChange) => c.direction === 'down' && !c.tags.includes('רגיל');
  const one = (c: KashrutChange) => {
    if (isRab(c)) {
      if (c.tags.includes('מהדרין')) return w.mehadrin;
      if (c.tags.includes('רגיל')) return w.regular;
      return c.direction === 'down' ? w.rabRemoved : w.rabValid;
    }
    return (c.direction === 'down' ? w.removed : w.added)(c.tags.join(' · '));
  };
  const gone = t.changes.filter(isGone);
  const parts = t.changes.filter((c) => gone.length < 2 || !isGone(c)).map(one);
  if (gone.length > 1) {
    const names = [...gone].sort((a, b) => Number(isRab(b)) - Number(isRab(a)))
      .map((c) => (isRab(c) ? w.rabbanut : c.tags.join(' · ')));
    parts.unshift(w.removedMany(`${names.slice(0, -1).join(', ')}${w.and}${names[names.length - 1]}`));
  }
  // The only note the app writes itself.
  const notes = [...new Set(t.changes.map((c) => c.note).filter((n): n is string => !!n))]
    .map((n) => (n === 'כשרות הרבנות בתוקף' ? w.rabValid : n));
  return { title: w.kashrut, body: `${businessName || t.businessName}: ${[...parts, ...notes].join('. ')}` };
}
