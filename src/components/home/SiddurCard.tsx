import React from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HOME_CARDS } from '../../utils/homeCards';
import { Colors, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import HomeCardShell, { HomeCardProps } from './HomeCardShell';

/** Straight into the parts of the siddur opened most. */
export default function SiddurCard({ onLongPress }: HomeCardProps) {
  const navigation = useNavigation<any>();
  const { title, color } = HOME_CARDS.Brachot;
  const links = [
    { section: 'tefilot', label: tr('תפילות'), image: require('../../../assets/images/siddur/tefilot.png') },
    { section: 'shnayim', label: tr('שניים מקרא'), image: require('../../../assets/images/siddur/shnayim.png') },
  ];
  return (
    <HomeCardShell color={color} caption={title} onPress={() => navigation.navigate('Brachot')} onLongPress={onLongPress}>
      <View style={s.row}>
        {links.map((l) => (
          <TouchableOpacity
            key={l.section} style={s.link} activeOpacity={0.7} accessibilityRole="button"
            onPress={() => navigation.navigate('Brachot', { section: l.section })} onLongPress={onLongPress}
          >
            <Image source={l.image} style={s.image} resizeMode="contain" />
            <Text style={s.label}>{l.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </HomeCardShell>
  );
}

const s = StyleSheet.create({
  row:   { flexDirection: 'row', gap: 8, marginTop: 4 },
  link:  {
    flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8,
    backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
  },
  image: { width: 52, height: 52 },
  label: { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'center' },
});
