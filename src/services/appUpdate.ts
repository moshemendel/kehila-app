import { Linking, Platform } from 'react-native';
import * as Application from 'expo-application';
import { doc, onSnapshot } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from './firebase';
import { configForGroup, decideUpdate, toReleaseGroup, ReleaseGroup, UpdateStatus } from '../utils/appVersion';

const PACKAGE_ID = 'com.mmapps.kehilapp';

/**
 * Follows config/appVersion for as long as the app runs, so raising the numbers
 * reaches an open app too, including one coming back from the background.
 * Follows the signed-in account's release group as well (users/{uid}
 * .releaseGroup, set in the console), so a tester is offered the test build.
 * Signed out, or until the profile is read, the account counts as production.
 *
 * Android only: there is no App Store listing to send anyone to. Skipped in
 * development, where a local build's versionCode says nothing about releases.
 */
export function watchUpdateStatus(onStatus: (status: UpdateStatus) => void): () => void {
  if (__DEV__ || Platform.OS !== 'android') return () => {};

  let versionDoc: unknown;
  let group: ReleaseGroup | null = null;
  const report = () => {
    if (versionDoc === undefined) return;
    onStatus(decideUpdate(configForGroup(versionDoc, group), Application.nativeBuildVersion));
  };

  const stopConfig = onSnapshot(
    doc(db, 'config', 'appVersion'),
    (snap) => { versionDoc = snap.data() ?? null; report(); },
    () => {}, // unreadable config: carry on with the app as it is
  );

  let stopProfile = () => {};
  const stopAuth = onAuthStateChanged(auth, (user) => {
    stopProfile();
    stopProfile = () => {};
    if (group !== null) { group = null; report(); }
    if (!user) return;
    stopProfile = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        const next = toReleaseGroup(snap.data()?.releaseGroup);
        if (next !== group) { group = next; report(); }
      },
      () => {}, // no readable profile: production
    );
  });

  return () => { stopConfig(); stopAuth(); stopProfile(); };
}

/** Opens the Play Store app on this app's page, or the web page without it. */
export async function openStorePage(): Promise<void> {
  try {
    await Linking.openURL(`market://details?id=${PACKAGE_ID}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE_ID}`).catch(() => {});
  }
}
