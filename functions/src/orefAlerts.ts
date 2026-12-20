/**
 * Polls the Home Front Command's feed and keeps orefAlerts/current up to date;
 * the synagogue screens listen to that one document.
 *
 * Runs in Tel Aviv because the feed answers Israeli addresses only. The
 * schedule's shortest step is a minute, so each run polls for most of its minute.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { applyFeed, changed, parseFeed, PlaceAlert } from './orefFeed';

const FEED = 'https://www.oref.org.il/warningMessages/alert/Alerts.json';
const HEADERS = { Referer: 'https://www.oref.org.il/', 'X-Requested-With': 'XMLHttpRequest' };
const EVERY = 2_000;
const RUN_FOR = 56_000;

export const pollOrefAlerts = onSchedule(
  { schedule: 'every 1 minutes', region: 'me-west1', timeoutSeconds: 70, maxInstances: 1, retryCount: 0 },
  async () => {
    const ref = admin.firestore().doc('orefAlerts/current');
    let saved: PlaceAlert[] = (await ref.get()).data()?.items ?? [];
    let items = saved;
    let answered = 0;
    let failure = '';
    const end = Date.now() + RUN_FOR;

    while (Date.now() < end) {
      const started = Date.now();
      try {
        const res = await fetch(FEED, { headers: HEADERS, signal: AbortSignal.timeout(5_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        items = applyFeed(items, parseFeed(await res.text()), Date.now());
        answered = Date.now();
        if (changed(saved, items)) {
          await ref.set({ items, checkedAt: answered }, { merge: true });
          saved = items;
        }
      } catch (e) {
        failure = String(e);
      }
      await new Promise((r) => setTimeout(r, Math.max(0, EVERY - (Date.now() - started))));
    }

    // checkedAt is the proof of life the console shows: it moves only when the feed answered.
    if (answered) await ref.set({ items, checkedAt: answered }, { merge: true });
    else logger.error('oref feed did not answer for a whole minute', { failure });
  },
);
