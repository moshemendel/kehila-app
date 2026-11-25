import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TextInput, TouchableOpacity,
  NativeSyntheticEvent, NativeScrollEvent, LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { hebrewDayLabel } from '../../utils/aveilut';
import {
  soulLetters, versesOf, mishnahOf, ALEF_BET, MIKVAOT_7, KELIM_24, CEMETERY_PSALMS,
  liturgyFor, STUDY_NUSACH_LABELS, StudyNusach, SoulLetter, MishnahPart,
} from '../../utils/soulLetters';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';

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
function PartHead({ icon, title, hint, open, onPress, onLayout }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string; open: boolean; onPress: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  return (
    <View style={s.headWrap} onLayout={onLayout}>
      <TouchableOpacity
        style={[s.card, s.partHead, open && s.partHeadOpen]} onPress={onPress} activeOpacity={0.7}
        accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? `סגירת ${title}` : `פתיחת ${title}`}
      >
        <Ionicons name={icon} size={20} color={ACCENT} />
        <View style={{ flex: 1 }}>
          <Text style={s.partTitle}>{title}</Text>
          {!!hint && <Text style={s.partHint}>{hint}</Text>}
        </View>
        {open && <Text style={s.closeTxt}>סגירה</Text>}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={open ? ACCENT : Colors.textMuted} />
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

function Numbered({ items }: { items: { n: number; text: string }[] }) {
  return (
    <>
      {items.map((v) => (
        <View key={v.n} style={s.verseRow}>
          <Text style={s.verseNum}>{hebrewDayLabel(v.n)}</Text>
          <Text style={s.verseBody}>{v.text}</Text>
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

const nusachLabel = (n: StudyNusach) => STUDY_NUSACH_LABELS.find(([k]) => k === n)?.[1] ?? '';
const missingText = (n: StudyNusach) =>
  `נוסח ${nusachLabel(n)} עדיין לא נוסף, ואנחנו לא מציגים נוסח של עדה אחרת במקומו. הוא ייכנס בתיאום עם המועצה הדתית — עד אז אפשר להשתמש בסידור.`;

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
  open: Set<string>;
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
        if (!open.has(p.key)) continue;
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
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const [name, setName] = useState('');
  const [nusach, setNusach] = useState<StudyNusach>('ashkenaz');
  const [open, setOpen] = useState<Set<string>>(new Set());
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
  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  const { name: own, neshama } = soulLetters(name);
  const hasName = own.length > 0;
  // With a name, the letters of the name (and then נשמה for the psalms, which
  // Mikvaot 7 covers for the Mishnayot). Without one, the whole alphabet.
  const psalmLetters: SoulLetter[] = hasName ? [...own, ...neshama] : ALEF_BET;
  const mishnahLetters: SoulLetter[] = hasName ? own : ALEF_BET;
  const letterList = (l: SoulLetter[]) => l.map((x) => x.letter).join(' · ');

  const parts: PartDef[] = [
    {
      key: 'psalm119', icon: 'book-outline', title: 'תהילים קי״ט',
      hint: hasName ? `אותיות: ${letterList(psalmLetters)}` : 'כל האלף־בית',
      body: () => psalmLetters.map((l, i) => (
        <View key={i} style={s.block}>
          {hasName && i === own.length && <Text style={s.groupLabel}>נשמה</Text>}
          <BlockHead letter={l.letter} text={`פסוקים ${hebrewDayLabel(l.from)}–${hebrewDayLabel(l.to)}`} />
          <Numbered items={versesOf(l)} />
        </View>
      )),
    },
    {
      key: 'mishnayot', icon: 'library-outline', title: 'משניות לפי האלף־בית',
      hint: hasName ? `אותיות: ${letterList(mishnahLetters)}` : 'פרק לכל אות',
      body: () => mishnahLetters.map((l, i) => <MishnahBlock key={i} letter={l.letter} part={mishnahOf(l)} />),
    },
    {
      key: 'mikvaot', icon: 'library-outline', title: 'מסכת מקואות פרק ז׳', hint: 'אותיות נשמה',
      body: () => <MishnahBlock part={MIKVAOT_7} />,
    },
    {
      key: 'kelim', icon: 'library-outline', title: 'מסכת כלים פרק כ״ד',
      body: () => <MishnahBlock part={KELIM_24} />,
    },
    {
      key: 'kaddish', icon: 'chatbubble-ellipses-outline', title: 'קדיש דרבנן', hint: `אחרי הלימוד · נוסח ${nusachLabel(nusach)}`,
      body: () => {
        const lines = liturgyFor('kaddish', nusach, city?.mourningLiturgy);
        if (!lines) return <Text style={s.missing}>{missingText(nusach)}</Text>;
        return lines.map((line, i) => <Text key={i} style={s.prose}>{line}</Text>);
      },
    },
    {
      key: 'cemeteryBlessing', icon: 'flower-outline', title: 'ברכת בית העלמין',
      body: () => {
        const lines = liturgyFor('cemeteryBlessing', nusach, city?.mourningLiturgy);
        if (!lines) return <Text style={s.missing}>{missingText(nusach)}</Text>;
        return lines.map((line, i) => <Text key={i} style={s.prose}>{line}</Text>);
      },
    },
    {
      key: 'cemetery', icon: 'flower-outline', title: 'מזמורי תהילים בבית העלמין', hint: 'לג, טז, יז, עב, צא, קד, קל',
      body: () => CEMETERY_PSALMS.map((p) => (
        <View key={p.n} style={s.block}>
          <BlockHead text={p.title} />
          <Numbered items={p.verses} />
        </View>
      )),
    },
  ];

  // The ScrollView's direct children: the name card, then each part's button
  // followed by its body when open. The buttons are the sticky ones.
  const children: React.ReactNode[] = [
    <View key="name" style={[s.card, { marginBottom: 12 }]}>
      <Text style={s.nameLabel}>שם הנפטר/ת</Text>
      <TextInput
        style={s.input} value={name} onChangeText={setName}
        placeholder="לדוגמה: משה בן אריה" placeholderTextColor={Colors.textMuted}
        textAlign="right" autoCorrect={false}
      />
      <Text style={s.hint}>
        עם השם, התהילים והמשניות מצטמצמים לאותיות השם. בלי שם מוצג כל האלף־בית.
        לא רוצים חלק? פשוט לא לוחצים עליו וממשיכים לבא אחריו.
      </Text>
      <Text style={[s.nameLabel, { marginTop: 14 }]}>נוסח התפילות והקדיש</Text>
      <View style={s.chipRow}>
        {STUDY_NUSACH_LABELS.map(([k, label]) => (
          <TouchableOpacity
            key={k} style={[s.chip, nusach === k && s.chipOn]} onPress={() => setNusach(k)}
            activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: nusach === k }}
          >
            <Text style={[s.chipTxt, nusach === k && s.chipTxtOn]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>,
  ];
  parts.forEach((p) => {
    const isOpen = open.has(p.key);
    children.push(
      <PartHead
        key={`${p.key}-head`} icon={p.icon} title={p.title} hint={p.hint}
        open={isOpen} onPress={() => toggle(p.key)}
        onLayout={(e) => { heads.current[p.key] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; }}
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
        title="לימוד לעילוי נשמה"
        subtitle="תהילים, משניות ומזמורי בית העלמין"
        onBack={() => navigation.goBack()}
      />

      <View style={{ flex: 1 }}>
        <ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        <StickyOverlay
          parts={parts} open={open} heads={heads} bodies={bodies}
          subscribe={subscribe} onToggle={toggle}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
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

  missing: { fontSize: 14, lineHeight: 22, color: Colors.textMuted, ...RTL_TEXT },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 6, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: Colors.border,
  },
  chipOn: { borderColor: ACCENT, backgroundColor: ACCENT + '18' },
  chipTxt: { fontSize: 13.5, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: ACCENT, fontWeight: '700' },

  prose: { fontSize: 19, lineHeight: 32, color: Colors.text, marginBottom: 14, ...RTL_TEXT },

  verseRow: {
    flexDirection: 'row', gap: 10, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  verseNum: { width: 30, fontSize: 13, fontWeight: '700', color: ACCENT, paddingTop: 4, ...RTL_TEXT },
  verseBody: { flex: 1, fontSize: 19, lineHeight: 32, color: Colors.text, ...RTL_TEXT },
});
