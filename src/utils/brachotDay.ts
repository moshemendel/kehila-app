import { JewishCalendar } from 'kosher-zmanim';

/**
 * What a day adds to Birkat HaMazon and Me'ein Shalosh. The texts in
 * data/brachot.json mark each addition with the conditions it is said on
 * (any one of them is enough); this says which of them hold on a given day.
 *
 * zimun, wedding and brit are not about the day: the screen sets zimun from
 * the reader's choice, and the other two show only with "all additions".
 */
export type BrachaCondition =
  | 'weekday' | 'shabbat' | 'roshChodesh' | 'chanukah' | 'purim' | 'shushanPurim'
  | 'yomTov' | 'cholHamoed' | 'festival' | 'roshHashana'
  | 'pesach' | 'pesachYomTov' | 'pesachChol'
  | 'shavuot'
  | 'sukkot' | 'sukkotYomTov' | 'sukkotChol' | 'shminiAtzeret'
  | 'zimun' | 'wedding' | 'brit';

/** The day's conditions, in Israel. `day` is the Hebrew day as a civil date
 *  (see halachicDay). Shushan Purim is left out: it is kept only in walled
 *  cities, so its text appears with "all additions". */
export function dayConditions(day: Date): Set<BrachaCondition> {
  const cal = new JewishCalendar(day);
  cal.setInIsrael(true);
  const i = cal.getYomTovIndex();
  const out = new Set<BrachaCondition>();
  const add = (...c: BrachaCondition[]) => c.forEach((x) => out.add(x));

  const shabbat = cal.getDayOfWeek() === 7;
  const yomTov = cal.isYomTovAssurBemelacha();
  const chol = cal.isCholHamoed();
  if (shabbat) add('shabbat');
  if (yomTov) add('yomTov');
  if (chol) add('cholHamoed');
  if (cal.isRoshChodesh()) add('roshChodesh');
  if (i === JewishCalendar.CHANUKAH) add('chanukah');
  if (i === JewishCalendar.PURIM) add('purim');
  if (i === JewishCalendar.ROSH_HASHANA) add('roshHashana');

  if (i === JewishCalendar.PESACH || i === JewishCalendar.CHOL_HAMOED_PESACH) {
    add('pesach', 'festival', yomTov ? 'pesachYomTov' : 'pesachChol');
  }
  if (i === JewishCalendar.SHAVUOS) add('shavuot', 'festival');
  if (i === JewishCalendar.SUCCOS || i === JewishCalendar.CHOL_HAMOED_SUCCOS || i === JewishCalendar.HOSHANA_RABBA) {
    add('sukkot', 'festival', yomTov ? 'sukkotYomTov' : 'sukkotChol');
  }
  if (i === JewishCalendar.SHEMINI_ATZERES || i === JewishCalendar.SIMCHAS_TORAH) add('shminiAtzeret', 'festival');

  const festive = shabbat || yomTov || chol || out.has('roshChodesh') || out.has('chanukah') || out.has('purim');
  if (!festive) add('weekday');
  return out;
}

/** The day's additions, in words, for the note above the text. */
export function dayNames(c: Set<BrachaCondition>): string[] {
  const names: [BrachaCondition, string][] = [
    ['shabbat', 'שבת'], ['roshHashana', 'ראש השנה'], ['pesachYomTov', 'פסח'], ['pesachChol', 'חול המועד פסח'],
    ['shavuot', 'שבועות'], ['sukkotYomTov', 'סוכות'], ['sukkotChol', 'חול המועד סוכות'],
    ['shminiAtzeret', 'שמיני עצרת'], ['roshChodesh', 'ראש חודש'], ['chanukah', 'חנוכה'], ['purim', 'פורים'],
  ];
  return names.filter(([k]) => c.has(k)).map(([, n]) => n);
}

/**
 * What not to forget today, in words, for the reminder at the top of the
 * screen: the additions to Birkat HaMazon and to Me'ein Shalosh. Chanukah and
 * Purim add nothing to Me'ein Shalosh.
 */
