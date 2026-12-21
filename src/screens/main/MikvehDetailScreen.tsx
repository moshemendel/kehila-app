import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TouchableOpacity, Image, Linking, Dimensions,
  ActivityIndicator,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { mikvehImage } from '../../utils/mikvehImages';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import ReportListingButton from '../../components/ReportListingButton';
import EditListingButton from '../../components/EditListingButton';
import { useNavigateTo } from '../../hooks/useNavigateTo';
import { Mikveh, HoursDayKey } from '../../types';
import { holidayDay, HOLIDAY_DAY_LABEL } from '../../utils/yomtov';
import { getMikveh } from '../../services/mikvaot';
import { hoursTextForDay, hasPublishedHours, hasSeasonalHours, openStatus } from '../../utils/appointmentSlots';
import { isSummerTime, SEASON_LABEL } from '../../utils/prayerUtils';
import { useAppForegroundTick } from '../../hooks/useAppForegroundTick';
import { useAuth } from '../../context/AuthContext';
import { useTodayZmanim } from '../../hooks/useTodayZmanim';
import { useModule } from '../../utils/modules';
import { comingSoonAlert } from '../../components/ComingSoon';
import MoodImage from '../../components/MoodImage';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';

// ─── Layout constants (identical to BusinessDetailScreen) ───────────────────

const MOOD_H        = 186;
const CIRCLE_D      = 72;
const CBORDER       = 3;
const CIRCLE_OUTER  = CIRCLE_D + CBORDER * 2;
const CIRCLE_OVERLAP = CIRCLE_OUTER / 2;

// ─── Lookup tables ────────────────────────────────────────────────────────────

import { mikvehIcon, mikvehTypeLabel, mikvehAudiences, MIKVEH_FEATURES, MIKVEH_FEATURE_ICON, mikvehFeatureLabel } from '../../utils/mikveh';

