import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NotifSettings } from '../utils/prayerNotifications';
import { cancelAllPrayerNotifications } from '../utils/prayerNotifications';
import { DEFAULT_EVENT_LEAD_TIMES, MAX_EVENT_LEAD_TIMES } from '../utils/eventReminders';

const STORAGE_KEY = '@notif_settings';

interface NotificationsContextValue {
  enabled:    boolean;
  /** False until the stored switch has been read — `enabled` is false until then, which must not be mistaken for the user having turned reminders off. */
  loaded:     boolean;
  settings:   NotifSettings;
  setEnabled: (v: boolean)     => Promise<void>;
  setMinutesBefore: (v: number) => Promise<void>;
  togglePrayer: (p: 'shacharit' | 'mincha' | 'maariv') => Promise<void>;
  setAlarmSound: (v: boolean) => Promise<void>;
  toggleEventLeadTime: (minutes: number) => Promise<void>;
}

const DEFAULTS: NotifSettings = {
  minutesBefore: 15,
  prayers: ['shacharit', 'mincha', 'maariv'],
  alarmSound: false,
  eventLeadTimes: DEFAULT_EVENT_LEAD_TIMES,
};

const Ctx = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [enabled,  setEnabledState]  = useState(false);
  const [loaded,   setLoaded]        = useState(false);
  const [settings, setSettingsState] = useState<NotifSettings>(DEFAULTS);

  // Load persisted values once
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const { enabled: e, ...rest } = JSON.parse(raw);
        if (typeof e === 'boolean')     setEnabledState(e);
        if (rest.minutesBefore != null) setSettingsState((p) => ({ ...p, ...rest }));
      } catch {}
    }).finally(() => setLoaded(true));
  }, []);

  async function persist(nextEnabled: boolean, nextSettings: NotifSettings) {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: nextEnabled, ...nextSettings }));
  }

  async function setEnabled(v: boolean) {
    setEnabledState(v);
    await persist(v, settings);
    if (!v) await cancelAllPrayerNotifications();
  }

  async function setMinutesBefore(v: number) {
    const next = { ...settings, minutesBefore: v };
    setSettingsState(next);
    await persist(enabled, next);
  }

  async function togglePrayer(p: 'shacharit' | 'mincha' | 'maariv') {
    const has  = settings.prayers.includes(p);
    const next = {
      ...settings,
      prayers: has ? settings.prayers.filter((x) => x !== p) : [...settings.prayers, p],
    };
    setSettingsState(next);
    await persist(enabled, next);
  }

  async function setAlarmSound(v: boolean) {
    const next = { ...settings, alarmSound: v };
    setSettingsState(next);
    await persist(enabled, next);
    // The channel is chosen when a reminder is scheduled, so anything already
    // queued keeps the old sound until PrayerNotificationScheduler re-runs —
    // which it does, because `settings` is one of its dependencies.
  }

  async function toggleEventLeadTime(minutes: number) {
    const current = settings.eventLeadTimes ?? DEFAULT_EVENT_LEAD_TIMES;
    const has = current.includes(minutes);
    // Adding past the cap drops the closest-in one, so the pick that was just
    // made always survives instead of silently doing nothing.
    let next = has ? current.filter((m) => m !== minutes) : [...current, minutes];
    if (next.length > MAX_EVENT_LEAD_TIMES) {
      next = next.sort((a, b) => b - a).slice(0, MAX_EVENT_LEAD_TIMES);
    }
    const nextSettings = { ...settings, eventLeadTimes: next.sort((a, b) => b - a) };
    setSettingsState(nextSettings);
    await persist(enabled, nextSettings);
  }

  return (
    <Ctx.Provider
      value={{
        enabled, loaded, settings, setEnabled, setMinutesBefore, togglePrayer, setAlarmSound,
        toggleEventLeadTime,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNotifications must be inside NotificationsProvider');
  return ctx;
}
