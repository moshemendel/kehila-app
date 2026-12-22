import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { useReadingScale } from './ReadingView';
import { usePrayerFont } from '../utils/prayerFont';
import { useStoredState } from '../hooks/useStoredState';
import { MenorahInline } from './MenorahPsalm';
import JustifiedText from './JustifiedText';
import { holds, tefilaConditions } from '../utils/tefila';
import { tr } from '../i18n/tr';
import { Line } from '../utils/brachotDay';
import { Colors } from '../utils/theme';

// Forced RTL: see the note in MourningStudyScreen — no textAlign on Text.
const RTL_TEXT = { writingDirection: 'rtl' as const };
// The prayers themselves are set centred.
const CENTERED = { ...RTL_TEXT, textAlign: 'center' as const };
const ACCENT = Colors.primary;

// The verses of a Torah reading keep their cantillation marks, which the
// prayer font lacks; the device's Hebrew serif has them.
const TAAMIM_FONT = Platform.select({ android: { fontFamily: 'serif' }, default: {} });

const isRule = (line: string) => line.startsWith('(') && line.endsWith(')');

// "Three times" and "each kind for itself" are printed small inside the line,
// as in the siddur.
const SMALL = /(\((?:שתי|שלש|שבע|עשר|[בז]['׳]) פעמים\.?\)|\(?ג['׳] פעמים\.?\)?:?|\((?:אם מעשר[^)]*|כָּל־מִין עַל מִינוֹ)\))/;

// The prayer font has no cantillation marks: each one would be drawn from
// another font and break the vowels around it.
const noTaamim = (text: string) => text.replace(/[\u0591-\u05AF\u05C4-\u05C6]/g, '');


// Ana BeKoach is said verse by verse: each gets its own line.
const pointed = (words: string) => [...words]
  .map((c) => (c === ' ' ? '[\\s\\u05BE.,:]+' : `${c}[\\u0591-\\u05C7]*`)).join('');
const ANA_VERSE = new RegExp(`(?=${['קבל רנת', 'נא גבור', 'ברכם טהרם', 'חסין קדוש', 'יחיד גאה', 'שועתנו קבל', 'ברוך שם']
  .map(pointed).join('|')})`);
const isAna = (text: string) => new RegExp(pointed('קבל רנת')).test(text) && new RegExp(pointed('נא גבור')).test(text);

