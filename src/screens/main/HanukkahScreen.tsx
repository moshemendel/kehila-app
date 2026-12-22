import React, { useRef, useState } from 'react';
import JustifiedText from '../../components/JustifiedText';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingModal from '../../components/ReadingModal';
import RepeatedReading from '../../components/RepeatedReading';
import MenorahPsalm from '../../components/MenorahPsalm';
import { useReadingScale } from '../../components/ReadingView';
import { useKeepScreenOn } from '../../hooks/useKeepScreenOn';
import { useStoredState } from '../../hooks/useStoredState';
import { useAnalyticsTrack } from '../../services/analytics';
import { usePrayerFont } from '../../utils/prayerFont';
import { hebrewDayLabel } from '../../utils/aveilut';
import { hanukkahHeadline, hanukkahShabbatNote } from '../../utils/hanukkah';
import { useHanukkahStatus } from '../../hooks/useHanukkahStatus';
import { HANUKKAH_CUSTOMS, HANUKKAH_CUSTOMS_SOURCE, HanukkahNusach } from '../../data/hanukkahCustoms';
import TEXTS from '../../data/hanukkah.json';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const ACCENT = Colors.goldDeep;
/** How many times ויהי נועם and Psalm 91 are said, by those who do. */
const VIHI_NOAM_TIMES = 7;

// Forced RTL: see the note in MourningStudyScreen — no textAlign on Text.
const RTL_TEXT = { writingDirection: 'rtl' as const };

const NUSACH_LABELS: [HanukkahNusach, string][] = [['ashkenaz', 'אשכנז'], ['edot', 'ספרדים ועדות המזרח']];

// ─── Pieces of the page ──────────────────────────────────────────────────────

function Prose({ children }: { children: string }) {
  const font = usePrayerFont();
  const scale = useReadingScale();
  return <JustifiedText style={[s.prose, font, { fontSize: 21 * scale, lineHeight: 34 * scale }]}>{children}</JustifiedText>;
}

/** What to do, as opposed to what to say. */
function Instruction({ children }: { children: string }) {
  const scale = useReadingScale();
  return <Text style={[s.instruction, { fontSize: 13 * scale, lineHeight: 20 * scale }]}>{children}</Text>;
}

const Paragraphs = ({ lines }: { lines: string[] }) => (
  <>{lines.map((line, i) => <Prose key={i}>{line}</Prose>)}</>
);

function Psalm({ n }: { n: keyof typeof TEXTS.psalms }) {
  const font = usePrayerFont();
  const scale = useReadingScale();
  return (
    <View style={s.block}>
      <Text style={s.blockText}>{tr("תהילים")}{' '}{hebrewDayLabel(Number(n))}</Text>
      {TEXTS.psalms[n].verses.map((verse, i) => (
        <View key={i} style={s.verseRow}>
          <Text style={s.verseNum}>{hebrewDayLabel(i + 1)}</Text>
          <JustifiedText style={[s.verseBody, font, { fontSize: 21 * scale, lineHeight: 34 * scale }]}>{verse}</JustifiedText>
        </View>
      ))}
    </View>
  );
}

function Customs({ nusach }: { nusach: HanukkahNusach }) {
  const scale = useReadingScale();
  const line = { fontSize: 15 * scale, lineHeight: 24 * scale };
  return (
    <>
      {HANUKKAH_CUSTOMS[nusach].map((c) => (
        <View key={c.title} style={s.custom}>
          <Text style={s.blockText}>{c.title}</Text>
          {c.lines.map((text, i) => (
            <Text key={i} style={[s.customLine, line]}>• {text}</Text>
          ))}
        </View>
      ))}
      <Instruction>
        {tr("סיכום מתוך {{p0}}, לצורך התמצאות בלבד ואינו פסק הלכה. בשאלה למעשה פנו לרב.", { p0: HANUKKAH_CUSTOMS_SOURCE[nusach] })}
      </Instruction>
    </>
  );
}

/** The two texts of לשם ייחוד offered to the Eastern communities. */
type Yichud = 'short' | 'benIshChai';
const YICHUD_LABELS: [Yichud, string][] = [['short', 'נוסח קצר'], ['benIshChai', 'נוסח ארוך בא"ח']];
interface YichudChoice { value: Yichud; onChange: (value: Yichud) => void }

