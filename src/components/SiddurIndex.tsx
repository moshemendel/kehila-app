import React, { useMemo, useRef, useState } from 'react';
import { Text, View, StyleSheet, TouchableOpacity, Pressable } from 'react-native';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import JumpMenu from './JumpMenu';
import { Ionicons } from '@expo/vector-icons';
import ReadingView, { ReadingHandle } from './ReadingView';
import PrayerLines from './PrayerLines';
import {
  LibraryNusach, SiddurLibrary, LibrarySection, LibraryRef, Siddur, tefilaConditions, holds, isAddition, kaddishLines, Kaddish,
} from '../utils/tefila';
import { Line } from '../utils/brachotDay';
import { Colors, Spacing, CardShell } from '../utils/theme';
import { tr } from '../i18n/tr';

/** The whole weekday siddur: pick a part and read it. Nothing is left out by
 *  the day, so each part carries its own directions; only the Amidah, which is
 *  one text for all the prayers, is put together for today. */
const load: Record<LibraryNusach, () => SiddurLibrary> = {
  edot: () => require('../data/tefilot/all-edot.json'),
  ashkenaz: () => require('../data/tefilot/all-ashkenaz.json'),
  teiman: () => require('../data/tefilot/all-teiman.json'),
};

const days: Record<'edot' | 'ashkenaz', () => Siddur> = {
  edot: () => require('../data/tefilot/edot.json'),
  ashkenaz: () => require('../data/tefilot/ashkenaz.json'),
};

type Part = { title: string; lines: (string | Line)[] };

/** The lines a referring part stands for. */
function resolve(x: LibrarySection | LibraryRef, nusach: LibraryNusach, library: SiddurLibrary): Part[] {
  const kaddish: Kaddish | undefined = nusach === 'teiman' ? library.kaddish : days[nusach]().kaddish;
  const said = (lines: string[]) => lines.flatMap((l) => kaddishLines(l, kaddish));
  if (!('ref' in x)) return [{ title: x.title, lines: said(x.lines) }];
  if (nusach === 'teiman' || !x.service) {
    return (library.amidah ?? []).filter((y) => !x.skip?.includes(y.title))
      .map((y) => ({ title: y.title, lines: said(y.lines) }));
  }
  // For Arvit the day is the one that begins that evening.
  const now = new Date();
  const eve = x.service === 'arvit' && now.getHours() >= 4 ? 1 : 0;
  const on = tefilaConditions(new Date(now.getFullYear(), now.getMonth(), now.getDate() + eve, 12), x.service);
  const siddur = days[nusach]();
  const lines = x.ref.flatMap((id) => siddur.sections[id].parts).flatMap((part): Line[] => {
    if (typeof part === 'string') return kaddishLines(part, kaddish).map((text) => ({ text, today: false, off: false }));
    if (!Array.isArray(part) || !holds(part[0], on)) return [];
    return kaddishLines(part[1], kaddish).map((text) => ({ text, today: isAddition(part[0], on), off: false }));
  });
  return [{ title: x.title, lines }];
}

/** Main headings of the long prayers: [heading, the part it starts at], in order. */
const MAIN_HEADS: Record<string, [string, string][]> = {
  'תפילת שחרית': [['הכנה וברכות השחר', 'מודה אני'], ['קרבנות', 'עקדה'], ['קריאת שמע וברכותיה', 'ברכו'], ['עמידה', 'עמידה'], ['וידוי ותחנון', 'וידוי וי"ג מידות'], ['סיום התפילה', 'אשרי']],
  'שחרית לימי החול': [['הכנה', 'פתיחת אליהו'], ['זמירות', 'פטום הקטורת'], ['קריאת שמע וברכותיה', 'ק"ש וברכותיה'], ['עמידה', 'עמידה'], ['וידוי', 'וידוי'], ['קריאת התורה', 'קריאת התורה'], ['סיום התפילה', 'אשרי']],
  'שחרית לחול': [['הכנה וברכות השחר', 'מודה אני'], ['פסוקי דזמרה', 'המהולל'], ['קריאת שמע וברכותיה', 'ברכה ראשונה'], ['עמידה', 'עמידה'], ['וידוי ותחנון', 'נפילת אפים'], ['קריאת התורה', 'קריאת התורה'], ['סיום התפילה', 'תהלה לדוד']],
};

