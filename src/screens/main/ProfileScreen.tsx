import React, { useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TouchableOpacity, ActivityIndicator, Switch, Linking,
  Platform,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18n, { LANGUAGES, currentLang, setAppLanguage } from '../../i18n';
import { useNavigation } from '@react-navigation/native';
import Constants from 'expo-constants';
import { useAuth } from '../../context/AuthContext';
import { canSeeReports } from '../../services/reports';
import { useManagerAlertsFeed } from '../../context/ManagerAlertsContext';
import { useNotifications } from '../../context/NotificationsContext';
import { useFavorites } from '../../context/FavoritesContext';
import { logout } from '../../services/auth';
import EmailVerificationBanner from '../../components/EmailVerificationBanner';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '../../utils/links';
import { APP_VERSION } from './AboutScreen';
import { requireManagerAuth, lockManagerArea } from '../../utils/managerAuth';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { NEEDS_EXACT_ALARM_OPT_IN, openExactAlarmSettings } from '../../utils/exactAlarms';
import {
  DEFAULT_EVENT_LEAD_TIMES, EVENT_LEAD_OPTIONS, MAX_EVENT_LEAD_TIMES,
} from '../../utils/eventReminders';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { UserRole, City } from '../../types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CityPicker from '../../components/CityPicker';
import { managesContent, isAdminRole as isAdminRoleOf, ROLE_SELF_LABELS, ROLE_COLORS } from '../../utils/roles';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';

const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';



interface MenuRowProps {
  icon: string;
  label: string;
  onPress: () => void;
  color?: string;
  badge?: string;
  /** Explanation, shown in a dialog when the "?" beside the label is tapped. */
  hint?: string;
}

function MenuRow({ icon, label, onPress, color = Colors.text, badge, hint }: MenuRowProps) {
  return (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name={icon as any} size={20} color={color} />
      <View style={styles.menuLabelCol}>
        <Text style={[styles.menuLabel, { color }, hint ? { flex: 0, flexShrink: 1 } : null]}>{label}</Text>
        {hint ? (
          // The explanation lives behind a "?" so the row stays one clean line.
          <TouchableOpacity onPress={() => Alert.alert(label, hint)} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}>
            <Ionicons name="help-circle-outline" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>
      {badge && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
      <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted} style={{ marginEnd: 'auto' }} />
    </TouchableOpacity>
  );
}

const MINUTES_OPTIONS = [5, 10, 15, 20, 30];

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

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { appUser, firebaseUser, isDemo, isGuest, exitDemo, updateHomeCity, updateGender } = useAuth();
  const navigation = useNavigation<any>();
  const { top } = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [homeCityPickerOpen, setHomeCityPickerOpen] = useState(false);
  const {
    enabled, settings: notifSettings, setEnabled, setMinutesBefore, togglePrayer, setAlarmSound,
    toggleEventLeadTime,
  } = useNotifications();
  const eventLeadTimes = notifSettings.eventLeadTimes ?? DEFAULT_EVENT_LEAD_TIMES;
  const { favorites } = useFavorites();
  const favoriteCount = Object.keys(favorites ?? {}).length;

  const role = appUser?.role ?? 'user';
  // A user can hold several roles at once (e.g. gabbai + kosher_manager) — appUser.role
  // is just the single highest-priority one used for the badge/auth checks, so gating
  // the management menu on it alone would hide every other role they actually hold.
  const roles = appUser?.roles ?? [role];
  const isManager = roles.some((r) => r !== 'user');
  const alerts = useManagerAlertsFeed();
  // Two flags, not one. The content rows below open to a content_admin; the
  // account and city rows do not, which is the entire distinction the role
  // draws.
  const canManageContent = managesContent(appUser);
  const isAdminRole      = isAdminRoleOf(appUser);

  const cityId = useCityId();

  const homeCityId = appUser?.homeCityId ?? cityId;
  const { city: homeCity } = useCity(homeCityId);

  const GENDER_LABEL = { male: t('profile.genderMale'), female: t('profile.genderFemale'), any: t('profile.genderAny') } as const;
  function openGenderChoice() {
    Alert.alert(t('profile.genderTitle'), t('profile.genderBody'), [
      { text: GENDER_LABEL.male,   onPress: () => updateGender('male').catch(() => {}) },
      { text: GENDER_LABEL.female, onPress: () => updateGender('female').catch(() => {}) },
      { text: GENDER_LABEL.any,    onPress: () => updateGender('any').catch(() => {}) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }

  function openLanguageChoice() {
    Alert.alert(t('profile.languageTitle'), t('profile.languageRestart'), [
      ...LANGUAGES.map((l) => ({
        text: l.native,
        onPress: () => { if (l.code !== currentLang()) setAppLanguage(l.code).catch(() => {}); },
      })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  }

  function openHomeCityPicker() {
    if (role === 'city_admin') {
      Alert.alert(t('profile.cityAdminLockTitle'), t('profile.cityAdminLockBody'));
      return;
    }
    setHomeCityPickerOpen(true);
  }

  function handleSelectHomeCity(c: City) {
    if (c.id === homeCityId) return;
    const oldName = homeCity?.name ?? t('profile.currentCity');
    Alert.alert(
      t('profile.homeCityChangeTitle'),
      t('profile.homeCityChangeBody', { old: oldName, new: c.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.homeCityChangeBtn'), onPress: () => updateHomeCity(c.id) },
      ],
    );
  }

  // Gate every entry into the management area behind a biometric / PIN check.
  async function openManage(screen: string, params?: Record<string, unknown>) {
    const ok = await requireManagerAuth();
    if (ok) navigation.navigate(screen, params);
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

  return (
    <View style={styles.container}>
      {/* Fixed colour cap: keeps primary blue behind the status bar when scrolled */}
      <View style={{ height: top, backgroundColor: Colors.primary }} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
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
        {isGuest ? (
          <>
            <View style={styles.avatarCircle}>
              <Ionicons name="person-outline" size={36} color={Colors.primaryDark} />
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
              <Text style={styles.avatarText}>
                {(appUser?.displayName ?? firebaseUser?.displayName ?? (currentLang() === 'he' ? 'א' : '?')).charAt(0).toUpperCase()}
              </Text>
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
        {/* Management section — only for non-regular users */}
        {isManager && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('profile.manage')}</Text>
            <View style={styles.card}>
              {(roles.includes('gabbai') || roles.includes('synagogue_manager') || canManageContent) && (
                <MenuRow icon="business-outline" label={tr("ניהול בית כנסת")} color={Colors.primary}
                  onPress={() => openManage('ManageSynagogue')} />
              )}
              {(roles.includes('business_manager') || roles.includes('kosher_manager') || canManageContent) && (
                <MenuRow icon="restaurant-outline" label={tr("ניהול בתי עסק")} color={Colors.kosher}
                  onPress={() => openManage('ManageBusiness')} />
              )}
              {(roles.includes('kosher_manager') || roles.includes('mashgiach') || canManageContent) && (
                <MenuRow icon="shield-checkmark-outline" label={tr("ניהול כשרות")} color={Colors.success}
                  onPress={() => openManage('ManageKosher')} />
              )}
              {(roles.includes('event_manager') || canManageContent) && (
                <MenuRow icon="megaphone-outline" label={tr("ניהול אירועים והודעות")} color={Colors.events}
                  badge={alerts.pendingEvents > 0 ? String(alerts.pendingEvents) : undefined}
                  onPress={() => openManage('ManageEvents',
                    alerts.pendingEvents > 0 ? { initialTab: 'pending' } : undefined)} />
              )}
              {(roles.includes('mikveh_manager') || roles.includes('mikveh_attendant') || canManageContent) && (
                <MenuRow icon="water-outline" label={tr("ניהול מקוואות")} color={Colors.mikveh}
                  onPress={() => openManage('ManageMikveh')} />
              )}
              {canManageContent && (
                <MenuRow icon="gift-outline" label={tr("ניהול גמ\"חים")} color={Colors.gemachDeep}
                  badge={alerts.pendingGemachs > 0 ? String(alerts.pendingGemachs) : undefined}
                  onPress={() => openManage('ManageGemach',
                    alerts.pendingGemachs > 0 ? { initialTab: 'pending' } : undefined)} />
              )}
              {(roles.includes('eruv_manager') || canManageContent) && (
                <MenuRow icon="shield-outline" label={tr("ניהול עירוב")} color={Colors.goldDeep}
                  badge={alerts.eruvReports > 0 ? String(alerts.eruvReports) : undefined}
                  onPress={() => openManage('ManageEruv',
                    alerts.eruvReports > 0 ? { initialTab: 'reports' } : undefined)} />
              )}
              {isAdminRole && (
                <MenuRow icon="people-outline" label={tr("ניהול משתמשים")} color={Colors.danger}
                  onPress={() => openManage('UserManagement')} />
              )}
              {isAdminRole && (
                <MenuRow icon="globe-outline" label={tr("ניהול ערים")} color={Colors.primary}
                  onPress={() => openManage('ManageCities')} />
              )}
              {isAdminRole && (
                <MenuRow icon="time-outline" label={tr("ניהול זמני העיר")} color={Colors.goldDeep}
                  onPress={() => openManage('ManageZmanim')} />
              )}
              {canSeeReports(appUser) && (
                <MenuRow icon="flag-outline" label={tr("דיווחים על מידע שגוי")} color={Colors.danger}
                  badge={alerts.reports > 0 ? String(alerts.reports) : undefined}
                  onPress={() => openManage('ManageReports')} />
              )}
            </View>
          </View>
        )}

        {/* Prayer reminders */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('profile.prayerReminders')}</Text>
          <View style={styles.card}>
            {/* Master toggle */}
            <View style={styles.notifRow}>
              <Ionicons name="notifications-outline" size={20} color={Colors.primary} />
              <Text style={styles.notifLabel}>{t('profile.enableReminders')}</Text>
              <Switch
                value={enabled}
                onValueChange={setEnabled}
                trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                thumbColor={enabled ? Colors.primary : Colors.textMuted}
              />
            </View>

            {/* Expo Go limitation notice */}
            {IS_EXPO_GO && (
              <View style={styles.expoGoNotice}>
                <Ionicons name="information-circle-outline" size={16} color={Colors.gold} />
                <Text style={styles.expoGoNoticeText}>
                  {t('profile.expoGoNotice')}
                </Text>
              </View>
            )}

            {enabled && !IS_EXPO_GO && (
              <>
                {/* Favorites hint */}
                <View style={styles.favHint}>
                  <Ionicons
                    name={favoriteCount > 0 ? 'star' : 'star-outline'}
                    size={15}
                    color={favoriteCount > 0 ? Colors.goldBright : Colors.textSecondary}
                  />
                  <Text style={styles.favHintText}>
                    {favoriteCount > 0
                      ? t('profile.favReminders', { count: favoriteCount })
                      : t('profile.favHint')}
                  </Text>
                </View>

                {/* Minutes-before picker */}
                <View style={styles.notifSubSection}>
                  <Text style={styles.notifSubLabel}>{t('profile.minutesBefore')}</Text>
                  <View style={styles.minutesRow}>
                    {MINUTES_OPTIONS.map((m) => (
                      <TouchableOpacity
                        key={m}
                        style={[styles.minuteChip, notifSettings.minutesBefore === m && styles.minuteChipActive]}
                        onPress={() => setMinutesBefore(m)}
                      >
                        <Text style={[styles.minuteChipTxt, notifSettings.minutesBefore === m && styles.minuteChipTxtActive]}>
                          {m}׳
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Ring like an alarm. Routed to a second channel rather than
                    re-configuring the first one: Android freezes a channel's
                    settings once it exists. */}
                {Platform.OS === 'android' && (
                  <View style={styles.notifRow}>
                    <Ionicons name="volume-high-outline" size={20} color={Colors.primary} />
                    <View style={styles.alarmToggleText}>
                      <Text style={styles.alarmToggleTitle}>{t('profile.alarmTitle')}</Text>
                      <Text style={styles.alarmToggleHint}>
                        {t('profile.alarmHint')}
                      </Text>
                    </View>
                    <Switch
                      value={!!notifSettings.alarmSound}
                      onValueChange={setAlarmSound}
                      trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                      thumbColor={notifSettings.alarmSound ? Colors.primary : Colors.textMuted}
                    />
                  </View>
                )}

                {/* Exact-alarm opt-in. Android 14 stopped granting
                    SCHEDULE_EXACT_ALARM on install, and without it every
                    reminder above silently becomes approximate. */}
                {NEEDS_EXACT_ALARM_OPT_IN && (
                  <TouchableOpacity style={styles.exactAlarmRow} onPress={openExactAlarmSettings}>
                    <Ionicons name="alarm-outline" size={18} color={Colors.gold} />
                    <View style={styles.exactAlarmText}>
                      <Text style={styles.exactAlarmTitle}>{t('profile.exactTitle')}</Text>
                      <Text style={styles.exactAlarmBody}>
                        {t('profile.exactBody')}
                      </Text>
                    </View>
                    <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted} />
                  </TouchableOpacity>
                )}

                {/* Prayer type toggles */}
                <View style={styles.notifSubSection}>
                  <Text style={styles.notifSubLabel}>{t('profile.prayers')}</Text>
                  <View style={styles.prayerCheckRow}>
                    {(['shacharit', 'mincha', 'maariv'] as const).map((p) => {
                      const active = notifSettings.prayers.includes(p);
                      return (
                        <TouchableOpacity
                          key={p}
                          style={[styles.prayerChip, active && styles.prayerChipActive]}
                          onPress={() => togglePrayer(p)}
                        >
                          <Ionicons
                            name={active ? 'checkmark-circle' : 'ellipse-outline'}
                            size={16}
                            color={active ? Colors.white : Colors.textMuted}
                          />
                          <Text style={[styles.prayerChipTxt, active && styles.prayerChipTxtActive]}>
                            {t('profile.' + p)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </>
            )}
          </View>
        </View>

        {/* Event reminders. Separate from prayer reminders on purpose: a
            prayer needs minutes' warning, an event needs enough time to get
            ready for it. */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('profile.eventReminders')}</Text>
          <View style={styles.card}>
            <View style={styles.notifSubSection}>
              <Text style={styles.notifSubLabel}>
                {t('profile.eventDefault')}
              </Text>
              <View style={styles.leadRow}>
                {EVENT_LEAD_OPTIONS.map((opt) => {
                  const active = eventLeadTimes.includes(opt.minutes);
                  return (
                    <TouchableOpacity
                      key={opt.minutes}
                      style={[styles.leadChip, active && styles.leadChipActive]}
                      onPress={() => toggleEventLeadTime(opt.minutes)}
                    >
                      <Text style={[styles.leadChipTxt, active && styles.leadChipTxtActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.leadHint}>
                {t('profile.leadHint', { max: MAX_EVENT_LEAD_TIMES })}
              </Text>
            </View>
          </View>
        </View>

        {/* General settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('profile.settings')}</Text>
          <View style={styles.card}>
            <MenuRow
              icon="language-outline"
              label={t('profile.language')}
              onPress={openLanguageChoice}
              badge={LANGUAGES.find((l) => l.code === currentLang())?.native}
            />
            {!isGuest && (
              <MenuRow
                icon="person-outline"
                label={t('profile.personal')}
                onPress={openGenderChoice}
                badge={appUser?.gender ? GENDER_LABEL[appUser.gender] : t('common.notSet')}
              />
            )}
            {!isGuest && (
              <MenuRow
                icon="home-outline"
                label={t('profile.homeCity')}
                hint={t('profile.homeCityHint')}
                onPress={openHomeCityPicker}
                badge={homeCity?.name ?? '…'}
              />
            )}
          </View>
        </View>

        <CityPicker
          visible={homeCityPickerOpen}
          selectedCityId={homeCityId}
          title={t('profile.homeCity')}
          hint={t('profile.homeCityHint')}
          onSelect={handleSelectHomeCity}
          onClose={() => setHomeCityPickerOpen(false)}
        />

        {/* About. The link rows appear only once their URL is configured in
            utils/links.ts — these were previously onPress={() => {}}: buttons
            that looked live and did nothing. */}
        <View style={styles.section}>
          <View style={styles.card}>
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
            {/* Play requires an in-app deletion path for any app offering
                sign-up, and requires it to be findable — so it sits in the
                open next to the policy that describes it, not behind the
                manager gate or three levels down. Guests and demo have no
                account to delete. */}
            {!isGuest && !isDemo && (
              <MenuRow icon="trash-outline" label={t('profile.deleteAccount')} color={Colors.danger}
                onPress={() => navigation.navigate('DeleteAccount')} />
            )}
          </View>
        </View>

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
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  avatarText: { fontSize: 32, fontWeight: '800', color: Colors.primaryDark },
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
  section: {},
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md,
    overflow: 'hidden',
    ...Shadow.card,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  menuLabel: { fontSize: 15, fontWeight: '500', flex: 1 },
  menuLabelCol: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: {
    backgroundColor: Colors.border,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 11, color: Colors.textSecondary },
  // Notification settings
  notifRow:         { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  notifLabel:       { fontSize: 15, fontWeight: '500', flex: 1, color: Colors.text },
  notifSubSection:  { paddingHorizontal: Spacing.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  notifSubLabel:    { fontSize: 12, color: Colors.textSecondary, fontWeight: '700', marginBottom: 10 },
  minutesRow:       { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  minuteChip:       { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  minuteChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  minuteChipTxt:    { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  minuteChipTxtActive: { color: Colors.white },
  prayerCheckRow:   { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  prayerChip:       { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  prayerChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  prayerChipTxt:    { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  prayerChipTxtActive: { color: Colors.white },

  // Favorites hint inside notifications section
  favHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0F4FF',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  favHintText: {
    flex: 1,
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
    textAlign: 'auto',
  },

  // Expo Go notice
  expoGoNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FDF8EC',
    borderTopWidth: 1,
    borderTopColor: '#EDD98A',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  expoGoNoticeText: {
    flex: 1,
    fontSize: 12,
    color: Colors.gold,
    fontWeight: '500',
    textAlign: 'auto',
  },

  leadRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' },
  leadChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background,
  },
  leadChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  leadChipTxt: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  leadChipTxtActive: { color: '#fff' },
  leadHint: {
    fontSize: 11.5, lineHeight: 16, color: Colors.textSecondary,
    textAlign: 'auto', marginTop: 10,
  },

  alarmToggleText: { flex: 1 },
  alarmToggleTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: Colors.text,
    textAlign: 'auto',
  },
  alarmToggleHint: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    textAlign: 'auto',
    marginTop: 1,
  },

  exactAlarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FDF8EC',
    borderTopWidth: 1,
    borderTopColor: '#EDD98A',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  exactAlarmText: { flex: 1 },
  exactAlarmTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.gold,
    textAlign: 'auto',
    marginBottom: 2,
  },
  exactAlarmBody: {
    fontSize: 12,
    lineHeight: 17,
    color: Colors.textSecondary,
    textAlign: 'auto',
  },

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
