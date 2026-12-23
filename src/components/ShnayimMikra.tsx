import React, { useRef, useState } from 'react';
import JustifiedText from './JustifiedText';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Pressable, Modal, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ReadingView, { ReadingHandle, useReadingScale } from './ReadingView';
import { useStoredState } from '../hooks/useStoredState';
import TextLoading from './TextLoading';
import { readText, useText } from '../utils/textFile';
import { TANACH } from '../utils/tanach';
import { hebrewLetters } from '../utils/hebrewLetters';
import { dateKey } from '../utils/tefila';
import { Colors, Spacing, Radius, CardShell } from '../utils/theme';
import { tr } from '../i18n/tr';

/** The week's portion, read verse by verse: twice the Torah, once Onkelos. */

type Passage = [book: string, from: string, to: string];
/** The Sephardi haftarah is named only where it differs. */
type Week = [name: string, parts: Passage[], haftarah: Passage[], sephardi?: Passage[]];
type Verse = [targum: string, rashi: string[]];

const WEEKS: Record<string, Week> = require('../data/targum/weeks.json');
const DATES = Object.keys(WEEKS);
const TARGUM: Record<string, () => Promise<Verse[][]>> = {
  Genesis: () => readText<Verse[][]>(require('../data/targum/Genesis.dat')),
  Exodus: () => readText<Verse[][]>(require('../data/targum/Exodus.dat')),
  Leviticus: () => readText<Verse[][]>(require('../data/targum/Leviticus.dat')),
  Numbers: () => readText<Verse[][]>(require('../data/targum/Numbers.dat')),
  Deuteronomy: () => readText<Verse[][]>(require('../data/targum/Deuteronomy.dat')),
};
const PARTS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'ששי', 'שביעי'];
const BOOKS = TANACH.flatMap((g) => g.books);
const RTL_TEXT = { writingDirection: 'rtl' as const };
// The device's Hebrew serif, which has the cantillation marks.
const SERIF = Platform.select({ android: { fontFamily: 'serif' }, default: {} });

const TORAH = TANACH[0].books;

/** A verse's place in the Torah, as a number that sorts. */
const placeOf = (book: string, at: string) => {
  const [c, v] = at.split(':').map(Number);
  return TORAH.findIndex((b) => b.id === book) * 1e6 + c * 1000 + v;
};

/** The portions of the year of the given week, from Bereshit to Simchat Torah,
 *  joined or apart as that year reads them, in the Torah's order. */
function portionsOf(from: number) {
  let start = from;
  while (start > 0 && WEEKS[DATES[start]][0] !== 'בראשית') start--;
  const found: { name: string; week: number; book: string; first: number; last: number }[] = [];
  let ended = false;
  // The calendar begins in the middle of a year: what that year had already
  // read is taken from the next one.
  for (let i = start; i < DATES.length; i++) {
    const [name, parts] = WEEKS[DATES[i]];
    const [book, begins] = parts[0];
    const first = placeOf(book, begins);
    const last = placeOf(parts[parts.length - 1][0], parts[parts.length - 1][2]);
    if (!found.some((p) => first <= p.last && last >= p.first)) found.push({ name, week: i, book, first, last });
    ended ||= i >= from && name === 'וזאת הברכה';
    if (ended && WEEKS[DATES[start]][0] === 'בראשית') break;
  }
  return found.sort((x, y) => x.first - y.first);
}

