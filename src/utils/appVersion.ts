/**
 * Decides whether the installed build must, or should, be updated.
 *
 * The numbers are Android versionCodes, kept in Firestore under
 * config/appVersion and edited in the console's versions page:
 *
 *   {
 *     android:       { minBuild: 17, latestBuild: 18, message: '…' },   // everyone
 *     androidGroups: { internal: { latestBuild: 21, message: '…' }, closed: { latestBuild: 20 }, open: { latestBuild: 19 } },
 *   }
 *
 * The groups are the Play testing tracks, and every build passes through them
 * in order (docs/release-protocol.md): internal → closed → open → production.
 * `android` is what the production track offers, and all that builds before
 * the groups read. A group's number is what its track offers. An account is
 * put in a group (users/{uid}.releaseGroup) from the console, and the groups
 * nest the way the pipeline does: an internal tester also sees what closed and
 * open testing have, and everyone is in production. So an account is offered
 * the newest build among the groups it is in, and a group left behind
 * production never holds its members back.
 *
 * Only production has a minimum. Blocking is for builds nobody may keep, and
 * that is decided for everyone at once.
 *
 * Every doubtful case answers 'none'. A missing document, a typo or an
 * unreadable build number must never lock people out of the app.
 */

export type UpdateStatus =
  | { kind: 'none' }
  | { kind: 'required'; message?: string }
  | {
      kind: 'recommended';
      latestBuild: number;
      message?: string;
      /** The build is on a testing track only: the store shows it just to the
       *  Google account enrolled as a tester. */
      testing?: boolean;
    };

export const RELEASE_GROUPS = ['internal', 'closed', 'open'] as const;
export type ReleaseGroup = (typeof RELEASE_GROUPS)[number];

/** The groups an account in `group` belongs to, most specific first. */
const GROUP_CHAIN: Record<ReleaseGroup, ReleaseGroup[]> = {
  internal: ['internal', 'closed', 'open'],
  closed: ['closed', 'open'],
  open: ['open'],
};

export function toReleaseGroup(value: unknown): ReleaseGroup | null {
  return (RELEASE_GROUPS as readonly unknown[]).includes(value) ? (value as ReleaseGroup) : null;
}

/** Console fields are easy to create as strings, so "17" counts as 17. */
function toBuild(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : null;

const toMessage = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/**
 * The numbers that apply to an account in `group` (null: production only),
 * in the shape decideUpdate() reads.
 */
export function configForGroup(versionDoc: unknown, group: ReleaseGroup | null): Record<string, unknown> | null {
  const data = asRecord(versionDoc);
  const production = asRecord(data?.android);
  const groups = asRecord(data?.androidGroups);
  if (!group || !groups) return production;

  // The newest build on offer, and the message that goes with it. On a tie
  // the more specific group's message wins, production's last.
  const productionLatest = toBuild(production?.latestBuild);
  let latest = productionLatest;
  let message = toMessage(production?.message);
  let testing = false;
  for (const g of [...GROUP_CHAIN[group]].reverse()) {
    const cfg = asRecord(groups[g]);
    const build = toBuild(cfg?.latestBuild);
    if (build === null || (latest !== null && build < latest)) continue;
    message = toMessage(cfg?.message) ?? (build === latest ? message : undefined);
    latest = build;
    // Equal to production: the build is in the store for everyone.
    testing = productionLatest === null || build > productionLatest;
  }
  if (latest === null) return production;
  return { ...(production ?? {}), latestBuild: latest, message, testing };
}

export function decideUpdate(platformConfig: unknown, installedBuild: unknown): UpdateStatus {
  const installed = toBuild(installedBuild);
  const raw = asRecord(platformConfig);
  if (installed === null || !raw) return { kind: 'none' };

  const latest = toBuild(raw.latestBuild);
  let min = toBuild(raw.minBuild);
  // A minimum above the newest build would block people who have nothing to
  // update to.
  if (min !== null && latest !== null) min = Math.min(min, latest);

  const message = toMessage(raw.message);

  if (min !== null && installed < min) return { kind: 'required', message };
  if (latest !== null && installed < latest) {
    return { kind: 'recommended', latestBuild: latest, message, ...(raw.testing === true ? { testing: true } : {}) };
  }
  return { kind: 'none' };
}
