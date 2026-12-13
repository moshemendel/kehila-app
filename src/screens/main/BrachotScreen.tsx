import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingModal from '../../components/ReadingModal';
import { useReadingScale } from '../../components/ReadingView';
import { useKeepScreenOn } from '../../hooks/useKeepScreenOn';
import { useStoredState } from '../../hooks/useStoredState';
import { useCityId } from '../../hooks/useCityId';
import { useTodayZmanim } from '../../hooks/useTodayZmanim';
import { useAnalyticsTrack } from '../../services/analytics';
import { usePrayerFont } from '../../utils/prayerFont';
import { halachicDay } from '../../utils/birkatAdditions';
import { formatHebrewDate } from '../../utils/hebrewDate';
import {
  dayConditions, dayNames, dayReminders, composeMarked, composeMeein, Part, Eaten, MeeinPieces, Line,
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
 * Birkat HaMazon and Me'ein Shalosh carry the Hebrew day's additions already in
 * place (the day turns at the city's sunset); every addition can also be shown
 * by hand, for a meal that began before sunset or a question of custom.
 */

type Nusach = 'ashkenaz' | 'edot';
const NUSACH_LABELS: [Nusach, string][] = [['ashkenaz', 'אשכנז'], ['edot', 'ספרדים ועדות המזרח']];

const ACCENT = Colors.primary;
// Forced RTL: see the note in MourningStudyScreen — no textAlign on Text.
const RTL_TEXT = { writingDirection: 'rtl' as const };

const isRule = (line: string) => line.startsWith('(') && line.endsWith(')');

// ─── Pieces of the page ──────────────────────────────────────────────────────

/** A prayer's paragraphs; a line wholly in parentheses is how to say it.
 *  Today's additions are set on a tinted background, so they are not missed. */
function PrayerLines({ lines }: { lines: (string | Line)[] }) {
  const font = usePrayerFont();
  const scale = useReadingScale();
  return (
    <>
      {lines.map((l, i) => {
        const { text, today } = typeof l === 'string' ? { text: l, today: false } : l;
        return (
          <Text
            key={i}
            style={[
              isRule(text)
                ? [s.rubric, { fontSize: 13 * scale, lineHeight: 20 * scale }]
                : [s.prayer, font, { fontSize: 21 * scale, lineHeight: 34 * scale }],
              today && s.todayLine,
            ]}
          >
            {text}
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

/** A prayer with a button that opens it full-screen. */
function Prayer({ title, subtitle, lines }: { title: string; subtitle: string; lines: (string | Line)[] }) {
  const [reading, setReading] = useState(false);
  return (
    <View>
      <TouchableOpacity style={s.readBtn} onPress={() => setReading(true)} activeOpacity={0.75} accessibilityRole="button">
        <Ionicons name="expand-outline" size={17} color={ACCENT} />
        <Text style={s.readBtnTxt}>{tr("קריאה במסך מלא")}</Text>
      </TouchableOpacity>
      <PrayerLines lines={lines} />
      {reading && (
        <ReadingModal accent={ACCENT} title={title} subtitle={subtitle} onClose={() => setReading(false)}>
          <View style={s.partBody}><PrayerLines lines={lines} /></View>
        </ReadingModal>
      )}
    </View>
  );
}

interface Today { day: Date; active: Set<string>; showAll: boolean; setShowAll: (v: boolean) => void }

/**
 * A meal begun before sunset is blessed by the day it began (Shulchan Aruch
 * 188:10, 695:3). After sunset, out of a day with additions into a day with
 * none, the screen offers to bless by the day that ended.
 */
interface Early { afterSunset: boolean; offer: boolean; on: boolean; set: (v: boolean) => void; names: string }

/** Which day it is and what it adds, with the switch to show every addition. */
function TodayNote({ today }: { today: Today }) {
  const names = dayNames(today.active as Set<any>);
  return (
    <View style={s.todayBox}>
      <Text style={s.todayTxt}>
        {formatHebrewDate(today.day)}
        {names.length
          ? tr(" · היום {{names}}, והתוספות מופיעות במקומן.", { names: names.map((n) => tr(n)).join(', ') })
          : tr(" · היום אין תוספות.")}
        {' '}{tr("התאריך מתחלף בשקיעה.")}
      </Text>
      <TouchableOpacity onPress={() => today.setShowAll(!today.showAll)} activeOpacity={0.75} accessibilityRole="button">
        <Text style={s.todayBtn}>{today.showAll ? tr("הצגה לפי היום בלבד") : tr("הצגת כל התוספות")}</Text>
      </TouchableOpacity>
    </View>
  );
}

// ─── The day's reminder ──────────────────────────────────────────────────────

/**
 * At the top of the screen on a day that adds to the blessings after food:
 * what to add, so it is not forgotten. Each row opens its blessing.
 */
function DayReminder({ today, early, onOpen }: { today: Today; early: Early; onOpen: (k: 'birkat' | 'meein') => void }) {
  const r = dayReminders(today.active as Set<any>);
  const switchRow = early.offer && (
    <TouchableOpacity
      style={s.earlyRow} onPress={() => early.set(!early.on)} activeOpacity={0.8}
      accessibilityRole="checkbox" accessibilityState={{ checked: early.on }}
    >
      <Ionicons name={early.on ? 'checkbox' : 'square-outline'} size={22} color={Colors.white} />
      <Text style={s.earlyTxt}>
        {tr("התחלתי לאכול לפני השקיעה ({{names}})", { names: early.names })}
      </Text>
    </TouchableOpacity>
  );
  if (!r.birkat.length && !r.meein.length) {
    // After sunset, out of a day that had additions: only the switch.
    return switchRow ? <View style={s.reminder}>{switchRow}</View> : null;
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
        <Text style={s.reminderTitle}>
          {early.on
            ? tr("הסעודה התחילה ב{{names}} — לא לשכוח להוסיף:", { names })
            : tr("היום {{names}} — לא לשכוח להוסיף:", { names })}
        </Text>
      </View>
      {rows.filter(([, , items]) => items.length).map(([key, label, items]) => (
        <TouchableOpacity
          key={key} style={s.reminderRow} onPress={() => onOpen(key)} activeOpacity={0.8} accessibilityRole="button"
        >
          <Text style={s.reminderLabel}>{label}</Text>
          {items.map((it) => <Text key={it} style={s.reminderItem}>{`• ${it}`}</Text>)}
        </TouchableOpacity>
      ))}
      {switchRow}
      <Text style={s.reminderNote}>
        {early.offer
          ? tr("סעודה שהתחילה לפני השקיעה — מברכים לפי היום שבו התחילה.")
          : early.afterSunset
            ? tr("התאריך מתחלף בשקיעה. סעודה שהתחילה לפני השקיעה — שאלו רב.")
            : tr("התאריך מתחלף בשקיעה.")}
      </Text>
    </View>
  );
}

// ─── The sections ────────────────────────────────────────────────────────────

const ZIMUN: ['alone' | 'zimun', string][] = [['alone', 'בלי זימון'], ['zimun', 'בזימון (שלושה ומעלה)']];

function BirkatHamazon({ nusach, today, subtitle }: { nusach: Nusach; today: Today; subtitle: string }) {
  const [zimun, setZimun] = useStoredState<'alone' | 'zimun'>('brachot.zimun', 'alone');
  const active = new Set(today.active);
  if (zimun === 'zimun') active.add('zimun');
  const lines = composeMarked(TEXTS.birkat[nusach] as Part[], active, today.showAll);
  return (
    <View>
      <Chips options={ZIMUN} value={zimun} onChange={setZimun} />
      <TodayNote today={today} />
      <Prayer title={tr("ברכת המזון")} subtitle={subtitle} lines={lines} />
    </View>
  );
}

const EATEN: [Eaten, string][] = [['mezonot', 'מזונות'], ['wine', 'יין'], ['fruit', 'פירות משבעת המינים']];

function MeeinShalosh({ nusach, today, subtitle }: { nusach: Nusach; today: Today; subtitle: string }) {
  const [eaten, setEaten] = useStoredState<Eaten[]>('brachot.meein.eaten', ['mezonot']);
  const [israel, setIsrael] = useStoredState<boolean>('brachot.meein.israel', true);
  const toggle = (k: Eaten) => {
    const next = eaten.includes(k) ? eaten.filter((x) => x !== k) : [...eaten, k];
    if (next.length) setEaten(next);
  };
  const lines = composeMeein(TEXTS.meein[nusach] as MeeinPieces, eaten, israel, today.active, today.showAll);
  return (
    <View>
      <Text style={s.label}>{tr("על מה מברכים? (אפשר לבחור כמה)")}</Text>
      <View style={s.chipRow}>
        {EATEN.map(([k, label]) => {
          const on = eaten.includes(k);
          return (
            <TouchableOpacity
              key={k} style={[s.chip, on && s.chipOn]} onPress={() => toggle(k)}
              activeOpacity={0.75} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
            >
              <Text style={[s.chipTxt, on && s.chipTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{tr(label)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {(eaten.includes('wine') || eaten.includes('fruit')) && (
        <TouchableOpacity
          style={s.checkRow} onPress={() => setIsrael(!israel)} activeOpacity={0.75}
          accessibilityRole="checkbox" accessibilityState={{ checked: israel }}
        >
          <Ionicons name={israel ? 'checkbox' : 'square-outline'} size={20} color={ACCENT} />
          <Text style={s.checkTxt}>{tr("היין או הפירות גדלו בארץ ישראל")}</Text>
        </TouchableOpacity>
      )}
      <TodayNote today={today} />
      <Prayer title={tr("ברכה מעין שלוש")} subtitle={subtitle} lines={lines} />
    </View>
  );
}

const OPENING = 'בָּרוּךְ אַתָּה יְהֹוָה, אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם,';
const OPENING_NO_SHEM = 'בָּרוּךְ (אַתָּה יְהֹוָה, אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם)';

interface ShortItem { label: string; ending: string; ashkenaz?: string; edotNoShem?: boolean }

function ShortBlessings({ nusach }: { nusach: Nusach }) {
  const font = usePrayerFont();
  return (
    <View>
      {(TEXTS.short as { title: string; items: ShortItem[] }[]).map((group) => (
        <View key={group.title} style={s.shortGroup}>
          <Text style={s.shortTitle}>{tr(group.title)}</Text>
          {group.items.map((it) => {
            const noShem = nusach === 'edot' && it.edotNoShem;
            const ending = (nusach === 'ashkenaz' && it.ashkenaz) || it.ending;
            return (
              <View key={it.label} style={s.shortItem}>
                <Text style={s.shortLabel}>{tr(it.label)}</Text>
                <Text style={[s.shortText, font]}>{`${noShem ? OPENING_NO_SHEM : OPENING} ${ending}:`}</Text>
                {noShem && <Text style={s.rubric}>{tr("לפי הסידור, המנהג לברך בלי שם ומלכות.")}</Text>}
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

type SectionKey = 'birkat' | 'meein' | 'nefashot' | 'short' | 'morning' | 'derech' | 'bedtime';

export default function BrachotScreen() {
  useAnalyticsTrack('brachot');
  useKeepScreenOn('brachot');
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const zmanim = useTodayZmanim(cityId);
  const [nusach, setNusach] = useStoredState<Nusach>('brachot.nusach', 'edot');
  const [open, setOpen] = useState<SectionKey | null>(null);
  const [showAll, setShowAll] = useState(false);

  const [startedEarly, setStartedEarly] = useState(false);

  const now = new Date();
  const day = halachicDay(now, zmanim?.shkia);
  const afterSunset = day.getDate() !== now.getDate();
  const prevDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, 12);
  const prevActive = dayConditions(prevDay) as Set<string>;
  const curActive = dayConditions(day) as Set<string>;
  const count = (a: Set<string>) => { const r = dayReminders(a as Set<any>); return r.birkat.length + r.meein.length; };
  // Only out of a day with additions into one without: when both days add
  // (Friday Rosh Chodesh into Shabbat, Shabbat into Rosh Chodesh) the ruling
  // varies, and the note sends to a rabbi.
  const offer = afterSunset && count(prevActive) > 0 && count(curActive) === 0;
  const useEarly = offer && startedEarly;
  const early: Early = {
    afterSunset, offer, on: useEarly, set: setStartedEarly,
    names: dayNames(prevActive as Set<any>).map((n) => tr(n)).join(', '),
  };
  const today: Today = {
    day: useEarly ? prevDay : day, active: useEarly ? prevActive : curActive, showAll, setShowAll,
  };
  const subtitle = tr("נוסח {{nusachLabel}}", { nusachLabel: tr(NUSACH_LABELS.find(([k]) => k === nusach)![1]) });

  const SECTIONS: { key: SectionKey; icon: keyof typeof Ionicons.glyphMap; title: string; hint: string; body: () => React.ReactNode }[] = [
    {
      key: 'birkat', icon: 'restaurant-outline', title: tr("ברכת המזון"), hint: tr("עם תוספות היום, ובזימון"),
      body: () => <BirkatHamazon nusach={nusach} today={today} subtitle={subtitle} />,
    },
    {
      key: 'meein', icon: 'wine-outline', title: tr("ברכה מעין שלוש"), hint: tr("על המחיה, על הגפן ועל העץ"),
      body: () => <MeeinShalosh nusach={nusach} today={today} subtitle={subtitle} />,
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
      key: 'morning', icon: 'water-outline', title: tr("נטילת ידיים, אשר יצר ואלוהי נשמה"), hint: tr("בבוקר ואחרי עשיית צרכים"),
      body: () => <PrayerLines lines={TEXTS.morning[nusach]} />,
    },
    {
      key: 'derech', icon: 'car-outline', title: tr("תפילת הדרך"), hint: tr("ביציאה לדרך מחוץ לעיר"),
      body: () => <Prayer title={tr("תפילת הדרך")} subtitle={subtitle} lines={TEXTS.derech[nusach]} />,
    },
    {
      key: 'bedtime', icon: 'moon-outline', title: tr("קריאת שמע על המיטה"), hint: tr("לפני השינה"),
      body: () => <Prayer title={tr("קריאת שמע על המיטה")} subtitle={subtitle} lines={TEXTS.bedtime[nusach]} />,
    },
  ];

  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title={tr("ברכות ותפילות")}
        subtitle={tr("ברכת המזון, ברכות הנהנין, תפילת הדרך ועוד")}
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]} showsVerticalScrollIndicator={false}>
        <DayReminder today={today} early={early} onOpen={setOpen} />

        <View style={[s.card, { marginBottom: 12 }]}>
          <Chips options={NUSACH_LABELS} value={nusach} onChange={setNusach} />
          <Text style={s.draft}>{tr("הנוסחים טרם אושרו על ידי המועצה הדתית.")}</Text>
        </View>

        {SECTIONS.map((p) => {
          const isOpen = open === p.key;
          return (
            <View key={p.key}>
              <TouchableOpacity
                style={[s.card, s.partHead, isOpen && s.partHeadOpen]}
                onPress={() => setOpen(isOpen ? null : p.key)} activeOpacity={0.7}
                accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
              >
                <Ionicons name={p.icon} size={20} color={ACCENT} />
                <View style={{ flex: 1 }}>
                  <Text style={s.partTitle}>{p.title}</Text>
                  <Text style={s.partHint}>{p.hint}</Text>
                </View>
                <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={isOpen ? ACCENT : Colors.textMuted} />
              </TouchableOpacity>
              {isOpen && <View style={s.partBody}>{p.body()}</View>}
            </View>
          );
        })}

        <Text style={s.credits}>{tr("מקורות הנוסח:")}{' '}{TEXTS.sources[nusach]}</Text>
      </ScrollView>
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

  partHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  partHeadOpen: { borderWidth: 1, borderColor: ACCENT + '66' },
  partTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, ...RTL_TEXT },
  partHint: { fontSize: 12.5, color: Colors.textMuted, marginTop: 1, ...RTL_TEXT },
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
  earlyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8,
    backgroundColor: '#FFFFFF26', borderRadius: Radius.md, padding: 10,
  },
  earlyTxt: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.white, ...RTL_TEXT },
  reminderNote: { fontSize: 12, color: '#FFFFFFCC', marginTop: 8, ...RTL_TEXT },

  todayBox: { borderWidth: 1, borderColor: ACCENT + '55', borderRadius: Radius.md, padding: 10, marginBottom: 12 },
  todayTxt: { fontSize: 13.5, lineHeight: 21, color: Colors.textSecondary, ...RTL_TEXT },
  todayBtn: { fontSize: 13.5, fontWeight: '700', color: ACCENT, marginTop: 6, ...RTL_TEXT },

  readBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: 12 },
  readBtnTxt: { fontSize: 14, fontWeight: '700', color: ACCENT },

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
