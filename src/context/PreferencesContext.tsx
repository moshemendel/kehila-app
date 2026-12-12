/**
 * What the resident chooses to see. Kept on the account, so it follows them to
 * a new phone; a guest's choices stay on the device.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { Preferences } from '../types';

export const DEFAULT_PREFERENCES: Preferences = {
  temporaryMinyanim: true,
  shivaMinyanim: true,
  shabbatCard: true,
  shabbatDays: 7,
  yomTovCard: true,
  yomTovDays: 7,
  fastCard: true,
  hanukkahCard: true,
  hanukkahDays: 7,
  omerCard: true,
  selichotCard: true,
};

const STORAGE_KEY = 'preferences';

interface Value {
  prefs: Preferences;
  setPreferences: (patch: Partial<Preferences>) => void;
}

const Context = createContext<Value>({ prefs: DEFAULT_PREFERENCES, setPreferences: () => {} });

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, appUser, isGuest, isDemo, updatePreferences } = useAuth();
  const onAccount = !!firebaseUser && !!appUser && !isGuest && !isDemo;
  const [local, setLocal] = useState<Partial<Preferences>>({});

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => { if (raw) setLocal(JSON.parse(raw)); })
      .catch(() => {});
  }, []);

  const stored = onAccount ? appUser?.preferences : local;
  const value = useMemo<Value>(() => ({
    prefs: { ...DEFAULT_PREFERENCES, ...stored },
    setPreferences: (patch) => {
      const next = { ...stored, ...patch };
      if (onAccount) {
        updatePreferences(next).catch(() => {});
      } else {
        setLocal(next);
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      }
    },
  }), [stored, onAccount, updatePreferences]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const usePreferences = () => useContext(Context);
