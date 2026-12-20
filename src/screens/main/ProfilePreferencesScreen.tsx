import React, { useState } from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MenuRow, Section, ProfileSubScreen } from '../../components/ProfileParts';
import DaysSlider from '../../components/DaysSlider';
import HomeCardsSheet from '../../components/home/HomeCardsSheet';
import { useHomeCards } from '../../hooks/useHomeCards';
import { HOME_CARDS, HomeCardId, QuickCardId, SEASONAL_PREF, addHomeCard } from '../../utils/homeCards';
import { useModules, isOffered, isComingSoon } from '../../utils/modules';
import { DEFAULT_PREFERENCES, usePreferences } from '../../context/PreferencesContext';
import { useZmanimSettings } from '../../context/ZmanimSettingsContext';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const QUICK_CARDS: QuickCardId[] = ['PrayerTimes', 'Brachot', 'Synagogues', 'Shiurim', 'Zmanim'];

/** A switch, with anything in `children` drawn between the label and it. */
function ToggleRow({ label, hint, value, onChange, children }: {
  label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; children?: React.ReactNode;
}) {
  return (
    <View style={s.row}>
      <View style={children !== undefined ? s.fixedCol : s.col}>
        <Text style={s.label}>{label}</Text>
        {!!hint && <Text style={s.hint}>{hint}</Text>}
      </View>
      {children !== undefined && (children || <View style={s.col} />)}
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: Colors.border, true: Colors.primaryLight }}
        thumbColor={value ? Colors.primary : Colors.textMuted}
      />
    </View>
  );
}

const before = (n: number) =>
  n === 0 ? tr("רק באותו יום") : n === 1 ? tr("מיום לפני") : tr("מ-{{n}} ימים לפני", { n });
// Counted from Friday, so six days before is already motzaei Shabbat.
const beforeShabbat = (n: number) => (n >= 6 ? tr("כל השבוע") : n === 0 ? tr("רק ביום שישי") : before(n));

/** A home card: its switch, and while it is on, how early it appears. */
function CardRow({ label, on, days, describe = before, onToggle, onDays }: {
  label: string; on: boolean; days: number; describe?: (n: number) => string;
  onToggle: (v: boolean) => void; onDays: (n: number) => void;
}) {
  return (
    <ToggleRow label={label} value={on} onChange={onToggle}>
      {on && <DaysSlider value={Math.min(7, days)} label={label} describe={describe} onChange={onDays} />}
    </ToggleRow>
  );
}

/** What the resident sees: which minyanim, which home cards and how early. */
export default function ProfilePreferencesScreen() {
  const navigation = useNavigation<any>();
  const { prefs, setPreferences } = usePreferences();
  const { settings } = useZmanimSettings();
  const modules = useModules();
  const { cards, save } = useHomeCards();
  const [arranging, setArranging] = useState(false);
  // A module the city holds back offers no card, here as on the home screen.
  const offered = QUICK_CARDS.filter((id) => id === 'Brachot' || (isOffered(modules, id) && !isComingSoon(modules, id)));
  const available: HomeCardId[] = [...offered, ...(Object.keys(SEASONAL_PREF) as HomeCardId[])];
  // Falls back to the value chosen back when this lived in the zmanim settings.
  const fastDays = prefs.fastDays ?? settings.taanisLookAheadDays ?? 1;

  return (
    <ProfileSubScreen title={tr("העדפות")}>
      <Section title={tr("מניינים")}>
        <ToggleRow label={tr("הצגת מניינים זמניים")} hint={tr("בבתי כנסת מועדפים יוצגו תמיד")}
          value={prefs.temporaryMinyanim} onChange={(v) => setPreferences({ temporaryMinyanim: v })} />
        <ToggleRow label={tr("הצגת מניינים בבתי אבלים")}
          value={prefs.shivaMinyanim} onChange={(v) => setPreferences({ shivaMinyanim: v })} />
      </Section>

      <Section title={tr("כרטיסים קבועים")}>
        {!!cards && offered.map((id) => (
          <ToggleRow key={id} label={HOME_CARDS[id].title} value={cards.includes(id)}
            onChange={(on) => save(on ? addHomeCard(cards, id) : cards.filter((c) => c !== id))} />
        ))}
      </Section>

      <Section title={tr("שבת ומועדים")}>
        <Text style={s.explain}>{tr("כמה ימים מראש להציג")}</Text>
        <CardRow label={tr("שבת")} on={prefs.shabbatCard} days={prefs.shabbatDays} describe={beforeShabbat}
          onToggle={(v) => setPreferences(v ? { shabbatCard: v, shabbatDays: DEFAULT_PREFERENCES.shabbatDays } : { shabbatCard: v })}
          onDays={(n) => setPreferences({ shabbatDays: n })} />
        <CardRow label={tr("חגים")} on={prefs.yomTovCard} days={prefs.yomTovDays}
          onToggle={(v) => setPreferences(v ? { yomTovCard: v, yomTovDays: DEFAULT_PREFERENCES.yomTovDays } : { yomTovCard: v })}
          onDays={(n) => setPreferences({ yomTovDays: n })} />
        <CardRow label={tr("צומות")} on={prefs.fastCard} days={fastDays}
          onToggle={(v) => setPreferences(v ? { fastCard: v, fastDays: 1 } : { fastCard: v })}
          onDays={(n) => setPreferences({ fastDays: n })} />
        <CardRow label={tr("חנוכה")} on={prefs.hanukkahCard} days={prefs.hanukkahDays}
          onToggle={(v) => setPreferences(v ? { hanukkahCard: v, hanukkahDays: DEFAULT_PREFERENCES.hanukkahDays } : { hanukkahCard: v })}
          onDays={(n) => setPreferences({ hanukkahDays: n })} />
        <ToggleRow label={tr("סליחות")} value={prefs.selichotCard} onChange={(v) => setPreferences({ selichotCard: v })} />
        <ToggleRow label={tr("ספירת העומר")} value={prefs.omerCard} onChange={(v) => setPreferences({ omerCard: v })} />
      </Section>

      <Section>
        {!!cards && (
          <MenuRow icon="swap-vertical-outline" label={tr("סדר הכרטיסים")} onPress={() => setArranging(true)} />
        )}
        <MenuRow icon="time-outline" label={tr("שיטת הזמנים")} onPress={() => navigation.navigate('ZmanimSettings')} />
      </Section>
      <HomeCardsSheet
        target={arranging ? 'all' : null}
        cards={cards ?? []}
        available={available}
        onChange={save}
        onClose={() => setArranging(false)}
      />
    </ProfileSubScreen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: 10, minHeight: 56 },
  col: { flex: 1 },
  // Wide enough for the longest card name, so the bars all start in line.
  fixedCol: { width: 92 },
  label: { fontSize: 15, fontWeight: '600', color: Colors.text },
  hint: { fontSize: 12.5, color: Colors.textMuted },
  explain: { fontSize: 12.5, color: Colors.textSecondary, paddingHorizontal: Spacing.md, paddingTop: 12, paddingBottom: 4 },
});
