import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView, BackHandler,
  Image, ImageSourcePropType, Animated,
} from 'react-native';
import MapView, { Marker, Region } from 'react-native-maps';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { AppAlert as Alert } from '../../components/AppAlert';
import { haversineKm, formatDist } from '../../utils/location';
import { useCity } from '../../hooks/useCity';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAnalyticsTrack } from '../../services/analytics';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useCityId } from '../../hooks/useCityId';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { Colors, Spacing, Radius, CardShellFlush } from '../../utils/theme';
import { Synagogue } from '../../types';
import {
  parseTimeToMinutes, nowInMinutes, hebrewDayOfWeek, tomorrowDayOfWeek,
  todayDayNumber, tomorrowDayNumber, formatDays,
} from '../../utils/prayerUtils';
import {
  collectCityShiurim, collectCityFrameworks, audienceFits, SHIUR_TOPICS, AUDIENCE_LABEL, ShiurItem,
} from '../../utils/shiurim';
import FilterBar from '../../components/FilterBar';
import ScreenHeader, { HeaderButton } from '../../components/ScreenHeader';
import FrameworksList from '../../components/FrameworksList';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';

type View_ = 'today' | 'tomorrow' | 'week';

// The big buttons the screen opens on. Each one is a preset filter over the same
// list, not a partition: a women's parsha shiur is under both "נשים" and the topic
// chip. 'frameworks' is the kollelim and midrashiot list, which is not shiurim.
type Tile = 'all' | 'women' | 'men' | 'daf' | 'bb' | 'frameworks';
const DAF_YOMI = 'דף יומי';
const TILE_ICON: Record<Tile, keyof typeof Ionicons.glyphMap> = {
  all: 'library-outline', women: 'woman-outline', men: 'man-outline', daf: 'book-outline', bb: 'home-outline', frameworks: 'school-outline',
};
/** Drawn icons where one fits; the rest keep their Ionicons for now. */
const TILE_IMAGE: Partial<Record<Tile, ImageSourcePropType>> = {
  all: require('../../../assets/images/siddur/tanach.png'),
  women: require('../../../assets/images/shiurim/women.png'),
  men: require('../../../assets/images/shiurim/men.png'),
  daf: require('../../../assets/images/shiurim/daf.png'),
  frameworks: require('../../../assets/images/shiurim/frameworks.png'),
  bb: require('../../../assets/images/shiurim/bb.png'),
};
function tileLabel(t: Tile): string {
  switch (t) {
    case 'all': return tr("כל השיעורים");
    case 'women': return tr("שיעורים לנשים");
    case 'men': return tr("שיעורים לגברים");
    case 'daf': return tr("הדף היומי");
    case 'bb': return tr("בעלי בתים");
    default: return tr("כוללים ומדרשיות");
  }
}
function fitsTile(t: Tile, i: ShiurItem): boolean {
  switch (t) {
    case 'women': return audienceFits(i.audience, 'women');
    case 'men':   return audienceFits(i.audience, 'men');
    case 'daf':   return i.topic === DAF_YOMI;
    case 'bb':    return i.audience === 'baalei-batim';
    default:      return true;
  }
}

type Sort = 'earliest' | 'closest';

