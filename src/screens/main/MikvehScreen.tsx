import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Image,
  TextInput, TouchableOpacity, ActivityIndicator, Animated, BackHandler,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import MapView, { Marker, Region } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { MIKVEH_IMAGE } from '../../utils/mikvehImages';
import * as Location from 'expo-location';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAnalyticsTrack } from '../../services/analytics';
import MikvehCard from '../../components/MikvehCard';
import FilterBar from '../../components/FilterBar';
import ScreenHeader, { HeaderButton } from '../../components/ScreenHeader';
import { useMikvaot } from '../../hooks/useMikvaot';
import { useCityId } from '../../hooks/useCityId';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { haversineKm, formatDist } from '../../utils/location';
import { tr } from '../../i18n/tr';
import { fwdIcon } from '../../i18n';
import type { MikvehAudience } from '../../types';
import { MIKVEH_AUDIENCES, mikvehAudienceLabel, mikvehAudiences } from '../../utils/mikveh';

// The tile that lists every mikveh, whoever it serves.
type Tile = MikvehAudience | 'all';
const TILE_ICON: Record<Tile, keyof typeof Ionicons.glyphMap> = {
  women: 'woman-outline', men: 'man-outline', kelim: 'restaurant-outline', all: 'water-outline',
};

const DEFAULT_REGION: Region = {
  latitude: 31.7767, longitude: 35.2988, latitudeDelta: 0.018, longitudeDelta: 0.018,
};

