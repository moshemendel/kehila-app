// Which certificates became active or inactive in one save, and the wording of
// the public update. Pure, so it can be checked without Firebase.

export interface Cert {
  id?: string;
  issuedBy?: string;
  certifierType?: string;
  isActive?: boolean;
}

export interface Transition {
  /** Stable per certifier, so a later change of the same certificate finds this one. */
  key: string;
  certType: 'local_rabbanut' | 'badatz';
  issuedBy: string;
  direction: 'up' | 'down';
  /** 'added' is a certificate the business did not have before this save. */
  kind: 'removed' | 'returned' | 'added';
  /** The local rabbanut certificate stays active alongside a badatz that left. */
  rabbanutActive: boolean;
}

// Same test as the app's isLocalRabbanut: the declared type, else the name.
export function isRabbanut(c: Cert): boolean {
  return c.certifierType ? c.certifierType === 'local_rabbanut' : (c.issuedBy ?? '').includes('רבנות');
}

export function certKey(c: Cert): string {
  return isRabbanut(c) ? 'rabbanut' : (c.issuedBy ?? '').trim();
}

export function activeKeys(certs: Cert[]): Set<string> {
  return new Set(certs.filter((c) => c.isActive).map(certKey));
}

export function transitions(before: Cert[], after: Cert[]): Transition[] {
  // A certificate edited in place (same id, issuer's name corrected) is the same
  // certificate: read the old one under the new name.
  const keyById = new Map(after.filter((c) => c.id).map((c) => [c.id, certKey(c)]));
  const was = before.map((c) => ({ ...c, key: (c.id && keyById.get(c.id)) || certKey(c) }));
  const wasActive = new Set(was.filter((c) => c.isActive).map((c) => c.key));
  const isActive = activeKeys(after);
  const rabbanutActive = isActive.has('rabbanut');

  const out: Transition[] = [];
  for (const key of new Set([...wasActive, ...isActive])) {
    if (wasActive.has(key) === isActive.has(key)) continue;
    const direction = isActive.has(key) ? 'up' : 'down';
    const cert = after.find((c) => certKey(c) === key) ?? was.find((c) => c.key === key)!;
    out.push({
      key,
      certType: key === 'rabbanut' ? 'local_rabbanut' : 'badatz',
      issuedBy: (cert.issuedBy ?? '').trim(),
      direction,
      kind: direction === 'down' ? 'removed' : was.some((c) => c.key === key) ? 'returned' : 'added',
      rabbanutActive,
    });
  }
  return out;
}

export interface UpdateText {
  tags: string[];
  note?: string;
  title: string;
  body: string;
}

// The wording of the app's formatKashrutUpdateTitle/Detail, so an update reads
// the same whoever published it.
export function updateText(t: Pick<Transition, 'certType' | 'issuedBy' | 'direction' | 'rabbanutActive'>): UpdateText {
  const up = t.direction === 'up';
  if (t.certType === 'local_rabbanut') {
    const tag = up ? 'הופעלה' : 'הושבתה';
    return {
      tags: [tag],
      title: up ? 'שדרוג כשרות רבנות' : 'שינוי כשרות רבנות',
      body: up ? `שודרגה ל${tag}` : `שונתה ל${tag}`,
    };
  }
  const tag = t.issuedBy || 'בד"ץ';
  const note = !up && t.rabbanutActive ? 'כשרות הרבנות בתוקף' : undefined;
  return {
    tags: [tag],
    note,
    title: up ? 'הוספת בד"ץ' : 'הסרת בד"ץ',
    body: note ?? (up ? `נוסף: ${tag}` : `הוסר: ${tag}`),
  };
}
