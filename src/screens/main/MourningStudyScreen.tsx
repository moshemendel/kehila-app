import React, { useEffect, useRef, useState } from 'react';
import JustifiedText from '../../components/JustifiedText';
import {
  View, Text, ScrollView, StyleSheet, TextInput, TouchableOpacity,
  NativeSyntheticEvent, NativeScrollEvent, LayoutChangeEvent, BackHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { currentLang } from '../../i18n';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import { useReadingScale } from '../../components/ReadingView';
import ReadingModal from '../../components/ReadingModal';
import { useKeepScreenOn } from '../../hooks/useKeepScreenOn';
import { useStoredState } from '../../hooks/useStoredState';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { hebrewDayLabel } from '../../utils/aveilut';
import { usePrayerFont } from '../../utils/prayerFont';
import {
  soulLetters, versesOf, mishnahOf, ALEF_BET, NESHAMA_MISHNAYOT, kelimFor, CEMETERY_PSALMS,
  liturgyFor, AGGADAH, STUDY_NUSACH_LABELS, StudyNusach, SoulLetter, MishnahPart,
} from '../../utils/soulLetters';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const ACCENT = Colors.cemetery;

// The app runs right-to-left (App.tsx forces it): a plain `row` puts the first
// child on the right, and text aligns to the start, which is the right for
// Hebrew. Do NOT set textAlign 'right' on Text — under a forced RTL it is
// flipped and the text lands on the left. Text only states its writing
// direction, so a line that opens with a bracket or punctuation still reads
// from the right.
const RTL_TEXT = { writingDirection: 'rtl' as const };

// ─── Pieces of the page ──────────────────────────────────────────────────────

/**
 * The button that opens one part of the study. While its part is open and
 * scrolled past, a copy of it floats at the top of the screen (StickyOverlay),
 * so the part can be closed from wherever you are without scrolling back up.
 */
function PartHead({ icon, title, hint, open, onPress, onLayout, checked }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string; open: boolean; onPress: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
  /** Set while parts are being chosen for reading: a checkbox, not an opener. */
  checked?: boolean;
}) {
  const choosing = checked !== undefined;
  return (
    <View style={s.headWrap} onLayout={onLayout}>
      <TouchableOpacity
        style={[s.card, s.partHead, (open || checked) && s.partHeadOpen]} onPress={onPress} activeOpacity={0.7}
        accessibilityRole={choosing ? 'checkbox' : 'button'}
        accessibilityState={choosing ? { checked } : { expanded: open }}
        accessibilityLabel={choosing ? title : open ? tr("סגירת {{title}}", { title }) : tr("פתיחת {{title}}", { title })}
      >
        <Ionicons name={icon} size={20} color={ACCENT} />
        <View style={{ flex: 1 }}>
          <Text style={s.partTitle}>{title}</Text>
          {!!hint && <Text style={s.partHint}>{hint}</Text>}
        </View>
        {choosing ? (
          <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={24} color={checked ? ACCENT : Colors.textMuted} />
        ) : (
          <>
            {open && <Text style={s.closeTxt}>{tr("סגירה")}</Text>}
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={open ? ACCENT : Colors.textMuted} />
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

/** A heading for one letter or chapter inside a part. */
function BlockHead({ letter, text }: { letter?: string; text: string }) {
  return (
    <View style={s.blockHead}>
      {!!letter && <Text style={s.blockLetter}>{letter}</Text>}
      <Text style={s.blockText}>{text}</Text>
    </View>
  );
}

/** The size of the prayer text, as chosen on the reading page. */
function useTextSize() {
  const scale = useReadingScale();
  return { fontSize: 21 * scale, lineHeight: 34 * scale };
}

function Prose({ children }: { children: string }) {
  const font = usePrayerFont();
  const size = useTextSize();
  return <JustifiedText style={[s.prose, font, size]}>{children}</JustifiedText>;
}

/** What to do, as opposed to what to say. */
function Instruction({ children }: { children: string }) {
  const scale = useReadingScale();
  return <Text style={[s.instruction, { fontSize: 13 * scale }]}>{children}</Text>;
}

/** Verses or mishnayot with their numbers. `starred` marks each with * instead:
 *  in Psalm 119 the numbers run to three letters and take room from the text,
 *  and the letter's heading already gives the range. */
function Numbered({ items, starred }: { items: { n: number; text: string }[]; starred?: boolean }) {
  const font = usePrayerFont();
  const size = useTextSize();
  return (
    <>
      {items.map((v) => (
        <View key={v.n} style={s.verseRow}>
          <Text style={starred ? s.verseStar : s.verseNum}>{starred ? '*' : hebrewDayLabel(v.n)}</Text>
          <JustifiedText style={[s.verseBody, font, size]}>{v.text}</JustifiedText>
        </View>
      ))}
    </>
  );
}

function MishnahBlock({ letter, part }: { letter?: string; part: MishnahPart }) {
  return (
    <View style={s.block}>
      <BlockHead letter={letter} text={part.ref} />
      <Numbered items={part.mishnayot} />
    </View>
  );
}

const nusachLabel = (n: StudyNusach) => tr(STUDY_NUSACH_LABELS.find(([k]) => k === n)?.[1] ?? '');
const missingText = (n: StudyNusach) =>
  tr("נוסח {{p0}} עדיין לא נוסף, ואנחנו לא מציגים נוסח של עדה אחרת במקומו. הוא ייכנס בתיאום עם המועצה הדתית — עד אז אפשר להשתמש בסידור.", { p0: nusachLabel(n) });

// The order of the study. The Eastern communities open with לשם ייחוד and say
// a Kaddish after the psalms and another after the Mishnayot; Ashkenaz and
// Sefard study straight through and say one at the end, with the mourner's
// Kaddish for someone who says psalms only. רבי חנניה בן עקשיא is the
// introduction to the Kaddish after the Mishnayot, said only with it, so it
// opens that part, titled "יש מניין?". The Kaddish after psalms has none.
const ASHKENAZ_ORDER = [
  'psalms', 'psalm119', 'mishnayot', 'mikvaot', 'kelim', 'kaddish', 'kaddishYatom', 'hashkava',
];
const STUDY_ORDER: Record<StudyNusach, string[]> = {
  ashkenaz: ASHKENAZ_ORDER,
  sefard: ASHKENAZ_ORDER,
  edot: [
    'leShemYichud', 'psalms', 'psalm119', 'kaddishYatom', 'mishnayot', 'mikvaot', 'kelim',
    'kaddish', 'hashkava',
  ],
};

// Said with a minyan, so not part of the continuous reading unless chosen.
const SKIPPED_AT_FIRST = ['kaddish', 'kaddishYatom', 'hashkava'];

// ─── The floating close button ───────────────────────────────────────────────

interface Box { y: number; h: number }
type Subscribe = (fn: (y: number) => void) => () => void;

/**
 * Why not the ScrollView's own sticky headers: on Android the touch area of a
 * sticky header stays where it was laid out, so once it had scrolled to the top
 * it could not be pressed. This one is a plain view above the list.
 *
 * It follows the scroll position through `subscribe` and keeps its own state,
 * so the page's hundreds of verses are not redrawn on every scroll event. It
 * shows the button of the open part you are inside, and the next part's button
 * pushes it up and out as you reach it.
 */
function StickyOverlay({ parts, open, heads, bodies, subscribe, onToggle }: {
  parts: { key: string; icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string }[];
  open: string | null;
  heads: React.MutableRefObject<Record<string, Box>>;
  bodies: React.MutableRefObject<Record<string, Box>>;
  subscribe: Subscribe;
  onToggle: (key: string) => void;
}) {
  const [at, setAt] = useState<{ key: string; push: number } | null>(null);
  const lastY = useRef(0);

  useEffect(() => {
    const update = (y: number) => {
      lastY.current = y;
      let next: { key: string; push: number } | null = null;
      for (const p of parts) {
        if (p.key !== open) continue;
        const h = heads.current[p.key];
        const b = bodies.current[p.key];
        if (!h || !b) continue;
        const bottom = b.y + b.h;
        if (y > h.y && y < bottom) next = { key: p.key, push: Math.round(Math.min(0, bottom - y - h.h)) };
      }
      setAt((prev) => (prev?.key === next?.key && prev?.push === next?.push ? prev : next));
    };
    update(lastY.current);
    return subscribe(update);
  }, [parts, open, subscribe, heads, bodies]);

  const p = at && parts.find((x) => x.key === at.key);
  if (!at || !p) return null;
  return (
    <View style={[s.overlay, { top: at.push }]} pointerEvents="box-none">
      <PartHead icon={p.icon} title={p.title} hint={p.hint} open onPress={() => onToggle(p.key)} />
    </View>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────

interface PartDef {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint?: string;
  body: () => React.ReactNode;
}

export default function MourningStudyScreen() {
  useAnalyticsTrack('mourning_study');
  useKeepScreenOn('mourning_study');
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const [name, setName] = useState('');
  const [nusach, setNusach] = useState<StudyNusach>('ashkenaz');
  // One part open at a time: opening another closes it.
  const [open, setOpen] = useState<string | null>(null);
  const scroller = useRef<ScrollView>(null);
  // A part opened below the one that closes moves up by its length; this is the
  // part to bring back to the top once it has been laid out in its new place.
  const showNext = useRef<string | null>(null);
  const heads = useRef<Record<string, Box>>({});
  const bodies = useRef<Record<string, Box>>({});
  const listeners = useRef(new Set<(y: number) => void>());
  const subscribe = useRef<Subscribe>((fn) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }).current;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    listeners.current.forEach((fn) => fn(y));
  };
  const toggle = (key: string) => {
    const order = STUDY_ORDER[nusach];
    const closesAbove = !!open && open !== key && order.includes(open) && order.indexOf(open) < order.indexOf(key);
    showNext.current = closesAbove ? key : null;
    setOpen(open === key ? null : key);
  };

  // Choosing parts and reading them as one page. What is remembered is what was
  // left out, so a part that appears with another nusach starts chosen.
  const [choosing, setChoosing] = useState(false);
  const [reading, setReading] = useState(false);
  const [skipped, setSkipped] = useStoredState<string[]>('mourningStudy.skipped', SKIPPED_AT_FIRST);
  const choose = (key: string) =>
    setSkipped(skipped.includes(key) ? skipped.filter((k) => k !== key) : [...skipped, key]);

  // Back leaves the choosing before it leaves the screen.
  useEffect(() => {
    if (!choosing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setChoosing(false); return true; });
    return () => sub.remove();
  }, [choosing]);

  const { name: own, neshama } = soulLetters(name);
  const hasName = own.length > 0;
  // With a name, the letters of the name (and then נשמה for the psalms, which
  // Mikvaot 7 covers for the Mishnayot). Without one, the whole alphabet.
  const psalmLetters: SoulLetter[] = hasName ? [...own, ...neshama] : ALEF_BET;
  const mishnahLetters: SoulLetter[] = hasName ? own : ALEF_BET;
  const letterList = (l: SoulLetter[]) => l.map((x) => x.letter).join(' · ');

  /** A prayer's text for the chosen nusach, or the note that it is missing. */
  const prayer = (key: string) => () => {
    const found = liturgyFor(key, nusach, city?.mourningLiturgy);
    if (!found) return <Text style={s.missing}>{missingText(nusach)}</Text>;
    return (
      <>
        {found.draft && (
          <Text style={s.draft}>
            {found.credit ? tr("מקור: {{credit}}. ", { credit: found.credit }) : ''}{tr("הנוסח טרם אושר על ידי המועצה הדתית.")}
          </Text>
        )}
        {found.lines.map((line, i) => (
          // A line wholly in parentheses tells the reader what to do.
          line.startsWith('(') && line.endsWith(')')
            ? <Instruction key={i}>{line}</Instruction>
            : <Prose key={i}>{line}</Prose>
        ))}
      </>
    );
  };
  const withNusach = (note: string) => tr("{{note}} · נוסח {{p1}}", { note, p1: nusachLabel(nusach) });


  const all: Record<string, Omit<PartDef, 'key'>> = {
    leShemYichud: {
      icon: 'chatbubble-ellipses-outline', title: tr("לשם ייחוד"), hint: tr("פתיחה"), body: prayer('leShemYichud'),
    },
    psalm119: {
      icon: 'book-outline', title: tr("תהילים קי״ט"),
      hint: hasName ? tr("אותיות: {{p0}}", { p0: letterList(psalmLetters) }) : tr("כל האלף־בית"),
      body: () => (
        <>
          {psalmLetters.map((l, i) => (
            <View key={i} style={s.block}>
              {hasName && i === own.length && <Text style={s.groupLabel}>{tr("נשמה")}</Text>}
              <BlockHead letter={l.letter} text={tr("פסוקים {{p0}}–{{p1}}", { p0: hebrewDayLabel(l.from), p1: hebrewDayLabel(l.to) })} />
              <Numbered items={versesOf(l)} starred />
            </View>
          ))}
        </>
      ),
    },
    psalms: {
      icon: 'flower-outline', title: tr("מזמורי תהילים"), hint: tr("לג, טז, יז, עב, צא, קד, קל · גם בבית העלמין"),
      body: () => CEMETERY_PSALMS.map((p) => (
        <View key={p.n} style={s.block}>
          <BlockHead text={p.title} />
          <Numbered items={p.verses} />
        </View>
      )),
    },
    mishnayot: {
      icon: 'library-outline', title: tr("פרקי משנה לפי האלף־בית"),
      hint: hasName ? tr("אותיות: {{p0}}", { p0: letterList(mishnahLetters) }) : tr("פרק לכל אות"),
      body: () => mishnahLetters.map((l, i) => <MishnahBlock key={i} letter={l.letter} part={mishnahOf(l)} />),
    },
    mikvaot: {
      icon: 'library-outline', title: tr("מקואות פרק ז׳, משניות ד׳–ז׳"), hint: tr("פותחות באותיות נשמה"),
      body: () => <MishnahBlock part={NESHAMA_MISHNAYOT} />,
    },
    kelim: {
      icon: 'library-outline', title: nusach === 'edot' ? tr("כלים פרק כ״ד") : tr("כלים פרק כ״ד, משניות א׳–ג׳"),
      body: () => <MishnahBlock part={kelimFor(nusach)} />,
    },
    kaddishYatom: {
      icon: 'people-outline',
      title: nusach === 'edot' ? tr("יש מניין? קדיש יהא שלמא") : tr("יש מניין? קדיש יתום"),
      hint: withNusach(nusach === 'edot' ? tr("בסיום התהילים") : tr("כשאומרים תהילים בלבד")),
      body: prayer('kaddishYatom'),
    },
    kaddish: {
      icon: 'people-outline',
      title: nusach === 'edot' ? tr("יש מניין? קדיש על ישראל") : tr("יש מניין? קדיש דרבנן"),
      hint: withNusach(tr("בסיום המשניות")),
      body: () => (
        <>
          {AGGADAH.map((line, i) => <Prose key={i}>{line}</Prose>)}
          {prayer('kaddish')()}
        </>
      ),
    },
    hashkava: {
      icon: 'people-outline', title: nusach === 'edot' ? tr("השכבה") : tr("אל מלא רחמים"),
      hint: withNusach(tr("במניין")), body: prayer('hashkava'),
    },
  };
  const parts: PartDef[] = STUDY_ORDER[nusach].map((key) => ({ key, ...all[key] }));
  const chosen = parts.filter((p) => !skipped.includes(p.key));
  const allChosen = chosen.length === parts.length;
  // Only the parts of this nusach change; what was left out of another stays so.
  const chooseAll = () => {
    const keys = parts.map((p) => p.key);
    const others = skipped.filter((k) => !keys.includes(k));
    setSkipped(allChosen ? [...others, ...keys] : others);
  };

  // The ScrollView's direct children: the name card, then each part's button
  // followed by its body when open. The buttons are the sticky ones.
  const children: React.ReactNode[] = [
    <View key="name" style={[s.card, { marginBottom: 12 }]}>
      <Text style={s.nameLabel}>{tr("שם הנפטר/ת")}</Text>
      <TextInput
        style={s.input} value={name} onChangeText={setName}
        placeholder={tr("לדוגמה: משה בן אריה")} placeholderTextColor={Colors.textMuted}
        textAlign="right" autoCorrect={false}
      />
      <Text style={s.hint}>
        {tr("עם השם, התהילים והמשניות מצטמצמים לאותיות השם. בלי שם מוצג כל האלף־בית. לא רוצים חלק? פשוט לא לוחצים עליו וממשיכים לבא אחריו.")}
      </Text>
      <Text style={[s.nameLabel, { marginTop: 14 }]}>{tr("נוסח התפילות והקדיש")}</Text>
      <View style={s.chipRow}>
        {STUDY_NUSACH_LABELS.map(([k, label]) => (
          <TouchableOpacity
            key={k} style={[s.chip, nusach === k && s.chipOn]} onPress={() => setNusach(k)}
            activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: nusach === k }}
          >
            <Text style={[s.chipTxt, nusach === k && s.chipTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{tr(label)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>,
    choosing ? (
      <Text key="choose" style={s.chooseHint}>{tr("סמנו את החלקים לקריאה רצופה.")}</Text>
    ) : (
      <TouchableOpacity
        key="choose" style={s.chooseBtn} onPress={() => setChoosing(true)}
        activeOpacity={0.75} accessibilityRole="button"
      >
        <Ionicons name="checkbox-outline" size={20} color={ACCENT} />
        <Text style={s.chooseBtnTxt}>{tr("בחירה לקריאה")}</Text>
      </TouchableOpacity>
    ),
  ];
  parts.forEach((p) => {
    const isOpen = !choosing && open === p.key;
    children.push(
      <PartHead
        key={`${p.key}-head`} icon={p.icon} title={p.title} hint={p.hint}
        open={isOpen} onPress={() => (choosing ? choose(p.key) : toggle(p.key))}
        checked={choosing ? !skipped.includes(p.key) : undefined}
        onLayout={(e) => {
          const { y, height } = e.nativeEvent.layout;
          heads.current[p.key] = { y, h: height };
          if (showNext.current === p.key) {
            showNext.current = null;
            scroller.current?.scrollTo({ y, animated: false });
          }
        }}
      />,
    );
    if (isOpen) {
      children.push(
        <View
          key={`${p.key}-body`} style={s.partBody}
          onLayout={(e) => { bodies.current[p.key] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; }}
        >
          {p.body()}
        </View>,
      );
    }
  });

  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title={tr("לימוד לעילוי נשמה")}
        subtitle={tr("תהילים, משניות ומזמורי בית העלמין")}
        onBack={() => navigation.goBack()}
      />

      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scroller}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[s.list, { paddingBottom: choosing ? 16 : bottom + 24 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {currentLang() !== 'he' && (
            <View style={s.langNotice}>
              <Ionicons name="information-circle-outline" size={18} color={ACCENT} />
              <Text style={s.langNoticeTxt}>{tr("הטקסטים בעמוד זה — תהילים, משניות, קדיש ותפילות — נמצאים בעברית בלבד. אין להם תרגום באפליקציה.")}</Text>
            </View>
          )}
          {children}
        </ScrollView>
        {!choosing && (
          <StickyOverlay
            parts={parts} open={open} heads={heads} bodies={bodies}
            subscribe={subscribe} onToggle={toggle}
          />
        )}
      </View>

      {choosing && (
        <View style={[s.chooseBar, { paddingBottom: bottom + 10 }]}>
          <TouchableOpacity
            style={[s.readBtn, !chosen.length && s.readBtnOff]} disabled={!chosen.length}
            onPress={() => setReading(true)} activeOpacity={0.8} accessibilityRole="button"
          >
            <Text style={s.readBtnTxt}>{tr("קריאה רצופה (")}{chosen.length})</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.cancelBtn} onPress={chooseAll} accessibilityRole="button">
            <Text style={s.chooseAllTxt}>{allChosen ? tr("נקה הכל") : tr("בחר הכל")}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.cancelBtn} onPress={() => setChoosing(false)} accessibilityRole="button">
            <Text style={s.cancelTxt}>{tr("ביטול")}</Text>
          </TouchableOpacity>
        </View>
      )}

      {reading && (
        <ReadingModal
          accent={ACCENT}
          title={tr("קריאה רצופה")}
          subtitle={hasName ? tr("לעילוי נשמת {{p0}}", { p0: name.trim() }) : tr("נוסח {{p0}}", { p0: nusachLabel(nusach) })}
          onClose={() => setReading(false)}
        >
          {chosen.map((p) => (
            <View key={p.key} style={s.partBody}>
              <Text style={s.readTitle}>{p.title}</Text>
              {p.body()}
            </View>
          ))}
        </ReadingModal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  langNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: ACCENT + '14', borderRadius: Radius.md, padding: 12, marginBottom: 12 },
  langNoticeTxt: { flex: 1, fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  container: { flex: 1, backgroundColor: Colors.background },
  list: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  card: { ...CardShell },

  nameLabel: { fontSize: 14, fontWeight: '700', color: Colors.text, marginBottom: 8, ...RTL_TEXT },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, color: Colors.text,
    ...RTL_TEXT,
  },
  hint: { fontSize: 12.5, color: Colors.textMuted, marginTop: 8, lineHeight: 18, ...RTL_TEXT },

  // The opaque strip behind a sticky button, so text scrolling under it does
  // not show through the gap around the card.
  overlay: { position: 'absolute', left: 0, right: 0, paddingHorizontal: Spacing.md, zIndex: 10, elevation: 10 },
  headWrap: { backgroundColor: Colors.background, paddingTop: 2, paddingBottom: 4 },
  partHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 0 },
  partHeadOpen: { borderWidth: 1, borderColor: ACCENT + '66' },
  partTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, ...RTL_TEXT },
  partHint: { fontSize: 12.5, color: Colors.textMuted, marginTop: 1, ...RTL_TEXT },
  closeTxt: { fontSize: 13, fontWeight: '700', color: ACCENT },
  partBody: { ...CardShell, marginBottom: 12 },

  block: { marginBottom: 28 },
  groupLabel: { fontSize: 13, fontWeight: '700', color: Colors.textMuted, marginBottom: 8, ...RTL_TEXT },
  blockHead: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: ACCENT + '14', borderRadius: Radius.md, paddingVertical: 6, paddingHorizontal: 12,
  },
  blockLetter: { fontSize: 28, fontWeight: '800', color: ACCENT },
  blockText: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary, flex: 1, ...RTL_TEXT },

  chooseBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderColor: ACCENT, borderRadius: Radius.full, paddingVertical: 10, marginBottom: 10,
  },
  chooseBtnTxt: { fontSize: 15, fontWeight: '700', color: ACCENT },
  chooseHint: {
    fontSize: 14, color: Colors.textSecondary, textAlign: 'center', paddingVertical: 11, marginBottom: 10,
    writingDirection: 'rtl',
  },
  chooseBar: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 10, paddingHorizontal: Spacing.md,
    backgroundColor: Colors.cardBackground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border,
  },
  readBtn: { flex: 1, alignItems: 'center', backgroundColor: ACCENT, borderRadius: Radius.full, paddingVertical: 12 },
  readBtnOff: { opacity: 0.4 },
  readBtnTxt: { fontSize: 16, fontWeight: '700', color: '#fff' },
  cancelBtn: { paddingVertical: 12, paddingHorizontal: 10 },
  chooseAllTxt: { fontSize: 15, fontWeight: '700', color: ACCENT },
  cancelTxt: { fontSize: 15, fontWeight: '600', color: Colors.textSecondary },
  readTitle: { fontSize: 18, fontWeight: '800', color: ACCENT, marginBottom: 14, ...RTL_TEXT },

  missing: { fontSize: 14, lineHeight: 22, color: Colors.textMuted, ...RTL_TEXT },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 6, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: Colors.border,
  },
  chipOn: { borderColor: ACCENT, backgroundColor: ACCENT + '18' },
  chipTxt: { fontSize: 13.5, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: ACCENT, fontWeight: '700' },

  instruction: { fontSize: 13, color: Colors.textMuted, marginBottom: 10, ...RTL_TEXT, textAlign: 'center' },
  draft: {
    fontSize: 13, lineHeight: 19, color: Colors.textSecondary, backgroundColor: ACCENT + '14',
    borderRadius: Radius.md, padding: 10, marginBottom: 14, ...RTL_TEXT,
  },

  prose: { fontSize: 21, lineHeight: 34, color: Colors.text, marginBottom: 14, ...RTL_TEXT },

  verseRow: {
    flexDirection: 'row', gap: 10, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  verseNum: { width: 30, fontSize: 13, fontWeight: '700', color: ACCENT, paddingTop: 4, ...RTL_TEXT },
  verseStar: { width: 10, fontSize: 17, fontWeight: '700', color: ACCENT, paddingTop: 5, ...RTL_TEXT },
  verseBody: { flex: 1, fontSize: 21, lineHeight: 34, color: Colors.text, ...RTL_TEXT },
});
