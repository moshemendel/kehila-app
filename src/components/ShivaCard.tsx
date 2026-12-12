import React, { useState } from 'react';
import { Image, Linking, Modal, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import NavigationAppSheet from './NavigationAppSheet';
import { Colors, Spacing, Radius, CardShellFlush } from '../utils/theme';
import { shivaTitle } from '../utils/shiva';
import { formatPrayerLabel } from '../utils/prayerUtils';
import { ShivaHouse } from '../types';
import { tr } from '../i18n/tr';

const day = (k: string) => `${Number(k.slice(8))}.${Number(k.slice(5, 7))}`;

/** One mourners' home: where, when, and who to call. */
export default function ShivaCard({ house, cityName, children }: {
  house: ShivaHouse; cityName?: string; children?: React.ReactNode;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  // The address is street and number only; the map needs the town with it.
  const address = [house.address, cityName].filter(Boolean).join(', ');
  const range = house.dates.length > 1
    ? `${day(house.dates[0])} – ${day(house.dates[house.dates.length - 1])}`
    : day(house.dates[0] ?? '');
  return (
    <View style={s.card}>
      <Text style={s.title}>{shivaTitle(house)}</Text>
      <Text style={s.body}>{tr("לע״נ {{name}}", { name: house.deceasedName })}</Text>
      <Text style={s.body}>{tr("יושבים שבעה: {{names}}", { names: house.mourners })}</Text>
      <Text style={s.sub}>{house.address} · {range}{house.nusach ? ` · ${tr(house.nusach)}` : ''}</Text>
      {!!house.visitingHours && <Text style={s.body}>{tr("ניחום אבלים: {{hours}}", { hours: house.visitingHours })}</Text>}
      {house.times.length > 0 && (
        <Text style={s.times}>
          {house.times.map((t) => `${formatPrayerLabel(t.prayer)} ${t.time}`).join('  ·  ')}
        </Text>
      )}
      {!!house.note && <Text style={s.sub}>{house.note}</Text>}
      <View style={s.actions}>
        <TouchableOpacity style={s.btn} onPress={() => setNavOpen(true)}>
          <Ionicons name="navigate-outline" size={14} color={Colors.primary} />
          <Text style={s.btnTxt}>{tr("ניווט")}</Text>
        </TouchableOpacity>
        {!!house.noticeUrl && (
          <TouchableOpacity style={s.btn} onPress={() => setNoticeOpen(true)}>
            <Ionicons name="image-outline" size={14} color={Colors.primary} />
            <Text style={s.btnTxt}>{tr("מודעת האבל")}</Text>
          </TouchableOpacity>
        )}
        {!!house.phone && (
          <TouchableOpacity style={s.btn} onPress={() => Linking.openURL(`tel:${house.phone}`).catch(() => {})}>
            <Ionicons name="call-outline" size={14} color={Colors.primary} />
            <Text style={s.btnTxt}>{house.phone}</Text>
          </TouchableOpacity>
        )}
      </View>
      {children}
      <NavigationAppSheet
        visible={navOpen}
        onClose={() => setNavOpen(false)}
        target={{ latitude: house.latitude, longitude: house.longitude, address }}
      />
      {noticeOpen && (
        <Modal transparent animationType="fade" onRequestClose={() => setNoticeOpen(false)}>
          <TouchableOpacity style={s.viewer} activeOpacity={1} onPress={() => setNoticeOpen(false)}>
            <Image source={{ uri: house.noticeUrl }} style={s.full} resizeMode="contain" />
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { ...CardShellFlush, padding: Spacing.md, gap: 4 },
  title: { fontSize: 15, fontWeight: '800', color: Colors.text },
  sub: { fontSize: 12, color: Colors.textMuted },
  body: { fontSize: 13, color: Colors.text },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center' },
  full: { width: '100%', height: '85%' },
  times: { fontSize: 14, fontWeight: '700', color: Colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: Colors.primary + '55',
    borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6,
  },
  btnTxt: { fontSize: 13, fontWeight: '600', color: Colors.primary },
});
