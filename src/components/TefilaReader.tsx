import { hebrewLetters } from '../utils/hebrewLetters';
import React, { useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Pressable, Modal } from 'react-native';
import ReadingView, { ReadingHandle } from './ReadingView';
import { useStoredState } from '../hooks/useStoredState';
import PrayerLines from './PrayerLines';
import SiddurIndex from './SiddurIndex';
import JumpMenu from './JumpMenu';
import {
  Service, TefilaNusach, LibraryNusach, Siddur, TorahData, tefilaConditions, holds, isAddition, torahReading, tefilaDayNames, isYomTov, kaddishLines,
} from '../utils/tefila';
import { Line } from '../utils/brachotDay';
import { formatHebrewDate } from '../utils/hebrewDate';
import { Colors, Spacing, Radius, CardShell } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * The weekday prayers, put together for the day: its additions are in their
 * places and highlighted, and what is not said is left out. Loaded on first
 * use, as the texts are large.
 */

const load = {
  edot: () => require('../data/tefilot/edot.json') as Siddur,
  ashkenaz: () => require('../data/tefilot/ashkenaz.json') as Siddur,
  torah: () => require('../data/tefilot/torah.json') as TorahData,
};

const SERVICES: [Service, string][] = [['shacharit', 'שחרית'], ['mincha', 'מנחה'], ['arvit', 'ערבית']];
const NUSACHIM: [TefilaNusach, string][] = [['edot', 'עדות המזרח'], ['ashkenaz', 'אשכנז']];
type Mode = 'day' | 'all';
// The Yemenite text is not sorted by day, so it is only in the whole siddur.
const ALL_NUSACHIM: [LibraryNusach, string][] = [...NUSACHIM, ['teiman', 'תימן (בלדי)']];
const ALIYOT = ['כהן', 'לוי', 'ישראל', 'רביעי', 'חמישי', 'שישי', 'שביעי'];
const BOOKS: Record<string, string> = {
  Genesis: 'בראשית', Exodus: 'שמות', Leviticus: 'ויקרא', Numbers: 'במדבר', Deuteronomy: 'דברים',
};
// The Metsudah text is CC BY: it has to be credited.
const SOURCES: Record<TefilaNusach, string> = {
  edot: 'ספריא · סידור עדות המזרח, Shaliehsaboo Edition (CC0)',
  ashkenaz: 'ספריא · The Metsudah siddur, 1981 (CC BY); ראש חודש: Daat Siddur Ashkenaz (נחלת הכלל)',
};
const TEIMAN_SOURCE = 'ויקיטקסט, סידור נוסח תימן בלדי (CC BY-SA)';
const RTL_TEXT = { writingDirection: 'rtl' as const };

const plain = (text: string): Line => ({ text, today: false, off: false });

function initialService(now: Date, shkia?: number | null): Service {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < 4 * 60) return 'arvit';
  if (minutes < 12 * 60) return 'shacharit';
  return minutes < (shkia || 18 * 60) ? 'mincha' : 'arvit';
}

/** "37:1-37:3" as לז, א–ג; a part that runs into the next chapter names both. */
function verseRange(from: string, to: string) {
  const [[c1, v1], [c2, v2]] = [from, to].map((r) => r.split(':').map((n) => hebrewLetters(Number(n))));
  return c1 === c2 ? `${c1}, ${v1}–${v2}` : `${c1}, ${v1} – ${c2}, ${v2}`;
}

/** The buttons of the day's readers, and the verses of the one pressed. */
function torahLines(reading: { ref: string; verses: string[] }[], open: number): Line[] {
  const chosen = reading[open];
  if (!chosen) return [plain('@aliyot')];
  const [, book, from, to] = chosen.ref.match(/^(\S+) (\S+)-(\S+)$/)!;
  return [
    plain('@aliyot'),
    plain(`## ${ALIYOT[open]} · ${BOOKS[book]} ${verseRange(from, to)}`),
    { ...plain(chosen.verses.join(' ')), taamim: true },
  ];
}

