import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Image,
  StyleSheet, KeyboardAvoidingView, Platform, ScrollView,
  ActivityIndicator,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { registerWithEmail } from '../../services/auth';
import { getAllCities } from '../../services/cities';
import { useAuth } from '../../context/AuthContext';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { AuthStackParamList, City, Gender } from '../../types';
import GenderPicker from '../../components/GenderPicker';
import AvatarPicker from '../../components/AvatarPicker';
import CityPicker from '../../components/CityPicker';
import PasswordStrength from '../../components/PasswordStrength';
import { checkPassword, MIN_LENGTH } from '../../utils/passwordPolicy';
import { tr } from '../../i18n/tr';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = { navigation: NativeStackNavigationProp<AuthStackParamList, 'Register'> };

export default function RegisterScreen({ navigation }: Props) {
  const { bottom } = useSafeAreaInsets();
  const { refreshUser } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedCity,   setSelectedCity]   = useState<City | null>(null);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [detectingCity,  setDetectingCity]  = useState(false);
  const [gender, setGender] = useState<Gender | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);

  // Checked against the name/email too, so a password built out of the account
  // it protects is refused.
  const pwCheck = React.useMemo(
    () => checkPassword(password, { name, email }),
    [password, name, email],
  );

  async function detectCity() {
    setDetectingCity(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { Alert.alert(tr("הרשאה נדחתה"), tr("יש לאפשר גישה למיקום")); return; }
      const pos    = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const places = await Location.reverseGeocodeAsync(pos.coords);
      const p      = places[0];
      if (!p) { Alert.alert(tr("שגיאה"), tr("לא ניתן לזהות עיר")); return; }
      const detectedName = (p.city ?? p.subregion ?? p.district ?? '').toLowerCase();
      // Nobody registering is staff yet, so a city still being set up is never a match.
      const allCities    = (await getAllCities()).filter((c) => !c.hidden);
      const match = allCities.find((c) =>
        c.name.toLowerCase().includes(detectedName) || detectedName.includes(c.name.toLowerCase())
      );
      if (match) {
        setSelectedCity(match);
      } else {
        Alert.alert(tr("עיר לא נמצאה"), tr("זוהה: {{p0}}\n\nהעיר אינה ברשימה. בחר מהרשימה או פנה למנהל המערכת.", { p0: p.city ?? detectedName }));
        setCityPickerOpen(true);
      }
    } catch {
      // Reverse-geocoding can throw a native/platform error on some devices
      // (e.g. a known Android Geocoder NullPointerException on devices/emulators
      // with incomplete locale data) — never surface that raw error to the user,
      // just fall back to manual city selection like the "not found" case above.
      Alert.alert(tr("שגיאה בזיהוי המיקום"), tr("לא ניתן לזהות את המיקום כרגע. בחר עיר מהרשימה."));
      setCityPickerOpen(true);
    } finally {
      setDetectingCity(false);
    }
  }

  async function handleRegister() {
    if (!name || !email || !password) {
      Alert.alert(tr("שגיאה"), tr("יש למלא את כל השדות"));
      return;
    }
    if (!selectedCity) {
      Alert.alert(tr("שגיאה"), tr("יש לבחור עיר"));
      return;
    }
    if (!gender) {
      Alert.alert(tr("שגיאה"), tr("יש לבחור גבר / אישה / לא משנה"));
      return;
    }
    if (password !== confirmPass) {
      Alert.alert(tr("שגיאה"), tr("הסיסמאות אינן תואמות"));
      return;
    }
    if (!pwCheck.ok) {
      // The checklist under the field already says which rule failed; name the
      // first unmet one anyway for anyone who submitted without looking down.
      const missing = pwCheck.rules.find((r) => !r.met);
      Alert.alert(
        tr("הסיסמה אינה עומדת בדרישות"),
        pwCheck.error ?? tr("חסר: {{p0}}", { p0: missing?.label ?? tr("אחד מהתנאים") }),
      );
      return;
    }
    setLoading(true);
    try {
      const user = await registerWithEmail(email.trim(), password, name.trim(), selectedCity.id, gender, avatar ?? undefined);
      // AuthGate closes this modal as soon as firebaseUser becomes non-anonymous,
      // which can race ahead of the user doc actually finishing its Firestore
      // write above — force a reload now that it's guaranteed to exist, so the
      // app doesn't land on Home still showing the "אורח" fallback. Pass `user`
      // explicitly — refreshUser()'s own firebaseUser closure here would still
      // be this screen's pre-registration (guest) identity.
      await refreshUser(user);
      // registerWithEmail already sent the link; this is the only moment the
      // user is definitely looking, so say it here as well as in the banner.
      Alert.alert(
        tr("ברוך הבא!"),
        tr("שלחנו קישור אימות ל-{{p0}}.\nיש לאשר את הכתובת כדי שנוכל לשחזר עבורך סיסמה במקרה הצורך.", { p0: email.trim() }),
      );
    } catch (e: any) {
      const msg: Record<string, string> = {
        'auth/email-already-in-use': tr("כתובת האימייל כבר רשומה במערכת"),
        'auth/invalid-email': tr("כתובת אימייל לא תקינה"),
        'auth/weak-password': tr("הסיסמה חלשה מדי"),
      };
      Alert.alert(tr("שגיאה בהרשמה"), msg[e.code] ?? tr("אירעה שגיאה. נסה שוב."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <LinearGradient colors={[Colors.primaryDark, Colors.primary, Colors.primaryLight]} style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[styles.container, { paddingBottom: Spacing.lg + bottom }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.logoArea}>
            <Image source={require('../../../assets/icon.png')} style={styles.logoImg} />
            <Text style={styles.appName}>{tr("קהילה")}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.title}>{tr("הרשמה")}</Text>

            {[
              { label: tr("שם מלא"), value: name, setter: setName, icon: 'person-outline', placeholder: tr("ישראל ישראלי"), type: 'default' },
              { label: tr("אימייל"), value: email, setter: setEmail, icon: 'mail-outline', placeholder: 'your@email.com', type: 'email-address' },
            ].map(({ label, value, setter, icon, placeholder, type }) => (
              <View style={styles.inputGroup} key={label}>
                <Text style={styles.label}>{label}</Text>
                <View style={styles.inputWrapper}>
                  <Ionicons name={icon as any} size={18} color={Colors.textSecondary} />
                  <TextInput scrollEnabled={false}
                    style={styles.input}
                    placeholder={placeholder}
                    placeholderTextColor={Colors.textMuted}
                    value={value}
                    onChangeText={setter}
                    autoCapitalize="none"
                    keyboardType={type as any}
                    textAlign="right"
                  />
                </View>
              </View>
            ))}

            {/* Gender — lets content and, later, notifications fit the reader
                (a men's-mikveh notice means nothing to a woman). "לא משנה"
                opts out of tailoring. */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{tr("אני")}</Text>
              <GenderPicker value={gender} onChange={setGender} />
              <AvatarPicker gender={gender} value={avatar} onChange={setAvatar} />
              <Text style={styles.hint}>{tr("כדי להתאים לך שיעורים, התראות ופרסומים")}</Text>
            </View>

            {/* City picker */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{tr("עיר")}</Text>

              {selectedCity ? (
                /* Selected — show chip + change button */
                <View style={styles.citySelected}>
                  <View style={styles.citySelectedLeft}>
                    <Ionicons name="location" size={16} color={Colors.primary} />
                    <Text style={styles.citySelectedName}>{selectedCity.name}</Text>
                    {selectedCity.country ? <Text style={styles.citySelectedCountry}>{selectedCity.country}</Text> : null}
                  </View>
                  <TouchableOpacity onPress={() => setCityPickerOpen(true)}>
                    <Text style={styles.cityChangeLink}>{tr("שנה")}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                /* Not selected — two options */
                <View style={styles.cityBtnRow}>
                  <TouchableOpacity
                    style={[styles.cityBtn, styles.cityBtnDetect]}
                    onPress={detectCity}
                    disabled={detectingCity}
                    activeOpacity={0.8}
                  >
                    {detectingCity
                      ? <ActivityIndicator size="small" color={Colors.primary} />
                      : <Ionicons name="navigate-outline" size={16} color={Colors.primary} />}
                    <Text style={styles.cityBtnDetectText}>{tr("זהה מיקום")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.cityBtn, styles.cityBtnPick]}
                    onPress={() => setCityPickerOpen(true)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="list-outline" size={16} color={Colors.white} />
                    <Text style={styles.cityBtnPickText}>{tr("בחר מרשימה")}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <CityPicker
              visible={cityPickerOpen}
              selectedCityId={selectedCity?.id ?? ''}
              onSelect={(c) => setSelectedCity(c)}
              onClose={() => setCityPickerOpen(false)}
            />

            <View style={styles.inputGroup}>
              <Text style={styles.label}>{tr("סיסמה")}</Text>
              <View style={[
                styles.inputWrapper,
                password.length > 0 && !pwCheck.ok && styles.inputError,
              ]}>
                <TouchableOpacity onPress={() => setShowPass((p) => !p)}>
                  <Ionicons name={showPass ? 'eye-outline' : 'eye-off-outline'} size={18} color={Colors.textSecondary} />
                </TouchableOpacity>
                <TextInput scrollEnabled={false}
                  style={styles.input}
                  placeholder={tr("לפחות {{MIN_LENGTH}} תווים", { MIN_LENGTH })}
                  placeholderTextColor={Colors.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPass}
                  keyboardType="ascii-capable"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  textAlign="right"
                />
              </View>
              {/* Rules appear once typing starts — an empty field with a red
                  checklist under it reads as an error before any mistake. */}
              <PasswordStrength check={pwCheck} visible={password.length > 0} />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>{tr("אימות סיסמה")}</Text>
              <View style={[styles.inputWrapper, confirmPass && confirmPass !== password && styles.inputError]}>
                <Ionicons name="lock-closed-outline" size={18} color={Colors.textSecondary} />
                <TextInput scrollEnabled={false}
                  style={styles.input}
                  placeholder={tr("חזור על הסיסמה")}
                  placeholderTextColor={Colors.textMuted}
                  value={confirmPass}
                  onChangeText={setConfirmPass}
                  secureTextEntry={!showPass}
                  keyboardType="ascii-capable"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  textAlign="right"
                />
              </View>
              {!!confirmPass && confirmPass !== password && (
                <Text style={styles.mismatchTxt}>{tr("הסיסמאות אינן תואמות")}</Text>
              )}
            </View>

            <TouchableOpacity style={styles.registerBtn} onPress={handleRegister} disabled={loading}>
              {loading ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.registerBtnText}>{tr("צור חשבון")}</Text>}
            </TouchableOpacity>

            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backLink}>
              <Text style={styles.backText}>
                {tr("יש לך חשבון?")}{' '}<Text style={styles.backLinkText}>{tr("התחבר")}</Text>
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg },
  logoArea: { alignItems: 'center', marginBottom: Spacing.lg },
  logoImg: { width: 72, height: 72, borderRadius: 16 },
  appName: { fontSize: 30, fontWeight: '800', color: Colors.white, letterSpacing: 2 },
  card: { backgroundColor: Colors.white, borderRadius: Radius.lg, padding: Spacing.lg },
  title: { fontSize: 22, fontWeight: '700', color: Colors.text, marginBottom: Spacing.lg },
  inputGroup: { marginBottom: Spacing.md },
  label: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    backgroundColor: Colors.background,
  },
  inputError: { borderColor: Colors.danger },
  hint: { fontSize: 11.5, color: Colors.textMuted, marginTop: 5 },
  mismatchTxt: { fontSize: 12, color: Colors.danger, marginTop: 4 },
  input: { flex: 1, fontSize: 15, color: Colors.text },
  registerBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: Spacing.sm,
  },
  registerBtnText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
  backLink: { marginTop: Spacing.md, alignItems: 'center' },
  backText: { fontSize: 14, color: Colors.textSecondary },
  backLinkText: { color: Colors.primary, fontWeight: '700' },
  citySelected: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderWidth: 1.5, borderColor: Colors.primary, borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm, paddingVertical: 10,
    backgroundColor: Colors.primary + '08',
  },
  citySelectedLeft:    { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  citySelectedName:    { fontSize: 15, fontWeight: '600', color: Colors.text },
  citySelectedCountry: { fontSize: 12, color: Colors.textMuted },
  cityChangeLink:      { fontSize: 13, fontWeight: '700', color: Colors.primary },
  cityBtnRow: { flexDirection: 'row', gap: 10 },
  cityBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 11, borderRadius: Radius.sm,
  },
  cityBtnDetect:     { borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: Colors.background },
  cityBtnPick:       { backgroundColor: Colors.primary },
  cityBtnDetectText: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  cityBtnPickText:   { fontSize: 13, fontWeight: '600', color: Colors.white },
});
