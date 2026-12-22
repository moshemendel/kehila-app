import React, { useRef, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TouchableOpacity, ActivityIndicator, Linking, Image,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { Ionicons } from '@expo/vector-icons';
import { tr } from '../../i18n/tr';
import { useTranslation } from 'react-i18next';
import i18n, { LANGUAGES, currentLang, setAppLanguage, backIcon } from '../../i18n';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useManagerAlertsFeed } from '../../context/ManagerAlertsContext';
import { useNotifications } from '../../context/NotificationsContext';
import { useFavorites } from '../../context/FavoritesContext';
import { logout } from '../../services/auth';
import EmailVerificationBanner from '../../components/EmailVerificationBanner';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '../../utils/links';
import { APP_VERSION } from './AboutScreen';
import { lockManagerArea } from '../../utils/managerAuth';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { avatarFor } from '../../utils/avatars';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROLE_SELF_LABELS, ROLE_COLORS } from '../../utils/roles';
import { MenuRow, Section } from '../../components/ProfileParts';

/**
 * Open an external link, saying so plainly if it can't be opened.
 *
 * Silent failure is the wrong default here: the privacy policy in particular is
 * something a user may be actively looking for, and a tap that does nothing is
 * indistinguishable from the dead rows this replaced.
 */
async function openLink(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(i18n.t('profile.linkFail'), url);
  }
}

/**
 * The profile is a short list of places, not a page of settings.
 *
 * Account details, notification settings and the management areas each have a
 * screen of their own (ProfileAccount / ProfileNotifications / ProfileManage).
 * What stays here is who you are, the way into those, the language, the
 * about/help/privacy links and signing out.
 */
