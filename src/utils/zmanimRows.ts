import type { CatalogZman, ZmanimResult, ZmanimSettings } from './zmanim';
import i18n from '../i18n';

/** The earliest shown time still ahead of now (the rows are not all in clock order across methods). */
export function getNextZmanKey(result: ZmanimResult, keys: (keyof ZmanimResult)[]): keyof ZmanimResult | null {
  const d = new Date();
  const now = d.getHours() * 60 + d.getMinutes();
  let best: keyof ZmanimResult | null = null;
  let bestT = Infinity;
  for (const key of keys) {
    let t = result[key] as number;
    // A time past 00:00 (summer's midnight): in the small hours the one still
    // ahead is last night's, within a minute of tonight's.
    if (t >= 1440 && t - 1440 > now) t -= 1440;
    if (t > 0 && t > now && t < bestT) { best = key; bestT = t; }
  }
  return best;
}

/**
 * The result fields "the next time" is picked from: the listed rows without the
 * Shabbat ones, with the visible netz standing in for the astronomical one
 * where there is one.
 */
export function nextZmanCandidates(visible: CatalogZman[], zmanim: ZmanimResult | null): (keyof ZmanimResult)[] {
  const hasVatikin = !!(zmanim && zmanim.netzVatikin > 0);
  return visible
    .filter((z) => z.group !== 'shabbat')
    .map((z) => (z.key === 'netz' && hasVatikin ? 'netzVatikin' : z.key) as keyof ZmanimResult);
}

/** "13.5 דק' זמניות", "4.9° מתחת לאופק" — a rule spelled the way its row should read. */
function ruleLabel(method: string, value: number): string {
  switch (method) {
    case 'degrees':      return i18n.t('zman.rule_degrees', { v: value });
    case 'proportional': return i18n.t('zman.rule_proportional', { v: value });
    case 'longer':       return i18n.t('zman.rule_longer', { v: value });
    default:             return i18n.t('zman.rule_fixed', { v: value });
  }
}

/** A row's label, spelled from the method in use where the method decides it. */
export function zmanRowLabel(
  key: keyof ZmanimResult, fallback: string, settings: ZmanimSettings,
): { label: string; subLabel?: string } {
  switch (key) {
    case 'tzetHakochavim':   return { label: ruleLabel(settings.tzetMethod, settings.tzetMinutes) };
    case 'tzetHakochavim18': return { label: i18n.t('zman.tzet18') };
    case 'tzetRabbenuTam':   return { label: i18n.t('zman.rtPrefix', { rule: ruleLabel(settings.rabbenuTam?.method ?? 'proportional', settings.rabbenuTam?.value ?? 72) }) };
    case 'sofZmanShmaMga':   return { label: i18n.t('zman.shmaMgaStrict') };
    case 'candleLighting':   return { label: i18n.t('zman.candleLighting'), subLabel: i18n.t('zman.candleBefore', { n: settings.candleLightingMin ?? 20 }) };
    case 'tzetShabbat':      return {
      label: i18n.t('zman.tzetShabbat'),
      subLabel: settings.shabbatExit ? ruleLabel(settings.shabbatExit.method, settings.shabbatExit.value) : undefined,
    };
    default:                 return { label: fallback };
  }
}
