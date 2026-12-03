/**
 * Official street names per locality, from data.gov.il's national street
 * registry ("רשימת רחובות בישראל - מתעדכן"), keyed by סמל_ישוב — the CBS
 * locality code stored as Area.cbsCode. Mirrors kehila-admin's
 * utils/officialStreets.ts; see there for the dataset's quirks.
 *
 * Rows prefixed "שכ " are neighbourhoods, not streets, and are left out.
 * A settlement with no named streets comes back as one row: its own name,
 * which is also its correct address text.
 */

const API = 'https://data.gov.il/api/3/action/datastore_search';
const RESOURCE_ID = '9ad3862c-8391-4b2f-84a4-2d4c68625f4b';
const NEIGHBORHOOD_PREFIX = 'שכ ';
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;

const cache = new Map<string, string[]>();
const inFlight = new Map<string, Promise<string[]>>();

async function fetchAll(cbsCode: string): Promise<string[]> {
  const filters = encodeURIComponent(JSON.stringify({ סמל_ישוב: Number(cbsCode) }));
  const names: string[] = [];
  let total = Infinity;
  for (let page = 0; names.length < total && page < MAX_PAGES; page++) {
    const res = await fetch(`${API}?resource_id=${RESOURCE_ID}&filters=${filters}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`);
    const json = await res.json();
    const batch = (json?.result?.records ?? []) as { שם_רחוב?: string }[];
    if (batch.length === 0) break;
    names.push(...batch.map((r) => (r['שם_רחוב'] ?? '').trim()));
    total = json?.result?.total ?? names.length;
  }
  return [...new Set(names.filter((n) => n && !n.startsWith(NEIGHBORHOOD_PREFIX)))]
    .sort((a, b) => a.localeCompare(b, 'he'));
}

/** Every official street of a locality, alphabetised; [] if it cannot be loaded. */
export function fetchOfficialStreets(cbsCode: string): Promise<string[]> {
  const hit = cache.get(cbsCode);
  if (hit) return Promise.resolve(hit);
  let p = inFlight.get(cbsCode);
  if (!p) {
    p = fetchAll(cbsCode)
      .then((list) => { cache.set(cbsCode, list); return list; })
      .catch(() => [] as string[])
      .finally(() => { inFlight.delete(cbsCode); });
    inFlight.set(cbsCode, p);
  }
  return p;
}
