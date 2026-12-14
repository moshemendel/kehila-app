import React from 'react';
import { View, Text, Image, ScrollView, StyleSheet, TouchableOpacity, ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { AppAlert as Alert } from './AppAlert';
import ScreenHeader from './ScreenHeader';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { fwdIcon } from '../i18n';

/**
 * The pieces the profile hub and its sub-screens share, so a row or a card
 * looks the same wherever it is reached from.
 */

interface MenuRowProps {
  icon: string;
  label: string;
  onPress: () => void;
  color?: string;
  badge?: string;
  /** Explanation, shown in a dialog when the "?" beside the label is tapped. */
  hint?: string;
  /** Set on a row that opens in place: the arrow then points down, or up once open. */
  expanded?: boolean;
  /** A small picture of the current choice, where a text badge would sit. */
  preview?: ImageSourcePropType;
}

export function MenuRow({ icon, label, onPress, color = Colors.text, badge, hint, expanded, preview }: MenuRowProps) {
  return (
    <TouchableOpacity style={s.menuRow} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name={icon as any} size={20} color={color} />
      <View style={s.menuLabelCol}>
        <Text style={[s.menuLabel, { color }, hint ? { flex: 0, flexShrink: 1 } : null]}>{label}</Text>
        {hint ? (
          // The explanation lives behind a "?" so the row stays one clean line.
          <TouchableOpacity onPress={() => Alert.alert(label, hint)} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}>
            <Ionicons name="help-circle-outline" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>
      {preview && (
        // Pulled into the padding so the picture does not make this row taller.
        <Image source={preview} style={s.preview} resizeMode="contain" />
      )}
      {badge && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{badge}</Text>
        </View>
      )}
      <Ionicons name={expanded === undefined ? fwdIcon(true) : expanded ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.textMuted} style={{ marginEnd: 'auto' }} />
    </TouchableOpacity>
  );
}

/** A titled group: a small heading over a white card. */
export function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View>
      {!!title && <Text style={s.sectionTitle}>{title}</Text>}
      <View style={s.card}>{children}</View>
    </View>
  );
}

/** A profile sub-screen: the shared header with a back arrow over a scrolling column of sections. */
export function ProfileSubScreen({ title, children }: { title: string; children: React.ReactNode }) {
  const navigation = useNavigation<any>();
  return (
    <View style={s.screen}>
      <ScreenHeader color={Colors.primary} title={title} onBack={() => navigation.goBack()} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
        {children}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  body: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 32 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md,
    overflow: 'hidden',
    ...Shadow.card,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  menuLabel: { fontSize: 15, fontWeight: '500', flex: 1 },
  menuLabelCol: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  preview: { width: 32, height: 32, marginVertical: -6 },
  badge: {
    backgroundColor: Colors.border,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 11, color: Colors.textSecondary },
});
