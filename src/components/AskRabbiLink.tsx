import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useCity } from '../hooks/useCity';
import { useCityId } from '../hooks/useCityId';
import { shutOpenFor, useShutConfig } from '../hooks/useShutConfig';
import { useAuth } from '../context/AuthContext';
import { editsHalachaRabbis } from '../utils/roles';
import { Colors, Radius, Spacing } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * Wherever the app says to ask a rabbi: a way to the rabbis the council lists
 * for questions of halacha (City.halachaRabbis). Residents see it once the
 * list has someone on it; whoever edits the list always does, to fill it in.
 * Inside a modal, pass `onBeforeNavigate` to close it first.
 */
export default function AskRabbiLink({ color = Colors.primary, onBeforeNavigate }: {
  color?: string; onBeforeNavigate?: () => void;
}) {
  const navigation = useNavigation<any>();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const { appUser } = useAuth();
  const cfg = useShutConfig();
  const count = city?.halachaRabbis?.length ?? 0;
  // Wherever the שו"ת section takes questions (the city's desk or קהילה's), asking goes through it.
  const shut = shutOpenFor(cfg, city?.shutSettings?.enabled);
  if (count === 0 && !shut && !editsHalachaRabbis(appUser, cityId)) return null;
  return (
    <TouchableOpacity
      style={[s.btn, { borderColor: color }]}
      onPress={() => { onBeforeNavigate?.(); navigation.navigate(shut ? 'Shut' : 'HalachaRabbis'); }}
      activeOpacity={0.8}
      accessibilityRole="button"
    >
      <Ionicons name="chatbubbles-outline" size={18} color={color} />
      <Text style={[s.txt, { color }]}>{shut ? tr("שאלה לרב – מדור השו\"ת") : tr("שאלה לרב – רבני העיר העונים לשאלות")}</Text>
      <Ionicons name="chevron-back" size={16} color={color} />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: Spacing.sm,
    paddingHorizontal: Spacing.md, paddingVertical: 10, borderRadius: Radius.md,
    borderWidth: 1, backgroundColor: Colors.cardBackground,
  },
  txt: { flex: 1, fontSize: 14, fontWeight: '700', writingDirection: 'rtl' },
});
