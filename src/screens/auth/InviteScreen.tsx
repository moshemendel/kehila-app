import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { auth } from '../../services/firebase';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { ROLE_LABELS } from '../../utils/roles';
import type { UserRole } from '../../types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  previewInvite, redeemInvite, setPendingInvite, clearPendingInvite,
  inviteErrorText, InvitePreview,
} from '../../services/invites';

/**
 * Landing screen for an invitation link. Shows who invited whom to what, then:
 *  - a guest is sent to register / sign in (the token is parked so the role is
 *    applied the moment an account exists — see useInviteLinks);
 *  - an existing account confirms with one tap.
 * Guests cannot hold a role, so there is deliberately no "continue as guest".
 */
export default function InviteScreen({ route, navigation }: any) {
  const { bottom } = useSafeAreaInsets();
  const token: string = route.params?.token;
  const { isGuest, isDemo, appUser, refreshUser } = useAuth();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const isAccount = !!appUser && !isGuest && !isDemo;

  useEffect(() => {
    previewInvite(token).then(setPreview).catch(() => setError(true));
  }, [token]);

  async function goAuth(screen: 'Login' | 'Register') {
    await setPendingInvite(token);
    // AuthGate shows Login first; Register is one tap away inside it.
    navigation.navigate('Auth', { screen });
  }

  async function accept() {
    setBusy(true);
    try {
      const res = await redeemInvite(token);
      await clearPendingInvite();
      if (auth.currentUser) await refreshUser(auth.currentUser);
      Alert.alert(
        'ברוך הבא!',
        'התפקיד הופעל בחשבון שלך: ' + res.roles.map((r) => ROLE_LABELS[r as UserRole] ?? r).join(', ')
          + '\nאזור הניהול זמין בלשונית "פרופיל".',
      );
      navigation.reset({ index: 0, routes: [{ name: 'MainTabs', params: { screen: 'Home' } }] });
    } catch (e: any) {
      Alert.alert('ההזמנה לא הופעלה', inviteErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  const dead = preview && preview.state !== 'open';
  const deadText: Record<string, string> = {
    used: 'ההזמנה כבר נוצלה. בקש מהמזמין קישור חדש.',
    expired: 'תוקף ההזמנה פג. בקש מהמזמין קישור חדש.',
    revoked: 'ההזמנה בוטלה. פנה למזמין.',
    missing: 'הקישור אינו תקין.',
  };

  return (
    <LinearGradient colors={[Colors.primaryDark, Colors.primary, Colors.primaryLight]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.container, { paddingBottom: Spacing.lg + bottom }]}>
        <Image source={require('../../../assets/icon.png')} style={styles.logo} />
        <View style={styles.card}>
          {!preview && !error && <ActivityIndicator color={Colors.primary} size="large" />}
          {error && <Text style={styles.body}>לא הצלחנו לטעון את ההזמנה. בדוק חיבור לאינטרנט ונסה שוב.</Text>}
          {dead && (
            <>
              <Ionicons name="close-circle-outline" size={44} color={Colors.danger} />
              <Text style={styles.body}>{deadText[preview!.state]}</Text>
            </>
          )}
          {preview?.state === 'open' && (
            <>
              <Ionicons name="mail-open-outline" size={44} color={Colors.primary} />
              <Text style={styles.title}>הוזמנת לנהל באפליקציית קהילה</Text>
              {!!preview.invitedBy && <Text style={styles.body}>על ידי {preview.invitedBy}</Text>}
              <Text style={styles.label}>עיר</Text>
              <Text style={styles.value}>{preview.cityName}</Text>
              <Text style={styles.label}>תפקיד</Text>
              <Text style={styles.value}>
                {(preview.roles ?? []).map((r) => ROLE_LABELS[r as UserRole] ?? r).join(', ')}
              </Text>
              {(preview.assigned ?? []).map((g) => (
                <React.Fragment key={g.kind}>
                  <Text style={styles.label}>אחראי על {g.kind}</Text>
                  <Text style={styles.value}>{g.names.join(', ')}</Text>
                </React.Fragment>
              ))}

              {isAccount ? (
                <>
                  <Text style={styles.hint}>התפקיד יתווסף לחשבון {appUser?.email}.</Text>
                  <TouchableOpacity style={styles.primaryBtn} onPress={accept} disabled={busy}>
                    {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryTxt}>הפעל את התפקיד</Text>}
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={styles.hint}>
                    כדי לקבל את התפקיד צריך חשבון רשום: הרשמה קצרה עם מייל (או גוגל). ההזמנה תופעל אוטומטית בסיום.
                  </Text>
                  <TouchableOpacity style={styles.primaryBtn} onPress={() => goAuth('Register')}>
                    <Text style={styles.primaryTxt}>הרשמה עם מייל</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => goAuth('Login')}>
                    <Text style={styles.secondaryTxt}>כבר יש לי חשבון — התחברות</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
        </View>
        <TouchableOpacity onPress={() => navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] })}>
          <Text style={styles.skip}>סגור</Text>
        </TouchableOpacity>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg },
  logo: { width: 84, height: 84, borderRadius: 18, alignSelf: 'center', marginBottom: Spacing.md },
  card: { backgroundColor: '#fff', borderRadius: Radius.lg ?? 16, padding: Spacing.lg, alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '800', color: Colors.primary, textAlign: 'center', marginTop: 8 },
  body: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', marginTop: 8 },
  label: { fontSize: 12, color: Colors.textMuted, marginTop: 14 },
  value: { fontSize: 17, fontWeight: '700', color: Colors.text ?? '#0F1E38', textAlign: 'center' },
  hint: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', marginTop: 18, lineHeight: 19 },
  primaryBtn: { backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 14, alignSelf: 'stretch', alignItems: 'center', marginTop: 14 },
  primaryTxt: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryBtn: { paddingVertical: 12, alignSelf: 'stretch', alignItems: 'center', marginTop: 6 },
  secondaryTxt: { color: Colors.primary, fontWeight: '700', fontSize: 14 },
  skip: { color: '#fff', fontWeight: '700', textAlign: 'center', marginTop: Spacing.lg },
});
