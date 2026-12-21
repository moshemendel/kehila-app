import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingView, { useReadingScale } from '../../components/ReadingView';
import TileGrid from '../../components/TileGrid';
import * as Haptics from 'expo-haptics';
import { AppAlert } from '../../components/AppAlert';
import { canPin, isShortcut, pinShortcut, toggleShortcut } from '../../utils/quickActions';
import PrayerLines from '../../components/PrayerLines';
import TefilaReader from '../../components/TefilaReader';
import TanachReader from '../../components/TanachReader';
import ShnayimMikra from '../../components/ShnayimMikra';
import { useKeepScreenOn } from '../../hooks/useKeepScreenOn';
import { useStoredState } from '../../hooks/useStoredState';
import { useCityId } from '../../hooks/useCityId';
import { useTodayZmanim } from '../../hooks/useTodayZmanim';
import { useAnalyticsTrack } from '../../services/analytics';
import { usePrayerFont, fontFor } from '../../utils/prayerFont';
import { halachicDay } from '../../utils/birkatAdditions';
import { formatHebrewDate } from '../../utils/hebrewDate';
import {
  dayConditions, dayNames, dayReminders, composeMarked, composeMeein, Part, MeeinPieces, Line,
} from '../../utils/brachotDay';
import TEXTS from '../../data/brachot.json';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/**
 * Blessings and prayers said outside the synagogue: Birkat HaMazon and the
 * other blessings after food, the short blessings, Asher Yatzar, Tefilat
 * HaDerech and the bedtime Shema — in Ashkenaz or the Eastern communities'
 * wording. The texts are in Hebrew in every language of the app.
 *
 * Birkat HaMazon and Me'ein Shalosh are printed whole, as in a siddur, with
 * nothing to choose: the Hebrew day's additions are highlighted (the day turns
 * at the city's sunset) and another day's are left out.
 */

type Nusach = 'ashkenaz' | 'edot';
const NUSACH_LABELS: [Nusach, string][] = [['ashkenaz', 'אשכנז'], ['edot', 'ספרדים ועדות המזרח']];

const ACCENT = Colors.primary;
// Forced RTL: see the note in MourningStudyScreen — no textAlign on Text.
const RTL_TEXT = { writingDirection: 'rtl' as const };

// ─── Pieces of the page ──────────────────────────────────────────────────────