const MAP_STYLE = [
  { featureType: 'poi',     stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function MikvehScreen() {
  useAnalyticsTrack('mikveh');
  const navigation = useNavigation<any>();
  const cityId     = useCityId();
  const { top, bottom } = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const { mikvaot, loading, error } = useMikvaot(cityId, focused);
  const { city } = useCity(cityId);

  const [filters,    setFilters]    = useState<Record<string, string[]>>({ neighborhood: [] });
  const [search,     setSearch]     = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // Which tile is open; null = the tiles themselves.
  const [tile,       setTile]       = useState<Tile | null>(null);
  const [sort,       setSort]       = useState<'alpha' | 'distance'>('alpha');
  const [userLoc,    setUserLoc]    = useState<{ lat: number; lon: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode,   setViewMode]   = useState<'list' | 'map'>('list');

  const mapRef    = useRef<MapView>(null);
  const regionRef = useRef<Region>(DEFAULT_REGION);
  // Sliding card animation
  const cardSlide = useRef(new Animated.Value(400)).current;

  // ── Map region ─────────────────────────────────────────────────────────────
  const mapRegion = useMemo<Region>(() => {
    const wc = mikvaot.filter((m) => m.latitude && m.longitude);
    if (!wc.length) {
      if (city) return { latitude: city.latitude, longitude: city.longitude, latitudeDelta: 0.018, longitudeDelta: 0.018 };
      return DEFAULT_REGION;
    }
    const lats = wc.map((m) => m.latitude!);
    const lons = wc.map((m) => m.longitude!);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.5, 0.015),
      longitudeDelta: Math.max((maxLon - minLon) * 1.5, 0.015),
    };
  }, [city, mikvaot]);

  useEffect(() => {
    if (!loading) {
      regionRef.current = mapRegion;
      if (viewMode === 'map') {
        const t = setTimeout(() => mapRef.current?.animateToRegion(mapRegion, 600), 400);
        return () => clearTimeout(t);
      }
    }
  }, [loading, viewMode, mapRegion]);

  // ── Pin press — animate card in ────────────────────────────────────────────
  function handlePinPress(m: typeof mikvaot[0]) {
    setSelectedId(m.id);
    cardSlide.setValue(400);
    Animated.spring(cardSlide, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 14 }).start();
    if (m.latitude && m.longitude) {
      const PIN_DELTA = 0.010;
      mapRef.current?.animateToRegion({
        latitude: m.latitude - PIN_DELTA * 0.25,
        longitude: m.longitude,
        latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA,
      }, 350);
    }
  }

  // ── Close card ─────────────────────────────────────────────────────────────
  function closeCard() {
    Animated.spring(cardSlide, {
      toValue: 400, useNativeDriver: true, bounciness: 0, speed: 22,
    }).start(() => setSelectedId(null));
  }

  // ── Location ───────────────────────────────────────────────────────────────
  async function requestLocation() {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { Alert.alert(tr("הרשאת מיקום"), tr("כדי למיין לפי מרחק, יש לאפשר גישה למיקום בהגדרות")); setSort('alpha'); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    } catch { Alert.alert(tr("שגיאה"), tr("לא ניתן לקבל מיקום")); setSort('alpha'); }
    finally { setLocLoading(false); }
  }

  function handleSort(val: 'alpha' | 'distance') {
    setSort(val);
    if (val === 'distance' && !userLoc) requestLocation();
  }

  const getDist = (m: { latitude?: number; longitude?: number }) => {
    if (!userLoc || !m.latitude) return null;
    return haversineKm(userLoc.lat, userLoc.lon, m.latitude, m.longitude!);
  };

  // ── Filter options ─────────────────────────────────────────────────────────
  // One tile per kind of mikveh the city actually has, then "all". A city with
  // a single kind skips the tiles: a hub with one button is just a detour.
  const tiles = useMemo(() => {
    const present = MIKVEH_AUDIENCES.filter((a) => mikvaot.some((m) => mikvehAudiences(m).includes(a)));
    return present.length > 1 ? ([...present, 'all'] as Tile[]) : [];
  }, [mikvaot]);
  const countIn = (t: Tile) => t === 'all' ? mikvaot.length : mikvaot.filter((m) => mikvehAudiences(m).includes(t)).length;
  const activeTile: Tile | null = tiles.length === 0 ? 'all' : tile;
  const hub = !loading && !error && activeTile === null && mikvaot.length > 0;
  const canGoBack = tiles.length > 0 && activeTile !== null;

  function openTile(t: Tile | null) { setTile(t); setSelectedId(null); setSearch(''); setSearchOpen(false); setViewMode('list'); }

  useEffect(() => {
    if (!canGoBack || !focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { openTile(null); return true; });
    return () => sub.remove();
  }, [canGoBack, focused]);

  const neighborhoodOptions = useMemo(() => {
    const set = new Set<string>();
    mikvaot.forEach((m) => { if (m.neighborhood) set.add(m.neighborhood); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he')).map((n) => ({ key: n, label: n }));
  }, [mikvaot]);

  const visible = mikvaot
    .filter((m) => {
      if (activeTile && activeTile !== 'all' && !mikvehAudiences(m).includes(activeTile)) return false;
      if (filters.neighborhood.length > 0 && !filters.neighborhood.includes(m.neighborhood ?? '')) return false;
      if (search && !m.name.includes(search) && !m.address.includes(search)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === 'distance') { const da = getDist(a), db = getDist(b); if (da !== null && db !== null) return da - db; }
      return a.name.localeCompare(b.name, 'he');
    });

  const selectedMikveh = useMemo(() => visible.find((m) => m.id === selectedId) ?? null, [visible, selectedId]);

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <View style={s.container}>

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <ScreenHeader
        color={Colors.mikveh}
        title={tr("מקוואות")}
        subtitle={activeTile && activeTile !== 'all' && tiles.length > 0 ? mikvehAudienceLabel(activeTile) : undefined}
        titleSuffix={loading || hub ? undefined : `(${visible.length})`}
        onBack={canGoBack ? () => openTile(null) : undefined}
        actions={hub ? undefined : (
          <>
            {/* Map / List toggle */}
            <HeaderButton
              icon={viewMode === 'list' ? 'map-outline' : 'list-outline'}
              onPress={() => { setViewMode((v) => v === 'list' ? 'map' : 'list'); setSelectedId(null); }}
            />
            {/* Search toggle */}
            <HeaderButton
              icon={searchOpen ? 'close' : 'search'}
              active={searchOpen}
              onPress={() => { setSearchOpen((o) => !o); if (searchOpen) setSearch(''); }}
            />
          </>
        )}
      />

      {/* ── Search bar ────────────────────────────────────────────────────── */}
      {searchOpen && (
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput scrollEnabled={false}
            style={s.searchInput} placeholder={tr("חפש מקווה...")} value={search}
            onChangeText={setSearch} textAlign="right" autoFocus
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* ── Filters ───────────────────────────────────────────────────────── */}
      {!hub && <FilterBar
        values={filters}
        onChange={(key, val) => setFilters((p) => ({ ...p, [key]: val }))}
        filters={[
          ...(neighborhoodOptions.length > 0
            ? [{ key: 'neighborhood', label: tr("שכונה"), options: neighborhoodOptions, activeColor: Colors.mikveh }]
            : []),
        ]}
        sortSlot={
          <View style={s.sortGroup}>
            <TouchableOpacity style={[s.sortBtn, sort === 'alpha' && s.sortBtnActive]} onPress={() => handleSort('alpha')}>
              <Ionicons name="text-outline" size={13} color={sort === 'alpha' ? Colors.white : Colors.mikveh} />
              <Text style={[s.sortTxt, sort === 'alpha' && s.sortTxtActive]}>{tr("א–ת")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.sortBtn, sort === 'distance' && s.sortBtnActive]} onPress={() => handleSort('distance')}>
              {locLoading
                ? <ActivityIndicator size="small" color={sort === 'distance' ? Colors.white : Colors.mikveh} />
                : <Ionicons name="navigate-outline" size={13} color={sort === 'distance' ? Colors.white : Colors.mikveh} />}
              <Text style={[s.sortTxt, sort === 'distance' && s.sortTxtActive]}>{tr("מרחק")}</Text>
            </TouchableOpacity>
          </View>
        }
      />}

      {/* ── Content ───────────────────────────────────────────────────────── */}
      {loading ? (
        <ActivityIndicator color={Colors.mikveh} style={{ marginTop: 60 }} size="large" />
      ) : error ? (
        <Text style={s.errorText}>{tr("שגיאה בטעינת הנתונים:")}{' '}{error}</Text>
      ) : hub ? (

        /* ── TILES — one big button per kind of mikveh ── */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 48 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={s.grid}>
            {tiles.map((t) => (
              <TouchableOpacity key={t} style={s.bigBtn} onPress={() => openTile(t)} activeOpacity={0.8} accessibilityRole="button">
                {MIKVEH_IMAGE[t]
                  ? <Image source={MIKVEH_IMAGE[t]} style={s.bigBtnImage} resizeMode="contain" />
                  : <Ionicons name={TILE_ICON[t]} size={34} color={Colors.mikveh} />}
                <Text style={s.bigBtnTxt}>{t === 'all' ? tr("כל המקוואות") : mikvehAudienceLabel(t)}</Text>
                <Text style={s.bigBtnCount}>{countIn(t)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

      ) : viewMode === 'list' ? (

        /* ── LIST MODE ── */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 48 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!!city?.taharaRabbis?.length && (activeTile === 'women' || activeTile === 'all') && (
            <TouchableOpacity style={s.rabbisBtn} onPress={() => navigation.navigate('TaharaRabbis')} activeOpacity={0.8}>
              <Ionicons name="people-outline" size={20} color={Colors.white} />
              <Text style={s.rabbisTxt}>{tr("מורי הוראה לבדיקת מראות")}</Text>
              <Ionicons name={fwdIcon()} size={18} color={Colors.white} />
            </TouchableOpacity>
          )}
          {visible.length === 0 && (
            <View style={s.empty}>
              <Ionicons name="water-outline" size={48} color={Colors.textMuted} />
              <Text style={s.emptyText}>{tr("לא נמצאו מקוואות")}</Text>
            </View>
          )}
          {visible.map((m) => {
            const dist = getDist(m);
            return (
              <View key={m.id} style={s.cardWrap}>
                <MikvehCard
                  mikveh={m}
                  distLabel={dist !== null ? formatDist(dist) : undefined}
                  onPress={() => navigation.navigate('MikvehDetail', { mikvehId: m.id })}
                />
              </View>
            );
          })}

          <View style={s.infoBox}>
            <Text style={s.infoTitle}>{tr("💡 שימו לב")}</Text>
            <Text style={s.infoText}>
              {tr("שעות הפתיחה עשויות להשתנות בחגים ובשבתות. מומלץ לאמת טלפונית לפני ביקור.")}
            </Text>
          </View>
        </ScrollView>

      ) : (

        /* ── MAP MODE ── */
        <View style={{ flex: 1 }}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFillObject}
            initialRegion={mapRegion}
            showsUserLocation
            showsMyLocationButton
            customMapStyle={MAP_STYLE}
            onRegionChangeComplete={(r) => { regionRef.current = r; }}
            onPress={() => { if (selectedId) closeCard(); }}
          >
            {visible.filter((m) => m.latitude && m.longitude).map((m) => (
              <Marker
                key={`${m.id}-${m.id === selectedId}`}
                coordinate={{ latitude: m.latitude!, longitude: m.longitude! }}
                onPress={() => handlePinPress(m)}
                pinColor={m.id === selectedId ? Colors.primaryDark : Colors.mikveh}
                tracksViewChanges={false}
              />
            ))}
          </MapView>

          {/* ── Animated floating card ── */}
          <Animated.View style={[s.mapCard, { bottom: 10, transform: [{ translateY: cardSlide }] }]}>
            {selectedMikveh && (
              <MikvehCard
                mikveh={selectedMikveh}
                distLabel={(() => { const d = getDist(selectedMikveh); return d !== null ? formatDist(d) : undefined; })()}
                onPress={() => navigation.navigate('MikvehDetail', { mikvehId: selectedMikveh.id })}
                cardStyle={{ marginBottom: 0 }}
              />
            )}
          </Animated.View>
        </View>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },


  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: Colors.cardBackground,
    paddingHorizontal: Spacing.md, paddingVertical: 11,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  searchInput: { flex: 1, fontSize: 15, color: Colors.text },

  sortGroup:     { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.mikveh, overflow: 'hidden' },
  sortBtn:       { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6 },
  sortBtnActive: { backgroundColor: Colors.mikveh },
  sortTxt:       { fontSize: 12, fontWeight: '700', color: Colors.mikveh },
  sortTxtActive: { color: Colors.white },

  errorText: { textAlign: 'center', color: Colors.danger, marginTop: 40, padding: Spacing.md },

  grid:        { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  bigBtnImage: { width: 64, height: 64 },
  bigBtn:      { flexBasis: '47%', flexGrow: 1, minHeight: 128, alignItems: 'center', justifyContent: 'center', gap: 8, padding: Spacing.sm, backgroundColor: Colors.cardBackground, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  bigBtnTxt:   { fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'center' },
  bigBtnCount: { fontSize: 12, color: Colors.textMuted },

  // ── List mode ─────────────────────────────────────────────────────────────
  cardWrap:  { marginBottom: Spacing.sm },
  empty:     { alignItems: 'center', justifyContent: 'center', gap: Spacing.md, paddingTop: 80 },
  emptyText: { fontSize: 16, color: Colors.textMuted },

  infoBox:   { backgroundColor: Colors.accentLight, borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.sm },
  infoTitle: { fontSize: 14, fontWeight: '700', color: Colors.primaryDark, marginBottom: 4 },
  infoText:  { fontSize: 13, color: Colors.primaryDark, lineHeight: 19 },

  rabbisBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12,
    backgroundColor: Colors.mikveh, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 13,
  },
  rabbisTxt: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.white },

  // ── Map mode ──────────────────────────────────────────────────────────────

  // Transparent positioning container — MikvehCard provides its own visuals
  mapCard: {
    position: 'absolute', left: 16, right: 16,
  },
});
