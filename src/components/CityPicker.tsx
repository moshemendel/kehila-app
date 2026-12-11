import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  ActivityIndicator, TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BottomSheetModal from './BottomSheetModal';
import { useCities } from '../hooks/useCities';
import { useAuth } from '../context/AuthContext';
import { Colors, Spacing, Radius } from '../utils/theme';
import { City } from '../types';
import { tr } from '../i18n/tr';

interface Props {
  visible: boolean;
  selectedCityId: string;
  onSelect: (city: City) => void;
  onClose: () => void;
  /** Sheet title; defaults to the generic "choose a city". */
  title?: string;
  /** One line under the title saying what choosing a city here does. */
  hint?: string;
}

// Starred cities of someone with no account document (a guest, or demo mode)
// stay on the device. A signed-in account keeps them on its own user document,
// so they follow it to another phone.
const GUEST_FAV_CITIES_KEY = '@favorite_cities_v1_guest';

export default function CityPicker({ visible, selectedCityId, onSelect, onClose, title, hint }: Props) {
  const { cities, loading } = useCities();
  const { firebaseUser, appUser, isGuest, isDemo, updateFavoriteCities } = useAuth();
  const onAccount = !!firebaseUser && !!appUser && !isGuest && !isDemo;
  const [query,      setQuery]      = useState('');
  const [detecting,  setDetecting]  = useState(false);
  const [detectHint, setDetectHint] = useState<string | null>(null);
  const [localFavIds, setLocalFavIds] = useState<string[]>([]);
  const favIds = onAccount ? (appUser?.favoriteCityIds ?? []) : localFavIds;

  // Device-only copy: re-read whenever the sheet opens, because the Home and
  // Profile pickers are separate instances.
  useEffect(() => {
    if (!visible || onAccount) return;
    AsyncStorage.getItem(GUEST_FAV_CITIES_KEY).then((raw) => {
      try {
        const parsed = raw ? JSON.parse(raw) : [];
        setLocalFavIds(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
      } catch { setLocalFavIds([]); }
    });
  }, [visible, onAccount]);

  const toggleFav = useCallback((id: string) => {
    const next = favIds.includes(id) ? favIds.filter((x) => x !== id) : [...favIds, id];
    if (onAccount) {
      updateFavoriteCities(next).catch(() => {});
    } else {
      setLocalFavIds(next);
      AsyncStorage.setItem(GUEST_FAV_CITIES_KEY, JSON.stringify(next)).catch(() => {});
    }
  }, [favIds, onAccount, updateFavoriteCities]);

  // Starred cities first, in the list's own order; everyone else after them.
  // Kept while searching too, so a starred match is the top result.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = q
      ? cities.filter((c) => c.name.toLowerCase().includes(q) || c.country?.toLowerCase().includes(q))
      : cities;
    if (favIds.length === 0) return matches;
    return [...matches.filter((c) => favIds.includes(c.id)), ...matches.filter((c) => !favIds.includes(c.id))];
  }, [cities, query, favIds]);

  // ── Auto-detect city from device GPS ─────────────────────────────
  async function detectCity() {
    setDetecting(true);
    setDetectHint(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setDetectHint(tr("לא ניתן לגשת למיקום"));
        return;
      }
      const pos    = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const places = await Location.reverseGeocodeAsync(pos.coords);
      const p      = places[0];
      if (!p) { setDetectHint(tr("לא ניתן לזהות עיר")); return; }

      const detectedName = (p.city ?? p.subregion ?? p.district ?? '').toLowerCase();

      // Try to match against existing cities list
      const match = cities.find((c) =>
        c.name.toLowerCase().includes(detectedName) ||
        detectedName.includes(c.name.toLowerCase())
      );
      if (match) {
        onSelect(match);
        onClose();
      } else {
        const displayName = p.city ?? p.subregion ?? tr("עיר לא מזוהה");
        setDetectHint(tr("זוהה: {{displayName}} — העיר אינה ברשימה. בקש ממנהל המערכת להוסיפה.", { displayName }));
        setQuery(displayName);
      }
    } catch {
      setDetectHint(tr("שגיאה בזיהוי המיקום"));
    } finally {
      setDetecting(false);
    }
  }

  function handleClose() {
    setQuery('');
    setDetectHint(null);
    onClose();
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={handleClose}
      title={title ?? tr("בחר עיר")}
      avoidKeyboard
    >
      {!!hint && <Text style={s.hint}>{hint}</Text>}
      {/* Search */}
      <View style={s.searchRow}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} style={s.searchIcon} />
        <TextInput scrollEnabled={false}
          style={s.searchInput}
          placeholder={tr("חיפוש עיר...")}
          value={query}
          onChangeText={setQuery}
          placeholderTextColor={Colors.textMuted}
          textAlign="right"
          autoCorrect={false}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Detect location button */}
      <TouchableOpacity style={s.detectBtn} onPress={detectCity} disabled={detecting || loading}>
        {detecting
          ? <ActivityIndicator size="small" color={Colors.primary} />
          : <Ionicons name="navigate-outline" size={16} color={Colors.primary} />}
        <Text style={s.detectText}>
          {detecting ? tr("מזהה מיקום...") : tr("זהה את מיקומי אוטומטית")}
        </Text>
      </TouchableOpacity>

      {detectHint && (
        <View style={s.hintBox}>
          <Ionicons name="information-circle-outline" size={15} color={Colors.gold} />
          <Text style={s.hintText}>{detectHint}</Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginVertical: 32 }} />
      ) : filtered.length === 0 ? (
        <View style={s.empty}>
          <Ionicons name="location-outline" size={40} color={Colors.textMuted} />
          <Text style={s.emptyText}>
            {query ? tr("לא נמצאה עיר בשם \"{{query}}\"", { query }) : tr("לא נמצאו ערים במערכת")}
          </Text>
          {!query && <Text style={s.emptyHint}>{tr("פנה למנהל המערכת להוסיף ערים")}</Text>}
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={s.divider} />}
          renderItem={({ item }) => {
            const active = item.id === selectedCityId;
            const fav = favIds.includes(item.id);
            return (
              <TouchableOpacity
                style={[s.cityRow, active && s.cityRowActive]}
                onPress={() => { onSelect(item); handleClose(); }}
                activeOpacity={0.7}
              >
                <View style={[s.iconCircle, active && s.iconCircleActive]}>
                  <Ionicons name="location" size={18} color={active ? Colors.white : Colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.cityName, active && s.cityNameActive]}>{item.name}</Text>
                  {item.country ? <Text style={s.cityCountry}>{item.country}</Text> : null}
                </View>
                {active && <Ionicons name="checkmark-circle" size={22} color={Colors.primary} />}
                <TouchableOpacity
                  onPress={() => toggleFav(item.id)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel={fav ? tr("הסר מהמועדפים") : tr("הוסף למועדפים")}
                >
                  <Ionicons
                    name={fav ? 'star' : 'star-outline'}
                    size={22}
                    color={fav ? Colors.goldDeep : Colors.textMuted}
                  />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  hint: {
    fontSize: 13, lineHeight: 19, color: Colors.textSecondary,
    marginHorizontal: Spacing.lg, marginBottom: 12, textAlign: 'right',
  },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: Spacing.lg, marginBottom: 10,
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 9,
    backgroundColor: Colors.background,
  },
  searchIcon:  {},
  searchInput: { flex: 1, fontSize: 14, color: Colors.text },

  detectBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginHorizontal: Spacing.lg, marginBottom: 10,
    paddingVertical: 10, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.primary + '50',
    backgroundColor: Colors.primary + '08',
  },
  detectText: { fontSize: 13, fontWeight: '600', color: Colors.primary },

  hintBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 6,
    marginHorizontal: Spacing.lg, marginBottom: 10,
    backgroundColor: Colors.gold + '12', borderRadius: Radius.sm,
    padding: 10, borderWidth: 1, borderColor: Colors.gold + '30',
  },
  hintText: { flex: 1, fontSize: 12, color: Colors.text, lineHeight: 17 },

  cityRow:        { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: Spacing.lg, paddingVertical: 13 },
  cityRowActive:  { backgroundColor: Colors.primary + '0C' },
  iconCircle:     { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.primary + '15', alignItems: 'center', justifyContent: 'center' },
  iconCircleActive: { backgroundColor: Colors.primary },
  cityName:       { fontSize: 15, fontWeight: '600', color: Colors.text },
  cityNameActive: { color: Colors.primary },
  cityCountry:    { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  divider:        { height: 1, backgroundColor: Colors.border, marginHorizontal: Spacing.lg },

  empty:     { alignItems: 'center', paddingVertical: 28, gap: 8, paddingHorizontal: Spacing.lg },
  emptyText: { fontSize: 15, fontWeight: '600', color: Colors.textSecondary, textAlign: 'center' },
  emptyHint: { fontSize: 12, color: Colors.textMuted, textAlign: 'center' },
});
