import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, BackHandler, Platform } from 'react-native';
import ReadingView, { useReadingScale } from './ReadingView';
import { useStoredState } from '../hooks/useStoredState';
import TextLoading from './TextLoading';
import { useText } from '../utils/textFile';
import { TANACH } from '../utils/tanach';
import { hebrewLetters } from '../utils/hebrewLetters';
import { Colors, Spacing, Radius, CardShell } from '../utils/theme';
import { tr } from '../i18n/tr';

const RTL_TEXT = { writingDirection: 'rtl' as const };
const BOOKS = TANACH.flatMap((g) => g.books);
// The prayer font has no cantillation marks; the device's Hebrew serif has.
const TAAMIM_FONT = Platform.select({ android: { fontFamily: 'serif' }, default: {} });

/** A book and a chapter in it; chapter 0 is the book's list of chapters. */
type Place = { book: string; chapter: number } | null;

function Chapter({ verses }: { verses: string[] }) {
  const scale = useReadingScale();
  return (
    <Text style={[s.text, TAAMIM_FONT, { fontSize: 22 * scale, lineHeight: 42 * scale }]}>
      {verses.map((v, i) => (
        <Text key={i}>
          <Text style={[s.num, { fontSize: 13 * scale }]}>{hebrewLetters(i + 1)} </Text>
          {v}{' '}
        </Text>
      ))}
    </Text>
  );
}

export default function TanachReader() {
  const [place, setPlace] = useState<Place>(null);
  const [last, setLast] = useStoredState<Place>('tanach.place', null);
  const book = place && BOOKS.find((b) => b.id === place.book);
  const { data: chapters, failed } = useText(book ? book.id : null, () => book!.load());

  const read = (id: string, chapter: number) => {
    setPlace({ book: id, chapter });
    setLast({ book: id, chapter });
  };
  const up = () => setPlace(place?.chapter ? { book: place.book, chapter: 0 } : null);

  // The phone's back button climbs one step: chapter, book, then out.
  useEffect(() => {
    if (!place) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { up(); return true; });
    return () => sub.remove();
  }, [place]);

  const chip = (label: string, press: () => void, wide = true) => (
    <TouchableOpacity key={label} style={[s.chip, !wide && s.numChip]} onPress={press} activeOpacity={0.7} accessibilityRole="button">
      <Text style={s.chipTxt}>{label}</Text>
    </TouchableOpacity>
  );

  if (!book) {
    const kept = last && BOOKS.find((b) => b.id === last.book);
    return (
      <ScrollView contentContainerStyle={s.list}>
        {kept && !!last.chapter && (
          <View style={s.row}>
            {chip(`${tr('להמשיך')}: ${kept.name} ${hebrewLetters(last.chapter)}`, () => read(last.book, last.chapter))}
          </View>
        )}
        {TANACH.map((g) => (
          <View key={g.group}>
            <Text style={s.heading}>{g.group}</Text>
            <View style={s.row}>{g.books.map((b) => chip(b.name, () => setPlace({ book: b.id, chapter: 0 })))}</View>
          </View>
        ))}
      </ScrollView>
    );
  }

  const at = place!.chapter;
  if (!chapters) {
    return (
      <ScrollView contentContainerStyle={s.list}>
        <View style={s.row}>{chip(tr('חזרה לרשימה'), up)}</View>
        <TextLoading failed={failed} />
      </ScrollView>
    );
  }
  if (!at) {
    return (
      <ScrollView contentContainerStyle={s.list}>
        <View style={s.row}>{chip(tr('חזרה לרשימה'), up)}</View>
        <Text style={s.heading}>{book.name}</Text>
        <View style={s.row}>{chapters.map((_, i) => chip(hebrewLetters(i + 1), () => read(book.id, i + 1), false))}</View>
      </ScrollView>
    );
  }

  return (
    <ReadingView key={`${book.id}-${at}`} accent={Colors.primary} contentContainerStyle={s.list}>
      <View style={s.row}>{chip(tr('חזרה לרשימה'), up)}</View>
      <Text style={s.heading}>{`${book.name} · פרק ${hebrewLetters(at)}`}</Text>
      <View style={s.card}><Chapter verses={chapters[at - 1]} /></View>
      <View style={s.row}>
        {at > 1 && chip(tr('פרק קודם'), () => read(book.id, at - 1))}
        {at < chapters.length && chip(tr('פרק הבא'), () => read(book.id, at + 1))}
      </View>
      <Text style={s.credits}>{tr('מקורות הנוסח:')}{' '}Unicode/XML Leningrad Codex, tanach.us</Text>
    </ReadingView>
  );
}

const s = StyleSheet.create({
  list: { padding: Spacing.md, paddingBottom: 40 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  numChip: { width: 52, paddingHorizontal: 0, alignItems: 'center' },
  chipTxt: { fontSize: 15, fontWeight: '700', color: Colors.text, ...RTL_TEXT },
  heading: { fontSize: 17, fontWeight: '800', color: Colors.primary, textAlign: 'center', marginVertical: 10, ...RTL_TEXT },
  card: { ...CardShell, padding: Spacing.md, marginBottom: 12 },
  text: { color: Colors.text, textAlign: 'center', ...RTL_TEXT },
  num: { color: Colors.primary, fontWeight: '700' },
  credits: { fontSize: 11.5, color: Colors.textMuted, textAlign: 'center', ...RTL_TEXT },
});
