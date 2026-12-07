/**
 * A comparable string of an edit form, for "are there unsaved changes?".
 *
 * Typing into an empty field and erasing it again leaves '' (or [] / {}) where
 * there was nothing, so empty values count as absent. Key order is ignored.
 */
export function formSnapshot(value: unknown): string {
  return JSON.stringify(normalize(value) ?? null);
}

function normalize(v: unknown): unknown {
  if (v === undefined || v === null || v === '') return undefined;
  if (Array.isArray(v)) return v.length ? v.map((x) => normalize(x) ?? null) : undefined;
  // Class instances (Date, Firestore Timestamp) are left for JSON.stringify.
  if (typeof v !== 'object' || Object.getPrototypeOf(v) !== Object.prototype) return v;
  const entries = Object.keys(v).sort()
    .map((k) => [k, normalize((v as Record<string, unknown>)[k])] as const)
    .filter(([, x]) => x !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
}
