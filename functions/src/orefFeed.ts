/**
 * The Home Front Command's live alert feed, turned into the list the synagogue
 * screens show. Pure: no Firebase here, so it runs in a plain script.
 *
 * The feed is not a published API. It answers Israeli addresses only, is empty
 * when nothing is happening, and drops an alert soon after it is raised — so how
 * long an alert stays on a wall is decided here.
 */

export interface FeedMessage { cat?: string; title?: string; desc?: string; data?: string[] }

export interface PlaceAlert {
  place: string;
  title: string;
  text: string;
  kind: 'alert' | 'clear';
  /** Milliseconds. */
  since: number;
  until: number;
}

const MINUTE = 60_000;
/** The Home Front Command's standing instruction after a siren. */
const SHELTER = 10 * MINUTE;
/** An infiltration ends when it is announced over, not by the clock. */
const INFILTRATION = 120 * MINUTE;
const CLEAR = 5 * MINUTE;

/** The body as the feed sends it: a BOM and blank lines when there is nothing. */
export function parseFeed(body: string): FeedMessage[] {
  const clean = body.replace(/^﻿/, '').trim();
  if (!clean) return [];
  const json = JSON.parse(clean);
  return (Array.isArray(json) ? json : [json]) as FeedMessage[];
}

/** The alerts in force at `now`, given those before and what the feed says now. */
export function applyFeed(before: PlaceAlert[], feed: FeedMessage[], now: number): PlaceAlert[] {
  const places = new Map(before.filter((a) => a.until > now).map((a) => [a.place, a]));
  for (const message of feed) {
    const title = message.title?.trim();
    if (!title || title.includes('תרגיל')) continue;
    const kind = title.includes('הסתיים') ? 'clear' : 'alert';
    const lasts = kind === 'clear' ? CLEAR : title.includes('מחבלים') ? INFILTRATION : SHELTER;
    for (const place of message.data ?? []) {
      const was = places.get(place);
      const same = was?.kind === kind && was.title === title;
      // The same all-clear repeating does not keep the green screen up for ever.
      const until = same && kind === 'clear' ? was!.until : now + lasts;
      places.set(place, { place, title, text: message.desc?.trim() ?? '', kind, since: same ? was!.since : now, until });
    }
  }
  return [...places.values()];
}

/** Whether the stored list must be rewritten: something new, gone, or about to run out early. */
export function changed(saved: PlaceAlert[], next: PlaceAlert[]): boolean {
  if (saved.length !== next.length) return true;
  return next.some((a) => !saved.some((b) =>
    b.place === a.place && b.title === a.title && b.kind === a.kind && a.until - b.until < MINUTE));
}
