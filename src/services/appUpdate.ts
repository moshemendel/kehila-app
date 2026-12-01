import { Linking, Platform } from 'react-native';
import * as Application from 'expo-application';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { decideUpdate, UpdateStatus } from '../utils/appVersion';

const PACKAGE_ID = 'com.mmapps.kehilapp';

/**
 * Follows config/appVersion for as long as the app runs, so raising the numbers
 * reaches an open app too, including one coming back from the background.
 *
 * Android only: there is no App Store listing to send anyone to. Skipped in
 * development, where a local build's versionCode says nothing about releases.
 */
export function watchUpdateStatus(onStatus: (status: UpdateStatus) => void): () => void {
  if (__DEV__ || Platform.OS !== 'android') return () => {};
  return onSnapshot(
    doc(db, 'config', 'appVersion'),
    (snap) => onStatus(decideUpdate(snap.data()?.android, Application.nativeBuildVersion)),
    () => {}, // unreadable config: carry on with the app as it is
  );
}

/** Opens the Play Store app on this app's page, or the web page without it. */
export async function openStorePage(): Promise<void> {
  try {
    await Linking.openURL(`market://details?id=${PACKAGE_ID}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE_ID}`).catch(() => {});
  }
}
