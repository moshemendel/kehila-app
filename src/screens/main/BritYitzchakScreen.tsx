import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Share } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingModal from '../../components/ReadingModal';
import { Blocks } from '../../components/MarriageReadings';
import TEXT from '../../data/britYitzchak.json';
import RABBI_CHANANYA from '../../data/rabbiChananya.json';
import { KADDISH_EDOT } from '../../data/mourningPrayers';
import { useAnalyticsTrack } from '../../services/analytics';
import { CardShell, Colors, Radius, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/**
 * The night before a brit ("Brit Yitzchak"): the study of the Zohar on
 * Abraham's circumcision, Lech Lecha from "ויהי אברם בן תשעים שנה" to the end
 * of the parasha, then the seventh commandment of the Zohar's introduction.
 *
 * The Aramaic of Lech Lecha is the unvocalised text of the Zohar as Sefaria
 * carries it from the 1945 Jerusalem (Sulam) edition, without the commentary:
 * the vocalised editions on the web are copyrighted, and Hebrew Wikisource's
 * vocalised Zohar does not reach these pages yet. The seventh commandment
 * (13a) is vocalised, from Wikisource (CC BY-SA).
 *
 * The passage comes split into 20 parts of about the same length, along its
 * paragraphs; the father of the baby customarily learns the last one.
 */

const UNITS = TEXT.units as string[][];
const MAX_PEOPLE = UNITS.length;
const LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב', 'יג', 'יד', 'טו', 'טז', 'יז', 'יח', 'יט', 'כ'];
const letter = (i: number) => LETTERS[i] ?? String(i + 1);

const OPENING: string[][] = [
  ['n', 'יש נוהגים לומר לפני הלימוד:'],
  ['t', 'לְשֵׁם יִחוּד קֻדְשָׁא בְּרִיךְ הוּא וּשְׁכִינְתֵּיהּ, בִּדְחִילוּ וּרְחִימוּ, וּרְחִימוּ וּדְחִילוּ, לְיַחֲדָא שֵׁם י"ה בו"ה בְּיִחוּדָא שְׁלִים בְּשֵׁם כָּל יִשְׂרָאֵל. הֲרֵינוּ בָּאִים לַעֲסוֹק בְּסֵפֶר הַזֹּהַר הַקָּדוֹשׁ בְּלֵיל בְּרִית הַמִּילָה, לִשְׁמִירַת הַתִּינוֹק וְלִזְכוּתוֹ. יְהִי רָצוֹן שֶׁתִּהְיֶה הַבְּרִית בְּעִתָּהּ וּבִזְמַנָּהּ, וְיִגְדַּל לְתוֹרָה וּלְחֻפָּה וּלְמַעֲשִׂים טוֹבִים.'],
  ['t', 'וִיהִי נֹעַם אֲדֹנָי אֱלֹהֵינוּ עָלֵינוּ, וּמַעֲשֵׂה יָדֵינוּ כּוֹנְנָה עָלֵינוּ, וּמַעֲשֵׂה יָדֵינוּ כּוֹנְנֵהוּ.'],
];

const SEVENTH: string[][] = [
  ['h', 'מהקדמת הזוהר – פקודא שביעאה'],
  ...TEXT.seventh.map((p) => ['t', p]),
];

const CLOSING: string[][] = [
  ['h', 'סיום הלימוד'],
  ...(RABBI_CHANANYA as string[]).map((p) => ['t', p]),
  ['n', '(אם יש מניין, אחד מן הלומדים אומר קדיש דרבנן)'],
  ...KADDISH_EDOT.map((line) => [line.startsWith('(') ? 'n' : 't', line]),
];

/** The parts one person learns: a run of consecutive units. */
function partsOf(person: number, people: number): number[] {
  const from = Math.floor((person * MAX_PEOPLE) / people);
  const to = Math.floor(((person + 1) * MAX_PEOPLE) / people);
  return Array.from({ length: to - from }, (_, i) => from + i);
}

const unitBlocks = (units: number[]): string[][] =>
  units.flatMap((u) => [['h', `${tr("חלק")} ${letter(u)}`], ...UNITS[u].map((p) => ['t', p])]);

const hasLast = (units: number[]) => units.includes(MAX_PEOPLE - 1);

const partsLabel = (units: number[]) =>
  units.length === 1
    ? `${tr("חלק")} ${letter(units[0])}`
    : `${tr("חלקים")} ${letter(units[0])}–${letter(units[units.length - 1])}`;

export default function BritYitzchakScreen() {
  useAnalyticsTrack('brit_yitzchak');
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const [people, setPeople] = useState(10);
  const [family, setFamily] = useState('');
  const [open, setOpen] = useState<{ title: string; blocks: string[][] } | null>(null);

  const openAll = () => setOpen({
    title: tr("סדר ליל ברית יצחק"),
    blocks: [...OPENING, ['h', 'זוהר פרשת לך לך'], ...unitBlocks(UNITS.map((_, i) => i)), ...SEVENTH, ...CLOSING],
  });

  const openPart = (person: number) => {
    const units = partsOf(person, people);
    setOpen({
      title: partsLabel(units),
      blocks: [...unitBlocks(units), ...(hasLast(units) ? SEVENTH : [])],
    });
  };

  const sharePart = (person: number) => {
    const units = partsOf(person, people);
    const head = [
      tr("ליל ברית יצחק") + (family.trim() ? ` – ${tr("משפחת")} ${family.trim()}` : ''),
      `${tr("הלימוד שלך")}: ${partsLabel(units)}`,
    ].join('\n');
    const body = units
      .map((u) => `*${tr("חלק")} ${letter(u)}*\n${UNITS[u].join('\n')}`)
      .concat(hasLast(units) ? [`*${tr("מהקדמת הזוהר")}*\n${TEXT.seventh.join('\n')}`] : [])
      .join('\n\n');
    Share.share({ message: `${head}\n\n${body}` });
  };

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={tr("ליל ברית יצחק")} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <Text style={s.intro}>
          {tr("בלילה שלפני הברית מתאספים בבית התינוק ולומדים את מאמר הזוהר בפרשת לך לך על מילתו של אברהם אבינו. אפשר לחלק את הלימוד בין הנוכחים: כל אחד מקבל חלק לקרוא, ואת החלק האחרון נוהג ללמוד אבי הבן.")}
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
          <Text style={s.hint}>{tr("עד 20. כשיש פחות משתתפים, כל אחד לומד כמה חלקים רצופים.")}</Text>
        </View>

        {Array.from({ length: people }, (_, person) => {
          const units = partsOf(person, people);
          const father = hasLast(units);
          return (
            <View key={person} style={s.card}>
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={s.partTitle}>
                    {father ? tr("אבי הבן") : `${tr("משתתף")} ${person + 1}`}
                  </Text>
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
          {tr("נוסח הזוהר: מהדורת ירושלים תש\"ה, ספריא (ללא ניקוד). פקודא שביעאה: ויקיטקסט (CC BY-SA).")}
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