function compose(nusach: TefilaNusach, service: Service, day: Date, mahEarly: boolean, open: number) {
  const siddur = load[nusach]();
  const on = tefilaConditions(day, service);
  const reading = torahReading(load.torah(), day, service);
  if (mahEarly) on.add('mahEarly');
  if (reading) on.add('torah');
  const lines: Line[] = [];
  const aliyot = reading ? ALIYOT.slice(0, reading.length) : [];
  // The prayer's parts, for the jump menu: each title and the line it is on.
  const contents: { title: string; line: number }[] = [];
  for (const id of siddur.services[service]) {
    const section = siddur.sections[id];
    if (!holds(section.w, on)) continue;
    // A section with no title carries straight on from the one before it.
    if (section.title) {
      contents.push({ title: section.title, line: lines.length });
      lines.push(plain(`## ${section.title}`));
    }
    for (const part of section.parts) {
      if (typeof part === 'string') lines.push(...kaddishLines(part, siddur.kaddish).map(plain));
      else if (Array.isArray(part)) {
        const [w, text] = part;
        if (holds(w, on)) lines.push(...kaddishLines(text, siddur.kaddish).map((t) => ({ text: t, today: isAddition(w, on), off: false })));
      } else if (reading) lines.push(...torahLines(reading, open));
    }
  }
  return { lines, on, contents, aliyot };
}

type Chip = { label: string; on: boolean; press: () => void; menu?: boolean };

/** One thin line of choices that scrolls sideways, fixed above the text like the
 *  section bar of the synagogue's edit form. A divider parts the groups. */
function Strip({ groups }: { groups: Chip[][] }) {
  return (
    <View style={s.bar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.barRow}>
        {groups.map((chips, i) => (
          <React.Fragment key={i}>
            {i > 0 && <View style={s.divider} />}
            {chips.map((c) => (
              <TouchableOpacity
                key={c.label} style={[s.chip, c.on && s.chipOn]} onPress={c.press}
                activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ selected: c.on }}
              >
                <Text style={[s.chipTxt, c.on && s.chipTxtOn]}>{tr(c.label)}{c.menu ? ' ▾' : ''}</Text>
              </TouchableOpacity>
            ))}
          </React.Fragment>
        ))}
      </ScrollView>
    </View>
  );
}

