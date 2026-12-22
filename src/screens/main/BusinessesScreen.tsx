import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Image, ImageSourcePropType,
  TextInput, TouchableOpacity, ActivityIndicator, Animated, BackHandler,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import MapView, { Marker, Region } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import BusinessCard from '../../components/BusinessCard';
import HallCard from '../../components/HallCard';
import { useHalls } from '../../services/halls';
import FilterBar from '../../components/FilterBar';
import ScreenHeader, { HeaderButton } from '../../components/ScreenHeader';
import {
  businessCategories, businessFoodTypes, certificationTags, sortCertTags,
  CATEGORY_META, DIET_CATEGORIES, FOOD_TYPE_META,
  BUSINESS_SECTIONS, BusinessSection, BusinessSectionKey, inSection,
} from '../../services/businesses';
import { useBusinessesFeed } from '../../context/BusinessesContext';
import { useCityId } from '../../hooks/useCityId';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCity } from '../../hooks/useCity';
import { useKashrutUpdates } from '../../context/KashrutUpdatesContext';
import { useAnalyticsTrack } from '../../services/analytics';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { haversineKm, formatDist } from '../../utils/location';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';
import NotificationsOffBanner from '../../components/NotificationsOffBanner';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Only the categories in `keys` that some business has (or that are selected). */
const categoryOptions = (keys: string[], present: Set<string>, selected: string[]) => CATEGORY_META
  .filter((c) => keys.includes(c.key) && (present.has(c.key) || selected.includes(c.key)))
  .map((c) => ({ key: c.key, label: `${c.icon} ${c.label}` }));

const NO_FILTERS: Record<string, string[]> = { foodType: [], category: [], diet: [], neighborhood: [], kashrut: [] };

/** Drawn icons for the hub's sections; any without one keeps its Ionicon. */
const SECTION_IMAGE: Partial<Record<string, ImageSourcePropType>> = {
  eat: require('../../../assets/images/kosher/eat.png'),
  shop: require('../../../assets/images/kosher/shop.png'),
  catering: require('../../../assets/images/kosher/catering.png'),
  factory: require('../../../assets/images/kosher/factory.png'),
  hall: require('../../../assets/images/kosher/hall.png'),
  synhall: require('../../../assets/images/kosher/synhall.png'),
};

const DEFAULT_REGION: Region = {
  latitude: 31.7767, longitude: 35.2988, latitudeDelta: 0.018, longitudeDelta: 0.018,
};

