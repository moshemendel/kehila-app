/**
 * Event halls without a kashrut certificate — synagogue halls and private
 * ones. A hall WITH a certificate is a business (type 'hall'): the businesses
 * list is a list of certified places, so nothing else may be put in it.
 *
 * A synagogue's hall is stored under the synagogue's own id, one per shul,
 * which is also what lets its gabbai write it (see firestore.rules).
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { Hall, HallFood } from '../types';
import { tr } from '../i18n/tr';
import { localizeList } from '../i18n/localize';
import type { Lang } from '../i18n';
import { useSynagoguesFeed } from '../context/SynagoguesContext';

const COL = 'halls';

export const HALL_FOOD_META: { key: HallFood; label: string }[] = [
  { key: 'caterer', get label() { return tr('קייטרינג חיצוני'); } },
  { key: 'self',    get label() { return tr('מביאים אוכל באופן עצמאי'); } },
];

/** What the card says about kashrut: always that there is no certificate. */
export function hallStatusText(hall: Hall): string {
  const food = HALL_FOOD_META.filter((f) => hall.food?.includes(f.key)).map((f) => f.label);
  return [tr('ללא תעודת כשרות'), ...food].join(' · ');
}

/**
 * A city's halls as stored (for editing); empty on error, so a screen never
 * breaks on it.
 */
export function useStoredHalls(cityId: string): Hall[] {
  const [halls, setHalls] = useState<Hall[]>([]);
  useEffect(() => {
    setHalls([]);
    if (!cityId) return;
    return onSnapshot(
      query(collection(db, COL), where('cityId', '==', cityId)),
      (snap) => setHalls(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Hall)),
      () => setHalls([]),
    );
  }, [cityId]);
  return halls;
}

/**
 * The halls as shown: in the language in use, and a synagogue's hall under the
 * synagogue's current name and neighborhood rather than the copy made when the
 * hall was saved.
 */
export function useHalls(cityId: string): Hall[] {
  const stored = useStoredHalls(cityId);
  const { synagogues } = useSynagoguesFeed();
  const { i18n } = useTranslation();
  return useMemo(() => localizeList(stored, i18n.language as Lang)
    .map((h) => {
      const shul = h.kind === 'synagogue' ? synagogues.find((x) => x.id === h.synagogueId) : undefined;
      return shul ? { ...h, name: shul.name, neighborhood: shul.neighborhood } : h;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'he')), [stored, synagogues, i18n.language]);
}

export async function saveSynagogueHall(hall: Omit<Hall, 'id' | 'kind'> & { synagogueId: string }): Promise<void> {
  // Firestore refuses undefined; an emptied field is simply left out.
  const data = Object.fromEntries(Object.entries(hall).filter(([, v]) => v !== undefined && v !== ''));
  await setDoc(doc(db, COL, hall.synagogueId), { ...data, kind: 'synagogue', updatedAt: serverTimestamp() });
}

export async function deleteHall(id: string): Promise<void> {
  await deleteDoc(doc(db, COL, id));
}
