import React, { useState, useMemo, useCallback } from 'react';
import { useAnalyticsTrack } from '../../services/analytics';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import EventCard from '../../components/EventCard';
import FilterBar from '../../components/FilterBar';
import ScreenHeader from '../../components/ScreenHeader';
import { useEventsFeed } from '../../context/EventsContext';
import { useReminderGate } from '../../hooks/useReminderGate';
import { useSynagogueEventReminders } from '../../context/SynagogueEventRemindersContext';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { EventCategory, CommunityEvent } from '../../types';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';

const CATEGORY_LABELS: Record<string, string> = {
  get alert() { return tr("🚨 התראות"); }, get shiur() { return tr("📚 שיעורים"); }, get community() { return tr("👥 קהילה"); },
  get holiday() { return tr("✡ חגים"); }, get charity() { return tr("❤️ צדקה"); }, get youth() { return tr("🧑 נוער"); }, get announcement() { return tr("📢 הודעות"); },
};

/**
 * One event card, memoised.
 *
 * EventCard is about thirty native views, and unlike the synagogue and prayer
 * lists this one has no natural ceiling — events accumulate as the community
 * uses the app, so the cost here grows over time rather than being fixed by
 * the size of the city. Behind a FlatList only the visible cards exist, and
 * memo keeps a re-render from rebuilding the ones that have not changed.
 */
const EventRow = React.memo(function EventRow({
  event, unread, fav, onOpen, onToggleFav, onDismiss,
}: {
  event:       CommunityEvent;
  unread:      boolean;
  fav:         boolean;
  onOpen:      (e: CommunityEvent) => void;
  onToggleFav: (e: CommunityEvent) => void;
  onDismiss:   (id: string) => void;
}) {
  return (
    <View style={styles.cardWrap}>
      {/* Unread dot — blue pip on the right edge */}
      {unread && <View style={styles.unreadDot} />}
      <EventCard
        event={event}
        isFavorite={fav}
        onToggleFavorite={() => onToggleFav(event)}
        onPress={() => onOpen(event)}
        onDismiss={() => onDismiss(event.id)}
      />
    </View>
  );
});