function EdotYichud({ value, onChange }: YichudChoice) {
  return (
    <>
      <View style={[s.chipRow, { marginBottom: 14 }]}>
        {YICHUD_LABELS.map(([k, label]) => (
          <TouchableOpacity
            key={k} style={[s.chip, value === k && s.chipOn]} onPress={() => onChange(k)}
            activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: value === k }}
          >
            <Text style={[s.chipTxt, value === k && s.chipTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{tr(label)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Instruction>
        {value === 'short' ? tr("כנוסח סידור כוונת הלב.") : tr("מתוך \"לשון חכמים\" לבן איש חי, חלק א׳, סימן ל״ה.")}
      </Instruction>
      <Paragraphs lines={value === 'short' ? TEXTS.edot.leShemYichud : TEXTS.edot.leShemYichudBenIshChai} />
    </>
  );
}

// ─── The parts, in the order of each nusach ──────────────────────────────────

interface PartDef {
  title: string;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  body: () => React.ReactNode;
}

/** The count of a repeated reading, and the way back to its start. */
interface Repeat {
  done: number;
  onChange: (done: number) => void;
  onBackToStart: (start: View) => void;
}

type PartKey =
  | 'leShemYichud' | 'blessings' | 'hanerot' | 'psalm30' | 'maozTzur' | 'vihiNoam'
  | 'menorah' | 'morePsalms' | 'hallel' | 'customs';

/** `lighting` is what is said at the candles, read as one page; `more` is the rest. */
const ORDER: Record<HanukkahNusach, { lighting: PartKey[]; more: PartKey[] }> = {
  ashkenaz: {
    lighting: ['leShemYichud', 'blessings', 'hanerot', ],
    more: ['maozTzur', 'psalm30', 'menorah', 'vihiNoam', 'morePsalms', 'hallel', 'customs'],
  },
  edot: {
    // As in סידור כוונת הלב: it ends with the psalm.
    lighting: ['leShemYichud', 'blessings', 'hanerot', 'psalm30'],
    more: ['maozTzur', 'menorah', 'vihiNoam', 'morePsalms', 'hallel', 'customs'],
  },
};

function partsFor(
  nusach: HanukkahNusach, tonight: number | null, repeat: Repeat, yichud: YichudChoice,
): Record<PartKey, PartDef> {
  const t = TEXTS[nusach];
  const ashkenaz = nusach === 'ashkenaz';
  return {
    leShemYichud: {
      title: tr("לשם ייחוד"), icon: 'chatbubble-ellipses-outline',
      hint: ashkenaz ? tr("יש נוהגים · תפילת בעל \"בני יששכר\"") : tr("לפני הברכות · נוסח קצר או לשון חכמים"),
      body: () => (ashkenaz ? (
        <>
          <Instruction>{tr("יש נוהגים לומר לפני ההדלקה:")}</Instruction>
          <Paragraphs lines={t.leShemYichud} />
        </>
      ) : <EdotYichud {...yichud} />),
    },
    blessings: {
      title: tr("ברכות ההדלקה"), icon: 'flame-outline',
      hint: tonight === 1 ? tr("הערב שלוש ברכות") : tr("בלילה הראשון שלוש, ואחר כך שתיים"),
      body: () => (
        <>
          <Paragraphs lines={t.blessings} />
          {(tonight === null || tonight === 1) && (
            <>
              <Instruction>{tr("בלילה הראשון בלבד:")}</Instruction>
              <Prose>{t.shehecheyanu}</Prose>
            </>
          )}
        </>
      ),
    },
    hanerot: {
      title: tr("הנרות הללו"), icon: 'sparkles-outline', hint: tr("אחר הדלקת הנר הראשון"),
      body: () => (
        <>
          {!ashkenaz && (
            <Instruction>
              {tr("אחר שהדליק נר אחד אומר \"הנרות הללו\" ובתוך כך מדליק את השאר. מי שאינו יכול — אומר אחר הדלקת כל הנרות.")}
            </Instruction>
          )}
          <Paragraphs lines={t.hanerot} />
        </>
      ),
    },
    maozTzur: {
      title: tr("מעוז צור"), icon: 'musical-notes-outline', hint: ashkenaz ? undefined : tr("יש נוהגים"),
      body: () => <Paragraphs lines={TEXTS.maozTzur[nusach]} />,
    },
    psalm30: {
      title: tr("מזמור שיר חנוכת הבית"), icon: 'book-outline',
      hint: ashkenaz ? tr("תהילים ל׳ · יש נוהגים") : tr("תהילים ל׳"),
      body: () => <Psalm n="30" />,
    },
    vihiNoam: {
      title: tr("ויהי נועם ויושב בסתר"), icon: 'shield-checkmark-outline', hint: tr("סגולה לשמירה · יש נוהגים"),
      body: () => (
        <>
          <Instruction>{tr("יש נוהגים לומר אחר ההדלקה \"ויהי נועם\" ומזמור צ״א שבע פעמים.")}</Instruction>
          <RepeatedReading times={VIHI_NOAM_TIMES} accent={ACCENT} {...repeat}>
            <Prose>{TEXTS.vihiNoam}</Prose>
            <Psalm n="91" />
          </RepeatedReading>
        </>
      ),
    },
    menorah: {
      title: tr("למנצח בצורת המנורה"), icon: 'image-outline', hint: tr("תהילים ס״ז · יש נוהגים"),
      body: () => <MenorahPsalm accent={ACCENT} />,
    },
    morePsalms: {
      title: tr("מזמורים נוספים"), icon: 'flower-outline', hint: tr("תהילים ס״ז, ל״ג, קל״ג · יש נוהגים"),
      body: () => (
        <>
          <Psalm n="67" />
          <Psalm n="33" />
          <Psalm n="133" />
        </>
      ),
    },
    hallel: {
      title: tr("מזמורי ההלל"), icon: 'sunny-outline', hint: tr("תהילים קי״ג–קי״ח"),
      body: () => (
        <>
          <Instruction>
            {tr("כאן פרקי התהילים בלבד. הברכות, הפסוקים שחוזרים עליהם וסדר האמירה — לפי הסידור.")}
          </Instruction>
          <Psalm n="113" />
          <Psalm n="114" />
          <Psalm n="115" />
          <Psalm n="116" />
          <Psalm n="117" />
          <Psalm n="118" />
        </>
      ),
    },
    customs: {
      title: tr("מנהגים והלכות"), icon: 'information-circle-outline',
      hint: ashkenaz ? tr("כמנהג אשכנז") : tr("כמנהג הספרדים ועדות המזרח"),
      body: () => <Customs nusach={nusach} />,
    },
  };
}

// ─── Screen ──────────────────────────────────────────────────────────────────

export default function HanukkahScreen() {
  useAnalyticsTrack('hanukkah');
  useKeepScreenOn('hanukkah');
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const [nusach, setNusach] = useStoredState<HanukkahNusach>('hanukkah.nusach', 'ashkenaz');
  // One part open at a time: opening another closes it.
  const [open, setOpen] = useState<PartKey | null>(null);
  const [reading, setReading] = useState(false);
  const [yichud, setYichud] = useStoredState<Yichud>('hanukkah.leShemYichud', 'short');
  // Kept while the screen is open only, so no evening starts mid-count.
  const [vihiNoamDone, setVihiNoamDone] = useState(0);

  const page = useRef<View>(null);
  const scroller = useRef<ScrollView>(null);
  const scrolledTo = useRef(0);
  const scrollToStart = (start: View) => {
    // Both are measured on the window; their gap is how far the page must move.
    start.measureInWindow((_x, startY) => {
      page.current?.measureInWindow((_px, pageY) => {
        const y = Math.max(0, scrolledTo.current + startY - pageY - Spacing.md);
        scroller.current?.scrollTo({ y, animated: true });
      });
    });
  };

  const now = new Date();
  const status = useHanukkahStatus(now);
  const shabbatNote = status && hanukkahShabbatNote(now, status);
  const parts = partsFor(nusach, status?.tonight ?? null, {
    done: vihiNoamDone, onChange: setVihiNoamDone, onBackToStart: scrollToStart,
  }, { value: yichud, onChange: setYichud });
  const order = ORDER[nusach];
  const nusachLabel = tr(NUSACH_LABELS.find(([k]) => k === nusach)![1]);

  const renderPart = (key: PartKey) => {
    const p = parts[key];
    const isOpen = open === key;
    return (
      <View key={key}>
        <TouchableOpacity
          style={[s.card, s.partHead, isOpen && s.partHeadOpen]}
          onPress={() => setOpen(isOpen ? null : key)} activeOpacity={0.7}
          accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
        >
          <Ionicons name={p.icon} size={20} color={ACCENT} />
          <View style={{ flex: 1 }}>
            <Text style={s.partTitle}>{p.title}</Text>
            {!!p.hint && <Text style={s.partHint}>{p.hint}</Text>}
          </View>
          <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={isOpen ? ACCENT : Colors.textMuted} />
        </TouchableOpacity>
        {isOpen && <View style={s.partBody}>{p.body()}</View>}
      </View>
    );
  };

  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title={tr("חנוכה")}
        subtitle={status ? hanukkahHeadline(status) : tr("הדלקת נרות, תפילות ומנהגים")}
        onBack={() => navigation.goBack()}
      />

      <View ref={page} style={{ flex: 1 }} collapsable={false}>
        <ScrollView
          ref={scroller}
          onScroll={(e) => { scrolledTo.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={16}
          contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[s.card, { marginBottom: 12 }]}>
            <View style={s.chipRow}>
              {NUSACH_LABELS.map(([k, label]) => (
                <TouchableOpacity
                  key={k} style={[s.chip, nusach === k && s.chipOn]} onPress={() => setNusach(k)}
                  activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: nusach === k }}
                >
                  <Text style={[s.chipTxt, nusach === k && s.chipTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{tr(label)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {!!shabbatNote && <Text style={s.shabbat}>{shabbatNote}</Text>}
            <Text style={s.draft}>{tr("הנוסחים טרם אושרו על ידי המועצה הדתית.")}</Text>
          </View>

          <TouchableOpacity style={s.readBtn} onPress={() => setReading(true)} activeOpacity={0.8} accessibilityRole="button">
            <Ionicons name="flame" size={20} color={Colors.white} />
            <Text style={s.readBtnTxt}>{tr("סדר ההדלקה — קריאה רצופה")}</Text>
          </TouchableOpacity>

          <Text style={s.groupLabel}>{tr("סדר ההדלקה")}</Text>
          {order.lighting.map(renderPart)}
          <Text style={s.groupLabel}>{tr("תפילות, מזמורים ומנהגים")}</Text>
          {order.more.map(renderPart)}

          <Text style={s.credits}>
            {tr("מקורות הנוסח:")}{' '}{TEXTS.sources[nusach]}{tr("; תהילים:")}{' '}{TEXTS.sources.psalms}
            {nusach === 'ashkenaz' ? tr("; לשם ייחוד: {{name}}.", { name: TEXTS.sources.wikisource.name }) : `; ${TEXTS.sources.benIshChai}.`}
            {' '}{tr("תמונת המנורה: MShotz, ויקישיתוף (CC0).")}
          </Text>
        </ScrollView>
      </View>

      {reading && (
        <ReadingModal
          accent={ACCENT} title={tr("סדר ההדלקה")} subtitle={tr("נוסח {{nusachLabel}}", { nusachLabel })}
          onClose={() => setReading(false)}
        >
          {order.lighting.map((key) => (
            <View key={key} style={s.partBody}>
              <Text style={s.readTitle}>{parts[key].title}</Text>
              {parts[key].body()}
            </View>
          ))}
        </ReadingModal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  card: { ...CardShell },

  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 8,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border,
  },
  chipOn: { borderColor: ACCENT, backgroundColor: ACCENT + '18' },
  chipTxt: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: ACCENT, fontWeight: '800' },
  shabbat: { fontSize: 14, fontWeight: '700', color: Colors.text, marginTop: 12, lineHeight: 21, ...RTL_TEXT },
  draft: { fontSize: 12.5, color: Colors.textMuted, marginTop: 10, ...RTL_TEXT },

  readBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: ACCENT, borderRadius: Radius.lg, paddingVertical: 14,
  },
  readBtnTxt: { fontSize: 16, fontWeight: '800', color: Colors.white },
  groupLabel: { fontSize: 13, fontWeight: '700', color: Colors.textMuted, marginTop: 18, marginBottom: 8, ...RTL_TEXT },

  partHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  partHeadOpen: { borderWidth: 1, borderColor: ACCENT + '66' },
  partTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, ...RTL_TEXT },
  partHint: { fontSize: 12.5, color: Colors.textMuted, marginTop: 1, ...RTL_TEXT },
  partBody: { ...CardShell, marginBottom: 12 },
  readTitle: { fontSize: 17, fontWeight: '800', color: ACCENT, marginBottom: 12, ...RTL_TEXT },

  prose: { color: Colors.text, marginBottom: 14, ...RTL_TEXT },
  instruction: { color: Colors.textMuted, fontWeight: '600', marginBottom: 10, ...RTL_TEXT },
  block: { marginBottom: 20 },
  blockText: { fontSize: 14, fontWeight: '800', color: ACCENT, marginBottom: 8, ...RTL_TEXT },
  verseRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 4 },
  verseNum: { fontSize: 12, color: Colors.textMuted, minWidth: 22, marginTop: 9, ...RTL_TEXT },
  verseBody: { flex: 1, color: Colors.text, ...RTL_TEXT },
  custom: { marginBottom: 18 },
  customLine: { color: Colors.text, marginBottom: 6, ...RTL_TEXT },

  credits: { fontSize: 11.5, color: Colors.textMuted, marginTop: 16, lineHeight: 17, ...RTL_TEXT },
});