export default function TefilaReader({ nusach, onNusach, shkia, start }: {
  nusach: TefilaNusach; onNusach: (n: TefilaNusach) => void; shkia?: number | null; start?: Service;
}) {
  const [now] = useState(() => new Date());
  const [chosen, setService] = useState<Service | null>(start ?? null);
  const [offset, setOffset] = useState(0);
  const [mode, setMode] = useState<Mode>('day');
  const [teiman, setTeiman] = useState(false);
  // Where "ma nomar" is said is a person's custom, so it is remembered.
  const [mahEarly, setMahEarly] = useStoredState('siddur.mahNomarEarly', false);
  const [nusachMenu, setNusachMenu] = useState(false);
  const service = chosen ?? initialService(now, shkia);

  // Arvit opens the next Hebrew day; after midnight it still belongs to today.
  const eve = service === 'arvit' && now.getHours() >= 4 ? 1 : 0;
  const time = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset + eve, 12).getTime();
  const day = new Date(time);
  const civil = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
  // The aliyah on screen; another day or prayer starts with none.
  const [picked, setPicked] = useState({ at: '', i: -1 });
  const at = `${service}-${time}`;
  const open = picked.at === at ? picked.i : -1;
  const { lines, on, contents, aliyot } = useMemo(
    () => compose(nusach, service, new Date(time), mahEarly, open), [nusach, service, time, mahEarly, open],
  );
  const names = tefilaDayNames(day, on);
  // Shabbat and Yom Tov have prayers of their own, which are not here.
  const rest = on.has('dow6') || isYomTov(day);

  const step = (label: string, to: number) => (
    <TouchableOpacity style={s.step} onPress={() => setOffset(to)} accessibilityRole="button">
      <Text style={s.stepTxt}>{tr(label)}</Text>
    </TouchableOpacity>
  );

  const reading = useRef<ReadingHandle>(null);
  const cardY = useRef(0);
  const headingY = useRef<Record<number, number>>({});
  const [menu, setMenu] = useState(false);
  const jump = (line: number) => {
    setMenu(false);
    reading.current?.jumpTo(cardY.current + (headingY.current[line] ?? 0) - 8);
  };

  const all = mode === 'all';
  const shown: LibraryNusach = all && teiman ? 'teiman' : nusach;
  const pickNusach = (n: LibraryNusach) => { setTeiman(n === 'teiman'); if (n !== 'teiman') onNusach(n); };
  const nusachim = all ? ALL_NUSACHIM : NUSACHIM;
  // One button for the nusach: it opens the list to choose from.
  const nusachChips: Chip[] = [{
    label: nusachim.find(([k]) => k === shown)![1], on: true, menu: true, press: () => setNusachMenu(true),
  }];
  const groups: Chip[][] = all
    ? [[{ label: 'תפילת היום', on: false, press: () => setMode('day') }], nusachChips]
    : [
      SERVICES.map(([k, label]) => ({ label, on: service === k, press: () => setService(k) })),
      nusachChips,
      [{ label: 'כל הסידור', on: false, press: () => setMode('all') }],
    ];

  return (
    <View style={s.screen}>
      <Strip groups={groups} />
      {all ? (
        <SiddurIndex
          key={shown} nusach={shown} onExit={() => setMode('day')}
          credits={<Text style={s.credits}>{tr("מקורות הנוסח:")}{' '}{shown === 'teiman' ? TEIMAN_SOURCE : SOURCES[nusach]}</Text>}
        />
      ) : (
        <ReadingView handle={reading} key={`${nusach}-${service}-${offset}`} accent={Colors.primary} contentContainerStyle={s.list}>
          <View style={s.stepRow}>
            {step('יום קודם', offset - 1)}
            <Text style={s.day}>{`${formatHebrewDate(day)} · ${civil.getDate()}.${civil.getMonth() + 1}${names.length ? ` · ${names.join(', ')}` : ''}`}</Text>
            {step('יום הבא', offset + 1)}
          </View>
          {offset !== 0 && <View style={s.today}>{step('חזרה להיום', 0)}</View>}
          {rest
            ? <Text style={s.rest}>{tr("בשבת ובחג אין כאן תפילות.")}</Text>
            : (
              // A long press anywhere on the prayer opens the list of its parts.
              <Pressable
                style={s.card} accessible={false} delayLongPress={450} onLongPress={() => setMenu(true)}
                onLayout={(e) => { cardY.current = e.nativeEvent.layout.y; }}
              >
                <PrayerLines
                  lines={lines}
                  choice={{
                    label: mahEarly
                      ? '״מה נאמר״ נאמר כאן · להחזיר להמשך'
                      : 'יש נוהגים לומר כאן ״מה נאמר״ · להצגה',
                    toggle: () => setMahEarly(!mahEarly),
                  }}
                  aliyot={{ names: aliyot, open, pick: (i) => setPicked({ at, i: i === open ? -1 : i }) }}
                  onHeading={(i, y) => { headingY.current[i] = y; }}
                  onRestart={jump} />
              </Pressable>
            )}
          <Text style={s.credits}>{tr("מקורות הנוסח:")}{' '}{SOURCES[nusach]}{' · '}קריאת התורה: tanach.us ו־hebcal.com</Text>
        </ReadingView>
      )}
      <Modal visible={nusachMenu} transparent animationType="fade" onRequestClose={() => setNusachMenu(false)}>
        <Pressable style={s.shade} onPress={() => setNusachMenu(false)} accessibilityLabel={tr("סגירה")}>
          <Pressable style={s.menu} accessible={false}>
            <Text style={s.menuTitle}>{tr("נוסח")}</Text>
            {nusachim.map(([k, label]) => (
              <TouchableOpacity
                key={k} style={s.menuRow} onPress={() => { setNusachMenu(false); pickNusach(k); }}
                accessibilityRole="button" accessibilityState={{ selected: k === shown }}
              >
                <Text style={[s.menuTxt, k === shown && { color: Colors.primary }]}>{tr(label)}</Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
      <JumpMenu visible={menu && !all} items={contents} onPick={jump} onClose={() => setMenu(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  list: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
  card: { ...CardShell, marginBottom: 12 },
  screen: { flex: 1 },
  shade: { flex: 1, backgroundColor: '#00000066', justifyContent: 'center', padding: 32 },
  menu: { backgroundColor: Colors.cardBackground, borderRadius: Radius.lg, paddingVertical: 8, maxHeight: '85%' },
  menuTitle: { fontSize: 13, fontWeight: '700', color: Colors.textMuted, textAlign: 'center', paddingVertical: 6 },
  menuRow: { paddingVertical: 11, borderTopWidth: 1, borderTopColor: Colors.border },
  menuTxt: { fontSize: 16, fontWeight: '700', color: Colors.text, textAlign: 'center', ...RTL_TEXT },
  bar: { borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.background },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  divider: { width: 1, height: 18, backgroundColor: Colors.border, marginHorizontal: 2 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: Colors.white },
  day: { flex: 1, fontSize: 13, fontWeight: '700', color: Colors.text, textAlign: 'center', ...RTL_TEXT },
  stepRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  today: { alignItems: 'center', marginBottom: 8 },
  step: { paddingVertical: 4, paddingHorizontal: 4 },
  stepTxt: { fontSize: 12.5, fontWeight: '700', color: Colors.primary },
  credits: { fontSize: 11.5, lineHeight: 17, color: Colors.textMuted, marginBottom: 16, ...RTL_TEXT },
  rest: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', marginTop: 16, ...RTL_TEXT },
});