/** One choice of several, with an arrow to each side of it. */
function Picker({ label, width, open, back, onward, names }: {
  label: string; width: number; open: () => void; back?: () => void; onward?: () => void; names: [back: string, onward: string];
}) {
  const arrow = (icon: 'chevron-forward' | 'chevron-back', name: string, press?: () => void) => (
    <TouchableOpacity
      style={[s.arrow, !press && s.arrowOff]} onPress={press} disabled={!press} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="button" accessibilityLabel={tr(name)} accessibilityState={{ disabled: !press }}
    >
      <Ionicons name={icon} size={16} color={Colors.primary} />
    </TouchableOpacity>
  );
  return (
    // On a narrow phone the label gives up width first, so the row still fits.
    <View style={[s.picker, { flexShrink: width }]}>
      {/* Right to left: back is the arrow on the right, onward the one on the left. */}
      {arrow('chevron-forward', names[0], back)}
      <TouchableOpacity style={[s.drop, { width, minWidth: width / 2 }]} onPress={open} activeOpacity={0.7} accessibilityRole="button">
        <Text style={s.dropTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
      </TouchableOpacity>
      {arrow('chevron-back', names[1], onward)}
    </View>
  );
}

/** The list a picker opens. */
function Sheet({ visible, close, children }: { visible: boolean; close: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={s.shade} onPress={close} accessibilityLabel={tr('סגירה')}>
        <Pressable style={s.menu} accessible={false}>{children}</Pressable>
      </Pressable>
    </Modal>
  );
}

/** A line of such a list. */
function Row({ label, on, press }: { label: string; on?: boolean; press: () => void }) {
  return (
    <TouchableOpacity
      style={[s.menuRow, on && s.menuRowOn]} onPress={press}
      accessibilityRole="button" accessibilityState={{ selected: !!on }}
    >
      <Text style={s.menuTxt}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Every verse from one place to another, with its chapter and number. */
async function versesOf([book, from, to]: [string, string, string]) {
  const torah = TANACH[0].books.find((b) => b.id === book)!;
  const [text, targum] = await Promise.all([torah.load(), TARGUM[book]()]);
  const [c1, v1] = from.split(':').map(Number);
  const [c2, v2] = to.split(':').map(Number);
  const out: { at: string; mikra: string; targum: string; rashi: string[] }[] = [];
  for (let c = c1; c <= c2; c++) {
    for (let v = c === c1 ? v1 : 1; v <= (c === c2 ? v2 : text[c - 1].length); v++) {
      const [t, rashi] = targum[c - 1][v - 1];
      out.push({ at: `${hebrewLetters(c)}, ${hebrewLetters(v)}`, mikra: text[c - 1][v - 1], targum: t, rashi });
    }
  }
  return { book: torah.name, verses: out };
}

/** The haftarah's verses, which are read once. */
async function haftarahOf(passages: Passage[]) {
  const out: { at: string; mikra: string }[] = [];
  for (const [book, from, to] of passages) {
    const text = await BOOKS.find((b) => b.id === book)!.load();
    const [c1, v1] = from.split(':').map(Number);
    const [c2, v2] = to.split(':').map(Number);
    for (let c = c1; c <= c2; c++) {
      for (let v = c === c1 ? v1 : 1; v <= (c === c2 ? v2 : text[c - 1].length); v++) {
        out.push({ at: `${hebrewLetters(c)}, ${hebrewLetters(v)}`, mikra: text[c - 1][v - 1] });
      }
    }
  }
  return out;
}

function Haftarah({ verses }: { verses: Awaited<ReturnType<typeof haftarahOf>> }) {
  const scale = useReadingScale();
  return (
    <View style={s.card}>
      <JustifiedText style={[s.mikra, SERIF, { fontSize: 22 * scale, lineHeight: 42 * scale }]}>
        {verses.map((v) => (
          <Text key={v.at}>
            <Text style={[s.at, { fontSize: 12 * scale }]}>{v.at} </Text>
            {v.mikra}{' '}
          </Text>
        ))}
      </JustifiedText>
    </View>
  );
}

/** Rashi's comment, its opening words in bold. */
function Comment({ text, size }: { text: string; size: number }) {
  return (
    <JustifiedText style={[s.rashi, SERIF, { fontSize: size, lineHeight: size * 1.7 }]}>
      {text.split(/<\/?b>/).map((part, i) => (i % 2 ? <Text key={i} style={s.lemma}>{part}</Text> : part))}
    </JustifiedText>
  );
}

type Frame = { y: number; height: number };

function Verses({ verses, rashi, onPlace }: {
  verses: Awaited<ReturnType<typeof versesOf>>['verses']; rashi: boolean; onPlace: (i: number, frame: Frame) => void;
}) {
  const scale = useReadingScale();
  const mikra = [s.mikra, SERIF, { fontSize: 22 * scale, lineHeight: 42 * scale }];
  return (
    <>
      {verses.map((v, i) => (
        <View key={v.at} style={s.card} onLayout={(e) => onPlace(i, e.nativeEvent.layout)}>
          <Text style={[s.at, { fontSize: 12 * scale }]}>{v.at}</Text>
          <JustifiedText style={mikra}>{v.mikra}</JustifiedText>
          {/* The second reading is set apart, so the reader knows which one this is. */}
          <View style={s.again}><JustifiedText style={mikra}>{v.mikra}</JustifiedText></View>
          <JustifiedText style={[s.targum, SERIF, { fontSize: 19 * scale, lineHeight: 34 * scale }]}>{v.targum}</JustifiedText>
          {rashi && v.rashi.map((c, n) => <Comment key={n} text={c} size={16 * scale} />)}
        </View>
      ))}
    </>
  );
}

export default function ShnayimMikra({ nusach }: { nusach: 'edot' | 'ashkenaz' }) {
  const [now] = useState(() => new Date());
  // This week's Shabbat, or Simchat Torah when it comes first.
  const current = Math.max(0, DATES.findIndex((d) => d >= dateKey(now)));
  const [week, setWeek] = useState(current);
  // A seventh a day, the last one left for Shabbat.
  const [part, setPart] = useState(now.getDay());
  const [rashi, setRashi] = useStoredState('shnayim.rashi', false);
  const [menu, setMenu] = useState<'aliyah' | 'week' | null>(null);
  // The book whose portions the list of weeks shows.
  const [shelf, setShelf] = useState('Genesis');
  const goTo = (to: number) => {
    setWeek(to);
    setPart(to === current ? now.getDay() : 0);
    setMenu(null);
  };
  const [name, parts, ashkenazi, sephardi] = WEEKS[DATES[week]];
  const haftarah = nusach === 'edot' ? sephardi ?? ashkenazi : ashkenazi;
  // The seven readers, and after them the haftarah.
  const labels = [...parts.map((_, i) => PARTS[i]), 'הפטרה'];
  const at = Math.min(part, labels.length - 1);
  const isHaftarah = at === parts.length;
  const { data, failed } = useText(
    isHaftarah ? `h ${haftarah.join()}` : parts[at].join(),
    async () => (isHaftarah ? { haftarah: await haftarahOf(haftarah) } : { torah: await versesOf(parts[at]) }),
  );
  const books = [...new Set(haftarah.map(([id]) => BOOKS.find((b) => b.id === id)!.name))];
  const book = TORAH.find((b) => b.id === parts[0][0])!;
  // Rashi is added under every verse; the one being read stays where it is.
  const reading = useRef<ReadingHandle>(null);
  const frames = useRef<Frame[]>([]);
  const toggleRashi = () => {
    const change = () => setRashi(!rashi);
    if (data?.torah && reading.current) {
      frames.current.length = Math.min(frames.current.length, data.torah.verses.length);
      reading.current.keepPlace(frames.current, change);
    } else change();
  };
  const openWeeks = () => { setShelf(book.id); setMenu('week'); };

  return (
    <View style={s.screen}>
      {/* One line: the week's portion, the aliyah in it, and Rashi. */}
      <View style={s.bar}>
        <Picker
          label={name} width={112} open={openWeeks} names={['שבוע קודם', 'שבוע הבא']}
          back={week > 0 ? () => goTo(week - 1) : undefined}
          onward={week < DATES.length - 1 ? () => goTo(week + 1) : undefined}
        />
        <View style={s.divider} />
        <Picker
          label={labels[at]} width={62} open={() => setMenu('aliyah')} names={['העלייה הקודמת', 'העלייה הבאה']}
          back={at > 0 ? () => setPart(at - 1) : undefined}
          onward={at < labels.length - 1 ? () => setPart(at + 1) : undefined}
        />
        <TouchableOpacity
          style={[s.chip, s.rashiChip, rashi && s.chipOn]} onPress={toggleRashi} activeOpacity={0.7}
          accessibilityRole="button" accessibilityState={{ selected: rashi }}
        >
          <Text style={[s.chipTxt, rashi && s.chipTxtOn]}>רש״י</Text>
        </TouchableOpacity>
      </View>
      <ReadingView handle={reading} key={`${week}-${at}`} accent={Colors.primary} contentContainerStyle={s.list}>
        {isHaftarah && <Text style={s.name}>{`הפטרת ${name} · ${books.join(', ')}`}</Text>}
        {!data ? <TextLoading failed={failed} />
          : data.haftarah ? <Haftarah verses={data.haftarah} />
            : <Verses verses={data.torah!.verses} rashi={rashi} onPlace={(i, frame) => { frames.current[i] = frame; }} />}
        {data && at < labels.length - 1 && (
          <View style={s.next}>
            <TouchableOpacity style={s.chip} onPress={() => setPart(at + 1)} activeOpacity={0.7} accessibilityRole="button">
              <Text style={s.chipTxt}>{labels[at + 1]}</Text>
            </TouchableOpacity>
          </View>
        )}
        <Text style={s.credits}>
          {tr('מקורות הנוסח:')} מקרא: tanach.us · אונקלוס לפי התאג׳ התימני, ויקיטקסט דרך ספריא (CC BY-SA) · רש״י: Rosenbaum–Silbermann, ספריא · הפטרות: hebcal.com
        </Text>
      </ReadingView>
      <Sheet visible={menu === 'aliyah'} close={() => setMenu(null)}>
        <ScrollView>
          {labels.map((label, i) => (
            <Row key={label} label={label} on={i === at} press={() => { setPart(i); setMenu(null); }} />
          ))}
        </ScrollView>
      </Sheet>
      <Sheet visible={menu === 'week'} close={() => setMenu(null)}>
        {/* The books one under another, and beside them the portions of the one pressed. */}
        <View style={s.columns}>
          <View style={s.books}>
            {TORAH.map((b) => (
              <Row key={b.id} label={b.name} on={b.id === shelf} press={() => setShelf(b.id)} />
            ))}
          </View>
          <ScrollView key={shelf} style={s.portions}>
            {menu === 'week' && portionsOf(current).filter((p) => p.book === shelf).map((p) => (
              <Row key={p.name} label={p.name} on={p.name === name} press={() => goTo(p.week)} />
            ))}
          </ScrollView>
        </View>
        {week !== current && <Row label={tr('פרשת השבוע')} press={() => goTo(current)} />}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  bar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.background,
  },
  columns: { flexDirection: 'row', flexShrink: 1 },
  books: { width: '40%', borderEndWidth: 1, borderEndColor: Colors.border },
  // A fixed height, so the sheet does not jump from book to book.
  portions: { flex: 1, height: 460 },
  divider: { width: 1, height: 22, backgroundColor: Colors.border },
  rashiChip: { paddingHorizontal: 8, flexShrink: 0 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 0 },
  arrow: {
    width: 28, height: 32, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  arrowOff: { opacity: 0.35 },
  drop: {
    height: 34, alignItems: 'center', justifyContent: 'center', flexShrink: 1,
    paddingHorizontal: 4, borderRadius: Radius.full, backgroundColor: Colors.primary,
  },
  dropTxt: { fontSize: 12, fontWeight: '700', color: Colors.white, ...RTL_TEXT },
  shade: { flex: 1, backgroundColor: '#00000066', justifyContent: 'center', padding: 48 },
  menu: { backgroundColor: Colors.cardBackground, borderRadius: Radius.lg, paddingVertical: 4, maxHeight: '85%' },
  menuRow: { paddingVertical: 12 },
  menuRowOn: { backgroundColor: Colors.primary + '1F' },
  menuTxt: { fontSize: 16, fontWeight: '700', color: Colors.text, textAlign: 'center', ...RTL_TEXT },
  chip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: Colors.white },
  list: { padding: Spacing.md, paddingBottom: 40 },
  name: { fontSize: 16, fontWeight: '800', color: Colors.primary, textAlign: 'center', marginBottom: 10, ...RTL_TEXT },
  card: { ...CardShell, padding: Spacing.md, marginBottom: 10 },
  at: { color: Colors.textMuted, fontWeight: '700', textAlign: 'center', ...RTL_TEXT },
  mikra: { color: Colors.text, textAlign: 'center', ...RTL_TEXT },
  again: { backgroundColor: Colors.gold + '26', borderRadius: Radius.md, paddingVertical: 4, paddingHorizontal: 6, marginTop: 6 },
  targum: { color: Colors.primary, textAlign: 'center', marginTop: 6, ...RTL_TEXT },
  rashi: { color: Colors.textSecondary, textAlign: 'center', marginTop: 8, ...RTL_TEXT },
  lemma: { fontWeight: '700', color: Colors.text },
  next: { alignItems: 'center', marginBottom: 12 },
  credits: { fontSize: 11.5, color: Colors.textMuted, textAlign: 'center', ...RTL_TEXT },
});
