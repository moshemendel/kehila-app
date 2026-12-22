import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import ReadingModal from './ReadingModal';
import JustifiedText from './JustifiedText';
import KaddishReveal from './KaddishReveal';
import { KADDISH_EDOT, withoutAlYisrael } from '../data/mourningPrayers';
import RABBI_CHANANYA from '../data/rabbiChananya.json';
import { useReadingScale } from './ReadingView';
import { useStoredState } from '../hooks/useStoredState';
import { usePrayerFont, fontFor } from '../utils/prayerFont';
import { Colors, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';
import TEXTS from '../data/marriage.json';

/**
 * The texts of a wedding, to read: the order under the chuppah with the seven
 * blessings, and the wording of the ketubah. Taken as published — Sefaria's
 * Siddur Edot HaMizrach (CC0) and Hebrew Wikisource (CC BY-SA) for Ashkenaz
 * and the ketubah. Like the rest of the liturgy they stay in Hebrew.
 */

type Nusach = 'edot' | 'ashkenaz';
const NUSACH_LABEL: Record<Nusach, string> = { edot: 'עדות המזרח', ashkenaz: 'אשכנז' };

/** The Kaddishes a reading may end with, behind a "יש מניין?" button. Edot
 *  HaMizrach, as the orders that call for them (the Chida's, the brit) are.
 *  רבי חנניה בן עקשיא introduces the Kaddish על ישראל after Mishnayot and
 *  is said only with it, so it is behind the same button; Yehe Shelama has none. */
const KADDISH: Record<string, { title: string; opening: string[]; lines: string[] }> = {
  rabbanan: { title: 'קדיש על ישראל', opening: RABBI_CHANANYA as string[], lines: KADDISH_EDOT },
  yatom:    { title: 'קדיש יהא שלמא', opening: [], lines: withoutAlYisrael(KADDISH_EDOT) },
};

/** A Kaddish as blocks: a line in parentheses is an instruction. */
const kaddishBlocks = ({ opening, lines }: { opening: string[]; lines: string[] }) => [
  ...opening.map((l) => ['t', l]),
  ...lines.map((l) => [l.startsWith('(') ? 'n' : 't', l]),
];

/** [heading | instruction | prayer text | plain paragraph | Kaddish (k: rabbanan/yatom), the words] */
export function Blocks({ blocks }: { blocks: string[][] }) {
  const scale = useReadingScale();
  const font = usePrayerFont();
  return (
    <>
      {blocks.map(([kind, text], i) => (
        kind === 'k' && KADDISH[text]
          ? <KaddishReveal key={i} title={KADDISH[text].title}><Blocks blocks={kaddishBlocks(KADDISH[text])} /></KaddishReveal>
          : kind === 'h'
          ? <Text key={i} style={[s.heading, { fontSize: 18 * scale }]}>{text}</Text>
          : kind === 'n'
            ? <Text key={i} style={[s.note, { fontSize: 13 * scale, lineHeight: 20 * scale }]}>{text}</Text>
          : kind === 'p'
            ? <JustifiedText key={i} style={[s.para, { fontSize: 16 * scale, lineHeight: 25 * scale }]}>{text}</JustifiedText>
            : <JustifiedText key={i} style={[s.text, fontFor(text, font), { fontSize: 20 * scale, lineHeight: 33 * scale }]}>{text}</JustifiedText>
      ))}
    </>
  );
}

function Order() {
  const [nusach, setNusach] = useStoredState<Nusach>('marriage.nusach', 'edot');
  return (
    <>
      <View style={s.toggle}>
        {(Object.keys(NUSACH_LABEL) as Nusach[]).map((n) => (
          <TouchableOpacity key={n} style={[s.toggleBtn, nusach === n && s.toggleBtnOn]} onPress={() => setNusach(n)}>
            <Text style={[s.toggleTxt, nusach === n && s.toggleTxtOn]}>{NUSACH_LABEL[n]}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {nusach === 'edot' ? (
        <>
          <Blocks blocks={TEXTS.edot.chuppah} />
          <Text style={s.source}>מקור: סידור עדות המזרח, ספריא (CC0)</Text>
        </>
      ) : (
        <>
          <Blocks blocks={TEXTS.ashkenaz.chuppah} />
          <Blocks blocks={TEXTS.ashkenaz.meal} />
          <Text style={s.source}>מקור: ויקיטקסט, סידור נוסח אשכנז (CC BY-SA)</Text>
        </>
      )}
    </>
  );
}

function Ketubah() {
  return (
    <>
      <Text style={s.warning}>
        לעיון בלבד. זהו נוסח אשכנז של הרבנות הראשית; בעדות אחרות הנוסח שונה. הכתובה שלכם נכתבת
        על ידי הרבנות. המילים בסוגריים מרובעים הן דוגמאות.
      </Text>
      <Blocks blocks={TEXTS.ketubah} />
      <Text style={s.source}>מקור: ויקיטקסט, כתובת הרבנות הראשית לישראל, אשכנז (CC BY-SA)</Text>
    </>
  );
}

export type Reading = 'order' | 'ketubah';

export const readingTitle = (which: Reading) =>
  which === 'order' ? tr("סדר החופה ושבע ברכות") : tr("נוסח הכתובה");

/** One of the texts on the reading page, while `open` names it. */
export default function MarriageReadings({ open, onClose }: { open: Reading | null; onClose: () => void }) {
  if (!open) return null;
  return (
    <ReadingModal accent={Colors.marriage} title={readingTitle(open)} onClose={onClose}>
      {open === 'order' ? <Order /> : <Ketubah />}
    </ReadingModal>
  );
}

const s = StyleSheet.create({
  toggle: {
    flexDirection: 'row', alignSelf: 'center', marginBottom: 12,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.marriage, overflow: 'hidden',
  },
  toggleBtn:   { paddingHorizontal: 18, paddingVertical: 7 },
  toggleBtnOn: { backgroundColor: Colors.marriage },
  toggleTxt:   { fontSize: 13, fontWeight: '700', color: Colors.marriage },
  toggleTxtOn: { color: Colors.white },

  // Hebrew text whatever the app's language.
  heading: { fontWeight: '800', color: Colors.marriage, textAlign: 'center', writingDirection: 'rtl', marginTop: 12, marginBottom: 8 },
  note:    { color: Colors.textSecondary, writingDirection: 'rtl', textAlign: 'center', marginBottom: 6 },
  text:    { color: Colors.text, writingDirection: 'rtl', marginBottom: 12 },
  para:    { color: Colors.text, writingDirection: 'rtl', marginBottom: 10 },
  warning: { fontSize: 13, color: Colors.textSecondary, writingDirection: 'rtl', lineHeight: 20, marginBottom: 8 },
  source:  { fontSize: 12, color: Colors.textMuted, writingDirection: 'rtl', textAlign: 'center', marginTop: 16 },
});
