import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, ScrollView,
  ActivityIndicator, useWindowDimensions, Image,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { loginWithEmail, signInWithGoogleCredential, resetPassword } from '../../services/auth';
import { useAuth } from '../../context/AuthContext';
import { Colors, Spacing, Radius } from '../../utils/theme';
import FullLogo from '../../assets/icons/FullLogo.svg';
import { SHOW_DEV_TOOLS } from '../../utils/devTools';
import { AuthStackParamList } from '../../types';
import GuestInfoModal from '../../components/GuestInfoModal';
import CityPicker from '../../components/CityPicker';
import { useCities } from '../../hooks/useCities';
import { tr } from '../../i18n/tr';

const googleAuthConfig = (Constants.expoConfig?.extra as any)?.googleAuth ?? {};

// Native Google Sign-In (Play Services on Android / native SDK on iOS) — not
// a browser redirect, so it needs the actual Android/iOS OAuth client
// (matched to this app's package/bundle id + signing cert), not just the web
// one. webClientId is still required: it's the audience Firebase expects the
// ID token to be issued for, regardless of platform.
GoogleSignin.configure({
  webClientId: googleAuthConfig.webClientId || undefined,
  iosClientId: googleAuthConfig.iosClientId || undefined,
});

type Props = { navigation: NativeStackNavigationProp<AuthStackParamList, 'Login'> };

