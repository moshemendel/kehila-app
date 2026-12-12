import { useCityId } from './useCityId';
import { useTodayZmanim } from './useTodayZmanim';
import { usePreferences } from '../context/PreferencesContext';
import { hanukkahStatus, HanukkahStatus } from '../utils/hanukkah';

/**
 * hanukkahStatus for `now`, knowing when the day actually ends: the eighth day
 * is over at tzeit of the viewed city, not at midnight. Until the city's zmanim
 * load, the civil date is all there is.
 */
export function useHanukkahStatus(now: Date): HanukkahStatus | null {
  const zmanim = useTodayZmanim(useCityId());
  const { prefs } = usePreferences();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return hanukkahStatus(now, !!zmanim && zmanim.tzetHakochavim > 0 && nowMin >= zmanim.tzetHakochavim, prefs.hanukkahDays);
}
