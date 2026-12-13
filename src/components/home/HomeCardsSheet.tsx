import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheetModal from '../BottomSheetModal';
import {
  HOME_CARDS, HomeCardId, SEASONAL_PREF, addHomeCard, isSeasonalCard, moveHomeCard, reorderHomeCards,
} from '../../utils/homeCards';
import CardsReorderList from './CardsReorderList';
import { usePreferences } from '../../context/PreferencesContext';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/** 'all' arranges every card; a card id opens that card's own menu. */
export type HomeCardsSheetTarget = 'all' | HomeCardId;

interface Props {
  target: HomeCardsSheetTarget | null;
  /** The saved list, including cards this city currently hides. */
  cards: HomeCardId[];
  /** The cards this city offers. */
  available: HomeCardId[];
  onChange: (next: HomeCardId[]) => void;
  onClose: () => void;
}

export default function HomeCardsSheet({ target, cards, available, onChange, onClose }: Props) {
  const { prefs, setPreferences } = usePreferences();
  const shown = cards.filter((id) => available.includes(id) && (!isSeasonalCard(id) || prefs[SEASONAL_PREF[id]]));
  // A seasonal card is switched off by its preference and keeps its place for when it returns.
  const add = (id: HomeCardId) => (isSeasonalCard(id)
    ? setPreferences({ [SEASONAL_PREF[id]]: true })
    : onChange(addHomeCard(cards, id)));
  const remove = (id: HomeCardId) => (isSeasonalCard(id)
    ? setPreferences({ [SEASONAL_PREF[id]]: false })
    : onChange(cards.filter((c) => c !== id)));
  const move   = (id: HomeCardId, step: -1 | 1) => onChange(moveHomeCard(cards, id, step, shown));

  function menu(id: HomeCardId) {
    const index = shown.indexOf(id);
    const act = (fn: () => void) => () => { fn(); onClose(); };
    if (index < 0) {
      return <MenuRow icon="add-circle-outline" label={tr("הוסף כרטיס למסך הבית")} onPress={act(() => add(id))} />;
    }
    return (
      <>
        {index > 0 && (
          <MenuRow icon="arrow-up" label={tr("הזז למעלה")} onPress={act(() => move(id, -1))} />
        )}
        {index < shown.length - 1 && (
          <MenuRow icon="arrow-down" label={tr("הזז למטה")} onPress={act(() => move(id, 1))} />
        )}
        <MenuRow icon="trash-outline" label={tr("הסר מהמסך")} color={Colors.danger} onPress={act(() => remove(id))} />
      </>
    );
  }

  function editor() {
    return (
      <>
        <Text style={s.subtitle}>{tr("גררו לשינוי הסדר. כרטיס זמני מופיע בבית רק בזמנו.")}</Text>
        <CardsReorderList
          shown={shown}
          off={available.filter((id) => !shown.includes(id))}
          onReorder={(next) => onChange(reorderHomeCards(cards, next))}
          onAdd={add}
          onRemove={remove}
        />
      </>
    );
  }

  return (
    <BottomSheetModal
      visible={target !== null}
      onClose={onClose}
      title={target && target !== 'all' ? HOME_CARDS[target].title : tr("התאמת מסך הבית")}
      sheetStyle={s.sheet}
      maxHeight="88%"
    >
      {target === null ? null : target === 'all' ? editor() : menu(target)}
    </BottomSheetModal>
  );
}

function MenuRow({ icon, label, color = Colors.text, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; color?: string; onPress: () => void;
}) {
  return (
    <TouchableOpacity style={s.menuRow} onPress={onPress} activeOpacity={0.7} accessibilityRole="button">
      <Ionicons name={icon} size={22} color={color} />
      <Text style={[s.menuLabel, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  sheet:     { paddingHorizontal: Spacing.lg },
  subtitle:  { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', marginBottom: Spacing.md },
  menuRow:   { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  menuLabel: { fontSize: 16, fontWeight: '700' },
});