export default function SiddurIndex({ nusach, credits, onExit }: {
  nusach: LibraryNusach; credits: React.ReactNode;
  /** Back from the list itself. */
  onExit: () => void;
}) {
  const groups = useMemo(() => {
    const library = load[nusach]();
    return library.groups.map((g) => ({
      title: g.title, flow: g.flow, sections: g.sections.flatMap((x) => resolve(x, nusach, library)),
    }));
  }, [nusach]);
  const [group, setGroup] = useState<number | null>(null);
  const [section, setSection] = useState<number | null>(null);
  const picked = group === null ? null : groups[group];
  // A chosen part opens the whole of its prayer, scrolled to that part.
  const whole = picked && section !== null ? picked.sections.flatMap((x) => {
    // A part that opens with the prayer's own name has that name above its own.
    const first = typeof x.lines[0] === 'string' ? x.lines[0] : x.lines[0]?.text ?? '';
    const named = first.replace(/[\u0591-\u05C7]/g, '').startsWith('תפילת ') && first.length < 60;
    return named ? [`## ${first}`, `## ${x.title}`, ...x.lines.slice(1)] : [`## ${x.title}`, ...x.lines];
  }) : null;
  const start = picked && section !== null
    ? picked.sections.slice(0, section).reduce((n, x) => n + x.lines.length + 1, 0) : 0;
  const reading = useRef<ReadingHandle>(null);
  const cardY = useRef(0);
  const arrived = useRef('');
  const headings = useRef<Record<number, number>>({});
  const arrive = (y: number) => {
    const at = `${group}-${section}`;
    if (arrived.current === at) return;
    arrived.current = at;
    // The card's own place is measured in the same pass; wait for it.
    setTimeout(() => reading.current?.jumpTo(cardY.current + y - 8), 120);
  };

  const back = () => {
    if (section !== null && picked && !picked.flow && picked.sections.length > 1) setSection(null);
    else { setSection(null); setGroup(null); }
    arrived.current = '';
  };
  // Back, the header's arrow or the phone's, undoes one step at a time.
  const navigation = useNavigation<any>();
  usePreventRemove(true, ({ data }) => {
    if (data.action.type !== 'GO_BACK' && data.action.type !== 'POP') navigation.dispatch(data.action);
    else if (group !== null) back();
    else onExit();
  });
  // A long press on the prayer lists its parts, as in the prayer of the day.
  const [menu, setMenu] = useState(false);
  let line = 0;
  // The long prayers are listed under main headings: each heading starts at its first part.
  const headState = { group: '', next: 0, head: '' };
  const headOf = (group: string, part: string) => {
    const heads = MAIN_HEADS[group];
    if (!heads) return undefined;
    if (headState.group !== group) Object.assign(headState, { group, next: 0, head: '' });
    if (headState.next < heads.length && heads[headState.next][1] === part) headState.head = heads[headState.next++][0];
    return headState.head || undefined;
  };
  const contents = section === null || !picked ? [] : picked.sections.map((x) => {
    const at = { title: x.title, line, head: headOf(picked.title, x.title) };
    line += x.lines.length + 1;
    return at;
  });
  const jump = (i: number) => {
    setMenu(false);
    reading.current?.jumpTo(cardY.current + (headings.current[i] ?? 0) - 8);
  };
  const open = (g: number) => {
    setGroup(g);
    // A prayer said from start to end opens on its text.
    setSection(groups[g].flow || groups[g].sections.length === 1 ? 0 : null);
  };
  const row = (label: string, onPress: () => void, i: number) => (
    <TouchableOpacity key={i} style={[s.row, i > 0 && s.divider]} onPress={onPress} accessibilityRole="button">
      <Text style={s.rowTxt}>{label}</Text>
      <Ionicons name="chevron-back" size={16} color={Colors.textMuted} />
    </TouchableOpacity>
  );

  return (
    <ReadingView handle={reading} key={`${nusach}-${group}-${section}`} accent={Colors.primary} contentContainerStyle={s.list}>
      {picked && (
        <TouchableOpacity style={s.back} onPress={back} accessibilityRole="button">
          <Text style={s.backTxt}>{tr("חזרה לרשימה")}</Text>
        </TouchableOpacity>
      )}
      <Pressable
        style={s.card} accessible={false} delayLongPress={450}
        onLongPress={contents.length > 1 ? () => setMenu(true) : undefined}
        onLayout={(e) => { cardY.current = e.nativeEvent.layout.y; }}
      >
        {whole ? (
          <PrayerLines
            lines={whole}
            onHeading={(i, y) => { headings.current[i] = y; if (i === start && start > 0) arrive(y); }}
            onRestart={jump}
          />
        )
          : picked ? picked.sections.map((x, i) => row(x.title, () => setSection(i), i))
            : groups.map((x, i) => row(x.title, () => open(i), i))}
      </Pressable>
      {credits}
      <JumpMenu visible={menu} items={contents} onPick={jump} onClose={() => setMenu(false)} />
    </ReadingView>
  );
}

const s = StyleSheet.create({
  list: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  card: { ...CardShell, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: Colors.border },
  rowTxt: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text, writingDirection: 'rtl' },
  back: { alignSelf: 'center', paddingVertical: 6, marginBottom: 6 },
  backTxt: { fontSize: 14, fontWeight: '800', color: Colors.primary },
});
