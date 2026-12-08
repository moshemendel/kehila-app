import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import MapView, { Marker, Region } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCity } from '../../hooks/useCity';
import { useCityId } from '../../hooks/useCityId';
import { useNavigateTo } from '../../hooks/useNavigateTo';
import { TaharaRabbi } from '../../types';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const hasPin = (r: TaharaRabbi) => !!r.latitude && !!r.longitude;

/** The rabbis a woman can take a stain (מראה) to, as the religious council
 *  publishes them — a list, and a map of those with a known location. */
export default function TaharaRabbisScreen() {
  const cityId = useCityId();
  const { city, loading } = useCity(cityId);
  const { bottom } = useSafeAreaInsets();
  const { go: navigateTo, sheet: navSheet } = useNavigateTo();
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rabbis = city?.taharaRabbis ?? [];
  const pinned = rabbis.filter(hasPin);
  const selected = pinned.find((r) => r.id === selectedId);

  const region = useMemo<Region | undefined>(() => {
    if (!pinned.length) return undefined;
    const lats = pinned.map((r) => r.latitude!);
    const lons = pinned.map((r) => r.longitude!);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.5, 0.015),
      longitudeDelta: Math.max((maxLon - minLon) * 1.5, 0.015),
    };
  }, [city]);

  function renderCard(r: TaharaRabbi, style?: object) {
    const place = [r.synagogue && `${tr("בית כנסת")} ${r.synagogue}`, r.neighborhood].filter(Boolean).join(' · ');
    // Without coordinates, a navigation app can still search for the place by name.
    const canNavigate = hasPin(r) || !!r.neighborhood;
    return (
      <View key={r.id} style={[s.card, style]}>
        <Text style={s.name}>{r.name}</Text>
        {!!r.role && <Text style={s.line}>{tr(r.role)}</Text>}
        {!!place && <Text style={s.line}>{place}</Text>}
        {!!r.address && <Text style={s.line}>{r.address}</Text>}
        <View style={s.actions}>
          {!!r.phone && (
            <TouchableOpacity style={s.callBtn} onPress={() => Linking.openURL(`tel:${r.phone}`).catch(() => {})} activeOpacity={0.75}>
              <Ionicons name="call-outline" size={13} color={Colors.white} />
              <Text style={s.callTxt}>{r.phone}</Text>
            </TouchableOpacity>
          )}
          {canNavigate && (
            <TouchableOpacity
              style={s.navBtn}
              onPress={() => navigateTo({ latitude: r.latitude, longitude: r.longitude, address: r.address || r.neighborhood })}
              activeOpacity={0.75}
            >
              <Ionicons name="navigate-outline" size={14} color={Colors.mikveh} />
              <Text style={s.navTxt}>{tr("ניווט")}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  if (loading && !city) {
    return <ActivityIndicator color={Colors.mikveh} style={{ marginTop: 60 }} size="large" />;
  }

  return (
    <View style={s.container}>
      {pinned.length > 0 && (
        <View style={s.toggle}>
          {(['list', 'map'] as const).map((mode) => {
            const on = viewMode === mode;
            return (
              <TouchableOpacity
                key={mode}
                style={[s.toggleBtn, on && s.toggleBtnOn]}
                onPress={() => { setViewMode(mode); setSelectedId(null); }}
              >
                <Ionicons name={mode === 'list' ? 'list-outline' : 'map-outline'} size={14} color={on ? Colors.white : Colors.mikveh} />
                <Text style={[s.toggleTxt, on && s.toggleTxtOn]}>{mode === 'list' ? tr("רשימה") : tr("מפה")}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {viewMode === 'map' && region ? (
        <View style={{ flex: 1 }}>
          <MapView
            style={StyleSheet.absoluteFillObject}
            initialRegion={region}
            showsUserLocation
            onPress={() => setSelectedId(null)}
          >
            {pinned.map((r) => (
              <Marker
                key={`${r.id}-${r.id === selectedId}`}
                coordinate={{ latitude: r.latitude!, longitude: r.longitude! }}
                onPress={() => setSelectedId(r.id)}
                pinColor={r.id === selectedId ? Colors.primaryDark : Colors.mikveh}
                tracksViewChanges={false}
              />
            ))}
          </MapView>
          {selected && renderCard(selected, [s.mapCard, { bottom: bottom + 10 }])}
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
          <Text style={s.intro}>{tr("רבנים לבדיקת מראות, לפי רשימת המועצה הדתית. מומלץ לתאם טלפונית.")}</Text>
          {rabbis.map((r) => renderCard(r))}
        </ScrollView>
      )}
      {navSheet}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  toggle: {
    flexDirection: 'row', alignSelf: 'center', marginTop: Spacing.sm,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.mikveh, overflow: 'hidden',
  },
  toggleBtn:   { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 22, paddingVertical: 7 },
  toggleBtnOn: { backgroundColor: Colors.mikveh },
  toggleTxt:   { fontSize: 13, fontWeight: '700', color: Colors.mikveh },
  toggleTxtOn: { color: Colors.white },

  intro: { fontSize: 13, color: Colors.textSecondary, marginBottom: Spacing.sm, lineHeight: 19 },

  card: { ...CardShell, marginBottom: 12 },
  name: { fontSize: 16, fontWeight: '700', color: Colors.text },
  line: { fontSize: 13.5, color: Colors.textSecondary, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  callBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.mikveh,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full,
  },
  callTxt: { fontSize: 12.5, fontWeight: '700', color: Colors.white },
  navBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.mikveh,
  },
  navTxt: { fontSize: 12.5, fontWeight: '600', color: Colors.mikveh },

  mapCard: { position: 'absolute', left: 16, right: 16, marginBottom: 0 },
});