const MAP_STYLE = [
  { featureType: 'poi',     stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

// The kashrut screen has two levels: big buttons for what the person is after,
// then that section's list with only the filters that make sense there.
// ─── Screen ───────────────────────────────────────────────────────────────────

export default function BusinessesScreen() {
  useAnalyticsTrack('kosher');
  const cityId     = useCityId();
  const navigation = useNavigation<any>();
  const { top, bottom } = useSafeAreaInsets();
  const { businesses, loading, error } = useBusinessesFeed();
  const { city } = useCity(cityId);
  const { count: kashrutCount, totalCount: kashrutTotal, hasDowngrade } = useKashrutUpdates();

  const [sectionKey, setSectionKey] = useState<BusinessSectionKey | null>(null);
  const [filters,    setFilters]    = useState<Record<string, string[]>>(NO_FILTERS);
  const [search,     setSearch]     = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort,       setSort]       = useState<'alpha' | 'distance'>('alpha');
  const [userLoc,    setUserLoc]    = useState<{ lat: number; lon: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode,   setViewMode]   = useState<'list' | 'map'>('list');

  const mapRef    = useRef<MapView>(null);
  const regionRef = useRef<Region>(DEFAULT_REGION);
  const cardSlide = useRef(new Animated.Value(400)).current;

  // ── Sections ──────────────────────────────────────────────────────────────
  const shown = useMemo(() => businesses.filter((r) => !r.isHidden), [businesses]);
  // The two hall sections also hold halls without a certificate, which are not
  // businesses and come from their own collection.
  const halls = useHalls(cityId);
  const hallsIn = (sec: BusinessSection | null) => halls.filter((h) =>
    (sec?.key === 'hall' && h.kind === 'event') || (sec?.key === 'synhall' && h.kind === 'synagogue'));
  const countIn = (sec: BusinessSection) => shown.filter((r) => inSection(r, sec)).length + hallsIn(sec).length;
  // Only buttons that lead somewhere; with a single one there is nothing to choose.
  const sections = BUSINESS_SECTIONS.filter((sec) => countIn(sec) > 0);
  const section = sections.length === 1 ? sections[0] : sections.find((x) => x.key === sectionKey) ?? null;
  const hub = !loading && !error && !section && sections.length > 0;
  const sectionHalls = hallsIn(section);
  // Synagogue halls have no certificate, map position or food type to filter by.
  const hallsOnly = section?.key === 'synhall';
  const canGoBack = !!section && sections.length > 1;
  // Halls have no map position, so the map's count leaves them out.
  const listed = viewMode === 'list';
  const inScope = useMemo(
    () => (section ? shown.filter((r) => inSection(r, section)) : shown),
    [shown, section?.key],
  );

  function openSection(key: BusinessSectionKey | null) {
    setSectionKey(key);
    setFilters(NO_FILTERS);
    setSearch('');
    setSearchOpen(false);
    setViewMode('list');
    setSelectedId(null);
  }

  // Android's back button returns to the buttons before it leaves the tab.
  useFocusEffect(useCallback(() => {
    if (!canGoBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { openSection(null); return true; });
    return () => sub.remove();
  }, [canGoBack]));

  const matchesSearch = (r: { name: string; address?: string }) => (r.name ?? '').includes(search) || !!r.address?.includes(search);

  // ── Map region ────────────────────────────────────────────────────────────
  const mapRegion = useMemo<Region>(() => {
    const wc = inScope.filter((r) => r.latitude && r.longitude);
    if (!wc.length) {
      if (city) return { latitude: city.latitude, longitude: city.longitude, latitudeDelta: 0.018, longitudeDelta: 0.018 };
      return DEFAULT_REGION;
    }
    const lats = wc.map((r) => r.latitude!);
    const lons = wc.map((r) => r.longitude!);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.5, 0.015),
      longitudeDelta: Math.max((maxLon - minLon) * 1.5, 0.015),
    };
  }, [city, inScope]);

  useEffect(() => {
    if (!loading) {
      regionRef.current = mapRegion;
      if (viewMode === 'map') {
        const t = setTimeout(() => mapRef.current?.animateToRegion(mapRegion, 600), 400);
        return () => clearTimeout(t);
      }
    }
  }, [loading, viewMode, mapRegion]);

  // ── Pin press ─────────────────────────────────────────────────────────────
  function handlePinPress(r: typeof businesses[0]) {
    setSelectedId(r.id);
    cardSlide.setValue(400);
    Animated.spring(cardSlide, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 14 }).start();
    if (r.latitude && r.longitude) {
      const PIN_DELTA = 0.010;
      mapRef.current?.animateToRegion(
        { latitude: r.latitude - PIN_DELTA * 0.25, longitude: r.longitude, latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA },
        350,
      );
    }
  }

  function closeCard() {
    Animated.spring(cardSlide, { toValue: 400, useNativeDriver: true, bounciness: 0, speed: 22 })
      .start(() => setSelectedId(null));
  }

  // ── Location ──────────────────────────────────────────────────────────────
  async function requestLocation() {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(tr("הרשאת מיקום"), tr("כדי למיין לפי מרחק, יש לאפשר גישה למיקום בהגדרות"));
        setSort('alpha'); return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    } catch { Alert.alert(tr("שגיאה"), tr("לא ניתן לקבל מיקום")); setSort('alpha'); }
    finally { setLocLoading(false); }
  }

  function handleSort(val: 'alpha' | 'distance') {
    setSort(val);
    if (val === 'distance' && !userLoc) requestLocation();
  }

  const getDist = (r: { latitude?: number; longitude?: number }) => {
    if (!userLoc || !r.latitude) return null;
    return haversineKm(userLoc.lat, userLoc.lon, r.latitude, r.longitude!);
  };

  // ── Filter options ────────────────────────────────────────────────────────
  // What the section's businesses actually have, so the lists offer nothing
  // that would come back empty.
  const availableNeighborhoods = useMemo(() => {
    const set = new Set<string>();
    [...inScope, ...sectionHalls].forEach((r) => { if (r.neighborhood) set.add(r.neighborhood); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he')).map((n) => ({ key: n, label: n }));
  }, [inScope, halls, section?.key]);

  const availableCertTags = useMemo(() => {
    const set = new Set<string>();
    inScope.forEach((r) => certificationTags(r).forEach((t) => set.add(t)));
    return sortCertTags([...set]);
  }, [inScope]);

  const present = useMemo(() => {
    const categories = new Set<string>();
    const foodTypes = new Set<string>();
    inScope.forEach((r) => {
      businessCategories(r).forEach((c) => categories.add(c));
      businessFoodTypes(r).forEach((t) => foodTypes.add(t));
    });
    return { categories, foodTypes };
  }, [inScope]);

  const foodTypeOptions = FOOD_TYPE_META
    .filter((t) => present.foodTypes.has(t.key) || filters.foodType.includes(t.key))
    .map((t) => ({ key: t.key as string, label: `${t.icon} ${t.label}` }));
  const kindOptions = categoryOptions(section?.kinds ?? [], present.categories, filters.category);
  const dietOptions = categoryOptions(section?.diet ? DIET_CATEGORIES : [], present.categories, filters.diet);

  const visible = inScope
    .filter((r) => {
      if (filters.foodType.length > 0 && !businessFoodTypes(r).some((t) => filters.foodType.includes(t))) return false;
      if (filters.category.length > 0 && !businessCategories(r).some((c) => filters.category.includes(c))) return false;
      if (filters.diet.length > 0 && !businessCategories(r).some((c) => filters.diet.includes(c))) return false;
      if (filters.neighborhood.length > 0 && !filters.neighborhood.includes(r.neighborhood ?? '')) return false;
      if (filters.kashrut.length > 0 && !certificationTags(r).some((t) => filters.kashrut.includes(t))) return false;
      if (search && !matchesSearch(r)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === 'distance') { const da = getDist(a), db = getDist(b); if (da !== null && db !== null) return da - db; }
      return (a.name ?? '').localeCompare(b.name ?? '', 'he');
    });

  // A certificate or food-type filter asks for something a hall without a
  // certificate cannot have.
  const visibleHalls = filters.foodType.length || filters.kashrut.length ? [] : sectionHalls.filter((h) =>
    (!filters.neighborhood.length || filters.neighborhood.includes(h.neighborhood ?? ''))
    && (!search || matchesSearch(h)));
  const hubHits = hub && search ? halls.filter(matchesSearch) : [];

  const selectedBusiness = useMemo(
    () => visible.find((r) => r.id === selectedId) ?? null,
    [visible, selectedId],
  );

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <View style={s.container}>

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <ScreenHeader
        color={Colors.kosher}
        title={section ? section.short : tr("כשרות")}
        subtitle={section && !loading ? tr("({{length}} מתוך {{length_}})", { length: visible.length + (listed ? visibleHalls.length : 0), length_: inScope.length + (listed ? sectionHalls.length : 0) }) : undefined}
        onBack={canGoBack ? () => openSection(null) : undefined}
        actions={hub ? undefined : (
          <>
            {/* Map / List toggle */}
            {!hallsOnly && <HeaderButton
              icon={viewMode === 'list' ? 'map-outline' : 'list-outline'}
              onPress={() => { setViewMode((v) => v === 'list' ? 'map' : 'list'); setSelectedId(null); }}
            />}
            {/* Search toggle */}
            <HeaderButton
              icon={searchOpen ? 'close' : 'search'}
              active={searchOpen}
              onPress={() => { setSearchOpen((o) => !o); if (searchOpen) setSearch(''); }}
            />
          </>
        )}
      />

      {hub && <NotificationsOffBanner what={tr("כשרות")} />}

      {/* ── Search bar ────────────────────────────────────────────────────── */}
      {(searchOpen || hub) && (
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput scrollEnabled={false}
            style={s.searchInput}
            placeholder={hub ? tr("חיפוש בכל בתי העסק") : tr("חפש עסק...")}
            value={search}
            onChangeText={setSearch}
            textAlign="right"
            autoFocus={!hub}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* ── Kashrut updates banner — stays until all dismissed ── */}
      {kashrutTotal > 0 && (hub || sections.length <= 1) && (
        <TouchableOpacity
          style={[
            s.kashrutBanner,
            kashrutCount > 0 && hasDowngrade && s.kashrutBannerWarn,
            kashrutCount === 0 && s.kashrutBannerAllRead,
          ]}
          onPress={() => navigation.navigate('KashrutUpdates')}
          activeOpacity={0.85}
        >
          {kashrutCount > 0 ? (
            <View style={[s.kashrutBadge, hasDowngrade && { backgroundColor: Colors.danger }]}>
              <Text style={s.kashrutBadgeTxt}>{kashrutCount}</Text>
            </View>
          ) : (
            <Ionicons name="checkmark-circle" size={24} color={Colors.kosher} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={s.kashrutTitle}>
              {kashrutCount > 0 && hasDowngrade ? '⚠️ ' : ''}{tr("עדכוני כשרות")}
            </Text>
            <Text style={s.kashrutSub}>
              {kashrutCount > 0
                ? (hasDowngrade ? tr("כולל ירידת כשרות · לחץ לצפייה") : tr("לחץ לצפייה בעדכונים"))
                : tr("הכל נקרא · לחץ לצפייה")}
            </Text>
          </View>
          <Ionicons
            name={fwdIcon()}
            size={18}
            color={kashrutCount > 0 && hasDowngrade ? Colors.danger : Colors.kosher}
          />
        </TouchableOpacity>
      )}

      {/* ── Filters + sort ────────────────────────────────────────────────── */}
      {!hub && <FilterBar
        values={filters}
        onChange={(key, val) => setFilters((p) => ({ ...p, [key]: val }))}
        filters={[
          ...(foodTypeOptions.length > 0
            ? [{ key: 'foodType', label: tr("סוג כשרות"), options: foodTypeOptions, activeColor: Colors.kosher }]
            : []),
          ...(kindOptions.length > 0
            ? [{ key: 'category', label: tr("סוג"), options: kindOptions, activeColor: Colors.kosher }]
            : []),
          ...(dietOptions.length > 0
            ? [{ key: 'diet', label: tr("אפשרויות"), options: dietOptions, activeColor: Colors.kosher }]
            : []),
          ...(availableNeighborhoods.length > 0
            ? [{ key: 'neighborhood', label: tr("שכונה"), options: availableNeighborhoods, activeColor: Colors.kosher }]
            : []),
          ...(availableCertTags.length > 0
            ? [{ key: 'kashrut', label: tr("רמת כשרות"), options: availableCertTags.map((t) => ({ key: t, label: tr(t) })), activeColor: Colors.kosher }]
            : []),
        ]}
        sortSlot={hallsOnly ? undefined :
          <View style={s.sortGroup}>
            <TouchableOpacity style={[s.sortBtn, sort === 'alpha' && s.sortBtnActive]} onPress={() => handleSort('alpha')}>
              <Ionicons name="text-outline" size={13} color={sort === 'alpha' ? Colors.white : Colors.kosher} />
              <Text style={[s.sortTxt, sort === 'alpha' && s.sortTxtActive]}>{tr("א–ת")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.sortBtn, sort === 'distance' && s.sortBtnActive]} onPress={() => handleSort('distance')}>
              {locLoading
                ? <ActivityIndicator size="small" color={sort === 'distance' ? Colors.white : Colors.kosher} />
                : <Ionicons name="navigate-outline" size={13} color={sort === 'distance' ? Colors.white : Colors.kosher} />}
              <Text style={[s.sortTxt, sort === 'distance' && s.sortTxtActive]}>{tr("מרחק")}</Text>
            </TouchableOpacity>
          </View>
        }
      />}

      {/* ── Content ───────────────────────────────────────────────────────── */}
      {loading ? (
        <ActivityIndicator color={Colors.kosher} style={{ marginTop: 60 }} size="large" />
      ) : error ? (
        <Text style={s.errorText}>{tr("שגיאה בטעינת הנתונים:")}{' '}{error}</Text>
      ) : hub ? (

        /* ── HUB — one big button per section, or search across all ── */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 48 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {search ? (
            shown.filter(matchesSearch).length + hubHits.length === 0 ? (
              <View style={s.empty}>
                <Text style={s.emptyText}>{tr("לא נמצאו עסקים")}</Text>
              </View>
            ) : (
              <>
                {shown.filter(matchesSearch).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'he')).map((r) => (
                  <View key={r.id} style={s.cardWrap}>
                    <BusinessCard business={r} onPress={() => navigation.navigate('BusinessDetail', { businessId: r.id })} />
                  </View>
                ))}
                {hubHits.map((h) => <View key={h.id} style={s.cardWrap}><HallCard hall={h} /></View>)}
              </>
            )
          ) : (
            <View style={s.grid}>
              {sections.map((sec) => (
                <TouchableOpacity key={sec.key} style={s.bigBtn} onPress={() => openSection(sec.key)} activeOpacity={0.8} accessibilityRole="button">
                  {SECTION_IMAGE[sec.key]
                    ? <Image source={SECTION_IMAGE[sec.key]} style={s.bigBtnImage} resizeMode="contain" />
                    : <Ionicons name={sec.icon as keyof typeof Ionicons.glyphMap} size={34} color={Colors.kosher} />}
                  <Text style={s.bigBtnTxt}>{sec.title}</Text>
                  <Text style={s.bigBtnCount}>{countIn(sec)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>

      ) : viewMode === 'list' ? (

        /* ── LIST MODE — full-height scrollable list ── */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 48 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {visible.length + visibleHalls.length === 0 ? (
            <View style={s.empty}>
              <Ionicons name="restaurant-outline" size={48} color={Colors.textMuted} />
              <Text style={s.emptyText}>{tr("לא נמצאו עסקים")}</Text>
            </View>
          ) : (
            visible.map((r) => {
              const dist = getDist(r);
              return (
                <View key={r.id} style={s.cardWrap}>
                  <BusinessCard
                    business={r}
                    sectionTypes={section?.types}
                    distLabel={dist !== null ? formatDist(dist) : undefined}
                    onPress={() => navigation.navigate('BusinessDetail', { businessId: r.id })}
                  />
                </View>
              );
            })
          )}
          {visibleHalls.map((h) => <View key={h.id} style={s.cardWrap}><HallCard hall={h} /></View>)}
        </ScrollView>

      ) : (

        /* ── MAP MODE — full map + bottom card for selected pin ── */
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
            {visible.filter((r) => r.latitude && r.longitude).map((r) => (
              <Marker
                key={`${r.id}-${r.id === selectedId}`}
                coordinate={{ latitude: r.latitude!, longitude: r.longitude! }}
                onPress={() => handlePinPress(r)}
                pinColor={r.id === selectedId ? Colors.primaryDark : Colors.kosher}
                tracksViewChanges={false}
              />
            ))}
          </MapView>

          {/* Floating animated card — slides up from bottom on pin press */}
          <Animated.View style={[s.mapCard, { bottom: 10, transform: [{ translateY: cardSlide }] }]}>
            {selectedBusiness && (
              <BusinessCard
                business={selectedBusiness}
                sectionTypes={section?.types}
                distLabel={getDist(selectedBusiness) !== null ? formatDist(getDist(selectedBusiness)!) : undefined}
                onPress={() => navigation.navigate('BusinessDetail', { businessId: selectedBusiness.id })}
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

  // ── Header ──────────────────────────────────────────────────────────────

  // ── Search bar ───────────────────────────────────────────────────────────
  searchBar:   { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.cardBackground, paddingHorizontal: Spacing.md, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: Colors.border },
  searchInput: { flex: 1, fontSize: 15, color: Colors.text },

  // ── Kashrut banner ───────────────────────────────────────────────────────
  kashrutBanner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.kosher + '12',
    borderBottomWidth: 1, borderBottomColor: Colors.kosher + '30',
    paddingHorizontal: Spacing.md, paddingVertical: 10,
  },
  kashrutBannerWarn:    { backgroundColor: Colors.danger + '10', borderBottomColor: Colors.danger + '40' },
  kashrutBannerAllRead: { backgroundColor: Colors.kosher + '08', borderBottomColor: Colors.kosher + '20' },
  kashrutBadge:    { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: Colors.kosher, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  kashrutBadgeTxt: { fontSize: 13, fontWeight: '800', color: '#fff' },
  kashrutTitle:    { fontSize: 14, fontWeight: '800', color: Colors.text },
  kashrutSub:      { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },

  // ── Filters ──────────────────────────────────────────────────────────────
  sortGroup:     { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.kosher, overflow: 'hidden' },
  sortBtn:       { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6 },
  sortBtnActive: { backgroundColor: Colors.kosher },
  sortTxt:       { fontSize: 12, fontWeight: '700', color: Colors.kosher },
  sortTxtActive: { color: Colors.white },

  // ── Hub ───────────────────────────────────────────────────────────────────
  grid:        { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  // flexGrow lets an odd last button take the whole row.
  bigBtn:      { flexBasis: '47%', flexGrow: 1, minHeight: 128, alignItems: 'center', justifyContent: 'center', gap: 8, padding: Spacing.sm, backgroundColor: Colors.cardBackground, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  bigBtnImage: { width: 64, height: 64 },
  bigBtnTxt:   { fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'center' },
  bigBtnCount: { fontSize: 12, color: Colors.textMuted },

  // ── List mode ─────────────────────────────────────────────────────────────
  cardWrap:  { marginBottom: Spacing.sm },
  empty:     { alignItems: 'center', justifyContent: 'center', gap: Spacing.md, paddingTop: 80 },
  emptyText: { fontSize: 16, color: Colors.textMuted },
  errorText: { textAlign: 'center', color: Colors.danger, marginTop: 40, padding: Spacing.md },

  // ── Map mode ──────────────────────────────────────────────────────────────
  // Transparent positioning container — BusinessCard provides its own visuals
  mapCard: {
    position: 'absolute', left: 16, right: 16,
  },
});