export function dayReminders(c: Set<BrachaCondition>): { birkat: string[]; meein: string[] } {
  const birkat: string[] = [];
  const meein: string[] = [];
  const festival =
    c.has('pesach') ? 'חַג הַמַּצּוֹת' : c.has('shavuot') ? 'חַג הַשָּׁבוּעוֹת' :
    c.has('sukkot') ? 'חַג הַסֻּכּוֹת' : c.has('shminiAtzeret') ? 'שְׁמִינִי חַג עֲצֶרֶת' : null;
  const yaalehFor = [
    c.has('roshChodesh') && 'ראש חודש',
    c.has('roshHashana') && 'ראש השנה',
    c.has('pesachYomTov') && 'פסח', c.has('pesachChol') && 'חול המועד פסח',
    c.has('shavuot') && 'שבועות',
    c.has('sukkotYomTov') && 'סוכות', c.has('sukkotChol') && 'חול המועד סוכות',
    c.has('shminiAtzeret') && 'שמיני עצרת',
  ].filter(Boolean) as string[];

  if (c.has('shabbat')) {
    birkat.push('רְצֵה וְהַחֲלִיצֵנוּ');
    meein.push('וּרְצֵה וְהַחֲלִיצֵנוּ בְּיוֹם הַשַּׁבָּת הַזֶּה');
  }
  if (yaalehFor.length) birkat.push(`יַעֲלֶה וְיָבֹא (${yaalehFor.join(', ')})`);
  if (c.has('chanukah') || c.has('purim')) birkat.push(`עַל הַנִּסִּים (${c.has('chanukah') ? 'חנוכה' : 'פורים'})`);
  if (c.has('roshChodesh')) meein.push('וְזָכְרֵנוּ לְטוֹבָה בְּיוֹם רֹאשׁ חֹדֶשׁ הַזֶּה');
  if (c.has('roshHashana')) meein.push('וְזָכְרֵנוּ לְטוֹבָה בְּיוֹם הַזִּכָּרוֹן הַזֶּה');
  if (festival) meein.push(`וְשַׂמְּחֵנוּ בְּיוֹם ${festival} הַזֶּה`);
  return { birkat, meein };
}

export type Part = string | { when: string[]; lines: string[] };

/** Conditions that are about the meal rather than the day: their lines are
 *  not marked as the day's additions. */
const NOT_THE_DAY = new Set(['zimun', 'weekday', 'wedding', 'brit']);

/** A line to show, and whether it is one of today's additions. */
export interface Line { text: string; today: boolean }

/** The lines to show: every plain line, and each addition whose conditions
 *  hold (or all of them). Today's additions are marked, to stand out. */
export function composeMarked(parts: Part[], active: Set<string>, all: boolean): Line[] {
  const out: Line[] = [];
  for (const p of parts) {
    if (typeof p === 'string') { out.push({ text: p, today: false }); continue; }
    const holds = p.when.some((w) => active.has(w));
    // 'noMark': the rules for one who forgot, and the psalm before the blessing.
    const today = !p.when.includes('noMark') && p.when.some((w) => active.has(w) && !NOT_THE_DAY.has(w));
    if (all || holds) out.push(...p.lines.map((text) => ({ text, today })));
  }
  return out;
}

export function composeParts(parts: Part[], active: Set<string>, all: boolean): string[] {
  return composeMarked(parts, active, all).map((l) => l.text);
}

export type Eaten = 'mezonot' | 'wine' | 'fruit';

export interface MeeinPieces {
  open: string;
  first: Record<Eaten, string>;
  body: string;
  days: { when: string[]; lines: string[] }[];
  thanks: string;
  middle: Record<Eaten, string>;
  middleIsrael: Partial<Record<Eaten, string>>;
  close: string;
}

const ORDER: Eaten[] = ['mezonot', 'wine', 'fruit'];

/**
 * Me'ein Shalosh for what was eaten: the openings joined in their order
 * (grain, vine, tree), the day's addition, and the same in the closings. Wine
 * and fruit grown in the Land of Israel take "גפנה" and "פירותיה".
 */
export function composeMeein(p: MeeinPieces, eaten: Eaten[], israel: boolean, active: Set<string>, all: boolean): Line[] {
  const kinds = ORDER.filter((k) => eaten.includes(k));
  if (!kinds.length) return [];
  const mid = (k: Eaten) => (israel && p.middleIsrael[k]) || p.middle[k];
  const first = kinds.map((k, i) => (i ? 'וְ' : '') + p.first[k]).join(' ');
  const middle = kinds.map(mid).join(' ');
  const plain = (text: string): Line => ({ text, today: false });
  return [
    plain(`${p.open} ${first}`),
    plain(p.body),
    ...composeMarked(p.days, active, all),
    plain(`${p.thanks} ${middle}.`),
    plain(`${p.close} ${middle}:`),
  ];
}