const DAY_KEYS: HoursDayKey[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_HE   = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function MikvehDetailScreen() {
  const { go: navigateTo, sheet: navSheet } = useNavigateTo();
  const route           = useRoute<any>();
  const navigation      = useNavigation<any>();
  const { top, bottom } = useSafeAreaInsets();
  const { mikvehId }    = route.params as { mikvehId: string };
  const { isGuest }     = useAuth();
  // A city can take bookings offline without losing the mikveh section itself.
  const bookingSoon     = useModule('mikvehBooking') === 'soon';

  const [mikveh,  setMikveh]  = useState<Mikveh | null>(null);
  const [loading, setLoading] = useState(true);
  const todayZmanim = useTodayZmanim(mikveh?.cityId ?? '');
  const [pickedSummer, setPickedSummer] = useState<boolean | null>(null);
  useAppForegroundTick(); // re-read the clock when the app comes back

  function handleBookPress() {
    // Held back for the pilot: bookings only work once the balaniot are running
    // the other side of them, otherwise appointments go into a system nobody
    // reads. The phone number above stays — that's the working route today.
    if (bookingSoon) {
      comingSoonAlert(
        tr("קביעת תור אונליין"),
        tr("קביעת תור דרך האפליקציה תיפתח בקרוב.\nבינתיים ניתן לקבוע תור טלפונית מול המקווה."),
      );
      return;
    }
    if (isGuest) {
      Alert.alert(
        tr("נדרשת התחברות"),
        tr("כדי לקבוע תור יש להתחבר עם חשבון."),
        [
          { text: tr("ביטול"), style: 'cancel' },
          {
            text: tr("התחבר"),
            onPress: () => navigation.navigate('Auth', {
              returnTo: 'AppointmentBooking',
              returnParams: { mikvehId: mikveh!.id },
            }),
          },
        ],
      );
      return;
    }
    navigation.navigate('AppointmentBooking', { mikvehId: mikveh!.id });
  }

  useEffect(() => {
    getMikveh(mikvehId)
      .then((m) => { setMikveh(m); setLoading(false); })
      .catch(() => setLoading(false));
  }, [mikvehId]);

  // The listing's actions live in the stack header, matching SynagogueDetail —
  // one place across the app for "something is wrong here" and "I manage this".
  // Above the loading guard below, so the hook count cannot change between
  // renders.
  React.useLayoutEffect(() => {
    if (!mikveh) return;
    navigation.setOptions({
      title: mikveh.name,
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <EditListingButton
            variant="icon"
            iconColor={Colors.white}
            entityType="mikveh"
            entityId={mikveh.id}
            entityCityId={mikveh.cityId}
          />
          <ReportListingButton
            variant="icon"
            iconColor={Colors.white}
            cityId={mikveh.cityId}
            entityType="mikveh"
            entityId={mikveh.id}
            entityName={mikveh.name}
            color={Colors.mikveh}
          />
        </View>
      ),
    });
  }, [navigation, mikveh]);

  if (loading) {
    return (
      <View style={styles.loader}>
        {/* The stack header runs under the status bar, so its icons sit on
          the section colour — light, like every other headered screen. */}
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={Colors.mikveh} />
      </View>
    );
  }
  if (!mikveh) {
    return (
      <View style={styles.loader}>
        <StatusBar style="light" />
        <Ionicons name="alert-circle-outline" size={52} color={Colors.textMuted} />
        <Text style={styles.notFound}>{tr("המקווה לא נמצא")}</Text>
      </View>
    );
  }

  // ── Derived ─────────────────────────────────────────────────────────────────
  const todayIdx      = new Date().getDay();
  const todayKey      = DAY_KEYS[todayIdx];
  const todayHours    = hoursTextForDay(mikveh.hoursSchedule, todayKey, todayZmanim, undefined, new Date());
  const hoursKnown    = hasPublishedHours(mikveh);
  const summerNow     = isSummerTime();
  const seasonal      = hasSeasonalHours(mikveh.hoursSchedule);
  const shownSummer   = pickedSummer ?? summerNow;
  const isClosedToday = hoursKnown && todayHours === 'סגור';
  const status        = openStatus(mikveh, new Date(), todayZmanim);
  // Same pill as BusinessDetailScreen: open now, opens later today, or closed.
  const pill = status.kind === 'open'
      ? { text: tr("פתוח עכשיו"), box: styles.statusPillOpen, dot: styles.dotOpen, txt: styles.statusTxtOpen }
    : status.kind === 'opensLater'
      ? { text: tr("ייפתח ב-{{at}}", { at: status.at }), box: styles.statusPillLater, dot: styles.dotLater, txt: styles.statusTxtLater }
    : status.kind === 'closedForToday' || status.kind === 'closedToday'
      ? { text: tr("סגור"), box: styles.statusPillClosed, dot: styles.dotClosed, txt: styles.statusTxtClosed }
    : null;

  const allImages: string[] = [
    ...(mikveh.imageUrl ? [mikveh.imageUrl] : []),
    ...(mikveh.images ?? []),
  ].filter(Boolean);

  const moodImage   = allImages[0];
  const extraImages = allImages.slice(1, 4);
  const hasCircles  = extraImages.length > 0;

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: bottom + 32 }}
      >

        {/* ══ Main card ═══════════════════════════════════════════════════════ */}
        <View style={styles.card}>

          {/* ── Mood / cover image ──────────────────────────────────────── */}
          <View style={styles.moodWrap}>
            {moodImage ? (
              <MoodImage uri={moodImage} crop={mikveh.imageCrop} />
            ) : (
              <View style={styles.moodPlaceholder}>
                <Image source={mikvehImage(mikveh)} style={styles.moodIcon} resizeMode="contain" />
                <Text style={styles.moodTypeLabel}>
                  {tr("מקווה")}{' '}{mikvehTypeLabel(mikveh)}
                </Text>
              </View>
            )}
          </View>

          {/* ── Extra-image circles ─────────────────────────────────────── */}
          {hasCircles && (
            <View style={styles.circlesRow}>
              {extraImages.map((uri, i) => (
                <View key={i} style={styles.circleWrap}>
                  <Image source={{ uri }} style={styles.circleImg} resizeMode="cover" />
                </View>
              ))}
            </View>
          )}

          {/* ── Card body ───────────────────────────────────────────────── */}
          <View style={[styles.cardBody, hasCircles && { paddingTop: CIRCLE_OVERLAP + 12 }]}>

            {/* Name + type badge */}
            <View style={styles.nameRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.typeRow}>
                  <Ionicons name={mikvehIcon(mikveh)} size={15} color={Colors.mikveh} />
                  <Text style={styles.typeLabel}>
                    {tr("מקווה")}{' '}{mikvehTypeLabel(mikveh)}
                  </Text>
                </View>
                <Text style={styles.name}>{mikveh.name}</Text>
                {mikveh.neighborhood && (
                  <Text style={styles.neighborhood}>{mikveh.neighborhood}</Text>
                )}
              </View>

              {/* Open now / opens later / closed — none when the hours give no answer */}
              {pill && (
                <View style={[styles.statusPill, pill.box]}>
                  <View style={[styles.statusDot, pill.dot]} />
                  <Text style={[styles.statusText, pill.txt]}>{pill.text}</Text>
                </View>
              )}
            </View>

            {/* Appointment required banner */}
            {mikveh.requiresAppointment && (
              <View style={styles.apptBanner}>
                <Ionicons name="calendar-outline" size={14} color={Colors.warning} />
                <Text style={styles.apptBannerTxt}>{tr("נדרשת הזמנה מראש")}</Text>
                {mikveh.appointmentPhone && (
                  <TouchableOpacity
                    style={styles.apptPhoneBtn}
                    onPress={() => Linking.openURL(`tel:${mikveh.appointmentPhone}`)}
                  >
                    <Text style={styles.apptPhoneTxt}>{mikveh.appointmentPhone}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Address → maps */}
            <TouchableOpacity
              style={styles.metaRow}
              onPress={() => navigateTo({ latitude: mikveh.latitude, longitude: mikveh.longitude, address: mikveh.address })}
              activeOpacity={0.7}
            >
              <Ionicons name="location-outline" size={15} color={Colors.mikveh} />
              <Text style={styles.metaText}>{mikveh.address}</Text>
              <Ionicons name={fwdIcon()} size={13} color={Colors.textMuted} />
            </TouchableOpacity>

            {/* Today's hours */}
            <View style={styles.metaRow}>
              <Ionicons name="time-outline" size={15} color={Colors.textSecondary} />
              <Text style={styles.metaLabel}>{tr("שעות היום:")}</Text>
              <Text style={[
                styles.metaValue,
                !hoursKnown ? { color: Colors.textMuted } : isClosedToday && { color: Colors.danger },
              ]}>
                {!hoursKnown ? tr("לא זמינות") : isClosedToday ? tr("סגור היום") : todayHours}
              </Text>
            </View>

            {/* Phone */}
            {!!mikveh.phone && (
              <TouchableOpacity
                style={styles.metaRow}
                onPress={() => Linking.openURL(`tel:${mikveh.phone}`)}
                activeOpacity={0.7}
              >
                <Ionicons name="call-outline" size={15} color={Colors.textSecondary} />
                <Text style={[styles.metaText, { color: Colors.mikveh }]}>{mikveh.phone}</Text>
              </TouchableOpacity>
            )}

            {/* Attendants */}
            {(mikveh.contacts ?? []).filter((c) => c.name).map((c, i) => (
              <TouchableOpacity
                key={i}
                style={styles.metaRow}
                onPress={() => Linking.openURL(`tel:${c.phone}`)}
                disabled={!c.phone}
                activeOpacity={0.7}
              >
                <Ionicons name="person-outline" size={15} color={Colors.textSecondary} />
                <Text style={styles.metaLabel}>
                  {(() => { const a = mikvehAudiences(mikveh); return a.length === 1 && a[0] === 'women' ? tr("בלנית:") : a.length === 1 && a[0] === 'men' ? tr("בלן:") : tr("איש קשר:"); })()}
                </Text>
                <Text style={styles.metaValue}>{c.name}</Text>
                {!!c.phone && <Text style={[styles.metaValue, { color: Colors.mikveh }]}>{c.phone}</Text>}
              </TouchableOpacity>
            ))}

            {/* Description */}
            {!!mikveh.description && (
              <Text style={styles.description}>{mikveh.description}</Text>
            )}

            {/* Amenity tags */}
            {!!mikveh.features?.length && (
              <View style={styles.featuresRow}>
                {MIKVEH_FEATURES.filter((f) => mikveh.features!.includes(f)).map((f) => (
                  <View key={f} style={styles.featureChip}>
                    <Ionicons name={MIKVEH_FEATURE_ICON[f]} size={13} color={Colors.mikveh} />
                    <Text style={styles.featureTxt}>{mikvehFeatureLabel(f)}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Notes */}
            {!!mikveh.notes && (
              <View style={styles.notesBox}>
                <Ionicons name="information-circle-outline" size={14} color={Colors.textSecondary} />
                <Text style={styles.notesText}>{mikveh.notes}</Text>
              </View>
            )}

            {/* Action buttons */}
            <View style={styles.actionsRow}>
              {mikveh.phone && (
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => Linking.openURL(`tel:${mikveh.phone}`)}
                >
                  <Ionicons name="call-outline" size={18} color={Colors.mikveh} />
                  <Text style={styles.actionBtnTxt}>{tr("חייג")}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionBtnPrimary]}
                onPress={() => navigateTo({ latitude: mikveh.latitude, longitude: mikveh.longitude, address: mikveh.address })}
              >
                <Ionicons name="navigate" size={18} color="#fff" />
                <Text style={[styles.actionBtnTxt, { color: '#fff' }]}>{tr("ניווט")}</Text>
              </TouchableOpacity>
              {mikveh.requiresAppointment && mikveh.appointmentPhone && (
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => Linking.openURL(`tel:${mikveh.appointmentPhone}`)}
                >
                  <Ionicons name="calendar-outline" size={18} color={Colors.mikveh} />
                  <Text style={styles.actionBtnTxt}>{tr("הזמנה")}</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Online appointment booking button — always visible */}
            <TouchableOpacity
              style={[styles.bookingBtn, bookingSoon && styles.bookingBtnSoon]}
              onPress={handleBookPress}
              activeOpacity={0.85}
            >
              <Ionicons name="calendar" size={20} color="#fff" />
              <Text style={styles.bookingBtnTxt}>{tr("קביעת תור אונליין")}</Text>
              {bookingSoon ? (
                <View style={styles.bookingSoonTag}><Text style={styles.bookingSoonTxt}>{tr("בקרוב")}</Text></View>
              ) : (
                <Ionicons name={fwdIcon()} size={16} color="rgba(255,255,255,0.7)" />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Full-week opening hours ─────────────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHdr}>
            <Ionicons name="calendar-outline" size={18} color={Colors.mikveh} />
            <Text style={styles.sectionTitle}>{tr("שעות פעילות")}</Text>
          </View>
          {!hoursKnown ? (
            <View style={styles.hoursCard}>
              <Text style={[styles.hoursValue, styles.hoursClosed, { textAlign: 'center', paddingVertical: 8 }]}>
                {tr("שעות הפעילות לא פורסמו")}
              </Text>
            </View>
          ) : (
          <View style={styles.hoursCard}>
            {seasonal && (
              <View style={styles.seasonRow}>
                {[true, false].map((summer) => (
                  <TouchableOpacity
                    key={String(summer)}
                    style={[styles.seasonBtn, shownSummer === summer && styles.seasonBtnOn]}
                    onPress={() => setPickedSummer(summer)}
                  >
                    <Text style={[styles.seasonTxt, shownSummer === summer && styles.seasonTxtOn]}>
                      {summer ? SEASON_LABEL.summer : SEASON_LABEL.winter}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {([
              ...DAY_KEYS.map((key, i) => ({ key, i, label: `${tr("יום")} ${tr(DAY_HE[i])}` })),
              // Yom Tov days only get a row when the mikveh has hours set for them.
              ...(['erevChag', 'motzeiChag'] as const)
                .filter((k) => (mikveh.hoursSchedule ?? []).some((b) => b.days.includes(k)))
                .map((key, j) => ({ key, i: 7 + j, label: tr(HOLIDAY_DAY_LABEL[key]) })),
            ]).map(({ key, i, label }) => {
              // The other season's week is not "today", and today's zmanim do not apply to it.
              const current = shownSummer === summerNow;
              // On the eve or the close of a Yom Tov that row is today, not the weekday's.
              const holidayToday = holidayDay(new Date());
              const holidayHasRow = !!holidayToday && (mikveh.hoursSchedule ?? []).some((b) => b.days.includes(holidayToday));
              const isToday = current && (i < 7 ? i === todayIdx && !holidayHasRow : key === holidayToday);
              const hours   = hoursTextForDay(mikveh.hoursSchedule, key, current ? todayZmanim : null, shownSummer);
              const closed  = hours === 'סגור';
              return (
                <View key={key} style={[styles.hoursRow, isToday && styles.hoursRowToday]}>
                  <View style={styles.hoursLeft}>
                    {isToday && <View style={styles.todayDot} />}
                    <Text style={[styles.hoursDay, isToday && styles.hoursDayToday]}>
                      {label}
                    </Text>
                  </View>
                  {closed ? (
                    <Text style={[styles.hoursValue, styles.hoursClosed, isToday && styles.hoursValueToday]}>
                      {tr("סגור")}
                    </Text>
                  ) : hours.includes(',') ? (
                    <View style={{ alignItems: 'flex-start' }}>
                      {hours.split(',').map((r, i) => (
                        <Text key={i} style={[styles.hoursValue, isToday && styles.hoursValueToday]}>
                          {r.trim()}
                        </Text>
                      ))}
                    </View>
                  ) : (
                    <Text style={[styles.hoursValue, isToday && styles.hoursValueToday]}>
                      {hours}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
          )}
        </View>

      </ScrollView>

      {navSheet}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({

  container: { flex: 1, backgroundColor: Colors.background },
  seasonRow:   { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  seasonBtn:   { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border },
  seasonBtnOn: { backgroundColor: Colors.mikveh, borderColor: Colors.mikveh },
  seasonTxt:   { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  seasonTxtOn: { color: Colors.white },
  loader:    { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, gap: 12 },
  notFound:  { fontSize: 15, color: Colors.textSecondary, fontWeight: '600' },

  // ── Card ──────────────────────────────────────────────────────────────────
  card: {
    backgroundColor:  Colors.cardBackground,
    marginHorizontal: Spacing.md,
    borderRadius:     Radius.lg,
    ...Shadow.card,
    shadowOpacity: 0.13,
    elevation:     6,
    marginBottom:  Spacing.md,
  },

  // Cover photo
  moodWrap: {
    height:               MOOD_H,
    borderTopLeftRadius:  Radius.lg,
    borderTopRightRadius: Radius.lg,
    overflow:             'hidden',
    backgroundColor:      Colors.mikveh + '20',
  },
  moodIcon: { width: 96, height: 96 },
  moodPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems:     'center',
    justifyContent: 'center',
    gap:            6,
  },
  moodTypeLabel: { fontSize: 16, fontWeight: '700', color: Colors.mikveh },

  // Extra-image circles
  circlesRow: {
    position:       'absolute',
    top:            MOOD_H - CIRCLE_OVERLAP,
    left:           0,
    right:          0,
    flexDirection:  'row',
    justifyContent: 'center',
    gap:            10,
    zIndex:         10,
  },
  circleWrap: {
    width:           CIRCLE_OUTER,
    height:          CIRCLE_OUTER,
    borderRadius:    CIRCLE_OUTER / 2,
    borderWidth:     CBORDER,
    borderColor:     Colors.cardBackground,
    overflow:        'hidden',
    backgroundColor: Colors.cardBackground,
    shadowColor:     '#000',
    shadowOffset:    { width: 0, height: 2 },
    shadowOpacity:   0.22,
    shadowRadius:    4,
    elevation:       5,
  },
  circleImg: { width: CIRCLE_D, height: CIRCLE_D, borderRadius: CIRCLE_D / 2 },

  cardBody: { padding: Spacing.md },

  // ── Name / type row ───────────────────────────────────────────────────────
  nameRow:      { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginBottom: Spacing.sm },
  typeRow:      { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  typeLabel:    { fontSize: 12, color: Colors.mikveh, fontWeight: '700' },
  name:         { fontSize: 22, fontWeight: '800', color: Colors.text },
  neighborhood: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },

  // Open/closed pill
  statusPill: {
    flexDirection:     'row',
    alignItems:        'center',
    gap:               4,
    borderRadius:      Radius.full,
    paddingHorizontal: 10,
    paddingVertical:   5,
    borderWidth:       1,
    marginTop:         4,
  },
  statusPillOpen:   { backgroundColor: Colors.success + '14', borderColor: Colors.success + '50' },
  statusPillClosed: { backgroundColor: Colors.danger  + '14', borderColor: Colors.danger  + '50' },
  statusPillLater:  { backgroundColor: Colors.goldDeep + '14', borderColor: Colors.goldDeep + '50' },
  statusDot:        { width: 7, height: 7, borderRadius: 4 },
  dotOpen:          { backgroundColor: Colors.success },
  dotClosed:        { backgroundColor: Colors.danger  },
  dotLater:         { backgroundColor: Colors.goldDeep },
  statusText:       { fontSize: 12, fontWeight: '700' },
  statusTxtOpen:    { color: Colors.success },
  statusTxtClosed:  { color: Colors.danger  },
  statusTxtLater:   { color: Colors.goldDeep },

  // Appointment banner
  apptBanner: {
    flexDirection:     'row',
    alignItems:        'center',
    gap:               6,
    backgroundColor:   Colors.warning + '15',
    borderRadius:      Radius.sm,
    borderWidth:       1,
    borderColor:       Colors.warning + '50',
    paddingHorizontal: Spacing.sm,
    paddingVertical:   8,
    marginBottom:      Spacing.sm,
    flexWrap:          'wrap',
  },
  apptBannerTxt: { flex: 1, fontSize: 13, color: Colors.warning, fontWeight: '600' },
  apptPhoneBtn:  { backgroundColor: Colors.warning, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  apptPhoneTxt:  { fontSize: 12, color: '#fff', fontWeight: '700' },

  // Meta rows
  metaRow: {
    flexDirection:     'row',
    alignItems:        'center',
    gap:               6,
    paddingVertical:   5,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  metaText:  { flex: 1, fontSize: 13, color: Colors.textSecondary },
  metaLabel: { fontSize: 13, color: Colors.textSecondary, fontWeight: '600' },
  metaValue: { fontSize: 13, color: Colors.text, fontWeight: '600', flex: 1 },

  description: {
    fontSize:    13,
    color:       Colors.textSecondary,
    lineHeight:  20,
    marginTop:   Spacing.sm,
  },

  featuresRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: Spacing.sm },
  featureChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.mikveh + '55', backgroundColor: Colors.mikveh + '14',
    paddingHorizontal: 10, paddingVertical: 4,
  },
  featureTxt: { fontSize: 12, fontWeight: '700', color: Colors.mikveh },

  notesBox: {
    flexDirection:   'row',
    alignItems:      'flex-start',
    gap:             6,
    backgroundColor: Colors.accentLight,
    borderRadius:    Radius.sm,
    padding:         Spacing.sm,
    marginTop:       Spacing.sm,
  },
  notesText: { flex: 1, fontSize: 13, color: Colors.primaryDark, lineHeight: 18 },

  // Action buttons
  actionsRow: {
    flexDirection: 'row',
    gap:           Spacing.sm,
    marginTop:     Spacing.md,
    flexWrap:      'wrap',
  },
  actionBtn: {
    flex:            1,
    flexDirection:   'row',
    alignItems:      'center',
    justifyContent:  'center',
    gap:             6,
    paddingVertical: 10,
    borderRadius:    Radius.md,
    borderWidth:     1.5,
    borderColor:     Colors.mikveh,
    backgroundColor: Colors.mikveh + '0D',
    minWidth:        80,
  },
  actionBtnPrimary: { backgroundColor: Colors.mikveh, borderColor: Colors.mikveh },
  actionBtnTxt:     { fontSize: 14, fontWeight: '700', color: Colors.mikveh },

  bookingBtnSoon: { opacity: 0.55 },
  bookingSoonTag: {
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)',
    borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 1,
  },
  bookingSoonTxt: { fontSize: 10, fontWeight: '800', color: '#fff' },
  bookingBtn: {
    flexDirection:   'row',
    alignItems:      'center',
    justifyContent:  'center',
    gap:             8,
    backgroundColor: Colors.mikveh,
    borderRadius:    Radius.md,
    paddingVertical: 14,
    marginTop:       Spacing.sm,
  },
  bookingBtnTxt: { fontSize: 16, fontWeight: '800', color: '#fff', flex: 1, textAlign: 'center' },

  // ── Sections ──────────────────────────────────────────────────────────────
  section: { marginHorizontal: Spacing.md, marginBottom: Spacing.lg },
  sectionHdr: {
    flexDirection: 'row',
    alignItems:    'center',
    gap:           6,
    marginBottom:  Spacing.sm,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, flex: 1 },

  // ── Hours card ────────────────────────────────────────────────────────────
  hoursCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius:    Radius.md,
    overflow:        'hidden',
    ...Shadow.card,
  },
  hoursRow: {
    flexDirection:     'row',
    alignItems:        'center',
    paddingHorizontal: Spacing.md,
    paddingVertical:   11,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  hoursRowToday:   { backgroundColor: Colors.mikveh + '0F' },
  hoursLeft:       { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  todayDot:        { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.mikveh },
  hoursDay:        { fontSize: 14, color: Colors.textSecondary, fontWeight: '500' },
  hoursDayToday:   { color: Colors.mikveh, fontWeight: '700' },
  hoursValue:      { fontSize: 14, color: Colors.text, fontWeight: '600', textAlign: 'left' },
  hoursValueToday: { color: Colors.mikveh, fontWeight: '700' },
  hoursClosed:     { color: Colors.textMuted },
});
