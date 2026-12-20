import { JewishCalendar } from 'kosher-zmanim';

/**
 * What a day adds to Birkat HaMazon and Me'ein Shalosh. The texts in
 * data/brachot.json mark each addition with the conditions it is said on
 * (any one of them is enough); this says which of them hold on a given day.
 *
 * The app is not used on Shabbat or Yom Tov, so their additions are left out
 * altogether, from the texts and from here.
 *
 * zimun, wedding and brit are not about the day: the screen sets zimun from
 * the reader's choice, and the other two show only with "all additions".
 */
export type BrachaCondition =
  | 'weekday' | 'roshChodesh' | 'chanukah' | 'purim' | 'shushanPurim'
  | 'cholHamoed' | 'festival'
  | 'pesach' | 'pesachChol'
  | 'sukkot' | 'sukkotChol'
  | 'zimun' | 'wedding' | 'brit';

/** The day's conditions, in Israel. `day` is the Hebrew day as a civil date
 *  (see halachicDay). Shushan Purim is kept only in walled cities, so on
 *  that day its text is shown but not highlighted or announced. */
export function dayConditions(day: Date): Set<BrachaCondition> {
  const cal = new JewishCalendar(day);
  cal.setInIsrael(true);
  const i = cal.getYomTovIndex();
  const out = new Set<BrachaCondition>();
  const add = (...c: BrachaCondition[]) => c.forEach((x) => out.add(x));

  // Shabbat and Yom Tov add nothing here, but are not weekdays either.
  const rest = cal.getDayOfWeek() === 7 || cal.isYomTovAssurBemelacha();
  const chol = cal.isCholHamoed();
  if (chol) add('cholHamoed');
  if (cal.isRoshChodesh()) add('roshChodesh');
  if (i === JewishCalendar.CHANUKAH) add('chanukah');
  if (i === JewishCalendar.PURIM) add('purim');
  if (i === JewishCalendar.SHUSHAN_PURIM) add('shushanPurim');

  if (i === JewishCalendar.CHOL_HAMOED_PESACH) add('pesach', 'festival', 'pesachChol');
  if (i === JewishCalendar.CHOL_HAMOED_SUCCOS || i === JewishCalendar.HOSHANA_RABBA) {
    add('sukkot', 'festival', 'sukkotChol');
  }

  const festive = rest || chol || out.has('roshChodesh') || out.has('chanukah') || out.has('purim');
  if (!festive) add('weekday');
  return out;
}

/** The day's additions, in words, for the note above the text. */
export function dayNames(c: Set<BrachaCondition>): string[] {
  const names: [BrachaCondition, string][] = [
    ['pesachChol', 'חול המועד פסח'], ['sukkotChol', 'חול המועד סוכות'],
    ['roshChodesh', 'ראש חודש'], ['chanukah', 'חנוכה'], ['purim', 'פורים'],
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
  const festival = c.has('pesach') ? 'חַג הַמַּצּוֹת' : c.has('sukkot') ? 'חַג הַסֻּכּוֹת' : null;
  const yaalehFor = [
    c.has('roshChodesh') && 'ראש חודש',
    c.has('pesachChol') && 'חול המועד פסח',
    c.has('sukkotChol') && 'חול המועד סוכות',
  ].filter(Boolean) as string[];

  if (yaalehFor.length) birkat.push(`יַעֲלֶה וְיָבֹא (${yaalehFor.join(', ')})`);
  if (c.has('chanukah') || c.has('purim')) birkat.push(`עַל הַנִּסִּים (${c.has('chanukah') ? 'חנוכה' : 'פורים'})`);
  if (c.has('roshChodesh')) meein.push('וְזָכְרֵנוּ לְטוֹבָה בְּיוֹם רֹאשׁ חֹדֶשׁ הַזֶּה');
  if (festival) meein.push(`וְשַׂמְּחֵנוּ בְּיוֹם ${festival} הַזֶּה`);
  return { birkat, meein };
}

/** Parts of one `group` are a single passage, said straight through: its
 *  headings are dropped, and the `center` part (the day's name) stands alone. */
export type Part = string | { when: string[]; lines: string[]; group?: string; center?: boolean };

/** Conditions that are about the meal rather than the day: their lines are
 *  not marked as the day's additions. */
const NOT_THE_DAY = new Set(['zimun', 'weekday', 'wedding', 'brit', 'shushanPurim']);

/** Additions no date can tell of: always on the page, in the background. */
const OCCASIONS = ['wedding', 'brit', 'cup'];

/** A line of the page: `today` is one of today's additions, `off` an addition
 *  that is not for now. */
export interface Line { text: string; today: boolean; off: boolean; taamim?: boolean; columns?: Column[]; passage?: { text: string; center: boolean }[] }

/** One of the wordings printed side by side, as a siddur does for the three
 *  kinds of Me'ein Shalosh. */
export interface Column { head?: string; text: string; israel?: string }

/** The text for now: another day's additions are left out, today's are marked
 *  to stand out, and those of a particular meal (a wedding, a brit, a cup) stay
 *  in the background. */
export function composeMarked(parts: Part[], active: Set<string>): Line[] {
  const out: Line[] = [];
  let group = '';
  for (const p of parts) {
    if (typeof p === 'string') { out.push({ text: p, today: false, off: false }); group = ''; continue; }
    const off = !p.when.some((w) => active.has(w));
    if (off && !p.when.some((w) => OCCASIONS.includes(w))) continue;
    // 'noMark': the rules for one who forgot, and the psalm before the blessing.
    const today = !p.when.includes('noMark') && p.when.some((w) => active.has(w) && !NOT_THE_DAY.has(w));
    if (p.group) {
      if (group !== p.group) out.push({ text: '', today, off, passage: [] });
      group = p.group;
      out[out.length - 1].passage!.push(
        ...p.lines.filter((l) => !l.startsWith('(')).map((text) => ({ text, center: !!p.center })),
      );
      continue;
    }
    group = '';
    // Only today's addition is on the page, so it needs no heading saying when.
    const lines = today ? p.lines.filter((l) => !(l.startsWith('(') && l.endsWith(')'))) : p.lines;
    out.push(...lines.map((text) => ({ text, today, off })));
  }
  return out;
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
  /** The last words of the closing blessing per kind, and their form for what grew in Israel. */
  end: Record<Eaten, string>;
  endIsrael: Partial<Record<Eaten, string>>;
}

const KINDS: [Eaten, string][] = [['mezonot', 'על מזונות'], ['wine', 'על יין'], ['fruit', 'על פירות']];

/**
 * Me'ein Shalosh with all three kinds on the page, side by side as in a siddur,
 * so that nothing has to be chosen before saying it.
 */
export function composeMeein(p: MeeinPieces, active: Set<string>): Line[] {
  const plain = (text: string): Line => ({ text, today: false, off: false });
  const byKind = (all: Record<Eaten, string>, israel: Partial<Record<Eaten, string>>, heads = false): Line => ({
    ...plain(''),
    columns: KINDS.map(([k, head]) => ({ head: heads ? head : undefined, text: all[k], israel: israel[k] })),
  });
  return [
    plain(p.open),
    byKind(p.first, {}, true),
    plain('(אכל כמה מינים — אומר את כולם: מזונות, יין, פירות, ומוסיף ו׳ לפני "על".)'),
    plain(p.body),
    ...composeMarked(p.days, active),
    plain(p.thanks),
    byKind(p.middle, p.middleIsrael),
    plain(p.close),
    byKind(p.end, p.endIsrael),
  ];
}
