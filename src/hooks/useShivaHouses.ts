import { useEffect, useMemo, useState } from 'react';
import { subscribeShivaHouses } from '../services/shiva';
import { civilDateKey, israelNow } from '../utils/prayerUtils';
import { ShivaHouse } from '../types';

/** The city's approved mourners' homes that still have a day ahead of them. */
export function useShivaHouses(cityId: string): ShivaHouse[] {
  const [houses, setHouses] = useState<ShivaHouse[]>([]);
  useEffect(() => {
    setHouses([]);
    if (!cityId) return;
    return subscribeShivaHouses(cityId, 'approved', setHouses);
  }, [cityId]);

  const today = civilDateKey(israelNow());
  return useMemo(() => houses.filter((h) => h.dates.some((d) => d >= today)), [houses, today]);
}
