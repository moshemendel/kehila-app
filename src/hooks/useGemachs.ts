import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localizeList } from '../i18n/localize';
import type { Lang } from '../i18n';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { Gemach } from '../types';

export function useGemachs(cityId: string) {
  const [gemachs, setGemachs] = useState<Gemach[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!cityId) return;
    const q = query(
      collection(db, 'gemachs'),
      where('cityId', '==', cityId),
      where('isActive', '==', true),
    );
    return onSnapshot(
      q,
      snap => {
        setGemachs(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Gemach));
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [cityId]);

    const { i18n } = useTranslation();
  const shown = useMemo(() => localizeList(gemachs as object[], i18n.language as Lang) as typeof gemachs, [gemachs, i18n.language]);

  return { gemachs: shown, loading };
}