export default function LoginScreen({ navigation }: Props) {
  const { loginAsDemo, refreshUser, guestCityId, switchCity } = useAuth();
  const { cities } = useCities();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [guestInfoVisible, setGuestInfoVisible] = useState(false);
  const [cityPickerVisible, setCityPickerVisible] = useState(false);
  const [resetting, setResetting] = useState(false);
  const emailValid = EMAIL_PATTERN.test(email.trim());
  // A greyed-out button does not say why, so a bad address is pointed out once
  // the field is left — not while it is still being typed.
  const [emailLeft, setEmailLeft] = useState(false);
  const badEmail = emailLeft && !!email.trim() && !emailValid;
  // Set by pressing "התחבר" with no password.
  const [askedForPassword, setAskedForPassword] = useState(false);
  const missingPassword = askedForPassword && !password;
  // The code of the last refused attempt, shown until the details are edited or
  // sent again.
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const hint =
    errorCode !== null ? loginErrorMessage(errorCode)
      : badEmail ? tr(EMAIL_HINT)
        : missingPassword ? tr("נשאר רק להוסיף סיסמה")
          : null;
  const wrongDetails = errorCode !== null && WRONG_DETAILS.includes(errorCode);
  const markEmail = badEmail || wrongDetails || errorCode === RESET_BAD_EMAIL;
  const markPassword = missingPassword || wrongDetails;
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const isFocused = useIsFocused();
  // The logo is the one element that can give up room, so it is sized from the
  // screen: everything else then fits without scrolling on short phones too.
  const logoHeight = Math.round(Math.min(220, Math.max(110, height * 0.24)));

  async function handleForgotPassword() {
    const target = email.trim();
    if (!target) {
      Alert.alert(tr("שכחתי סיסמה"), tr("יש להזין את כתובת האימייל בשדה למעלה, ואז ללחוץ שוב."));
      return;
    }
    setResetting(true);
    try {
      await resetPassword(target);
    } catch (e: any) {
      // Anything other than a malformed address is reported as success on
      // purpose — "no such user" would let anyone test which addresses are
      // registered in the community.
      if (e?.code === 'auth/invalid-email') {
        setErrorCode(RESET_BAD_EMAIL);
        setResetting(false);
        return;
      }
    } finally {
      setResetting(false);
    }
    Alert.alert(
      tr("נשלח מייל לאיפוס"),
      tr("אם קיים חשבון עבור {{target}}, נשלח אליו קישור לבחירת סיסמה חדשה.\n\nהקישור תקף לשעה. בדוק/י גם בתיקיית הספאם.", { target }),
    );
  }

  /**
   * Timed out loud, in release builds, because "it feels slow" is how this was
   * reported and "it feels faster" is not good enough to answer it with. The
   * phases are separated because they fail differently: the picker is Google's
   * and we cannot make it quicker, the credential exchange is one network round
   * trip, and everything after it is ours.
   *
   *   adb logcat -d | grep signin
   */
  async function handleGooglePress() {
    const t0 = Date.now();
    const since = () => Date.now() - t0;
    setGoogleLoading(true);
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();
      console.log(`[signin] +${since()}ms google picker done`);
      if (isSuccessResponse(response)) {
        if (!response.data.idToken) throw new Error(tr("לא התקבל אסימון זיהוי מ-Google"));
        const { user, created } = await signInWithGoogleCredential(response.data.idToken);
        console.log(`[signin] +${since()}ms firebase credential exchanged (new account: ${created})`);
        // ONLY for an account created just now. AuthContext's onAuthStateChanged
        // listener may have raced ahead and tried to load a profile document
        // that did not exist yet, and nothing else re-triggers a reload — so a
        // new account still needs this. An existing one does not: the listener
        // loaded the document perfectly well, and reloading it was a second
        // Firestore round trip on top of a redundant existence check, together
        // most of why Google sign-in took 7-8 seconds against 2-3 for a
        // password. Pass `user` explicitly — refreshUser()'s own firebaseUser
        // closure here would still be this screen's pre-sign-in (guest)
        // identity, since nothing has re-rendered this component yet.
        if (created) await refreshUser(user);
        console.log(`[signin] +${since()}ms handler done — AuthGate now closes the screen`);
      }
      // type === 'cancelled' — user backed out of the account picker, no-op.
    } catch (e: any) {
      if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) {
        // A sign-in is already underway (e.g. double-tap) — ignore.
      } else {
        Alert.alert(tr("שגיאה בהתחברות"), e?.message ?? tr("ההתחברות עם Google נכשלה"));
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  // Anonymous guest auth is already established app-wide (RootNavigator signs
  // guests in automatically) — "continue as guest" just needs to dismiss this
  // modal back to the app. AuthGate's own auto-dismiss effect only fires once
  // actually authenticated (or in demo mode), so a guest choosing to stay a
  // guest must close the modal itself via the parent (Root) navigator.
  //
  // ONE THING HAS TO HAPPEN FIRST, and only when there is more than one city:
  // ask which. Registering carries the answer (CompleteCityScreen), so declining
  // an account was the one path into the app that left the city unanswered — and
  // it was answered by a hardcoded default, which quietly hands a resident of one
  // town another town's prayer times. This is the right moment to ask because it
  // is the last one before any content is shown: nothing has been rendered yet,
  // so there is nothing to correct and nothing flashes. A single-city install
  // never sees this — GuestCityBootstrap has already stored the only city there
  // is, without asking.
  //
  // goBack() is not enough on its own: on the first launch after install this
  // screen IS the navigator's first screen, so there is nothing behind it and
  // goBack() silently does nothing — leaving the guest stuck on the login form
  // they just declined. Opened later as a modal there is, and going back is
  // what returns them to where they were.
  function leaveAuth() {
    const parent = navigation.getParent<any>();
    if (parent?.canGoBack()) { parent.goBack(); return; }
    // Reset rather than navigate. As the first screen there is nothing behind
    // this one, so navigate() would push the tabs ON TOP of the login screen
    // and leave it sitting in the stack — the Android back button from Home
    // would then return a guest to the form they had just declined. Resetting
    // makes the tabs the only route, which is what "continue" means.
    parent?.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  }

  function handleContinueAsGuest() {
    if (!guestCityId && cities.length > 1) {
      setCityPickerVisible(true);
      return;
    }
    leaveAuth();
  }

  async function handleLogin() {
    setErrorCode(null);
    if (!password) {
      setAskedForPassword(true);
      return;
    }
    setLoading(true);
    try {
      await loginWithEmail(email.trim(), password);
    } catch (e: any) {
      setErrorCode(e?.code ?? '');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.screen}>
      {/* The app's status bar is light for its blue headers; this screen is
          not. Only while focused, so Register gets the light one back. */}
      {isFocused && <StatusBar style="dark" />}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* Scrolls only when it has to: keyboard open, or very large text. */}
        <ScrollView
          contentContainerStyle={[
            styles.container,
            { paddingTop: Spacing.sm + top, paddingBottom: Spacing.sm + bottom },
          ]}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          overScrollMode="never"
        >
          <View style={styles.logoArea}>
            {/* viewBox crops the blank margin around the artwork. */}
            <FullLogo
              height={logoHeight}
              width={Math.round(logoHeight * (360 / 370))}
              viewBox="50 28 360 370"
              accessibilityLabel={tr("קהילה")}
            />
            <Text style={styles.tagline}>{tr("כל שירותי הדת במקום אחד")}</Text>
          </View>

          <TouchableOpacity style={styles.googleBtn} onPress={handleGooglePress} disabled={googleLoading}>
            {googleLoading ? (
              <ActivityIndicator color={Colors.textSecondary} />
            ) : (
              <>
                {/* Google's own artwork, cut from their sign-in asset bundle: its
                    gradient cannot be drawn with react-native-svg. */}
                <Image source={require('../../../assets/images/google-g.png')} style={styles.googleIcon} />
                <Text style={styles.googleBtnText}>{tr("המשך עם Google")}</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>{tr("או עם אימייל")}</Text>
            <View style={styles.dividerLine} />
          </View>

          <View style={[styles.inputWrapper, markEmail && styles.inputMarked]}>
            <Ionicons name="mail-outline" size={18} color={Colors.textSecondary} />
            <TextInput scrollEnabled={false}
              style={styles.input}
              placeholder={tr("אימייל")}
              accessibilityLabel={tr("אימייל")}
              placeholderTextColor={Colors.textMuted}
              value={email}
              onChangeText={(text) => { setEmail(text); setErrorCode(null); }}
              onBlur={() => setEmailLeft(true)}
              autoCapitalize="none"
              keyboardType="email-address"
              textAlign="right"
            />
          </View>

          <View style={[styles.inputWrapper, markPassword && styles.inputMarked]}>
            <TouchableOpacity onPress={() => setShowPass((p) => !p)}>
              <Ionicons name={showPass ? 'eye-outline' : 'eye-off-outline'} size={18} color={Colors.textSecondary} />
            </TouchableOpacity>
            <TextInput scrollEnabled={false}
              style={styles.input}
              placeholder={tr("סיסמה")}
              accessibilityLabel={tr("סיסמה")}
              placeholderTextColor={Colors.textMuted}
              value={password}
              onChangeText={(text) => { setPassword(text); setErrorCode(null); }}
              secureTextEntry={!showPass}
              keyboardType="ascii-capable"
              autoCapitalize="none"
              autoComplete="current-password"
              textAlign="right"
            />
          </View>

          <TouchableOpacity
            onPress={handleForgotPassword}
            disabled={resetting}
            style={styles.forgotLink}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.forgotTxt}>
              {resetting ? tr("שולח…") : tr("שכחתי סיסמה")}
            </Text>
          </TouchableOpacity>

          {hint && (
            <View style={styles.hint} accessibilityLiveRegion="polite">
              <Text style={styles.hintText}>{hint}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[styles.loginBtn, !emailValid && styles.loginBtnOff]}
            onPress={handleLogin}
            disabled={loading || !emailValid}
          >
            {loading ? (
              <ActivityIndicator color={Colors.primary} />
            ) : (
              <Text style={styles.loginBtnText}>{tr("התחבר")}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate('Register')} style={styles.registerLink}>
            <Text style={styles.registerText}>
              {tr("אין לך חשבון?")}{' '}<Text style={styles.registerLinkText}>{tr("הרשם כאן")}</Text>
            </Text>
          </TouchableOpacity>

          <View style={styles.guestRow}>
            <TouchableOpacity onPress={handleContinueAsGuest} style={styles.guestBtn}>
              <Text style={styles.guestBtnText}>{tr("המשך כאורח")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setGuestInfoVisible(true)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel={tr("משמעות התחברות כאורח")}
            >
              <Ionicons name="information-circle-outline" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {SHOW_DEV_TOOLS && (
            <TouchableOpacity style={styles.demoBtn} onPress={loginAsDemo}>
              <Text style={styles.demoBtnText}>{tr("✡ כניסת הדגמה (פיתוח בלבד)")}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <GuestInfoModal visible={guestInfoVisible} onClose={() => setGuestInfoVisible(false)} />
      <CityPicker
        visible={cityPickerVisible}
        selectedCityId={guestCityId ?? ''}
        onSelect={async (city) => {
          setCityPickerVisible(false);
          await switchCity(city.id);
          leaveAuth();
        }}
        // Dismissing without choosing still lets them in — this is an offer,
        // not a wall, and CityGpsPrompt will ask again from GPS. It just means
        // the fallback applies until then.
        onClose={() => {
          setCityPickerVisible(false);
          leaveAuth();
        }}
      />
    </View>
  );
}

// Deliberately loose: it only has to catch an address that is plainly
// unfinished. Firebase has the final word.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_HINT = 'כדאי לבדוק את כתובת האימייל, משהו בה לא מסתדר.';
// "שכחתי סיסמה" sends no password, so its complaint is about the address alone.
const RESET_BAD_EMAIL = 'reset/invalid-email';

// Every way a sign-in can be refused over what was typed gets the same words,
// naming both fields. Modern Firebase Auth (v9.6+) no longer distinguishes "no
// such user" from "wrong password" — both come back as auth/invalid-credential,
// as a deliberate privacy measure against account enumeration.
const WRONG_DETAILS = [
  'auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password', 'auth/invalid-email',
];

function loginErrorMessage(code: string): string {
  if (WRONG_DETAILS.includes(code)) {
    return tr("האימייל, הסיסמה או שניהם לא נכונים. כדאי לבדוק ולנסות שוב.");
  }
  const map: Record<string, string> = {
    [RESET_BAD_EMAIL]: tr(EMAIL_HINT),
    'auth/too-many-requests': tr("היו כמה ניסיונות ברצף. אפשר לנסות שוב בעוד כמה דקות."),
    'auth/network-request-failed': tr("אין כרגע חיבור. כדאי לבדוק את הרשת ולנסות שוב."),
  };
  return map[code] ?? tr("משהו השתבש. אפשר לנסות שוב.");
}

const styles = StyleSheet.create({
  // Matches the logo artwork's own background, so its edges do not show.
  screen: { flex: 1, backgroundColor: '#FAFAF5' },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  logoArea: { alignItems: 'center', marginBottom: Spacing.lg },
  tagline: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.sm },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    minHeight: 56,
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: Radius.sm,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  googleIcon: { width: 22, height: 22 },
  googleBtnText: { fontSize: 17, fontWeight: '700', color: Colors.text },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: Spacing.md },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  dividerText: { fontSize: 13, color: Colors.textSecondary },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.white,
  },
  input: { flex: 1, fontSize: 15, color: Colors.text },
  inputMarked: { borderColor: Colors.primaryLight },
  hint: {
    backgroundColor: '#E8F1FC',
    borderRadius: Radius.sm,
    paddingVertical: 8,
    paddingHorizontal: Spacing.sm,
    marginTop: Spacing.sm,
  },
  hintText: { fontSize: 13.5, fontWeight: '600', color: Colors.primaryDark, textAlign: 'center' },
  forgotLink: { alignSelf: 'flex-start' },
  forgotTxt:  { fontSize: 12.5, fontWeight: '600', color: Colors.primaryLight },
  loginBtn: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: Spacing.sm,
  },
  loginBtnOff: { opacity: 0.4 },
  loginBtnText: { color: Colors.primary, fontSize: 15, fontWeight: '700' },
  registerLink: { marginTop: Spacing.sm, alignItems: 'center' },
  registerText: { fontSize: 14, color: Colors.textSecondary },
  registerLinkText: { color: Colors.primaryLight, fontWeight: '700' },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.sm,
  },
  guestBtn: { paddingVertical: 8 },
  guestBtnText: { color: Colors.primary, fontSize: 15, fontWeight: '700', textDecorationLine: 'underline' },
  demoBtn: { alignItems: 'center', paddingVertical: 6 },
  demoBtnText: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
});
