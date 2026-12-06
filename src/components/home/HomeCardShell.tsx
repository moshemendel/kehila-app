import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { fwdIcon } from '../../i18n';

/** What every quick-access card receives from the home screen. */
export interface HomeCardProps {
  /** Opens the card's menu (move, remove). */
  onLongPress: () => void;
}

/**
 * The frame the quick-access cards share: a coloured bar, a caption, the card's
 * own content, and a chevron. A press opens the section, a long press the menu.
 */
export default function HomeCardShell({
  color, caption, onPress, onLongPress, children,
}: HomeCardProps & {
  color: string;
  caption: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <TouchableOpacity style={s.card} onPress={onPress} onLongPress={onLongPress} activeOpacity={0.85}>
      <View style={[s.bar, { backgroundColor: color }]} />
      <View style={s.body}>
        <Text style={s.caption}>{caption}</Text>
        {children}
      </View>
      <Ionicons name={fwdIcon()} size={20} color={Colors.textMuted} style={{ marginEnd: 12 }} />
    </TouchableOpacity>
  );
}

/**
 * One "time · title / detail" line, for the cards that list a few things. It is
 * boxed because it opens its own page, not the section the card around it does.
 */
export function HomeCardRow({
  time, color, title, detail, inline, onPress, onLongPress,
}: {
  time: string;
  color: string;
  title: string;
  detail?: string;
  /** Puts a short detail beside the title instead of under it. */
  inline?: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  return (
    <TouchableOpacity style={s.row} onPress={onPress} onLongPress={onLongPress} activeOpacity={0.7}>
      <Text style={[s.rowTime, { color }]}>{time}</Text>
      <View style={[{ flex: 1 }, inline && s.rowInline]}>
        <Text style={[s.rowTitle, inline && s.rowTitleInline]} numberOfLines={1}>{title}</Text>
        {!!detail && <Text style={s.rowDetail} numberOfLines={1}>{detail}</Text>}
      </View>
    </TouchableOpacity>
  );
}

export const homeCardText = StyleSheet.create({
  big:    { fontSize: 20, fontWeight: '800' },
  time:   { fontSize: 30, fontWeight: '800', color: Colors.text },
  detail: { fontSize: 13, color: Colors.textSecondary },
});

const s = StyleSheet.create({
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.md,
    ...Shadow.card,
    shadowOpacity: 0.1,
    elevation: 5,
  },
  bar:     { width: 6, alignSelf: 'stretch' },
  body:    { flex: 1, paddingVertical: 16, paddingHorizontal: 14 },
  caption: { fontSize: 11, color: Colors.textMuted, fontWeight: '600', marginBottom: 4, letterSpacing: 0.3 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 6,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
  },
  rowTime:   { fontSize: 20, fontWeight: '800', minWidth: 60 },
  rowTitle:  { fontSize: 17, fontWeight: '700', color: Colors.text },
  rowDetail: { fontSize: 15, color: Colors.textSecondary },

  rowInline:      { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  // A long name gives way, so the detail beside it is never cut off.
  rowTitleInline: { flexShrink: 1 },
});
