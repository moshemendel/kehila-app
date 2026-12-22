import React from 'react';
import { View, Text, StyleSheet, StyleProp, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/**
 * A place on a card: the location icon (as on Home) and the text after it.
 * Replaces the 📍 emoji, which renders as a red pin unlike every other icon.
 * The icon takes its size and colour from `style`, and the line keeps the
 * text's top margin, so swapping in for a <Text> keeps the card's spacing.
 */
export default function LocationLine({
  style, children, numberOfLines,
}: { style?: StyleProp<TextStyle>; children: React.ReactNode; numberOfLines?: number }) {
  const flat = StyleSheet.flatten(style) ?? {};
  const size = (flat.fontSize ?? 12) + 1;
  return (
    <View style={[s.row, { marginTop: flat.marginTop ?? 0 }]}>
      <Ionicons name="location-outline" size={size} color={(flat.color as string) ?? undefined} />
      <Text style={[style, s.text]} numberOfLines={numberOfLines}>{children}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row:  { flexDirection: 'row', alignItems: 'center', gap: 3 },
  text: { marginTop: 0, flexShrink: 1 },
});
