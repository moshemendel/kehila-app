import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ReadingModal from './ReadingModal';
import { useReadingScale } from './ReadingView';
import { useStoredState } from '../hooks/useStoredState';
import { usePrayerFont } from '../utils/prayerFont';
import { Colors, Radius, CardShell } from '../utils/theme';
import { fwdIcon } from '../i18n';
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

/** [heading | instruction | text, the words] */
function Blocks({ blocks }: { blocks: string[][] }) {
  const scale = useReadingScale();
  const font = usePrayerFont();
  return (
    <>
      {blocks.map(([kind, text], i) => (
        kind === 'h'
          ? <Text key={i} style={[s.heading, { fontSize: 18 * scale }]}>{text}</Text>
          : kind === 'n'
            ? <Text key={i} style={[s.note, { fontSize: 13 * scale, lineHeight: 20 * scale }]}>{text}</Text>
            : <Text key={i} style={[s.text, font, { fontSize: 20 * scale, lineHeight: 33 * scale }]}>{text}</Text>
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

export default function MarriageReadings() {
  const [open, setOpen] = useState<'order' | 'ketubah' | null>(null);
  const row = (key: 'order' | 'ketubah', icon: keyof typeof Ionicons.glyphMap, title: string) => (
    <TouchableOpacity style={s.card} onPress={() => setOpen(key)} activeOpacity={0.8}>
      <Ionicons name={icon} size={20} color={Colors.marriage} />
      <Text style={s.cardTitle}>{title}</Text>
      <Ionicons name={fwdIcon()} size={18} color={Colors.textMuted} />
    </TouchableOpacity>
  );
  return (
    <>
      {row('order', 'wine-outline', tr("סדר החופה ושבע ברכות"))}
      {row('ketubah', 'document-text-outline', tr("נוסח הכתובה"))}
      {open && (
        <ReadingModal
          accent={Colors.marriage}
          title={open === 'order' ? tr("סדר החופה ושבע ברכות") : tr("נוסח הכתובה")}
          onClose={() => setOpen(null)}
        >
          {open === 'order' ? <Order /> : <Ketubah />}
        </ReadingModal>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card:      { ...CardShell, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: Colors.text },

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
  note:    { color: Colors.textSecondary, writingDirection: 'rtl', marginBottom: 6 },
  text:    { color: Colors.text, writingDirection: 'rtl', marginBottom: 12 },
  warning: { fontSize: 13, color: Colors.textSecondary, writingDirection: 'rtl', lineHeight: 20, marginBottom: 8 },
  source:  { fontSize: 12, color: Colors.textMuted, writingDirection: 'rtl', textAlign: 'center', marginTop: 16 },
});
