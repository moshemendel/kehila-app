import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Linking, Platform, Share,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import ScreenHeader from '../../components/ScreenHeader';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { useCity } from '../../hooks/useCity';
import { useCityId } from '../../hooks/useCityId';
import { PRIVACY_POLICY_URL, ABOUT_URL, SUPPORT_EMAIL } from '../../utils/links';
import { dateLocale } from '../../i18n';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';
import { WHATS_NEW, whatsNewText } from '../../config/whatsNew';
import { checkForOtaUpdateNow } from '../../services/otaUpdate';

/**
 * What the app is, which build of it this is, and how to reach us.
 *
 * The version block is here for support as much as for curiosity: "it's broken"
 * is only actionable once we know which bundle the phone is running. The store
 * version alone does not say that — OTA updates replace the JavaScript under an
 * unchanged version — so the update's publish date and channel are shown too,
 * and the contact button puts all of it into the email for the user.
 *
 * Uses only modules already in the 1.0.1 build (expo-constants, expo-updates,
 * react-native's own Share), so this screen itself can ship over the air. That
 * is also why "copy" goes through the system share sheet (which has a Copy
 * action) rather than expo-clipboard: a new native module would need a rebuild.
 */

export const APP_VERSION = Constants.expoConfig?.version ?? '';

