import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius } from '../utils/theme';

export interface Tile {
  key: string;
  /** Needed unless the tile has an `image`. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** A drawn icon of its own, shown in place of `icon`. */
  image?: ImageSourcePropType;
  title: string;
  onPress: () => void;
  onLongPress?: () => void;
}

/** The buttons of a screen that only leads to others: two cubes to a row. */
export default function TileGrid({ tiles, color }: { tiles: Tile[]; color: string }) {
  return (
    <View style={s.grid}>
      {tiles.map((t) => (
        <TouchableOpacity key={t.key} style={s.tile} onPress={t.onPress} onLongPress={t.onLongPress} activeOpacity={0.8} accessibilityRole="button">
          {t.image
            ? <Image source={t.image} style={s.image} resizeMode="contain" />
            : <Ionicons name={t.icon ?? 'ellipse-outline'} size={34} color={color} />}
          <Text style={s.title}>{t.title}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  // flexGrow lets an odd last button take the whole row.
  tile: {
    flexBasis: '47%', flexGrow: 1, minHeight: 120, alignItems: 'center', justifyContent: 'center',
    gap: 8, padding: Spacing.sm, backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
  },
  image: { width: 64, height: 64 },
  // Full width, not shrink-wrapped: Android (Samsung especially) measures heavy
  // text a little narrow, the last word wraps to a line it gave no height to,
  // and "ברכות השחר" showed as "ברכות".
  title: { width: '100%', fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'center' },
});
