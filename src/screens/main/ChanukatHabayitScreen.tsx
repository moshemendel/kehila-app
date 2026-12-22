import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Share } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingModal from '../../components/ReadingModal';
import { Blocks } from '../../components/MarriageReadings';
import TEXT from '../../data/chanukatHabayit.json';
import { useAnalyticsTrack } from '../../services/analytics';
import { CardShell, Colors, Radius, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/**
 * Seder Chanukat HaBayit as the Chida set it out in Torat HaShelamim: verses
 * said at the door, then the study — Mishnah Berachot (9 chapters), Beitzah
 * ("Yom Tov", 5) and Tamid (7), 21 chapters as the number of אהי"ה and בי"ת by
 * their initials — then the Zohar, the Gemara and the Rambam on building, and
 * a request for the house. Text from Hebrew Wikisource (CC BY-SA), vocalised.
 *
 * "And it is already the custom to share the order out among the guests": each
 * chapter is a unit, and the units are dealt out in runs of about the same
 * length (the chapters differ a good deal), so up to one each.
 */

interface Unit { title: string; blocks: string[][] }
const UNITS = TEXT.units as Unit[];
const MAX_PEOPLE = UNITS.length;
const WEIGHT = UNITS.map((u) => u.blocks.reduce((n, b) => n + b[1].length, 0));
const TOTAL = WEIGHT.reduce((a, b) => a + b, 0);
const START = WEIGHT.map((_, i) => WEIGHT.slice(0, i).reduce((a, b) => a + b, 0));

/** Where each person's run begins: near an even share of the text, but with
 *  at least one unit for everybody. */
function boundaries(people: number): number[] {
  const out: number[] = [0];
  for (let j = 1; j < people; j++) {
    const target = (j * TOTAL) / people;
    let i = START.findIndex((st, k) => st + WEIGHT[k] / 2 >= target);
    if (i < 0) i = MAX_PEOPLE - 1;
    out.push(Math.min(Math.max(i, out[j - 1] + 1), MAX_PEOPLE - (people - j)));
  }
  out.push(MAX_PEOPLE);
  return out;
}

function partsOf(person: number, people: number): number[] {
  const b = boundaries(people);
  return Array.from({ length: b[person + 1] - b[person] }, (_, i) => b[person] + i);
}

const OPENING = TEXT.opening as string[][];

const CLOSING: string[][] = [
  ['h', 'בקשה שאחר הלימוד'],
  ...(TEXT.closing as string[][]),
  ['k', 'rabbanan'],
];

const unitBlocks = (units: number[]): string[][] =>
  units.flatMap((u) => [['h', UNITS[u].title], ...UNITS[u].blocks]);

/** "ברכות פרק א" … "ברכות פרק ג" → "ברכות פרקים א–ג"; otherwise first – last. */
function partsLabel(units: number[]): string {
  const first = UNITS[units[0]].title;
  if (units.length === 1) return first;
  const last = UNITS[units[units.length - 1]].title;
  const a = first.match(/^(\S+) פרק (\S+)$/);
  const b = last.match(/^(\S+) פרק (\S+)$/);
  if (a && b && a[1] === b[1]) return `${a[1]} ${tr("פרקים")} ${a[2]}–${b[2]}`;
  return `${first} – ${last}`;
}

export default function ChanukatHabayitScreen() {
  useAnalyticsTrack('chanukat_habayit');
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const [people, setPeople] = useState(10);
  const [family, setFamily] = useState('');
  const [open, setOpen] = useState<{ title: string; blocks: string[][] } | null>(null);

  const openAll = () => setOpen({
    title: tr("סדר חנוכת הבית"),
    blocks: [['h', 'קודם הלימוד'], ...OPENING, ...unitBlocks(UNITS.map((_, i) => i)), ...CLOSING],
  });

  const openPart = (person: number) => {
    const units = partsOf(person, people);
    setOpen({ title: partsLabel(units), blocks: unitBlocks(units) });
  };

  const sharePart = (person: number) => {
    const units = partsOf(person, people);
    const head = [
      tr("חנוכת הבית") + (family.trim() ? ` – ${tr("משפחת")} ${family.trim()}` : ''),
      `${tr("הלימוד שלך")}: ${partsLabel(units)}`,
    ].join('\n');
    const body = units
      .map((u) => `*${UNITS[u].title}*\n${UNITS[u].blocks.map((b) => b[1]).join('\n')}`)
      .join('\n\n');
    Share.share({ message: `${head}\n\n${body}` });
  };

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={tr("סדר חנוכת הבית")} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <Text style={s.intro}>
          {tr("סדר הלימוד לחנוכת הבית כפי שסידר החיד\"א: משניות ברכות, ביצה ותמיד – כ\"א פרקים – ואחריהן זוהר, גמרא ורמב\"ם על בניין הבית. נהגו לחלק את הלימוד בין הקרואים: כל אחד מקבל חלק לקרוא, ובסוף אומרים כולם יחד את הבקשה שאחר הלימוד.")}
        </Text>

        <TouchableOpacity style={s.allButton} onPress={openAll} accessibilityRole="button">
          <Ionicons name="book-outline" size={20} color={Colors.white} />
          <Text style={s.allText}>{tr("כל הסדר")}</Text>
        </TouchableOpacity>

        <View style={s.card}>
          <Text style={s.label}>{tr("שם המשפחה (לא חובה)")}</Text>
          <TextInput
            style={s.input}
            value={family}
            onChangeText={setFamily}
            placeholder={tr("יופיע בהודעה למשתתפים")}
            placeholderTextColor={Colors.textMuted}
            textAlign="right"
          />
          <Text style={[s.label, { marginTop: Spacing.md }]}>{tr("כמה משתתפים?")}</Text>
          <View style={s.stepper}>
            <TouchableOpacity
              style={s.stepButton}
              onPress={() => setPeople((n) => Math.min(MAX_PEOPLE, n + 1))}
              accessibilityLabel={tr("משתתף נוסף")}
            >
              <Ionicons name="add" size={24} color={Colors.marriage} />
            </TouchableOpacity>
            <Text style={s.count}>{people}</Text>
            <TouchableOpacity
              style={s.stepButton}
              onPress={() => setPeople((n) => Math.max(1, n - 1))}
              accessibilityLabel={tr("משתתף אחד פחות")}
            >
              <Ionicons name="remove" size={24} color={Colors.marriage} />
            </TouchableOpacity>
          </View>
          <Text style={s.hint}>{tr("עד 26. החלוקה לפי אורך הטקסט, כך שלכל אחד חלק דומה.")}</Text>
        </View>

        {Array.from({ length: people }, (_, person) => {
          const units = partsOf(person, people);
          return (
            <View key={person} style={s.card}>
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={s.partTitle}>{`${tr("משתתף")} ${person + 1}`}</Text>
                  <Text style={s.partSub}>{partsLabel(units)}</Text>
                </View>
                <TouchableOpacity style={s.iconButton} onPress={() => openPart(person)} accessibilityLabel={tr("קריאה")}>
                  <Ionicons name="reader-outline" size={22} color={Colors.marriage} />
                </TouchableOpacity>
                <TouchableOpacity style={s.iconButton} onPress={() => sharePart(person)} accessibilityLabel={tr("שליחה")}>
                  <Ionicons name="share-social-outline" size={22} color={Colors.marriage} />
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        <Text style={s.source}>
          {tr("מקור: סדר חנוכת הבית לפי תורת השלמים לחיד\"א, ויקיטקסט (CC BY-SA).")}
        </Text>
      </ScrollView>

      {!!open && (
        <ReadingModal accent={Colors.marriage} title={open.title} onClose={() => setOpen(null)}>
          <Blocks blocks={open.blocks} />
        </ReadingModal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  intro: { fontSize: 15, lineHeight: 23, color: Colors.text, writingDirection: 'rtl', marginBottom: Spacing.md },
  allButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.marriage, borderRadius: Radius.md, paddingVertical: 14, marginBottom: Spacing.md,
  },
  allText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
  card: { ...CardShell },
  label: { fontSize: 14, fontWeight: '600', color: Colors.text, writingDirection: 'rtl', marginBottom: 6 },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: Colors.text,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  stepButton: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Colors.marriage,
    alignItems: 'center', justifyContent: 'center',
  },
  count: { fontSize: 26, fontWeight: '700', color: Colors.text, minWidth: 40, textAlign: 'center' },
  hint: { fontSize: 12, color: Colors.textMuted, writingDirection: 'rtl', marginTop: 8, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, writingDirection: 'rtl' },
  partSub: { fontSize: 14, color: Colors.textSecondary, writingDirection: 'rtl', marginTop: 2 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  source: { fontSize: 12, color: Colors.textMuted, writingDirection: 'rtl', textAlign: 'center', marginTop: 8 },
});
