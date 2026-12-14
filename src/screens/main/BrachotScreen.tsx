import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingView, { useReadingScale } from '../../components/ReadingView';
import TileGrid from '../../components/TileGrid';
import { useKeepScreenOn } from '../../hooks/useKeepScreenOn';
import { useStoredState } from '../../hooks/useStoredState';
import { useCityId } from '../../hooks/useCityId';
import { useTodayZmanim } from '../../hooks/useTodayZmanim';
import { useAnalyticsTrack } from '../../services/analytics';
import { usePrayerFont } from '../../utils/prayerFont';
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

const isRule = (line: string) => line.startsWith('(') && line.endsWith(')');

// "Three times" and "each kind for itself" are printed small inside the line,
// as in the siddur.
const SMALL = /(\(?ג['׳] פעמים\)?:?|\((?:אם מעשר[^)]*|כָּל־מִין עַל מִינוֹ)\))/;

function withSmall(text: string, size: number) {
  return text.split(SMALL).map((part, i) => {
    if (i % 2 === 0) return part;
    const shown = part.includes('פעמים') ? '(ג׳ פעמים)' : part;
    return <Text key={i} style={[s.small, { fontSize: size }]}>{shown}</Text>;
  });
}

// ─── Pieces of the page ──────────────────────────────────────────────────────

/** A prayer's paragraphs; a line wholly in parentheses is how to say it.
 *  Today's additions are set on a tinted background, so they are not missed. */
function PrayerLines({ lines }: { lines: (string | Line)[] }) {
  const font = usePrayerFont();
  const scale = useReadingScale();
  return (
    <>
      {lines.map((l, i) => {
        if (typeof l !== 'string' && l.columns) {
          return (
            <View key={i} style={s.columns}>
              {l.columns.map((col, n) => (
                <View key={n} style={s.column}>
                  {col.head && <Text style={s.columnHead}>{col.head}</Text>}
                  <Text style={[s.columnText, font, { fontSize: 18 * scale, lineHeight: 28 * scale }]}>{col.text}</Text>
                  {col.israel && (
                    <>
                      <Text style={s.columnHead}>של ארץ ישראל:</Text>
                      <Text style={[s.columnText, font, { fontSize: 18 * scale, lineHeight: 28 * scale }]}>{col.israel}</Text>
                    </>
                  )}
                </View>
              ))}
            </View>
          );
        }
        if (typeof l !== 'string' && l.passage) {
          return (
            <View key={i} style={[s.passage, l.today && s.todayLine]}>
              {l.passage.map((p, n) => (
                <Text
                  key={n}
                  style={p.center
                    ? [s.passageDay, font, { fontSize: 23 * scale, lineHeight: 36 * scale }]
                    : [s.passageText, font, { fontSize: 21 * scale, lineHeight: 34 * scale }]}
                >
                  {withSmall(p.text, 14 * scale)}
                </Text>
              ))}
            </View>
          );
        }
        const { text, today, off } = typeof l === 'string' ? { text: l, today: false, off: false } : l;
        if (text.startsWith('## ')) {
          return <Text key={i} style={[s.heading, { fontSize: 16 * scale }]}>{text.slice(3)}</Text>;
        }
        return (
          <Text
            key={i}
            style={[
              isRule(text)
                ? [s.rubric, { fontSize: 13 * scale, lineHeight: 20 * scale }]
                : [s.prayer, font, { fontSize: 21 * scale, lineHeight: 34 * scale }],
              off && [s.offLine, { fontSize: (isRule(text) ? 12.5 : 17) * scale, lineHeight: (isRule(text) ? 19 : 27) * scale }],
              today && s.todayLine,
            ]}
          >
            {isRule(text) ? text : withSmall(text, 14 * scale)}
          </Text>
        );
      })}
    </>
  );
}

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
function ReadingPage({ lines, children }: { lines: (string | Line)[]; children?: React.ReactNode }) {
  return (
    <ReadingView accent={ACCENT} contentContainerStyle={s.list}>
      {children}
      <View style={s.partBody}><PrayerLines lines={lines} /></View>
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
                <Text style={[s.shortText, font]}>{`${OPENING} ${ending}:`}</Text>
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
  | 'birkat' | 'meein' | 'nefashot' | 'short' | 'morning' | 'derech' | 'bedtime' | 'maaser' | 'more';

/** The long ones, whose body fills the screen and scrolls itself. */
const READING: SectionKey[] = ['birkat', 'morning', 'bedtime'];

export default function BrachotScreen() {
  useAnalyticsTrack('brachot');
  useKeepScreenOn('brachot');
  const navigation = useNavigation<any>();
  // With no section this is the list; with one, that section's own screen.
  const section = (useRoute().params as { section?: SectionKey } | undefined)?.section;
  const openSection = (key: SectionKey) => navigation.push('Brachot', { section: key });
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

  const SECTIONS: { key: SectionKey; icon: keyof typeof Ionicons.glyphMap; title: string; hint: string; body: () => React.ReactNode }[] = [
    {
      key: 'birkat', icon: 'restaurant-outline', title: tr("ברכת המזון"), hint: tr("עם תוספות היום, ובזימון"),
      body: () => <BirkatHamazon nusach={nusach} today={today} />,
    },
    {
      key: 'meein', icon: 'wine-outline', title: tr("ברכה מעין שלוש"), hint: tr("על המחיה, על הגפן ועל העץ"),
      body: () => <MeeinShalosh nusach={nusach} today={today} />,
    },
    {
      key: 'nefashot', icon: 'leaf-outline', title: tr("בורא נפשות"), hint: tr("ברכה אחרונה על כל השאר"),
      body: () => <PrayerLines lines={TEXTS.nefashot[nusach]} />,
    },
    {
      key: 'short', icon: 'sparkles-outline', title: tr("ברכות הנהנין, הריח והראייה"), hint: tr("לפני האכילה, ריח, ברק ורעם, קשת ועוד"),
      body: () => <ShortBlessings nusach={nusach} />,
    },
    {
      key: 'morning', icon: 'water-outline', title: tr("ברכות השחר"), hint: tr("נטילת ידיים, אשר יצר וברכות התורה"),
      body: () => <ReadingPage lines={TEXTS.morning[nusach]} />,
    },
    {
      key: 'derech', icon: 'car-outline', title: tr("תפילת הדרך"), hint: tr("ביציאה לדרך מחוץ לעיר"),
      body: () => <PrayerLines lines={TEXTS.derech[nusach]} />,
    },
    {
      key: 'bedtime', icon: 'moon-outline', title: tr("קריאת שמע על המיטה"), hint: tr("לפני השינה"),
      body: () => <ReadingPage lines={bedtimeLines(nusach, now)} />,
    },
    {
      key: 'maaser', icon: 'nutrition-outline', title: tr("תרומות ומעשרות"), hint: tr("הפרשה, פדיון מעשר שני ונטע רבעי"),
      body: () => (
        <>
          <Text style={[s.note, { marginBottom: 8 }]}>{tr("לפי סידור כוונת הלב")}</Text>
          <PrayerLines lines={TEXTS.maaser} />
        </>
      ),
    },
    {
      key: 'more', icon: 'add-circle-outline', title: tr("ברכות ותפילות נוספות"), hint: tr("טבילת כלים, ברכת החמה ותפילה לנטילת תרופה"),
      body: () => (
        <>
          <Text style={[s.note, { marginBottom: 8 }]}>{tr("לפי סידור כוונת הלב")}</Text>
          <PrayerLines lines={TEXTS.more} />
        </>
      ),
    },
  ];

  const page = SECTIONS.find((p) => p.key === section);
  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title={page ? page.title : tr("ברכות ותפילות")}
        subtitle={page ? page.hint : tr("ברכת המזון, ברכות הנהנין, תפילת הדרך ועוד")}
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
              tiles={SECTIONS.map((p) => ({ key: p.key, icon: p.icon, title: p.title, onPress: () => openSection(p.key) }))}
            />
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

  todayLine: { backgroundColor: Colors.gold + '33', borderRadius: 6, paddingHorizontal: 6 },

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

  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 12 },
  column: { flex: 1 },
  columnHead: { fontSize: 12, color: Colors.textMuted, marginVertical: 2, ...RTL_TEXT },
  columnText: { color: Colors.text, ...RTL_TEXT },
  passage: { marginBottom: 12, paddingVertical: 6 },
  passageText: { color: Colors.text, ...RTL_TEXT },
  passageDay: { color: Colors.text, fontWeight: '800', textAlign: 'center', marginVertical: 6, writingDirection: 'rtl' },
  small: { fontSize: 14, color: Colors.textMuted },
  heading: { fontWeight: '800', color: ACCENT, marginTop: 14, marginBottom: 8, ...RTL_TEXT },
  offLine: { color: Colors.textMuted, marginBottom: 6 },
  prayer: { color: Colors.text, marginBottom: 12, ...RTL_TEXT },
  rubric: { fontSize: 13, lineHeight: 20, color: Colors.textMuted, marginVertical: 4, ...RTL_TEXT },

  shortGroup: { marginBottom: 18 },
  shortTitle: { fontSize: 15, fontWeight: '800', color: ACCENT, marginBottom: 10, ...RTL_TEXT },
  shortItem: { marginBottom: 12 },
  shortLabel: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginBottom: 2, ...RTL_TEXT },
  shortText: { fontSize: 19, lineHeight: 30, color: Colors.text, ...RTL_TEXT },
  note: { fontSize: 12.5, lineHeight: 19, color: Colors.textMuted, marginTop: 4, ...RTL_TEXT },

  credits: { fontSize: 11.5, color: Colors.textMuted, marginTop: 16, lineHeight: 17, ...RTL_TEXT },
});
