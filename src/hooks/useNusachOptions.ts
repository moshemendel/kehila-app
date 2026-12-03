import { useState, useEffect, useCallback } from 'react';
import {
  doc, getDoc, collection, addDoc, getDocs, query, where, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../services/firebase';
import { NusachOption } from '../types';

/**
 * The nusach choices for a synagogue — one list for every city, kept by the
 * קהילה team in config/nusach (console: נוסחים). A synagogue's `nusach` holds
 * the labels themselves.
 *
 * It used to be each city's own list (City.nusachOptions), which any admin
 * grew with free text; one city ended up with "מרוקו" beside "מרוקאי", and the
 * nusach filter listed both. Now a nusach that is not on the list is
 * *suggested* (nusachSuggestions): the team approves it onto the list, maps it
 * to an existing one, or declines, and only then does the synagogue change.
 * The city's own list is still read if config/nusach is missing.
 */

/** Loose form for comparing what someone typed with the list. */
function loose(s: string) {
  return s.replace(/^נוסח\s+/, '').replace(/["'`׳״()\-–.,]/g, ' ').replace(/\s+/g, ' ')
    .replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ך/g, 'כ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
    .trim();
}

/** Older and common spellings → the list's label. Mirrors kehila-admin's utils/nusach.ts. */
const ALIASES: Record<string, string> = {
  'ספרד': 'ספרד (חסידי)', 'חסידי': 'ספרד (חסידי)', 'ברסלב': 'ספרד (חסידי)',
  'ספרדי': 'ספרדי – עדות המזרח', 'עדות המזרח': 'ספרדי – עדות המזרח', 'עדות': 'ספרדי – עדות המזרח',
  'מרוקו': 'מרוקאי', 'מרוקני': 'מרוקאי', 'תימן': 'תימני', 'בבל': 'עיראקי', 'בבלי': 'עיראקי',
  'בוכרה': 'בוכרי', 'בוכרים': 'בוכרי', 'טוניס': 'טוניסאי', 'תוניס': 'טוניסאי', 'לוב': 'לובי',
  'פרס': 'פרסי', 'תורכים': 'טורקי', 'טורקיה': 'טורקי', 'הודו': 'הודי', 'גרוזיה': 'גרוזיני',
  'אתיופיה': 'אתיופי', 'אשכנזי': 'אשכנז',
};

export function matchNusach(text: string, labels: string[]): string | null {
  const t = loose(text);
  if (!t) return null;
  const direct = labels.find(l => loose(l) === t);
  if (direct) return direct;
  const alias = Object.entries(ALIASES).find(([k]) => loose(k) === t)?.[1];
  return alias && labels.includes(alias) ? alias : null;
}

export type SuggestResult =
  | { kind: 'existing'; label: string }   // already on the list — select it
  | { kind: 'sent'; label: string };       // sent to the team for approval

export function useNusachOptions(cityId: string | undefined, synagogueId?: string, userId?: string) {
  const [options, setOptions] = useState<NusachOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string[]>([]);

  useEffect(() => {
    getDoc(doc(db, 'config', 'nusach')).then(async snap => {
      const shared = snap.data()?.options as string[] | undefined;
      if (shared?.length) { setOptions(shared.map(l => ({ key: l, label: l }))); return; }
      if (!cityId) return;
      const city = await getDoc(doc(db, 'cities', cityId));
      setOptions((city.data()?.nusachOptions as NusachOption[] | undefined) ?? []);
    }).catch(() => { /* leave the list empty; the picker shows nothing to choose */ })
      .finally(() => setLoading(false));
  }, [cityId]);

  // This user's own suggestions for this shul still waiting for the team.
  useEffect(() => {
    if (!synagogueId || !userId) return;
    getDocs(query(collection(db, 'nusachSuggestions'),
      where('synagogueId', '==', synagogueId), where('submittedBy', '==', userId), where('status', '==', 'pending')))
      .then(snap => setPending(snap.docs.map(d => d.data().label as string)))
      .catch(() => { /* only the "waiting" chips */ });
  }, [synagogueId, userId]);

  const suggest = useCallback(async (text: string, s: {
    synagogueId: string; synagogueName: string; cityId: string; userId: string; userName: string;
  }): Promise<SuggestResult | null> => {
    const label = text.trim();
    if (!label) return null;
    const existing = matchNusach(label, options.map(o => o.label));
    if (existing) return { kind: 'existing', label: existing };
    await addDoc(collection(db, 'nusachSuggestions'), {
      label, synagogueId: s.synagogueId, synagogueName: s.synagogueName, cityId: s.cityId,
      submittedBy: s.userId, submittedByName: s.userName, status: 'pending', createdAt: serverTimestamp(),
    });
    setPending(p => [...p, label]);
    return { kind: 'sent', label };
  }, [options]);

  const labelFor = (key: string) =>
    options.find(o => o.key === key)?.label ?? key;

  return { options, loading, pending, suggest, labelFor };
}
