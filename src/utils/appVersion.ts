/**
 * Decides whether the installed build must, or should, be updated.
 *
 * The numbers are Android versionCodes, kept in Firestore under
 * config/appVersion and edited by hand in the Firebase console:
 *
 *   { android: { minBuild: 17, latestBuild: 18, message: '…' } }
 *
 * Every doubtful case answers 'none'. A missing document, a typo or an
 * unreadable build number must never lock people out of the app.
 */

export type UpdateStatus =
  | { kind: 'none' }
  | { kind: 'required'; message?: string }
  | { kind: 'recommended'; latestBuild: number; message?: string };

/** Console fields are easy to create as strings, so "17" counts as 17. */
function toBuild(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function decideUpdate(platformConfig: unknown, installedBuild: unknown): UpdateStatus {
  const installed = toBuild(installedBuild);
  if (installed === null || !platformConfig || typeof platformConfig !== 'object') return { kind: 'none' };

  const raw = platformConfig as Record<string, unknown>;
  const latest = toBuild(raw.latestBuild);
  let min = toBuild(raw.minBuild);
  // A minimum above the newest build would block people who have nothing to
  // update to.
  if (min !== null && latest !== null) min = Math.min(min, latest);

  const message = typeof raw.message === 'string' && raw.message.trim() ? raw.message.trim() : undefined;

  if (min !== null && installed < min) return { kind: 'required', message };
  if (latest !== null && installed < latest) return { kind: 'recommended', latestBuild: latest, message };
  return { kind: 'none' };
}