export default function EventsScreen() {
  useAnalyticsTrack('events');
  const { top }      = useSafeAreaInsets();
  const navigation   = useNavigation<any>();
  const {
    events, favoriteEvents, loading, error,
    isFavorite, isRead, unreadCount,
    dismiss, markRead, markAllRead, toggleFavorite,
  } = useEventsFeed();
  const checkReminders = useReminderGate();
  const starEvent = useCallback((e: CommunityEvent) => {
    const adding = !isFavorite(e.id);
    toggleFavorite(e);
    if (adding) checkReminders();
  }, [isFavorite, toggleFavorite, checkReminders]);
  // Reminders set from a synagogue's own announcements — a different source
  // than the city feed above, shown here so there is one place to see every
  // reminder rather than needing to remember which synagogue it came from.
  const { remindedEvents } = useSynagogueEventReminders();

  const [filters,           setFilters]           = useState<Record<string, string[]>>({ category: [] });
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

  // Stable identities, or React.memo on the row never holds.
  const eventKey    = useCallback((e: CommunityEvent) => e.id, []);
  const openEvent   = useCallback(
    (e: CommunityEvent) => navigation.navigate('EventDetail', { eventId: e.id }),
    [navigation],
  );
  const renderEvent = useCallback(
    ({ item }: { item: CommunityEvent }) => (
      <EventRow
        event={item}
        unread={!isRead(item.id)}
        fav={isFavorite(item.id)}
        onOpen={openEvent}
        onToggleFav={starEvent}
        onDismiss={dismiss}
      />
    ),
    [isRead, isFavorite, openEvent, starEvent, dismiss],
  );

  const unreadAlerts = events.filter((e) => e.isAlert && !isRead(e.id));

  const categoryOptions = useMemo(() => {
    const cats = new Set(events.map((e) => e.category));
    return Array.from(cats).sort().map((c) => ({ key: c, label: CATEGORY_LABELS[c as EventCategory] ?? c }));
  }, [events]);

  const visible = useMemo(() => {
    const base = showFavoritesOnly ? favoriteEvents : events;
    if (filters.category.length === 0) return base;
    return base.filter((e) => filters.category.includes(e.category));
  }, [events, favoriteEvents, showFavoritesOnly, filters.category]);

  return (
    <View style={styles.container}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <ScreenHeader
        color={Colors.events}
        title={tr("אירועים והודעות")}
        actions={
          <>
            {/* Mark all read — shown only when there are unread events */}
            {unreadCount > 0 && !showFavoritesOnly && (
              <TouchableOpacity style={styles.markAllBtn} onPress={markAllRead} activeOpacity={0.8}>
                <Ionicons name="checkmark-done-outline" size={15} color={Colors.white} />
                <Text style={styles.markAllTxt}>{tr("סמן הכל כנקרא")}</Text>
              </TouchableOpacity>
            )}
            {favoriteEvents.length > 0 && (
              <TouchableOpacity
                style={[styles.favToggle, showFavoritesOnly && styles.favToggleActive]}
                onPress={() => setShowFavoritesOnly((v) => !v)}
              >
                <Ionicons
                  name={showFavoritesOnly ? 'star' : 'star-outline'}
                  size={14}
                  color={showFavoritesOnly ? Colors.gold : Colors.white}
                />
                <Text style={[styles.favToggleText, showFavoritesOnly && styles.favToggleTextActive]}>
                  {tr("מועדפים")}{' '}{favoriteEvents.length}
                </Text>
              </TouchableOpacity>
            )}
          </>
        }
      >
        {unreadAlerts.length > 0 && !showFavoritesOnly && (
          <View style={styles.alertBadge}>
            <Ionicons name="warning" size={14} color={Colors.white} />
            <Text style={styles.alertBadgeText}>{unreadAlerts.length}{' '}{tr("התראות לא נקראו")}</Text>
          </View>
        )}
      </ScreenHeader>

      {/* ── Category filter ─────────────────────────────────────────────────── */}
      <FilterBar
        values={filters}
        onChange={(key, val) => setFilters((p) => ({ ...p, [key]: val }))}
        filters={[{ key: 'category', label: tr("קטגוריה"), options: categoryOptions, activeColor: Colors.events }]}
      />

      {/* ── Content ─────────────────────────────────────────────────────────── */}
      {loading ? (
        <ActivityIndicator color={Colors.white} style={{ marginTop: 40 }} size="large" />
      ) : error ? (
        <Text style={styles.errorText}>{tr("שגיאה בטעינת הנתונים:")}{' '}{error}</Text>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={eventKey}
          renderItem={renderEvent}
          contentContainerStyle={{ padding: Spacing.md }}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
          ListHeaderComponent={
            /* A full rendering of these used to live here. It moved to
               MyEventsScreen, which merges them with starred city events
               instead of keeping a second, separately-maintained list — this
               stays as a slim pointer to that screen. */
            !showFavoritesOnly && remindedEvents.length > 0 ? (
              <TouchableOpacity
                style={styles.synBanner}
                onPress={() => navigation.navigate('MyEvents')}
                activeOpacity={0.85}
              >
                <Ionicons name="notifications" size={16} color={Colors.events} />
                <Text style={styles.synBannerTxt}>
                  {remindedEvents.length === 1
                    ? tr("תזכורת אחת מבית כנסת")
                    : tr("{{length}} תזכורות מבתי כנסת", { length: remindedEvents.length })}
                  {tr(" · לצפייה בהכל")}
                </Text>
                <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons
                name={showFavoritesOnly ? 'star-outline' : 'calendar-outline'}
                size={48}
                color={Colors.textMuted}
              />
              <Text style={styles.emptyText}>
                {showFavoritesOnly ? tr("אין אירועים מועדפים") : tr("אין אירועים להציג")}
              </Text>
              {showFavoritesOnly && (
                <Text style={styles.emptySub}>{tr("סמן אירוע עם ★ כדי לקבל תזכורת")}</Text>
              )}
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },


  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  markAllTxt: { fontSize: 12, fontWeight: '700', color: Colors.white },

  favToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    borderColor: Colors.white + '60',
  },
  favToggleActive: {
    backgroundColor: Colors.gold + '22',
    borderColor: Colors.gold,
  },
  favToggleText:       { fontSize: 13, fontWeight: '700', color: Colors.white },
  favToggleTextActive: { color: Colors.gold },

  alertBadge: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.danger,
    borderRadius: Radius.full,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  alertBadgeText: { fontSize: 12, color: Colors.white, fontWeight: '700' },

  // Slim pointer to MyEventsScreen — see the comment at its call site.
  synBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.cardBackground, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.events + '40',
    paddingHorizontal: Spacing.md, paddingVertical: 11, marginBottom: Spacing.md,
  },
  synBannerTxt: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.text, textAlign: 'auto' },

  cardWrap: { position: 'relative' },
  unreadDot: {
    position: 'absolute',
    top: 12,
    right: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.events,
    zIndex: 1,
    borderWidth: 1.5,
    borderColor: Colors.cardBackground,
  },

  empty:    { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyText:{ fontSize: 16, color: Colors.textMuted, fontWeight: '600' },
  emptySub: { fontSize: 13, color: Colors.textMuted },
  errorText:{ textAlign: 'center', color: Colors.danger, marginTop: 40, padding: Spacing.md },
});
