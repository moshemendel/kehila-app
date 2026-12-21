import React from 'react';
import { Modal, View, Text, Pressable, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TileGrid, { Tile } from './TileGrid';
import { Colors, Radius, Spacing } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * A card that leads to only two or three places opens them here, in a window
 * over the screen it was tapped on, rather than on a screen of their own. A
 * tile's press closes the window before it does its own work.
 */
export default function TilePopup({ title, color, tiles, onClose }: {
  title: string; color: string; tiles: Tile[]; onClose: () => void;
}) {
  const closing = tiles.map((t) => ({ ...t, onPress: () => { onClose(); t.onPress(); } }));
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel={tr("סגור")}>
        {/* A press inside the card must not reach the backdrop behind it. */}
        <Pressable style={s.card} onPress={() => {}}>
          <View style={[s.header, { backgroundColor: color }]}>
            <Text style={s.title}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel={tr("סגור")}>
              <Ionicons name="close" size={24} color={Colors.white} />
            </TouchableOpacity>
          </View>
          <View style={s.body}>
            <TileGrid tiles={closing} color={color} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1, backgroundColor: 'rgba(15,30,56,0.45)', justifyContent: 'center', padding: Spacing.lg,
  },
  card: { backgroundColor: Colors.background, borderRadius: Radius.lg, overflow: 'hidden' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.md, paddingVertical: 14,
  },
  title: { color: Colors.white, fontSize: 20, fontWeight: '800', writingDirection: 'rtl' },
  body: { padding: Spacing.md },
});
