import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView, BackHandler,
  Image, ImageSourcePropType,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import ScreenHeader from '../../components/ScreenHeader';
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

const VIEW_LABEL: Record<View_, string> = { get today() { return tr("היום"); }, get tomorrow() { return tr("מחר"); }, get week() { return tr("השבוע"); } };

/**
 * One shiur. Memoised for the same reason the prayer rows are: the city has
 * dozens of shuls and a card is a couple of dozen native views.
 *
 * Shabbat-only shiurim carry no day badge — the Shabbat label does the work,
 * and a bare "ש" next to it is the noise the prayer board already drops.
 */
const ShiurRow = React.memo(function ShiurRow({
  item, showDays, onOpen,
}: {
  item: ShiurItem;
  showDays: boolean;
  onOpen: (syn: Synagogue) => void;
}) {
  const { shiur, synagogue, topic, audience, days } = item;
  const daysLabel = days.length === 7 ? tr("כל יום") : formatDays(days);
  const shabbatOnly = days.length === 1 && days[0] === 7;
  const time = `${String(Math.floor(item.timeMinutes / 60)).padStart(2, '0')}:${String(item.timeMinutes % 60).padStart(2, '0')}`;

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
    if (view === 'week') {
      // By first day of the week, then time: a weekly planner, not a countdown.
      return [...matching].sort((a, b) =>
        (a.days[0] ?? 8) - (b.days[0] ?? 8) || a.timeMinutes - b.timeMinutes);
    }
    const dayNum = view === 'today' ? todayDayNumber() : tomorrowDayNumber();
    return matching
      .filter((i) => i.days.includes(dayNum))
      // Today shows what is still ahead; a shiur that started an hour ago is
      // not something to plan around. Tomorrow has no "past".
      .filter((i) => view === 'tomorrow' || i.timeMinutes > nowMin)
      .sort((a, b) => a.timeMinutes - b.timeMinutes);
  }, [matching, view, nowMin]);

  const openSyn = useCallback(
    (syn: Synagogue) => navigation.navigate('SynagogueDetail', { synagogue: syn }),
    [navigation],
  );
  const renderItem = useCallback(
    ({ item }: { item: ShiurItem }) => (
      <ShiurRow item={item} showDays={view === 'week'} onOpen={openSyn} />
    ),
    [view, openSyn],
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
