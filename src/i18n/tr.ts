import { currentLang } from './index';
import en from './dict/en';
import fr from './dict/fr';
import es from './dict/es';

/**
 * Translates a Hebrew UI string. The Hebrew text is the key: in Hebrew it is
 * shown as written, in the other languages the dictionary in ./dict gives its
 * translation and a missing entry falls back to the Hebrew, so a string nobody
 * has translated yet never shows as a blank or a key.
 *
 * `{{name}}` marks a value filled in from `params`.
 *
 * Evaluate it where it is shown (inside a component or a function), not at the
 * top of a module: a constant would be fixed in the language of the moment the
 * file was loaded.
 */
const DICT = { en, fr, es } as const;

export function tr(he: string, params?: Record<string, unknown>): string {
  const lang = currentLang();
  const s = lang === 'he' ? he : (DICT[lang][he] ?? he);
  return params ? s.replace(/\{\{(\w+)\}\}/g, (_, k) => String(params[k] ?? '')) : s;
}