function Chips<K extends string>({ options, value, onChange }: {
  options: [K, string][]; value: K; onChange: (k: K) => void;
}) {
  return (
    <View style={s.chipRow}>
      {options.map(([k, label]) => (
        <TouchableOpacity
          key={k} style={[s.chip, value === k && s.chipOn]} onPress={() => onChange(k)}
          activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: value === k }}
        >
          <Text style={[s.chipTxt, value === k && s.chipTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{tr(label)}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** A long prayer's screen is the reading page itself: text size and auto-scroll. */
function ReadingPage({ lines, children, footer }: {
  lines: (string | Line)[]; children?: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <ReadingView accent={ACCENT} contentContainerStyle={s.list}>
      {children}
      <View style={s.partBody}><PrayerLines lines={lines} /></View>
      {footer}
    </ReadingView>
  );
}

/** `active` is what the day is; `shown` is what the texts include. */
interface Today { day: Date; active: Set<string>; shown: Set<string> }

/** Which day it is and what it adds. */
function TodayNote({ today }: { today: Today }) {
  const names = dayNames(today.active as Set<any>);
  return (
    <View style={s.todayBox}>
      <Text style={s.todayTxt}>
        {formatHebrewDate(today.day)}
        {names.length
          ? tr(" · היום {{names}}, והתוספות מודגשות.", { names: names.map((n) => tr(n)).join(', ') })
          : tr(" · היום אין תוספות.")}
      </Text>
    </View>
  );
}

// ─── The day's reminder ──────────────────────────────────────────────────────

/**
 * At the top of the screen on a day that adds to the blessings after food:
 * what to add, so it is not forgotten. Each row opens its blessing.
 */
function DayReminder({ today, early, onOpen }: { today: Today; early: string | null; onOpen: (k: 'birkat' | 'meein') => void }) {
  const r = dayReminders(today.active as Set<any>);
  // A meal begun before sunset is blessed by the day it began (Shulchan Aruch
  // 188:10, 695:3): after sunset, say so.
  const earlyText = early && tr("התחלתם לאכול לפני השקיעה? מוסיפים גם את תוספות {{names}}.", { names: early });
  if (!r.birkat.length && !r.meein.length) {
    return earlyText ? <View style={s.reminder}><Text style={s.earlyTxt}>{earlyText}</Text></View> : null;
  }
  const names = dayNames(today.active as Set<any>).map((n) => tr(n)).join(', ');
  const rows: ['birkat' | 'meein', string, string[]][] = [
    ['birkat', tr("בברכת המזון"), r.birkat],
    ['meein', tr("בברכה מעין שלוש"), r.meein],
  ];
  return (
    <View style={s.reminder} accessibilityRole="alert">
      <View style={s.reminderHead}>
        <Ionicons name="alert-circle" size={22} color={Colors.white} />
        <Text style={s.reminderTitle}>{tr("היום {{names}} — לא לשכוח להוסיף:", { names })}</Text>
      </View>
      {rows.filter(([, , items]) => items.length).map(([key, label, items]) => (
        <TouchableOpacity
          key={key} style={s.reminderRow} onPress={() => onOpen(key)} activeOpacity={0.8} accessibilityRole="button"
        >
          <Text style={s.reminderLabel}>{label}</Text>
          {items.map((it) => <Text key={it} style={s.reminderItem}>{`• ${it}`}</Text>)}
        </TouchableOpacity>
      ))}
    </View>
  );
}

// ─── The sections ────────────────────────────────────────────────────────────

function BirkatHamazon({ nusach, today }: { nusach: Nusach; today: Today }) {
  // Zimun is always on the page: its own first line says when it is said.
  const lines = composeMarked(TEXTS.birkat[nusach] as Part[], new Set([...today.shown, 'zimun']));
  return <ReadingPage lines={lines}><TodayNote today={today} /></ReadingPage>;
}

function MeeinShalosh({ nusach, today }: { nusach: Nusach; today: Today }) {
  const lines = composeMeein(TEXTS.meein[nusach] as MeeinPieces, today.shown);
  return (
    <View>
      <TodayNote today={today} />
      <PrayerLines lines={lines} />
    </View>
  );
}

/** The bedtime Shema, with Ana BeKoach whole and then the line of this night:
 *  Jewish nights belong to the day that follows them. */
function bedtimeLines(nusach: Nusach, now: Date): (string | Line)[] {
  const night = now.getHours() < 5 ? now.getDay() : (now.getDay() + 1) % 7;
  const ana = TEXTS.anaBekoach;
  return (TEXTS.bedtime[nusach] as string[]).flatMap((line): (string | Line)[] => line !== '{ana}' ? [line] : [
    { text: '', today: false, off: false, passage: ana.map((text) => ({ text, center: false })) },
    `(הפסוק של הלילה, ליל ${'אבגדהוז'[night]}׳:)`,
    { text: `${ana[night]} (ג' פעמים)`, today: true, off: false },
  ]);
}

const OPENING = 'בָּרוּךְ אַתָּה יְהֹוָה, אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם,';

interface ShortItem { label: string; ending: string; ashkenaz?: string }

function ShortBlessings({ nusach }: { nusach: Nusach }) {
  const font = usePrayerFont();
  return (
    <View>
      {(TEXTS.short as { title: string; items: ShortItem[] }[]).map((group) => (
        <View key={group.title} style={s.shortGroup}>
          <Text style={s.shortTitle}>{tr(group.title)}</Text>
          {group.items.map((it) => {
            const ending = (nusach === 'ashkenaz' && it.ashkenaz) || it.ending;
            return (
              <View key={it.label} style={s.shortItem}>
                <Text style={s.shortLabel}>{tr(it.label)}</Text>
                <Text style={[s.shortText, fontFor(ending, font)]}>{`${OPENING} ${ending}:`}</Text>
              </View>
            );
          })}
          {group.title === 'לפני האכילה' && (
            <Text style={s.note}>
              {tr("ברכה אחרונה: אחרי לחם — ברכת המזון; אחרי מזונות, יין ופירות משבעת המינים — ברכה מעין שלוש; אחרי כל השאר — בורא נפשות.")}
            </Text>
          )}
        </View>
      ))}
      <Text style={s.note}>{tr("הרשימה לצורך התמצאות בלבד ואינה פסק הלכה. בשאלה למעשה פנו לרב.")}</Text>
    </View>
  );
}

// ─── The screen ──────────────────────────────────────────────────────────────

type SectionKey =
  | 'tefilot' | 'tanach' | 'shnayim' | 'birkat' | 'meein' | 'nefashot' | 'short' | 'morning' | 'derech' | 'bedtime' | 'maaser' | 'more';

/** The long ones, whose body fills the screen and scrolls itself. */
const READING: SectionKey[] = ['tefilot', 'tanach', 'shnayim', 'birkat', 'morning', 'bedtime'];

export default function BrachotScreen() {
  useAnalyticsTrack('brachot');
  useKeepScreenOn('brachot');
  const navigation = useNavigation<any>();
  // With no section this is the list; with one, that section's own screen.
  const params = useRoute().params as { section?: SectionKey; service?: 'shacharit' } | undefined;
  const section = params?.section;
  const openSection = (key: SectionKey) => navigation.push('Brachot', { section: key });

  async function shortcutMenu(key: SectionKey, title: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const has = await isShortcut(key);
    AppAlert.alert(title, undefined, [
      {
        text: has ? tr("הסרה מקיצורי האפליקציה") : tr("הוספה לקיצורי האפליקציה"),
        onPress: async () => {
          if (!await toggleShortcut(key)) {
            AppAlert.alert(tr("אפשר עד ארבעה קיצורים"), tr("הסירו קיצור אחד ונסו שוב."));
          }
        },
      },
      ...(canPin() ? [{ text: tr("הוספה למסך הבית של הטלפון"), onPress: () => pinShortcut(key) }] : []),
      { text: tr("ביטול"), style: 'cancel' as const },
    ]);
  }
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const zmanim = useTodayZmanim(cityId);
  const [nusach, setNusach] = useStoredState<Nusach>('brachot.nusach', 'edot');

  const now = new Date();
  const day = halachicDay(now, zmanim?.shkia);
  const afterSunset = day.getDate() !== now.getDate();
  const prevDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, 12);
  const prevActive = dayConditions(prevDay) as Set<string>;
  const curActive = dayConditions(day) as Set<string>;
  const count = (a: Set<string>) => { const r = dayReminders(a as Set<any>); return r.birkat.length + r.meein.length; };
  // Only out of a day with additions into one without: when both days add, the
  // ruling varies.
  const early = afterSunset && count(prevActive) > 0 && count(curActive) === 0
    ? dayNames(prevActive as Set<any>).map((n) => tr(n)).join(', ')
    : null;
  // The reminder sends to the ended day's additions too, so keep them on the page.
  const today: Today = { day, active: curActive, shown: early ? new Set([...curActive, ...prevActive]) : curActive };

  const SECTIONS: { key: SectionKey; icon: keyof typeof Ionicons.glyphMap; image?: ImageSourcePropType; title: string; hint: string; body: () => React.ReactNode }[] = [
    {
      key: 'morning', image: require('../../../assets/images/siddur/morning.png'), icon: 'water-outline', title: tr("ברכות השחר"), hint: tr("נטילת ידיים, אשר יצר וברכות התורה"),
      body: () => (
        <ReadingPage
          lines={TEXTS.morning[nusach]}
          footer={(
            // Replaced, not pushed: back from the prayer returns to the siddur.
            <TouchableOpacity
              style={s.next} activeOpacity={0.75} accessibilityRole="button"
              onPress={() => navigation.replace('Brachot', { section: 'tefilot', service: 'shacharit' })}
            >
              <Text style={s.nextTxt}>{tr("לתפילת שחרית")}</Text>
            </TouchableOpacity>
          )}
        />
      ),
    },
    {
      key: 'tefilot', image: require('../../../assets/images/siddur/tefilot.png'), icon: 'book-outline', title: tr("תפילות"), hint: tr("תפילת היום וכל הסידור"),
      body: () => <TefilaReader nusach={nusach} onNusach={setNusach} shkia={zmanim?.shkia} start={params?.service} />,
    },
    {
      key: 'tanach', image: require('../../../assets/images/siddur/tanach.png'), icon: 'library-outline', title: tr("תנ״ך"), hint: tr("כל המקרא, עם ניקוד וטעמים"),
      body: () => <TanachReader />,
    },
    {
      key: 'shnayim', image: require('../../../assets/images/siddur/shnayim.png'), icon: 'repeat-outline', title: tr("שניים מקרא"), hint: tr("פרשת השבוע עם אונקלוס ורש״י"),
      body: () => <ShnayimMikra nusach={nusach} />,
    },
    {
      key: 'birkat', image: require('../../../assets/images/siddur/birkat.png'), icon: 'restaurant-outline', title: tr("ברכת המזון"), hint: tr("עם תוספות היום, ובזימון"),
      body: () => <BirkatHamazon nusach={nusach} today={today} />,
    },
    {
      key: 'meein', image: require('../../../assets/images/siddur/meein.png'), icon: 'wine-outline', title: tr("ברכה מעין שלוש"), hint: tr("על המחיה, על הגפן ועל העץ"),
      body: () => <MeeinShalosh nusach={nusach} today={today} />,
    },
    {
      key: 'nefashot', image: require('../../../assets/images/siddur/nefashot.png'), icon: 'leaf-outline', title: tr("בורא נפשות"), hint: tr("ברכה אחרונה על כל השאר"),
      body: () => <PrayerLines lines={TEXTS.nefashot[nusach]} />,
    },
    {
      key: 'short', image: require('../../../assets/images/siddur/short.png'), icon: 'sparkles-outline', title: tr("ברכות הנהנין, הריח והראייה"), hint: tr("לפני האכילה, ריח, ברק ורעם, קשת ועוד"),
      body: () => <ShortBlessings nusach={nusach} />,
    },
    {
      key: 'derech', image: require('../../../assets/images/siddur/derech.png'), icon: 'car-outline', title: tr("תפילת הדרך"), hint: tr("ביציאה לדרך מחוץ לעיר"),
      body: () => <PrayerLines lines={TEXTS.derech[nusach]} />,
    },
    {
      key: 'maaser', image: require('../../../assets/images/siddur/maaser.png'), icon: 'nutrition-outline', title: tr("תרומות ומעשרות"), hint: tr("הפרשה, פדיון מעשר שני ונטע רבעי"),
      body: () => (
        <>
          <Text style={[s.note, { marginBottom: 8 }]}>{tr("לפי סידור כוונת הלב")}</Text>
          <PrayerLines lines={TEXTS.maaser} />
        </>
      ),
    },
    {
      key: 'more', image: require('../../../assets/images/siddur/more.png'), icon: 'add-circle-outline', title: tr("ברכות ותפילות נוספות"), hint: tr("טבילת כלים, ברכת החמה ותפילה לנטילת תרופה"),
      body: () => (
        <>
          <Text style={[s.note, { marginBottom: 8 }]}>{tr("לפי סידור כוונת הלב")}</Text>
          <PrayerLines lines={TEXTS.more} />
        </>
      ),
    },
    {
      key: 'bedtime', image: require('../../../assets/images/siddur/bedtime.png'), icon: 'moon-outline', title: tr("קריאת שמע על המיטה"), hint: tr("לפני השינה"),
      body: () => <ReadingPage lines={bedtimeLines(nusach, now)} />,
    },
  ];

  const page = SECTIONS.find((p) => p.key === section);
  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title={page ? page.title : tr("סידור")}
        subtitle={page ? page.hint : tr("תפילות, ברכת המזון, ברכות הנהנין ועוד")}
        onBack={() => navigation.goBack()}
      />
      {page && READING.includes(page.key) ? page.body() : (
      <ScrollView contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]} showsVerticalScrollIndicator={false}>
        {page ? (
          <View style={s.partBody}>{page.body()}</View>
        ) : (
          <>
            <DayReminder today={today} early={early} onOpen={openSection} />

            <View style={[s.card, { marginBottom: 12 }]}>
              <Chips options={NUSACH_LABELS} value={nusach} onChange={setNusach} />
              <Text style={s.draft}>{tr("הנוסחים טרם אושרו על ידי המועצה הדתית.")}</Text>
            </View>

            <TileGrid
              color={ACCENT}
              tiles={SECTIONS.map((p) => ({ key: p.key, icon: p.icon, image: p.image, title: p.title, onPress: () => openSection(p.key), onLongPress: () => shortcutMenu(p.key, p.title) }))}
            />
            <Text style={s.draft}>{tr("לחיצה ארוכה על כרטיס מוסיפה קיצור דרך.")}</Text>
          </>
        )}

        <Text style={s.credits}>{tr("מקורות הנוסח:")}{' '}{TEXTS.sources[nusach]}</Text>
      </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  card: { ...CardShell },

  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 8,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border,
  },
  chipOn: { borderColor: ACCENT, backgroundColor: ACCENT + '18' },
  chipTxt: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: ACCENT, fontWeight: '800' },
  draft: { fontSize: 12.5, color: Colors.textMuted, ...RTL_TEXT },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginBottom: 8, ...RTL_TEXT },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  checkTxt: { fontSize: 14, color: Colors.text, ...RTL_TEXT },

  partBody: { ...CardShell, marginBottom: 12 },


  reminder: {
    backgroundColor: Colors.goldDeep, borderRadius: Radius.lg, padding: 14, marginBottom: 12,
  },
  reminderHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  reminderTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: Colors.white, ...RTL_TEXT },
  reminderRow: { backgroundColor: '#FFFFFF26', borderRadius: Radius.md, padding: 10, marginTop: 6 },
  reminderLabel: { fontSize: 13, fontWeight: '700', color: Colors.white, marginBottom: 2, ...RTL_TEXT },
  reminderItem: { fontSize: 17, lineHeight: 26, fontWeight: '700', color: Colors.white, ...RTL_TEXT },
  earlyTxt: { fontSize: 15, fontWeight: '700', color: Colors.white, ...RTL_TEXT },
  reminderNote: { fontSize: 12, color: '#FFFFFFCC', marginTop: 8, ...RTL_TEXT },

  todayBox: { borderWidth: 1, borderColor: ACCENT + '55', borderRadius: Radius.md, padding: 10, marginBottom: 12 },
  todayTxt: { fontSize: 13.5, lineHeight: 21, color: Colors.textSecondary, ...RTL_TEXT },


  shortGroup: { marginBottom: 18 },
  shortTitle: { fontSize: 15, fontWeight: '800', color: ACCENT, marginBottom: 10, ...RTL_TEXT },
  shortItem: { marginBottom: 12 },
  shortLabel: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginBottom: 2, ...RTL_TEXT },
  shortText: { fontSize: 19, lineHeight: 30, color: Colors.text, ...RTL_TEXT },
  note: { fontSize: 12.5, lineHeight: 19, color: Colors.textMuted, marginTop: 4, ...RTL_TEXT },

  next: { backgroundColor: ACCENT, borderRadius: Radius.full, paddingVertical: 13, alignItems: 'center', marginBottom: 16 },
  nextTxt: { fontSize: 16, fontWeight: '800', color: Colors.white },
  credits: { fontSize: 11.5, color: Colors.textMuted, marginTop: 16, lineHeight: 17, ...RTL_TEXT },
});
