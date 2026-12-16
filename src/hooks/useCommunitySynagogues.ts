import { useEffect, useState } from 'react';
import { watchCommunitySynagogues } from '../services/community';
import type { Synagogue } from '../types';

/**
 * Every synagogue whose community is open, in any city: someone may belong to a
 * shul outside the city they are browsing.
 */
export function useCommunitySynagogues(enabled: boolean): Synagogue[] {
  const [list, setList] = useState<Synagogue[]>([]);
  useEffect(() => {
    if (!enabled) { setList([]); return; }
    return watchCommunitySynagogues(setList);
  }, [enabled]);
  return list;
}