export default function ProfileScreen() {
  const { t } = useTranslation();
  const { appUser, firebaseUser, isDemo, isGuest, exitDemo } = useAuth();
  const navigation = useNavigation<any>();
  const { top } = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const { enabled } = useNotifications();
  const { favorites } = useFavorites();
  const favoriteCount = Object.keys(favorites ?? {}).length;
  const alerts = useManagerAlertsFeed();

  const role = appUser?.role ?? 'user';
  // A user can hold several roles at once (e.g. gabbai + kosher_manager) — appUser.role
  // is just the single highest-priority one, so gating on it alone would hide every
  // other role they actually hold.
  const roles = appUser?.roles ?? [role];
  const isManager = roles.some((r) => r !== 'user');

  function openLanguageChoice() {
    Alert.alert(t('profile.languageTitle'), t('profile.languageRestart'), [
      ...LANGUAGES.map((l) => ({
        text: l.native,
        onPress: () => { if (l.code !== currentLang()) setAppLanguage(l.code).catch(() => {}); },
      })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  }

  async function handleLogout() {
    lockManagerArea();
    if (isDemo) {
      exitDemo();
      navigation.navigate('Auth');
      return;
    }
    // Warn about the notification impact only if they'd actually lose something —
    // no point alarming a user who never set up favorites/prayer reminders.
    const usesNotifications = enabled && favoriteCount > 0;
    const message = usesNotifications
      ? t('profile.logoutWarn')
      : t('profile.logoutAsk');
    Alert.alert(t('profile.logout'), message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.logoutBtn'),
        style: 'destructive',
        onPress: async () => {
          setLoading(true);
          await logout();
          setLoading(false);
          navigation.navigate('Auth');
        },
      },
    ]);
  }

  const scrollRef = useRef<ScrollView>(null);
  const viewportH = useRef(0);

  return (
    <View style={styles.container}>
      {/* Fixed colour cap: keeps primary blue behind the status bar when scrolled */}
      <View style={{ height: top, backgroundColor: Colors.primary }} />

      {/* The screen stays mounted (a tab), so a scroll made while the page was
          long — signed in, with the account row and logout — outlives the
          content shrinking on logout, and Android doesn't clamp it: the header
          stayed cut off with nothing below. When everything fits, go back to
          the top. */}
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        onLayout={(e) => { viewportH.current = e.nativeEvent.layout.height; }}
        onContentSizeChange={(_, h) => {
          if (viewportH.current > 0 && h <= viewportH.current) {
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          }
        }}
      >
      {/* Also here, not just Home — this is where someone lands when they go
          looking for their account details. No wrapper View: the banner renders
          null when the address is already verified, and a wrapper carrying
          margin would leave a white band above the header for every such user. */}
      <EmailVerificationBanner />

      {/* Demo mode banner */}
      {isDemo && (
        <View style={styles.demoBanner}>
          <Text style={styles.demoBannerText}>{t('profile.demoBanner')}</Text>
        </View>
      )}

      {/* Profile header */}
      <View style={[styles.headerBg, { paddingTop: 16 }]}>
        <TouchableOpacity
          style={styles.back} onPress={() => navigation.goBack()} hitSlop={12}
          accessibilityRole="button" accessibilityLabel={tr("חזור")}
        >
          <Ionicons name={backIcon()} size={24} color={Colors.white} />
        </TouchableOpacity>
        {isGuest ? (
          <>
            <View style={styles.avatarCircle}>
              <Image source={avatarFor()} style={{ width: 80, height: 80 }} resizeMode="contain" />
            </View>
            <Text style={styles.displayName}>{t('common.guest')}</Text>
            <Text style={styles.email}>{t('profile.guestHint')}</Text>
            <TouchableOpacity style={styles.guestLoginBtn} onPress={() => navigation.navigate('Auth')}>
              <Ionicons name="log-in-outline" size={18} color={Colors.primaryDark} />
              <Text style={styles.guestLoginText}>{t('profile.loginRegister')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <View style={styles.avatarCircle}>
              <Image source={avatarFor(appUser)} style={{ width: 80, height: 80 }} resizeMode="contain" />
            </View>
            <Text style={styles.displayName}>
              {appUser?.displayName ?? firebaseUser?.displayName ?? t('common.user')}
            </Text>
            <Text style={styles.email}>{appUser?.email ?? firebaseUser?.email}</Text>
            <View style={styles.roleBadgeRow}>
              {/* A user can hold several roles at once — show every badge they carry,
                  not just the single highest-priority one used for auth checks. */}
              {/* ROLE_COLORS is tuned for role chips on white cards (dark text on a light
                  tint) — reused verbatim here it goes low-contrast, since this badge sits
                  directly on the dark blue header. Solid role-color fill + white text
                  keeps every role reliably readable regardless of its assigned hue. */}
              {(roles.length > 1 ? roles.filter((r) => r !== 'user') : roles).map((r) => (
                <View key={r} style={[styles.roleBadge, { backgroundColor: ROLE_COLORS[r], borderColor: 'rgba(255,255,255,0.35)' }]}>
                  <Text style={styles.roleText}>{ROLE_SELF_LABELS[r]}</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </View>

      <View style={styles.content}>
        {/* The places: account, reminders and (for managers) management. The
            management row carries the pending-work count so nothing waiting for
            a manager is hidden one level down. */}
        <Section>
          {!isGuest && (
            <MenuRow icon="person-outline" label={t('profile.account')}
              onPress={() => navigation.navigate('ProfileAccount')} />
          )}
          <MenuRow icon="notifications-outline" label={t('profile.notifications')}
            badge={enabled ? t('profile.notificationsOn') : t('profile.notificationsOff')}
            onPress={() => navigation.navigate('ProfileNotifications')} />
          <MenuRow icon="options-outline" label={tr("העדפות")}
            onPress={() => navigation.navigate('ProfilePreferences')} />
          {isManager && (
            <MenuRow icon="briefcase-outline" label={t('profile.manage')} color={Colors.primary}
              badge={alerts.total > 0 ? String(alerts.total) : undefined}
              onPress={() => navigation.navigate('ProfileManage')} />
          )}
        </Section>

        <Section>
          <MenuRow
            icon="language-outline"
            label={t('profile.language')}
            onPress={openLanguageChoice}
            badge={LANGUAGES.find((l) => l.code === currentLang())?.native}
          />
        </Section>

        {/* About. The link rows appear only once their URL is configured in
            utils/links.ts — these were previously onPress={() => {}}: buttons
            that looked live and did nothing. */}
        <Section>
          <MenuRow icon="information-circle-outline" label={t('profile.about')}
            onPress={() => navigation.navigate('About')} />
          {!!SUPPORT_URL && (
            <MenuRow icon="help-circle-outline" label={t('profile.help')}
              onPress={() => openLink(SUPPORT_URL)} />
          )}
          {!!PRIVACY_POLICY_URL && (
            <MenuRow icon="shield-outline" label={t('profile.privacy')}
              onPress={() => openLink(PRIVACY_POLICY_URL)} />
          )}
        </Section>

        {/* Logout — only for signed-in / demo users */}
        {!isGuest && (
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} disabled={loading}>
            {loading ? (
              <ActivityIndicator color={Colors.danger} />
            ) : (
              <>
                <Ionicons name="log-out-outline" size={18} color={Colors.danger} />
                <Text style={styles.logoutText}>{isDemo ? t('profile.logoutDemo') : t('profile.logout')}</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity onPress={() => navigation.navigate('About')} activeOpacity={0.6}>
          <Text style={styles.version}>{t('profile.version', { v: APP_VERSION })}</Text>
        </TouchableOpacity>
      </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { position: 'absolute', top: 14, start: 12, zIndex: 1, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, backgroundColor: Colors.background },
  headerBg: {
    backgroundColor: Colors.primary,
    paddingTop: 0,
    paddingBottom: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  displayName: { fontSize: 22, fontWeight: '700', color: Colors.white },
  email: { fontSize: 13, color: 'rgba(255,255,255,0.75)' },
  roleBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
  },
  roleBadge: {
    borderRadius: Radius.full,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  roleText: { fontSize: 12, fontWeight: '700', color: Colors.white },
  guestLoginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderRadius: Radius.full,
    paddingHorizontal: 22,
    paddingVertical: 11,
    marginTop: 14,
  },
  guestLoginText: { fontSize: 15, fontWeight: '800', color: Colors.primaryDark },
  content: { padding: Spacing.md, gap: Spacing.md },

  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.danger,
    backgroundColor: '#FEF5F5',
  },
  logoutText: { fontSize: 16, fontWeight: '700', color: Colors.danger },
  version: { textAlign: 'center', fontSize: 11, color: Colors.textMuted, paddingBottom: Spacing.xl },
  demoBanner: {
    backgroundColor: Colors.accent,
    paddingVertical: 8,
    alignItems: 'center',
  },
  demoBannerText: { fontSize: 13, fontWeight: '700', color: Colors.primaryDark },
});
