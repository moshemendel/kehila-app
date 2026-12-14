import React from 'react';
import { View, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, Spacing } from '../utils/theme';
import { avatarsFor } from '../utils/avatars';
import type { Gender } from '../types';
import { tr } from '../i18n/tr';

/** The drawings for this answer, pictures only. Nothing for "לא משנה". */
export default function AvatarPicker({
  gender, value, onChange,
}: { gender: Gender | null | undefined; value: string | null | undefined; onChange: (key: string) => void }) {
  const options = avatarsFor(gender);
  if (!options.length) return null;
  const selected = options.some((a) => a.key === value) ? value : options[0].key;
  // Rows that group like with like: each face in its four colours, or scarves over hair.
  const perRow = options.length === 6 ? 3 : 4;
  return (
    <View style={[st.grid, { maxWidth: perRow * ITEM + (perRow - 1) * Spacing.sm }]}>
      {options.map((a, i) => (
        <TouchableOpacity
          key={a.key}
          style={[st.item, a.key === selected && st.itemOn]}
          onPress={() => onChange(a.key)}
          activeOpacity={0.8}
          accessibilityRole="radio"
          accessibilityState={{ selected: a.key === selected }}
          accessibilityLabel={`${tr("איור")} ${i + 1}`}
        >
          <Image source={a.icon} style={st.img} resizeMode="contain" />
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** The drawing plus its padding and selection ring. */
const ITEM = 70;

const st = StyleSheet.create({
  grid:   { marginTop: 4, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm },
  item:   { padding: 3, borderRadius: 36, borderWidth: 3, borderColor: 'transparent' },
  itemOn: { borderColor: Colors.primary },
  img:    { width: 58, height: 58 },
});