// "In the Ten Days: השלום" is a note all year round; instead, those days print
// the word itself and the rest of the year prints nothing.
const SHALOM_NOTE = /\s*\(\s*(?:ב?עשי["״]ת|ב?עשרת ימי תשובה)[^)]{0,12}?ה[\u0591-\u05C7]*ש[\u0591-\u05C7]*ל[\u0591-\u05C7]*ו[\u0591-\u05C7]*ם[^)]{0,4}\)/;
const SHALOM = new RegExp(`(^|\\s)${pointed('שלום')}`);
function shalom(text: string, aseret: boolean) {
  const note = text.match(SHALOM_NOTE);
  if (!note) return text;
  const before = text.slice(0, note.index);
  let after = text.slice(note.index! + note[0].length);
  if (!aseret) return before + after;
  // The note stands just before or just after the word it changes.
  if (SHALOM.test(after.slice(0, 16))) return before + after.replace(SHALOM, '$1הַשָּׁלוֹם');
  return before.replace(new RegExp(`${pointed('שלום')}(?=\\s*$)`), 'הַשָּׁלוֹם') + after;
}

// A psalm's number, printed at its start, is set as a small title over it.
const PSALM = /^((?:\S+ )?)\(\s*(תהי?לים [^)]{1,20})\)\s*/;

// Wherever psalm 67 is printed, it can also be read from its menorah.
const isMenorahPsalm = (text: string) => !isRule(text)
  && /למנצח[\s\S]{0,60}אלהים[\s\u05BE]+יחננו/.test(text.replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, ''));

function withSmall(text: string, size: number) {
  return noTaamim(text).split(SMALL).map((part, i) => {
    if (i % 2 === 0) return part;
    const shown = /ג['׳] פעמים/.test(part) ? '(ג׳ פעמים)' : part;
    return <Text key={i} style={[s.small, { fontSize: size }]}>{shown}</Text>;
  });
}

/** A prayer's paragraphs; a line wholly in parentheses is how to say it.
 *  Today's additions are set on a tinted background, so they are not missed. */
export default function PrayerLines({ lines: source, onHeading, onRestart, choice, aliyot }: {
  lines: (string | Line)[];
  /** Where each heading was laid out, within the view that holds the lines. */
  onHeading?: (index: number, y: number) => void;
  /** Scrolls back to a line, where the chazan's repetition begins. */
  onRestart?: (index: number) => void;
  /** The button of a passage that is said here by some and later by others. */
  choice?: { label: string; toggle: () => void };
  /** A button for each reader of the Torah; the open one's verses follow. */
  aliyot?: { names: string[]; open: number; pick: (i: number) => void };
}) {
  const font = usePrayerFont();
  const scale = useReadingScale();
  // The passages only some say that this reader chose to show.
  const [opened, setOpened] = useStoredState<string[]>('siddur.openPassages', []);
  let hidden = false;
  // The chazan says the Amidah again, with what only the repetition has.
  const [chazan, setChazan] = useState(false);
  // Where the Amidah in hand begins.
  let amidahStart = 0;
  // For the passages the whole siddur prints for particular days.
  const [daysConditions] = useState(() => tefilaConditions(new Date(), 'mincha'));
  const lines = source.flatMap((l): (string | Line)[] => {
    if (typeof l !== 'string' && (l.passage || l.columns || l.taamim)) return [l];
    const text = shalom(typeof l === 'string' ? l : l.text, daysConditions.has('aseret'));
    const parts = isAna(text) ? text.split(ANA_VERSE).map((p) => p.trim()).filter(Boolean) : [text];
    return parts.map((p) => (typeof l === 'string' ? p : { ...l, text: p }));
  });
  const rendered = lines.map((l, i) => {
        // "@opt name" to "@end" is such a passage, behind a button of that name.
        const mark = typeof l === 'string' ? l : l.text ?? '';
        if (mark === '@end') { hidden = false; return null; }
        if (mark === '@chazan') { hidden = !chazan; return null; }
        if (mark === '@lachash') { hidden = chazan; return null; }
        if (mark.startsWith('@when ')) { hidden = !holds(mark.slice(6), daysConditions); return null; }
        if (mark.startsWith('@opt ')) {
          const name = mark.slice(5);
          const open = opened.includes(name);
          hidden = !open;
          return (
            <TouchableOpacity
              key={i} style={s.choice} activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ expanded: open }}
              onPress={() => setOpened(open ? opened.filter((x) => x !== name) : [...opened, name])}
            >
              <Text style={s.choiceTxt}>{open ? `${name} · להסתרה` : `יש נוהגים לומר ${name} · להצגה`}</Text>
            </TouchableOpacity>
          );
        }
        if (hidden) return null;
        if (typeof l !== 'string' && l.columns) {
          return (
            <View key={i} style={s.columns}>
              {l.columns.map((col, n) => (
                <View key={n} style={s.column}>
                  {col.head && <Text style={s.columnHead}>{col.head}</Text>}
                  <JustifiedText style={[s.columnText, font, { fontSize: 18 * scale, lineHeight: 28 * scale }]}>{noTaamim(col.text)}</JustifiedText>
                  {col.israel && (
                    <>
                      <Text style={s.columnHead}>של ארץ ישראל:</Text>
                      <JustifiedText style={[s.columnText, font, { fontSize: 18 * scale, lineHeight: 28 * scale }]}>{noTaamim(col.israel)}</JustifiedText>
                    </>
                  )}
                </View>
              ))}
            </View>
          );
        }
        if (typeof l !== 'string' && l.taamim) {
          return (
            <JustifiedText key={i} style={[s.prayer, TAAMIM_FONT, { fontSize: 22 * scale, lineHeight: 42 * scale }]}>
              {l.text}
            </JustifiedText>
          );
        }
        if (typeof l !== 'string' && l.passage) {
          return (
            <View key={i} style={[s.passage, l.today && s.todayLine]}>
              {l.passage.some((p) => isMenorahPsalm(p.text)) && <MenorahInline />}
              {l.passage.map((p, n) => (p.center ? (
                <Text key={n} style={[s.passageDay, font, { fontSize: 23 * scale, lineHeight: 36 * scale }]}>
                  {withSmall(p.text, 14 * scale)}
                </Text>
              ) : (
                <JustifiedText key={n} style={[s.passageText, font, { fontSize: 21 * scale, lineHeight: 34 * scale }]}>
                  {withSmall(p.text, 14 * scale)}
                </JustifiedText>
              )))}
            </View>
          );
        }
        const { text: whole, today, off } = typeof l === 'string' ? { text: l, today: false, off: false } : l;
        let text = whole;
        if (text === '@chazanButton') {
          const start = amidahStart;
          return (
            <TouchableOpacity
              key={i} style={[s.choice, chazan && s.aliyahOn]} activeOpacity={0.7} accessibilityRole="button"
              accessibilityState={{ selected: chazan }}
              onPress={() => { setChazan(!chazan); if (!chazan) onRestart?.(start); }}
            >
              <Text style={[s.choiceTxt, chazan && s.aliyahTxtOn]}>
                {chazan ? 'סיום חזרת הש״ץ' : 'חזרת הש״ץ (לשליח ציבור)'}
              </Text>
            </TouchableOpacity>
          );
        }
        // "### " is the small title of a blessing.
        if (text.startsWith('### ')) {
          const first = text.startsWith('### א׳');
          if (first) amidahStart = i;
          return (
            <View key={i} onLayout={first && onHeading ? (e) => onHeading(i, e.nativeEvent.layout.y) : undefined}>
              {first && chazan && <Text style={[s.heading, { fontSize: 16 * scale }]}>חזרת הש״ץ</Text>}
              <Text style={[s.blessing, { fontSize: 12 * scale }]}>{text.slice(4)}</Text>
            </View>
          );
        }
        if (text === '@choice') {
          return choice ? (
            <TouchableOpacity key={i} style={s.choice} onPress={choice.toggle} activeOpacity={0.7} accessibilityRole="button">
              <Text style={s.choiceTxt}>{choice.label}</Text>
            </TouchableOpacity>
          ) : null;
        }
        if (text === '@aliyot') {
          return aliyot ? (
            <View key={i} style={s.aliyot}>
              {aliyot.names.map((name, n) => (
                <TouchableOpacity
                  key={name} style={[s.aliyah, n === aliyot.open && s.aliyahOn]} onPress={() => aliyot.pick(n)}
                  activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ selected: n === aliyot.open }}
                >
                  <Text style={[s.choiceTxt, n === aliyot.open && s.aliyahTxtOn]}>{name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null;
        }
        if (text.startsWith('## ')) {
          return (
            <Text
              // Keyed by title, so a passage opened above it is measured again.
              key={`${text}:${lines.slice(0, i).filter((x) => (typeof x === 'string' ? x : x.text) === text).length}`} style={[s.heading, { fontSize: 16 * scale }]}
              onLayout={onHeading && ((e) => onHeading(i, e.nativeEvent.layout.y))}
            >
              {text.slice(3)}
            </Text>
          );
        }
        const titled = text.match(PSALM);
        // The source's verse range is of no use over a whole psalm.
        const psalmTitle = titled && text.length > titled[0].length + 40 ? titled[2].replace(/:.*$/, '') : null;
        if (psalmTitle) text = titled![1] + text.slice(titled![0].length);
        const prayer = (
          <JustifiedText
            style={[
              isRule(text)
                ? [s.rubric, { fontSize: 13 * scale, lineHeight: 20 * scale }]
                : [s.prayer, font, { fontSize: 21 * scale, lineHeight: 34 * scale }],
              off && [s.offLine, { fontSize: (isRule(text) ? 12.5 : 17) * scale, lineHeight: (isRule(text) ? 19 : 27) * scale }],
            ]}
          >
            {isRule(text) ? noTaamim(text) : withSmall(text, 14 * scale)}
          </JustifiedText>
        );
        return (
          <React.Fragment key={i}>
            {isMenorahPsalm(whole) && <MenorahInline />}
            {psalmTitle && <Text style={[s.blessing, { fontSize: 12 * scale }]}>{psalmTitle}</Text>}
            {prayer}
          </React.Fragment>
        );
  });

  // Today's additions that follow one another share one tinted block.
  const shown: React.ReactNode[] = [];
  let run: React.ReactNode[] = [];
  const flush = () => {
    if (run.length) shown.push(<View key={`today-${shown.length}`} style={s.todayLine}>{run}</View>);
    run = [];
  };
  rendered.forEach((node, i) => {
    if (!node) return;
    const l = lines[i];
    if (typeof l !== 'string' && l.today && !l.passage) run.push(node);
    else { flush(); shown.push(node); }
  });
  flush();

  return (
    <>
      {shown}
    </>
  );
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 12 },
  column: { flex: 1 },
  columnHead: { fontSize: 12, color: Colors.textMuted, marginVertical: 2, ...CENTERED },
  columnText: { color: Colors.text, ...CENTERED },
  passage: { marginBottom: 12, paddingVertical: 6 },
  passageText: { color: Colors.text, ...CENTERED },
  passageDay: { color: Colors.text, fontWeight: '800', textAlign: 'center', marginVertical: 6, writingDirection: 'rtl' },
  small: { fontSize: 14, color: Colors.textMuted },
  choice: {
    alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, marginVertical: 10,
    borderRadius: 999, borderWidth: 1, borderColor: ACCENT,
  },
  aliyot: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 12 },
  aliyah: { minWidth: 68, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: ACCENT },
  aliyahOn: { backgroundColor: ACCENT },
  aliyahTxtOn: { color: Colors.white },
  choiceTxt: { fontSize: 13, fontWeight: '700', color: ACCENT, ...CENTERED },
  heading: { fontWeight: '800', color: ACCENT, marginTop: 14, marginBottom: 8, ...CENTERED },
  blessing: { fontWeight: '700', color: Colors.textMuted, marginTop: 4, marginBottom: 4, ...CENTERED },
  offLine: { color: Colors.textMuted, marginBottom: 6 },
  prayer: { color: Colors.text, marginBottom: 12, ...CENTERED },
  rubric: { fontSize: 13, lineHeight: 20, color: Colors.textMuted, marginVertical: 4, ...CENTERED },
  todayLine: { backgroundColor: Colors.gold + '33', borderRadius: 6, paddingHorizontal: 6 },
});
