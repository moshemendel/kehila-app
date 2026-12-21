import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { MainTabParamList } from '../../types';
import { useEventsFeed } from '../../context/EventsContext';
import { useAuth } from '../../context/AuthContext';
import { useModules, isOffered, isComingSoon, ModuleKey } from '../../utils/modules';
import { ComingSoonBadge } from '../../components/ComingSoon';
import { useCity } from '../../hooks/useCity';
import { useCityId } from '../../hooks/useCityId';
import { tr } from '../../i18n/tr';

type Nav = BottomTabNavigationProp<MainTabParamList>;

interface MoreItem {
  icon: string;
  label: string;
  sublabel: string;
  /** A tab, or (Shut) a stack screen the city switches on in its own settings. */
  tab: 'Businesses' | 'Mikveh' | 'Events' | 'Profile' | 'Shut';
  color: string;
}

const MORE_ITEMS: MoreItem[] = [
  { icon: 'restaurant-outline', label: 'nav.kashrut', sublabel: 'more.kashrutSub',    tab: 'Businesses', color: Colors.kosher  },
  { icon: 'water-outline',      label: 'nav.mikveh', sublabel: 'more.mikvehSub',       tab: 'Mikveh',      color: Colors.mikveh  },
  { icon: 'calendar-outline',   label: 'nav.events', sublabel: 'more.eventsSub', tab: 'Events',      color: Colors.events  },
  { icon: 'chatbubbles-outline', label: 'שו"ת', sublabel: 'שאלו את רבני העיר', tab: 'Shut',          color: Colors.primary },
  { icon: 'person-outline',     label: 'nav.profile', sublabel: 'more.profileSub',     tab: 'Profile',     color: Colors.primary },
];

export default function MoreScreen() {
  const { t }       = useTranslation();
  const navigation  = useNavigation<Nav>();
  const { top }     = useSafeAreaInsets();
  const { events }  = useEventsFeed();
  const { appUser } = useAuth();
  const modules     = useModules();
  const { city }    = useCity(useCityId());
  // Not a module: a module absent from the city document is live, and this one
  // must stay off until the city has rabbis and shifts — so it asks its settings.
  const shown = (i: MoreItem) => (i.tab === 'Shut'
    ? !!city?.shutSettings?.enabled
    : isOffered(modules, i.tab as ModuleKey));
  // Shut's strings are Hebrew keys for tr(); the others are i18next keys.
  const say = (i: MoreItem, key: string) => (i.tab === 'Shut' ? tr(key) : t(key));

  const alertCount  = events.filter((e) => e.isAlert).length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={[styles.header, { paddingTop: top + 20 }]}>
        <Text style={styles.title}>{t('more.title')}</Text>
        {appUser?.displayName ? (
          <Text style={styles.subtitle}>{t('more.hello', { name: appUser.displayName })}</Text>
        ) : null}
      </View>

      {/* Grid */}
      <View style={styles.grid}>
        {MORE_ITEMS.filter(shown).map((item) => (
          <TouchableOpacity
            key={item.tab}
            style={styles.card}
            onPress={() => navigation.navigate(item.tab as never)}
            activeOpacity={0.82}
          >
            <View style={[styles.iconWrap, { backgroundColor: item.color + '1A' }]}>
              <Ionicons name={item.icon as any} size={34} color={item.color} />
              {item.tab === 'Events' && alertCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeTxt}>{alertCount}</Text>
                </View>
              )}
            </View>
            <Text style={styles.cardLabel}>{say(item, item.label)}</Text>
            {item.tab !== 'Shut' && isComingSoon(modules, item.tab as ModuleKey)
              ? <ComingSoonBadge color={item.color} style={{ marginTop: 4 }} />
              : <Text style={styles.cardSub}>{say(item, item.sublabel)}</Text>}
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  header: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  title: { fontSize: 28, fontWeight: '800', color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 4 },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.md,
    gap: Spacing.md,
  },

  card: {
    width: '47%',
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
    gap: Spacing.sm,
    ...Shadow.card,
    shadowOpacity: 0.09,
    elevation: 3,
  },

  iconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cardLabel: { fontSize: 17, fontWeight: '700', color: Colors.text, textAlign: 'center' },
  cardSub: { fontSize: 12, color: Colors.textMuted, textAlign: 'center', lineHeight: 16 },

  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: Colors.danger,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeTxt: { fontSize: 10, color: '#fff', fontWeight: '800' },
});
