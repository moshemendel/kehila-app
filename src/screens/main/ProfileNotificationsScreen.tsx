import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';
import { useNotifications } from '../../context/NotificationsContext';
import { useFavorites } from '../../context/FavoritesContext';
import { NEEDS_EXACT_ALARM_OPT_IN, openExactAlarmSettings } from '../../utils/exactAlarms';
import {
  DEFAULT_EVENT_LEAD_TIMES, EVENT_LEAD_OPTIONS, MAX_EVENT_LEAD_TIMES,
} from '../../utils/eventReminders';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { Section, ProfileSubScreen } from '../../components/ProfileParts';
import { fwdIcon } from '../../i18n';

const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';
const MINUTES_OPTIONS = [5, 10, 15, 20, 30];

/**
 * Prayer reminders and event reminders — the settings that used to sit in the
 * middle of the profile, between the manager buttons and the account rows.
 */
export default function ProfileNotificationsScreen() {
  const { t } = useTranslation();
  const {
    enabled, settings: notifSettings, setEnabled, setMinutesBefore, togglePrayer, setAlarmSound,
    toggleEventLeadTime,
  } = useNotifications();
  const eventLeadTimes = notifSettings.eventLeadTimes ?? DEFAULT_EVENT_LEAD_TIMES;
  const { favorites } = useFavorites();
  const favoriteCount = Object.keys(favorites ?? {}).length;

  return (
    <ProfileSubScreen title={t('profile.notifications')}>
      {/* Prayer reminders */}
      <Section title={t('profile.prayerReminders')}>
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
      </Section>

      {/* Event reminders. Separate from prayer reminders on purpose: a
          prayer needs minutes' warning, an event needs enough time to get
          ready for it. */}
      <Section title={t('profile.eventReminders')}>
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
      </Section>
    </ProfileSubScreen>
  );
}

const styles = StyleSheet.create({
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
});
