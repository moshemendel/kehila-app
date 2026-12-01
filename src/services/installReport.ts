import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

/**
 * Tells the console which build each installation runs, so it can show how many
 * devices an update requirement would reach (appInstalls/{installId}).
 *
 * Keyed by a random id made on this phone, not by user: guests count too, and
 * the record says nothing about who they are. Written when the build changes and
 * otherwise about once a day.
 */

const ID_KEY = 'appInstall.id';
const REPORTED_KEY = 'appInstall.reported';
const EVERY_MS = 20 * 60 * 60 * 1000;

let busy = false;

async function report() {
  const build = Number(Application.nativeBuildVersion);
  if (busy || !Number.isInteger(build) || build <= 0) return;
  busy = true;
  try {
    const last = JSON.parse((await AsyncStorage.getItem(REPORTED_KEY)) ?? 'null');
    if (last?.build === build && Date.now() - last.at < EVERY_MS) return;

    let id = await AsyncStorage.getItem(ID_KEY);
    if (!id) {
      id = Crypto.randomUUID();
      await AsyncStorage.setItem(ID_KEY, id);
    }
    await setDoc(doc(db, 'appInstalls', id), {
      platform: Platform.OS, build, lastSeenAt: serverTimestamp(),
    });
    await AsyncStorage.setItem(REPORTED_KEY, JSON.stringify({ build, at: Date.now() }));
  } catch {
    // never crash for a statistic; the next foreground tries again
  } finally {
    busy = false;
  }
}

/**
 * Reports once someone (a guest included) is signed in, and on each return to the
 * foreground. It follows Firebase auth directly because a blocked build mounts
 * none of the app's providers, and those devices should be counted too.
 */
export function watchInstallReport(): () => void {
  if (__DEV__ || Platform.OS !== 'android') return () => {};
  const offAuth = onAuthStateChanged(auth, (user) => { if (user) report(); });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active' && auth.currentUser) report();
  });
  return () => { offAuth(); appState.remove(); };
}