function formatUpdateDate(d: Date): string {
  return d.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' })
    + ' ' + d.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** Which JavaScript this phone runs: the one baked into the install, or an OTA
 *  update published on a given date. Null in development, where neither applies. */
function bundleDescription(): string | null {
  if (__DEV__) return tr("פיתוח");
  if (Updates.isEmbeddedLaunch) return tr("מובנית בהתקנה");
  return Updates.createdAt ? tr("עדכון מ-{{p0}}", { p0: formatUpdateDate(Updates.createdAt) }) : null;
}

/** A WHATS_NEW date (YYYY-MM-DD) in the app's locale. Noon, so no time zone moves the day. */
function formatEntryDate(ymd: string): string {
  return new Date(`${ymd}T12:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' });
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.infoRow}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue} selectable>{value}</Text>
    </View>
  );
}

function LinkRow({ icon, label, onPress, last }: {
  icon: string; label: string; onPress: () => void; last?: boolean;
}) {
  return (
    <TouchableOpacity style={[s.linkRow, last && s.linkRowLast]} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name={icon as any} size={20} color={Colors.primary} />
      <Text style={s.linkLabel}>{label}</Text>
      <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted} style={{ marginEnd: 'auto' }} />
    </TouchableOpacity>
  );
}

async function open(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(tr("לא ניתן לפתוח את הקישור"), url);
  }
}

export default function AboutScreen() {
  const navigation = useNavigation<any>();
  const cityId = useCityId();
  const { city } = useCity(cityId);

  const bundle = bundleDescription();
  const channel = Updates.channel && Updates.channel !== 'production' ? Updates.channel : null;
  const platform = `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version}`;

  const details = [
    tr("גרסה: {{APP_VERSION}}", { APP_VERSION }),
    bundle && tr("קוד: {{bundle}}", { bundle }),
    channel && tr("ערוץ: {{channel}}", { channel }),
    Updates.updateId && tr("מזהה עדכון: {{updateId}}", { updateId: Updates.updateId }),
    tr("מכשיר: {{platform}}", { platform }),
    city?.name && tr("עיר: {{name}}", { name: city.name }),
  ].filter(Boolean).join('\n');
  const supportText = tr("קהילה - פרטים טכניים לתמיכה\n{{details}}", { details });

  const [checking, setChecking] = useState(false);
  async function checkUpdates() {
    setChecking(true);
    const result = await checkForOtaUpdateNow();
    setChecking(false);
    // 'ready' has already offered the restart.
    if (result === 'latest') Alert.alert(tr("האפליקציה מעודכנת"), tr("זו הגרסה האחרונה."));
    else if (result === 'error') Alert.alert(tr("לא ניתן לבדוק עדכונים"), tr("נסו שוב כשיש חיבור לאינטרנט."));
    else if (result === 'unavailable') Alert.alert(tr("בדיקת עדכונים"), tr("בדיקת עדכונים זמינה רק בגרסה שהותקנה מהחנות."));
  }

  /** The system share sheet — it has a Copy action, plus every messenger. */
  async function shareDetails() {
    try {
      await Share.share({ message: supportText });
    } catch {
      // Dismissed or unavailable — nothing to report.
    }
  }

  async function whatsappDetails() {
    const url = `whatsapp://send?text=${encodeURIComponent(supportText)}`;
    const canOpen = await Linking.canOpenURL(url).catch(() => false);
    if (canOpen) open(url);
    else shareDetails();
  }

  function contactSupport() {
    const body = tr("\n\n\n— פרטים טכניים, כדי שנוכל לעזור —\n{{details}}", { details });
    open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(tr("קהילה - פנייה"))}&body=${encodeURIComponent(body)}`);
  }

  return (
    <View style={s.screen}>
      <ScreenHeader color={Colors.primary} title={tr("אודות")} onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={s.body}>
        <View style={s.hero}>
          <Image source={require('../../../assets/icon.png')} style={s.icon} />
          <Text style={s.appName}>{tr("קהילה")}</Text>
          <Text style={s.tagline}>
            {tr("בתי כנסת וזמני תפילה, זמני היום, כשרות, מקוואות, עירוב ואירועים: כל מה שהקהילה צריכה, במקום אחד.")}
          </Text>
          <View style={s.versionChip}>
            <Text style={s.versionChipText}>{tr("גרסה")}{' '}{APP_VERSION}{' '}{tr("· פיילוט")}</Text>
          </View>
        </View>

        {WHATS_NEW.length > 0 && (
          <View style={s.card}>
            <Text style={s.cardTitle}>{tr("מה חדש")}</Text>
            {WHATS_NEW.slice(0, 10).map((entry, i) => (
              <View key={entry.id} style={[s.newsRow, i === 0 && s.newsRowFirst]}>
                <Text style={s.newsDate}>{formatEntryDate(entry.date)}</Text>
                <Text style={s.newsText}>{whatsNewText(entry)}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={s.card}>
          <Text style={s.cardTitle}>{tr("פרטי הגרסה")}</Text>
          <InfoRow label={tr("גרסה")} value={APP_VERSION} />
          {bundle && <InfoRow label={tr("קוד")} value={bundle} />}
          {channel && <InfoRow label={tr("ערוץ")} value={channel} />}
          <InfoRow label={tr("מכשיר")} value={platform} />
          {city?.name && <InfoRow label={tr("עיר")} value={city.name} />}
          <View style={s.detailActions}>
            <TouchableOpacity style={s.detailBtn} onPress={shareDetails} activeOpacity={0.8}>
              <Ionicons name="copy-outline" size={17} color={Colors.primary} />
              <Text style={s.detailBtnText}>{tr("העתקה / שיתוף")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.detailBtn} onPress={whatsappDetails} activeOpacity={0.8}>
              <Ionicons name="logo-whatsapp" size={17} color="#25D366" />
              <Text style={s.detailBtnText}>{tr("וואטסאפ")}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={[s.detailBtn, s.checkBtn]} onPress={checkUpdates} disabled={checking} activeOpacity={0.8}>
            {checking
              ? <ActivityIndicator size="small" color={Colors.primary} />
              : <Ionicons name="refresh-outline" size={17} color={Colors.primary} />}
            <Text style={s.detailBtnText}>{tr("בדיקת עדכונים")}</Text>
          </TouchableOpacity>
        </View>

        <View style={s.card}>
          <Text style={s.cardTitle}>{tr("יצירת קשר")}</Text>
          <Text style={s.cardNote}>
            {tr("מצאת טעות בזמני תפילה, בכתובת או בכשרות? יש לך רעיון? נשמח לשמוע. פרטי הגרסה מצורפים למייל אוטומטית.")}
          </Text>
          <TouchableOpacity style={s.contactBtn} onPress={contactSupport} activeOpacity={0.8}>
            <Ionicons name="mail-outline" size={18} color={Colors.white} />
            <Text style={s.contactText}>{tr("שליחת מייל")}</Text>
          </TouchableOpacity>
          <Text style={s.email} selectable>{SUPPORT_EMAIL}</Text>
          <Text style={s.cardHint}>
            {tr("לטעות בפרטים של מקום מסוים אפשר גם ללחוץ על \"דיווח על מידע שגוי\" בדף שלו. הדיווח מגיע ישר למי שמנהל אותו.")}
          </Text>
        </View>

        <View style={[s.card, s.linksCard]}>
          {!!ABOUT_URL && (
            <LinkRow icon="globe-outline" label={tr("אתר האפליקציה")} onPress={() => open(ABOUT_URL)} />
          )}
          <LinkRow icon="shield-outline" label={tr("מדיניות פרטיות")}
            onPress={() => open(PRIVACY_POLICY_URL)} last />
        </View>

        <View style={s.card}>
          <Text style={s.cardTitle}>{tr("תודות")}</Text>
          <Text style={s.cardNote}>
            {tr("זמני היום, התאריך העברי והלוח מחושבים בספריית KosherZmanim בקוד פתוח. המפות של Google Maps.")}
          </Text>
        </View>

        <Text style={s.footer}>© {new Date().getFullYear()}{' '}{tr("קהילה")}</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  body: { padding: Spacing.md, paddingBottom: Spacing.xl },

  hero: { alignItems: 'center', paddingVertical: Spacing.lg, gap: Spacing.sm },
  icon: { width: 84, height: 84, borderRadius: 20 },
  appName: { fontSize: 24, fontWeight: '800', color: Colors.text },
  tagline: {
    fontSize: 14, color: Colors.textSecondary, lineHeight: 21,
    textAlign: 'center', paddingHorizontal: Spacing.md,
  },
  versionChip: {
    backgroundColor: Colors.accentLight, borderRadius: Radius.full,
    paddingHorizontal: 12, paddingVertical: 4, marginTop: 2,
  },
  versionChipText: { fontSize: 12.5, fontWeight: '700', color: Colors.primaryDark },

  card: {
    backgroundColor: Colors.cardBackground, borderRadius: Radius.lg,
    padding: Spacing.md, marginBottom: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
  },
  linksCard: { paddingVertical: 0 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm, textAlign: 'auto' },
  cardNote: { fontSize: 13.5, color: Colors.textSecondary, lineHeight: 20, textAlign: 'auto' },
  cardHint: { fontSize: 12.5, color: Colors.textMuted, lineHeight: 18, textAlign: 'auto', marginTop: Spacing.sm },

  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 7, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  infoLabel: { fontSize: 13.5, color: Colors.textSecondary },
  infoValue: { fontSize: 13.5, color: Colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'left' },

  detailActions: {
    flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm,
    paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  detailBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: 10,
  },
  detailBtnText: { fontSize: 14, fontWeight: '700', color: Colors.text },
  checkBtn: { flex: 0, marginTop: Spacing.sm },

  newsRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.border, gap: 2 },
  newsRowFirst: { borderTopWidth: 0, paddingTop: 0 },
  newsDate: { fontSize: 12, color: Colors.textMuted, textAlign: 'auto' },
  newsText: { fontSize: 14, color: Colors.text, lineHeight: 20, textAlign: 'auto' },

  contactBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    paddingVertical: 12, marginTop: Spacing.md,
  },
  contactText: { color: Colors.white, fontSize: 15, fontWeight: '800' },
  email: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.sm },

  linkRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  linkRowLast: { borderBottomWidth: 0 },
  linkLabel: { fontSize: 15, color: Colors.text },

  footer: { textAlign: 'center', fontSize: 12, color: Colors.textMuted, marginTop: Spacing.sm },
});
