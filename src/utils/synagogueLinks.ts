/**
 * The addresses a synagogue is reached by.
 *
 *   https://kehila-app.com/s/<id>   printed on the barcode; opens the app when
 *                                   installed, otherwise the landing page
 *   kehila://synagogue/<id>         what the landing page uses to open the app
 *   syn=<id>                        the Play Store referrer, so a scan that led
 *                                   to an install still ends on the synagogue
 *
 * The console builds the same https address (kehila-admin/src/utils/synagogueLinks.ts)
 * and site/s/index.html there serves it.
 */
const ID = '([A-Za-z0-9_-]{1,128})';
const LINK_RE = new RegExp(`^(?:https://kehila-app\\.com/s/|kehila://synagogue/)${ID}/?(?:[?#].*)?$`);
const REFERRER_RE = new RegExp(`(?:^|&)syn=${ID}(?:&|$)`);

export const parseSynagogueUrl = (url: string | null | undefined): string | null =>
  url?.match(LINK_RE)?.[1] ?? null;

export const parseInstallReferrer = (referrer: string | null | undefined): string | null =>
  referrer?.match(REFERRER_RE)?.[1] ?? null;

/** The community's KehiLink page, or null when the stored slug is not one. */
export const kehilinkUrl = (slug: string | null | undefined): string | null =>
  slug && /^[a-z0-9-]{1,64}$/.test(slug) ? `https://kehilink.com/${slug}` : null;
