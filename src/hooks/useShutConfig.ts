import { useEffect, useState } from 'react';
import { subscribeShutConfig } from '../services/shut';
import { ShutNationalConfig } from '../types';

/**
 * config/shut — the national topics, traditions and קהילה's desk. One
 * listener for the whole app, shared by every screen that asks; null until
 * the first snapshot.
 */
let current: ShutNationalConfig | null = null;
const listeners = new Set<(c: ShutNationalConfig) => void>();
let stop: (() => void) | null = null;

export function useShutConfig(): ShutNationalConfig | null {
  const [cfg, setCfg] = useState(current);
  useEffect(() => {
    listeners.add(setCfg);
    if (!stop) {
      stop = subscribeShutConfig((c) => { current = c; listeners.forEach((l) => l(c)); });
    } else if (current) setCfg(current);
    return () => {
      listeners.delete(setCfg);
      if (!listeners.size && stop) { stop(); stop = null; }
    };
  }, []);
  return cfg;
}

/** Whether a resident of this city can ask: קהילה's team is on, or the city's own desk. */
export function shutOpenFor(cfg: ShutNationalConfig | null, cityShutEnabled: boolean | undefined): boolean {
  return !!cfg?.kehila?.enabled || !!cityShutEnabled;
}