const MAP_STYLE = [
  { featureType: 'poi',     stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const VIEW_LABEL: Record<View_, string> = { get today() { return tr("היום"); }, get tomorrow() { return tr("מחר"); }, get week() { return tr("השבוע"); } };

/**
 * One shiur. Memoised for the same reason the prayer rows are: the city has
 * dozens of shuls and a card is a couple of dozen native views.
 *
 * Shabbat-only shiurim carry no day badge — the Shabbat label does the work,
 * and a bare "ש" next to it is the noise the prayer board already drops.
 */
const ShiurRow = React.memo(function ShiurRow({
  item, showDays, dist, onOpen,
}: {
  item: ShiurItem;
  showDays: boolean;
  dist: number | null;
  onOpen: (syn: Synagogue) => void;
}) {
  const { shiur, synagogue, topic, audience, days } = item;
  const daysLabel = days.length === 7 ? tr("כל יום") : formatDays(days);
  const shabbatOnly = days.length === 1 && days[0] === 7;
  const time = hhmm(item.timeMinutes);

  return (
    <TouchableOpacity style={s.card} onPress={() => onOpen(synagogue)} activeOpacity={0.82}>
      <View style={s.colorBar} />
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <Text style={s.title} numberOfLines={2}>{shiur.title}</Text>
          <Text style={s.time}>{time}</Text>
        </View>

        {!!shiur.rabbi && (
          <View style={s.line}>
            <Ionicons name="person-outline" size={12} color={Colors.textMuted} />
            <Text style={s.rabbi} numberOfLines={1}>{shiur.rabbi}</Text>
          </View>
        )}

        <View style={s.line}>
          <Ionicons name="business-outline" size={12} color={Colors.textMuted} />
          <Text style={s.synName} numberOfLines={1}>
            {synagogue.name}{synagogue.neighborhood ? ` · ${synagogue.neighborhood}` : ''}
          </Text>
          {dist !== null && (
            <View style={s.distBadge}>
              <Ionicons name="navigate-outline" size={11} color={Colors.events} />
              <Text style={s.distTxt}>{formatDist(dist)}</Text>
            </View>
          )}
        </View>

        <View style={s.chips}>
          <View style={s.chip}><Text style={s.chipTxt}>{tr(topic)}</Text></View>
          {!!item.rule && (
            <View style={s.chipPlain}><Text style={s.chipPlainTxt}>{item.rule}</Text></View>
          )}
          {audience !== 'all' && (
            <View style={[s.chip, audience === 'women' ? s.chipWomen : s.chipMen]}>
              <Text style={[s.chipTxt, audience === 'women' ? s.chipTxtWomen : s.chipTxtMen]}>
                {AUDIENCE_LABEL[audience]}
              </Text>
            </View>
          )}
          {showDays && !shabbatOnly && (
            <View style={s.chipPlain}><Text style={s.chipPlainTxt}>{daysLabel}</Text></View>
          )}
          {showDays && shabbatOnly && (
            <View style={s.chipPlain}><Text style={s.chipPlainTxt}>{tr("שבת")}</Text></View>
          )}
        </View>

        {!!shiur.description && (
          <Text style={s.desc} numberOfLines={2}>{shiur.description}</Text>
        )}
      </View>
      <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted} style={{ marginEnd: 4 }} />
    </TouchableOpacity>
  );
});

export default function ShiurimScreen() {
  useAnalyticsTrack('shiurim');
  const { top } = useSafeAreaInsets();
  const { synagogues, loading } = useSynagoguesFeed();
  const navigation = useNavigation<any>();
  const route      = useRoute<any>();
  const cityId     = useCityId();
  // null = the tiles; the home card opens the kollelim tile directly.
  const [tile, setTile] = useState<Tile | null>(route.params?.tab === 'frameworks' ? 'frameworks' : null);
  useEffect(() => { if (route.params?.tab === 'frameworks') setTile('frameworks'); }, [route.params?.tab]);
  useEffect(() => {
    if (tile === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setTile(null); return true; });
    return () => sub.remove();
  }, [tile]);
  const zmanimFor  = useSynagogueZmanim(cityId);

  const [view,    setView]    = useState<View_>('today');
  const [nowMin,  setNowMin]  = useState(nowInMinutes());
  const [filters, setFilters] = useState<Record<string, string[]>>({
    neighborhood: [], topic: [],
  });

  useEffect(() => {
    const id = setInterval(() => setNowMin(nowInMinutes()), 60_000);
    return () => clearInterval(id);
  }, []);

  const { city } = useCity(cityId);
  const [sort,       setSort]       = useState<Sort>('earliest');
  const [viewMode,   setViewMode]   = useState<'list' | 'map'>('list');
  const [userLoc,    setUserLoc]    = useState<{ lat: number; lon: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [selSynId,   setSelSynId]   = useState<string | null>(null);
  const mapRef    = useRef<MapView>(null);
  const cardSlide = useRef(new Animated.Value(400)).current;

  // If location was already granted, distances show without asking; otherwise
  // the "קרוב" button asks, the same as on the prayer board.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return;
        // Nobody asked for this read, so it must not open Android's "location accuracy" dialog.
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: false,
        });
        if (live) setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      } catch { /* distances stay hidden */ }
    })();
    return () => { live = false; };
  }, []);

  async function requestLocation() {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(tr("הרשאת מיקום"), tr("כדי למיין לפי מרחק, יש לאפשר גישה למיקום בהגדרות"));
        setSort('earliest');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    } catch {
      Alert.alert(tr("שגיאה"), tr("לא ניתן לקבל מיקום"));
      setSort('earliest');
    } finally {
      setLocLoading(false);
    }
  }

  function handleSort(v: Sort) {
    setSort(v);
    if (v === 'closest' && !userLoc) requestLocation();
  }

  const getDist = useCallback((syn: Synagogue): number | null => {
    if (!userLoc || !syn.latitude || !syn.longitude) return null;
    return haversineKm(userLoc.lat, userLoc.lon, syn.latitude, syn.longitude);
  }, [userLoc]);

  // Anchored shiurim resolve against the day on screen (tomorrow's zmanim for
  // "tomorrow"; today's for today and the week view).
  const all = useMemo(() => {
    const day = new Date();
    if (view === 'tomorrow') day.setDate(day.getDate() + 1);
    return collectCityShiurim(synagogues, parseTimeToMinutes, (syn) => zmanimFor(syn, day));
  }, [synagogues, zmanimFor, view]);

  const neighborhoods = useMemo(() => {
    const set = new Set<string>();
    synagogues.forEach((syn) => { if (syn.neighborhood) set.add(syn.neighborhood); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he'));
  }, [synagogues]);

  // Only topics that actually have a shiur — a chip that opens an empty list is a trap.
  const topics = useMemo(() => {
    const present = new Set(all.map((i) => i.topic));
    return SHIUR_TOPICS.filter((t) => present.has(t));
  }, [all]);

  const selNeighborhood = filters.neighborhood;
  const selTopic        = filters.topic;
  const shiurTile: Tile = tile ?? 'all';

  // Everything the chips allow, before the day. Kept apart so the empty state
  // can tell "nothing today" from "nothing at all matches".
  const matching = useMemo(() => all
    .filter((i) => selNeighborhood.length === 0 || selNeighborhood.includes(i.synagogue.neighborhood ?? ''))
    .filter((i) => selTopic.length === 0 || selTopic.includes(i.topic))
    .filter((i) => fitsTile(shiurTile, i)),
    [all, selNeighborhood, selTopic, shiurTile]);

  // What each tile would open, over every shiur in the city regardless of day or
  // chips. An empty tile is not offered.
  const frameworksCount = useMemo(() => collectCityFrameworks(synagogues, parseTimeToMinutes).length, [synagogues]);
  const tiles = useMemo(() => (['men', 'women', 'daf', 'bb', 'all', 'frameworks'] as Tile[])
    .map((t) => ({ t, count: t === 'frameworks' ? frameworksCount : all.filter((i) => fitsTile(t, i)).length }))
    .filter(({ t, count }) => t === 'all' ? count > 0 || frameworksCount === 0 : count > 0),
    [all, frameworksCount]);

  const list = useMemo(() => {
    // Nearest first, then by time; a shul with no location goes to the end.
    const byDistance = (a: ShiurItem, b: ShiurItem) => {
      const da = getDist(a.synagogue), db = getDist(b.synagogue);
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return Math.abs(da - db) > 0.01 ? da - db : 0;
    };
    const closest = sort === 'closest' && userLoc !== null;
    if (view === 'week') {
      // By first day of the week, then time: a weekly planner, not a countdown.
      const byWeek = (a: ShiurItem, b: ShiurItem) =>
        (a.days[0] ?? 8) - (b.days[0] ?? 8) || a.timeMinutes - b.timeMinutes;
      return [...matching].sort((a, b) => (closest ? byDistance(a, b) : 0) || byWeek(a, b));
    }
    const dayNum = view === 'today' ? todayDayNumber() : tomorrowDayNumber();
    return matching
      .filter((i) => i.days.includes(dayNum))
      // Today shows what is still ahead; a shiur that started an hour ago is
      // not something to plan around. Tomorrow has no "past".
      .filter((i) => view === 'tomorrow' || i.timeMinutes > nowMin)
      .sort((a, b) => (closest ? byDistance(a, b) : 0) || a.timeMinutes - b.timeMinutes);
  }, [matching, view, nowMin, sort, userLoc, getDist]);

  // ── Map: one pin per shul that has a shiur in the list ─────────────────────
  const mapSyns = useMemo(() => {
    const bySyn = new Map<string, { syn: Synagogue; items: ShiurItem[] }>();
    list.forEach((i) => {
      if (!i.synagogue.latitude || !i.synagogue.longitude) return;
      const e = bySyn.get(i.synagogue.id);
      if (e) e.items.push(i); else bySyn.set(i.synagogue.id, { syn: i.synagogue, items: [i] });
    });
    return Array.from(bySyn.values());
  }, [list]);

  const mapRegion = useMemo<Region | undefined>(() => {
    const pts = mapSyns.length > 0
      ? mapSyns.map(({ syn }) => ({ lat: syn.latitude!, lon: syn.longitude! }))
      : city ? [{ lat: city.latitude, lon: city.longitude }] : [];
    if (pts.length === 0) return undefined;
    const lats = pts.map((p) => p.lat), lons = pts.map((p) => p.lon);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.5, 0.015),
      longitudeDelta: Math.max((maxLon - minLon) * 1.5, 0.015),
    };
  }, [mapSyns, city]);

  const selected = useMemo(
    () => mapSyns.find((e) => e.syn.id === selSynId) ?? null,
    [mapSyns, selSynId],
  );

  function handlePinPress(syn: Synagogue) {
    setSelSynId(syn.id);
    cardSlide.setValue(400);
    Animated.spring(cardSlide, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 14 }).start();
    const PIN_DELTA = 0.010;
    mapRef.current?.animateToRegion({
      latitude: syn.latitude! - PIN_DELTA * 0.25,
      longitude: syn.longitude!,
      latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA,
    }, 350);
  }

  function closeCard() {
    Animated.spring(cardSlide, { toValue: 400, useNativeDriver: true, bounciness: 0, speed: 22 })
      .start(() => setSelSynId(null));
  }

  const openSyn = useCallback(
    (syn: Synagogue) => navigation.navigate('SynagogueDetail', { synagogue: syn }),
    [navigation],
  );
  const renderItem = useCallback(
    ({ item }: { item: ShiurItem }) => (
      <ShiurRow item={item} showDays={view === 'week'} dist={getDist(item.synagogue)} onOpen={openSyn} />
    ),
    [view, openSyn, getDist],
  );

  const subtitle =
    view === 'today'    ? tr("יום {{p0}}", { p0: hebrewDayOfWeek() })
    : view === 'tomorrow' ? tr("מחר · יום {{p0}}", { p0: tomorrowDayOfWeek() })
    : tr("כל שיעורי השבוע");

  return (
    <View style={s.container}>
      <ScreenHeader
        color={Colors.events}
        title={tr("שיעורי תורה")}
        subtitle={tile === null ? undefined : tile === 'frameworks' ? tr("כוללים ומדרשיות") : `${tileLabel(tile)} · ${subtitle}`}
        onBack={tile === null ? undefined : () => setTile(null)}
        actions={tile === null || tile === 'frameworks' ? undefined : (
          <HeaderButton
            icon={viewMode === 'list' ? 'map-outline' : 'list-outline'}
            label={viewMode === 'list' ? tr("מפה") : tr("רשימה")}
            onPress={() => { setViewMode((v) => v === 'list' ? 'map' : 'list'); setSelSynId(null); }}
          />
        )}
      />

      {tile === null ? (
        loading ? (
          <ActivityIndicator color={Colors.events} style={{ marginTop: 40 }} size="large" />
        ) : (
          <ScrollView contentContainerStyle={{ padding: Spacing.md }} showsVerticalScrollIndicator={false}>
            <View style={s.grid}>
              {tiles.map(({ t, count }) => (
                <TouchableOpacity key={t} style={s.bigBtn} onPress={() => setTile(t)} activeOpacity={0.8} accessibilityRole="button">
                  {TILE_IMAGE[t]
                    ? <Image source={TILE_IMAGE[t]!} style={s.bigBtnImage} resizeMode="contain" />
                    : <Ionicons name={TILE_ICON[t]} size={34} color={Colors.events} />}
                  <Text style={s.bigBtnTxt}>{tileLabel(t)}</Text>
                  <Text style={s.bigBtnCount}>{count}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        )
      ) : tile === 'frameworks' ? (
        <FrameworksList synagogues={synagogues} loading={loading} onOpen={openSyn} />
      ) : (<>
      <FilterBar
        toggleSlot={
          <View style={s.viewToggle}>
            {(['today', 'tomorrow', 'week'] as View_[]).map((v) => (
              <TouchableOpacity
                key={v}
                style={[s.viewBtn, view === v && s.viewBtnOn]}
                onPress={() => setView(v)}
              >
                <Text style={[s.viewBtnTxt, view === v && s.viewBtnTxtOn]}>{VIEW_LABEL[v]}</Text>
              </TouchableOpacity>
            ))}
          </View>
        }
        sortSlot={
          <View style={s.viewToggle}>
            {(['earliest', 'closest'] as Sort[]).map((v) => {
              const on = sort === v;
              return (
                <TouchableOpacity key={v} style={[s.sortBtn, on && s.viewBtnOn]} onPress={() => handleSort(v)}>
                  {v === 'closest' && locLoading
                    ? <ActivityIndicator size="small" color={on ? Colors.white : Colors.events} />
                    : <Ionicons name={v === 'earliest' ? 'timer-outline' : 'navigate-outline'} size={13} color={on ? Colors.white : Colors.events} />}
                  <Text style={[s.viewBtnTxt, on && s.viewBtnTxtOn]}>{v === 'earliest' ? tr("מוקדם") : tr("קרוב")}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        }
        values={filters}
        onChange={(key, val) => setFilters((p) => ({ ...p, [key]: val }))}
        filters={[
          ...(neighborhoods.length > 0 ? [{
            key: 'neighborhood',
            label: tr("שכונה"),
            options: neighborhoods.map((n) => ({ key: n, label: n })),
            activeColor: Colors.kosher,
          }] : []),
          // The daf yomi tile is one topic already; a topic chip there would only be a trap.
          ...(topics.length > 0 && shiurTile !== 'daf' ? [{
            key: 'topic',
            label: tr("נושא"),
            options: topics.map((t) => ({ key: t, label: tr(t) })),
            activeColor: Colors.primary,
          }] : []),
        ]}
      />

      {loading ? (
        <ActivityIndicator color={Colors.events} style={{ marginTop: 40 }} size="large" />
      ) : list.length === 0 ? (
        <View style={s.emptyState}>
          <Ionicons name="book-outline" size={52} color={Colors.textMuted} />
          {matching.length === 0 ? (
            <>
              <Text style={s.emptyTitle}>
                {all.length === 0 ? tr("עדיין לא פורסמו שיעורים") : tr("אין שיעורים שמתאימים לסינון")}
              </Text>
              <Text style={s.emptySub}>
                {all.length === 0 ? tr("בתי הכנסת יעדכנו בקרוב") : tr("נסו להסיר חלק מהמסננים")}
              </Text>
            </>
          ) : (
            <>
              <Text style={s.emptyTitle}>
                {view === 'today' ? tr("אין עוד שיעורים היום") : tr("אין שיעורים ליום זה")}
              </Text>
              <TouchableOpacity
                style={s.emptyBtn}
                onPress={() => setView(view === 'today' ? 'tomorrow' : 'week')}
              >
                <Text style={s.emptyBtnTxt}>{view === 'today' ? tr("הצג מחר") : tr("הצג את כל השבוע")}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      ) : viewMode === 'map' ? (
        <View style={{ flex: 1 }}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFillObject}
            initialRegion={mapRegion}
            showsUserLocation
            showsMyLocationButton
            customMapStyle={MAP_STYLE}
            onPress={() => { if (selSynId) closeCard(); }}
          >
            {mapSyns.map(({ syn }) => {
              const color = syn.id === selSynId ? Colors.primaryDark : Colors.events;
              return (
                <Marker
                  key={`${syn.id}-${color}`}
                  coordinate={{ latitude: syn.latitude!, longitude: syn.longitude! }}
                  onPress={() => handlePinPress(syn)}
                  pinColor={color}
                  tracksViewChanges={false}
                />
              );
            })}
          </MapView>

          <Animated.View style={[s.mapCard, { transform: [{ translateY: cardSlide }] }]}>
            {selected && (
              <TouchableOpacity style={s.mapCardInner} onPress={() => openSyn(selected.syn)} activeOpacity={0.85}>
                <View style={s.mapCardHead}>
                  <Text style={s.mapCardName} numberOfLines={1}>{selected.syn.name}</Text>
                  {getDist(selected.syn) !== null && (
                    <View style={s.distBadge}>
                      <Ionicons name="navigate-outline" size={11} color={Colors.events} />
                      <Text style={s.distTxt}>{formatDist(getDist(selected.syn)!)}</Text>
                    </View>
                  )}
                  <Ionicons name={fwdIcon(true)} size={18} color={Colors.textMuted} />
                </View>
                {selected.items.slice(0, 4).map((i) => (
                  <View key={i.key} style={s.mapShiur}>
                    <Text style={s.mapShiurTime}>{hhmm(i.timeMinutes)}</Text>
                    <Text style={s.mapShiurTitle} numberOfLines={1}>
                      {i.shiur.title}{i.shiur.rabbi ? ` · ${i.shiur.rabbi}` : ''}
                    </Text>
                  </View>
                ))}
                {selected.items.length > 4 && (
                  <Text style={s.mapMore}>+{selected.items.length - 4} {tr("שיעורים")}</Text>
                )}
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(i) => i.key}
          renderItem={renderItem}
          contentContainerStyle={{ padding: Spacing.md }}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
        />
      )}
      </>)}
    </View>
  );
}

const s = StyleSheet.create({
  container:   { flex: 1, backgroundColor: Colors.background },

  grid:        { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  bigBtn:      { flexBasis: '47%', flexGrow: 1, minHeight: 128, alignItems: 'center', justifyContent: 'center', gap: 8, padding: Spacing.sm, backgroundColor: Colors.cardBackground, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  bigBtnImage: { width: 64, height: 64 },
  bigBtnTxt:   { fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'center' },
  bigBtnCount: { fontSize: 12, color: Colors.textMuted },

  viewToggle:   { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.events, overflow: 'hidden' },
  viewBtn:      { paddingHorizontal: 12, paddingVertical: 5 },
  viewBtnOn:    { backgroundColor: Colors.events },
  viewBtnTxt:   { fontSize: 13, fontWeight: '700', color: Colors.events },
  viewBtnTxtOn: { color: Colors.white },
  sortBtn:      { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5 },

  distBadge: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  distTxt:   { fontSize: 12, fontWeight: '700', color: Colors.events },

  mapCard:      { position: 'absolute', left: 16, right: 16, bottom: 10 },
  mapCardInner: {
    backgroundColor: Colors.cardBackground, borderRadius: 20, padding: Spacing.md, gap: 6,
    shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.22, shadowRadius: 24, elevation: 28,
  },
  mapCardHead:   { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mapCardName:   { flex: 1, fontSize: 17, fontWeight: '800', color: Colors.text },
  mapShiur:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mapShiurTime:  { fontSize: 15, fontWeight: '800', color: Colors.events, minWidth: 46 },
  mapShiurTitle: { flex: 1, fontSize: 13, color: Colors.textSecondary },
  mapMore:       { fontSize: 12, color: Colors.textMuted },

  card:     { ...CardShellFlush, flexDirection: 'row', alignItems: 'center' },
  colorBar: { width: 4, alignSelf: 'stretch', backgroundColor: Colors.events },
  cardBody: { flex: 1, paddingHorizontal: Spacing.sm, paddingVertical: 10, gap: 4 },
  cardTop:  { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  title:    { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text },
  time:     { fontSize: 20, fontWeight: '800', color: Colors.events, letterSpacing: 0.5 },
  line:     { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rabbi:    { flex: 1, fontSize: 12.5, color: Colors.textSecondary, fontWeight: '600' },
  synName:  { flex: 1, fontSize: 12, color: Colors.textMuted },
  desc:     { fontSize: 12, color: Colors.textMuted, marginTop: 2 },

  chips:        { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  chip:         { borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1, borderColor: Colors.events + '50', backgroundColor: Colors.events + '14' },
  chipTxt:      { fontSize: 11, fontWeight: '700', color: Colors.events },
  chipWomen:    { borderColor: '#B23A78' + '55', backgroundColor: '#B23A78' + '14' },
  chipTxtWomen: { color: '#B23A78' },
  chipMen:      { borderColor: Colors.primary + '55', backgroundColor: Colors.primary + '14' },
  chipTxtMen:   { color: Colors.primary },
  chipPlain:    { borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1, borderColor: Colors.border },
  chipPlainTxt: { fontSize: 11, fontWeight: '600', color: Colors.textSecondary },

  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
  emptySub:   { fontSize: 14, color: Colors.textMuted, textAlign: 'center' },
  emptyBtn:   { marginTop: Spacing.sm, borderWidth: 1, borderColor: Colors.events + '66', borderRadius: Radius.full, paddingHorizontal: 16, paddingVertical: 8 },
  emptyBtnTxt:{ fontSize: 13, fontWeight: '700', color: Colors.events },
});
