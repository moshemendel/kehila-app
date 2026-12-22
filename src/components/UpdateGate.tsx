import React, { ReactNode, useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, BackHandler } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppAlert as Alert } from './AppAlert';
import { watchUpdateStatus, openStorePage } from '../services/appUpdate';
import { watchInstallReport } from '../services/installReport';
import { showWhatsNewOnce } from '../services/whatsNew';
import { watchOtaUpdates } from '../services/otaUpdate';
import { UpdateStatus } from '../utils/appVersion';
import { Colors, Spacing, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

/** The newest build this phone has already been offered. */
const OFFERED_KEY = 'appUpdate.offeredBuild';

async function offerOnce(latestBuild: number, message?: string, testing?: boolean) {
  try {
    const offered = Number(await AsyncStorage.getItem(OFFERED_KEY));
    if (offered >= latestBuild) return;
    await AsyncStorage.setItem(OFFERED_KEY, String(latestBuild));
  } catch {
    return; // without a record the offer would repeat on every launch
  }
  let body = message ?? tr("מומלץ לעדכן את האפליקציה.");
  // A build on a Play testing track is shown only to the enrolled Google account.
  if (testing) body += `\n\n${tr("גרסת בדיקה: העדכון יופיע בחנות רק אם החשבון הפעיל ב-Google Play הוא החשבון שאיתו נרשמת לתוכנית הבדיקה.")}`;
  Alert.alert(tr("יש גרסה חדשה"), body, [
    { text: tr("עדכון"), onPress: openStorePage },
    { text: tr("אחר כך"), style: 'cancel' },
  ]);
}

/**
 * Replaces the whole app with an update screen when the installed build is below
 * the minimum, and offers a newer build once otherwise. The app renders
 * normally while the answer is still unknown, so startup never waits for it.
 */
export default function UpdateGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<UpdateStatus>({ kind: 'none' });

  useEffect(() => watchUpdateStatus(setStatus), []);
  useEffect(() => watchInstallReport(), []);
  useEffect(() => { showWhatsNewOnce(); }, []);
  useEffect(() => watchOtaUpdates(), []);

  const latestBuild = status.kind === 'recommended' ? status.latestBuild : null;
  const message = status.kind === 'none' ? undefined : status.message;
  const testing = status.kind === 'recommended' && !!status.testing;

  useEffect(() => {
    if (latestBuild !== null) offerOnce(latestBuild, message, testing);
  }, [latestBuild, message, testing]);

  if (status.kind !== 'required') return <>{children}</>;

  return (
    <View style={s.root}>
      <Image source={require('../../assets/icon.png')} style={s.icon} resizeMode="contain" />
      <Text style={s.title}>{tr("נדרש עדכון")}</Text>
      <Text style={s.message}>
        {status.message ?? tr("הגרסה המותקנת כבר לא נתמכת. כדי להמשיך להשתמש באפליקציה יש לעדכן אותה.")}
      </Text>
      <TouchableOpacity style={s.updateButton} onPress={openStorePage} activeOpacity={0.75}>
        <Text style={s.updateText}>{tr("עדכון")}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={s.exitButton} onPress={() => BackHandler.exitApp()} activeOpacity={0.75}>
        <Text style={s.exitText}>{tr("יציאה")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  // Navy to match the splash (see AppLoadingScreen).
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, backgroundColor: '#1B3A6B' },
  icon: { width: 96, height: 96, borderRadius: 20, marginBottom: Spacing.lg },
  title: { fontSize: 24, fontWeight: '800', color: Colors.white, marginBottom: Spacing.sm, textAlign: 'center' },
  message: { fontSize: 15, lineHeight: 22, color: '#8FB3E0', textAlign: 'center', marginBottom: Spacing.xl },
  updateButton: {
    alignSelf: 'stretch', alignItems: 'center', paddingVertical: 14,
    borderRadius: Radius.sm, backgroundColor: Colors.primary,
  },
  updateText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
  exitButton: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 14, marginTop: Spacing.sm },
  exitText: { color: Colors.white, fontSize: 15, fontWeight: '600' },
});
