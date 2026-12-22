import React, { useCallback, useRef } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAnalyticsTrack } from '../../services/analytics';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  ActivityIndicator, LayoutChangeEvent,
} from 'react-native';
import ScreenHeader, { HeaderButton } from '../../components/ScreenHeader';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { formatHebrewDate } from '../../utils/hebrewDate';
import {
  minToStr, ZmanimResult, visibleZmanim, type CatalogZman,
} from '../../utils/zmanim';
import { getNextZmanKey, nextZmanCandidates, zmanRowLabel } from '../../utils/zmanimRows';
import { useResidentZmanim } from '../../hooks/useResidentZmanim';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useModule } from '../../utils/modules';
import { comingSoonAlert } from '../../components/ComingSoon';
import { useTranslation } from 'react-i18next';

const GROUP_HEADER_KEY: Partial<Record<CatalogZman['group'], string>> = {
  shma: 'zman.g_shma', night: 'zman.tzetHakochavim', shabbat: 'zman.g_shabbat',
};

function nowInMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

// ── Single full-width time row ────────────────────────────────────────────────
function TimeRow({ label, subLabel, time, isNext, isPast, withSec, roundDown, onLayout }: {
  label: string; subLabel?: string; time: number;
  isNext: boolean; isPast: boolean; withSec?: boolean;
  /** Candle lighting must not read later than it is — see minToStr. */
  roundDown?: boolean;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  return (
    <View style={[s.timeRow, isNext && s.timeRowNext, isPast && s.timeRowPast]} onLayout={onLayout}>
      <View style={s.timeRowLeft}>
        <Text style={[s.timeRowLabel, isNext && s.timeRowLabelNext]}>{label}</Text>
        {subLabel ? (
          <Text style={[s.timeRowSub, isNext && s.timeRowSubNext]}>{subLabel}</Text>
        ) : null}
      </View>
      <Text style={[s.timeRowTime, isNext && s.timeRowTimeNext, isPast && s.timeRowTimePast]}>
        {minToStr(time, withSec, roundDown ? 'down' : 'up')}
      </Text>
    </View>
  );
}

// ── Section label row ────────────────────────────────────────────────────────
function SectionRow({ label }: { label: string }) {
  return (
    <View style={s.sectionRow}>
      <View style={s.sectionLine} />
      <Text style={s.sectionLabel}>{label}</Text>
      <View style={s.sectionLine} />
    </View>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────
export default function ZmanimScreen() {
  const { t } = useTranslation();
  useAnalyticsTrack('zmanim');
  const navigation = useNavigation();
  const { zmanim, now, settings, city, locationName } = useResidentZmanim();
  const { top }  = useSafeAreaInsets();
  const methodLocked = useModule('zmanimSettings') === 'soon';

  const scrollRef   = useRef<ScrollView>(null);
  const rowLayouts  = useRef<Partial<Record<string, number>>>({});
  const svHeight    = useRef(600);

  // Scroll the next row to the vertical center of the list every time the
  // screen is focused (tab switch or back navigation) — previously this was
  // an effect keyed on [nextKey] with a separate "reset on focus" effect, but
  // resetting the guard on focus doesn't itself re-run an effect whose
  // dependency (nextKey) hasn't changed, so re-entering the screen without
  // the "next" zman changing left the list unscrolled. useFocusEffect's own
  // callback already re-runs on every focus, so it can just own this outright.
  // What residents see is the city manager's choice (City.zmanimShown); the
  // "next" highlight only considers rows actually on screen, and never the
  // Shabbat ones, as before.
  const visible   = visibleZmanim(settings, city);
  const hasVatikin = !!(zmanim && zmanim.netzVatikin > 0);
  const nextKey = zmanim ? getNextZmanKey(zmanim, nextZmanCandidates(visible, zmanim)) : null;
  useFocusEffect(useCallback(() => {
    if (!nextKey) return;
    // Wait for onLayout callbacks to fire before reading rowLayouts
    const timer = setTimeout(() => {
      const y = rowLayouts.current[nextKey];
      if (y == null) return;
      scrollRef.current?.scrollTo({
        y: Math.max(0, y - svHeight.current / 2 + 26),
        animated: true,
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [nextKey]));

  const today      = now;

  function isNext(key: keyof ZmanimResult) { return nextKey === key; }
  function isPast(key: keyof ZmanimResult) {
    if (!zmanim) return false;
    const t = zmanim[key] as number;
    return t > 0 && t < nowInMinutes() && !isNext(key);
  }

  return (
    <View style={s.root}>
      <ScreenHeader
        color={Colors.primary}
        title={t('zman.screenTitle')}
        subtitle={locationName}
        subtitleIcon="location-outline"
        actions={
          /* While the method is locked the gear still shows, and explains why
              the method can't be changed yet. */
          <HeaderButton
            icon="settings-outline"
            label={t('zman.settingsBtn')}
            onPress={() => (methodLocked
              ? comingSoonAlert(
                  t('zman.methodLockTitle'),
                  t('zman.methodLockBody'),
                )
              : navigation.navigate('ZmanimSettings' as never))}
          />
        }
      >
        {/* Date strip: one line, same as the home screen's — Hebrew date, then
            the Gregorian date as d.m.yy. */}
        <Text style={s.dateStrip} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
          {`${formatHebrewDate(today)} · ${today.getDate()}.${today.getMonth() + 1}.${String(today.getFullYear()).slice(-2)}`}
        </Text>
      </ScreenHeader>

      <ScrollView
        ref={scrollRef}
        onLayout={(e) => { svHeight.current = e.nativeEvent.layout.height; }}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      >
        {!zmanim ? (
          <ActivityIndicator color={Colors.goldMuted} style={{ marginTop: 40 }} />
        ) : (
          <>
            {visible.map((z, i, list) => {
              const key = z.key;
              // A header opens each group that has one, the first time it appears.
              const header = i === 0 || list[i - 1].group !== z.group ? (GROUP_HEADER_KEY[z.group] ? t(GROUP_HEADER_KEY[z.group]!) : undefined) : undefined;
              const isNetz = key === 'netz';
              const row = zmanRowLabel(key, z.label, settings);
              const rowKey = isNetz && hasVatikin ? 'netzVatikin' : key;
              return (
                <React.Fragment key={key}>
                  {header && <SectionRow label={header} />}
                  <TimeRow
                    label={isNetz ? (hasVatikin ? t('zman.netzVisible') : t('zman.netzLabel')) : row.label}
                    subLabel={row.subLabel}
                    time={isNetz && hasVatikin ? zmanim.netzVatikin : (zmanim[key] as number)}
                    isNext={isNext(rowKey)}
                    isPast={isPast(rowKey)}
                    withSec={key === 'netz' || key === 'shkia'}
                    roundDown={key === 'candleLighting'}
                    onLayout={(e) => {
                      const y = e.nativeEvent.layout.y;
                      rowLayouts.current[key] = y;
                      if (isNetz) rowLayouts.current['netzVatikin'] = y;
                    }}
                  />
                </React.Fragment>
              );
            })}

            {!!city?.zmanimNote && (
              <Text style={{ fontSize: 12, color: Colors.textMuted, textAlign: 'center', marginTop: 16, paddingHorizontal: Spacing.md }}>
                {city.zmanimNote}
              </Text>
            )}
          </>
        )}
      </ScrollView>

    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },

  // Header
  dateStrip: { fontSize: 14, fontWeight: '700', color: Colors.white, marginTop: Spacing.sm },

  // List
  list: { padding: Spacing.sm, gap: 6, paddingBottom: 32 },

  // Section label
  sectionRow:   { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 2 },
  sectionLine:  { flex: 1, height: 1, backgroundColor: Colors.border },
  sectionLabel: { fontSize: 11, color: Colors.textMuted, fontWeight: '600' },

  // Full-width time row
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: Colors.border,
    elevation: 1,
  },
  timeRowNext:     { backgroundColor: Colors.primaryDark, borderColor: Colors.goldMuted, borderWidth: 2 },
  timeRowPast:     { opacity: 0.38 },
  timeRowLeft:     { flex: 1, marginRight: 12 },
  timeRowLabel:    { fontSize: 14, color: Colors.textSecondary, fontWeight: '600' },
  timeRowLabelNext:{ color: Colors.goldBright },
  timeRowSub:      { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  timeRowSubNext:  { color: Colors.goldBright },
  timeRowTime:     { fontSize: 22, fontWeight: '800', color: Colors.text, fontVariant: ['tabular-nums'] },
  timeRowTimeSec:  { fontSize: 17 },
  timeRowTimeNext: { color: Colors.white },
  timeRowTimePast: { color: Colors.text },

});
