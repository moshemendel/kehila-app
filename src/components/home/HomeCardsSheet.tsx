import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheetModal from '../BottomSheetModal';
import { HOME_CARDS, HomeCardId, moveHomeCard } from '../../utils/homeCards';
import { Colors, Spacing, Radius } from '../../utils/theme';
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
  const shown = cards.filter((id) => available.includes(id));
  const add    = (id: HomeCardId) => onChange([...cards, id]);
  const remove = (id: HomeCardId) => onChange(cards.filter((c) => c !== id));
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
    // The cards on screen in their order, then the ones that can be added.
    const rows = [...shown, ...available.filter((id) => !shown.includes(id))];
    return (
      <>
        <Text style={s.subtitle}>{tr("בחרו אילו כרטיסים יוצגו במסך הבית ובאיזה סדר")}</Text>
        {rows.map((id) => {
          const { title, icon, color } = HOME_CARDS[id];
          const index = shown.indexOf(id);
          const on = index >= 0;
          return (
            <View key={id} style={s.row}>
              <View style={[s.icon, { backgroundColor: color + '1C' }]}>
                <Ionicons name={icon} size={20} color={color} />
              </View>
              <Text style={[s.label, !on && s.labelOff]}>{title}</Text>
              {on && (
                <>
                  <IconBtn icon="arrow-up" label={tr("הזז למעלה: {{title}}", { title })}
                    disabled={index === 0} onPress={() => move(id, -1)} />
                  <IconBtn icon="arrow-down" label={tr("הזז למטה: {{title}}", { title })}
                    disabled={index === shown.length - 1} onPress={() => move(id, 1)} />
                </>
              )}
              <IconBtn
                icon={on ? 'remove-circle' : 'add-circle'}
                label={on ? tr("הסר: {{title}}", { title }) : tr("הוסף: {{title}}", { title })}
                color={on ? Colors.danger : Colors.primary}
                onPress={() => (on ? remove(id) : add(id))}
              />
            </View>
          );
        })}
      </>
    );
  }

  return (
    <BottomSheetModal
      visible={target !== null}
      onClose={onClose}
      title={target && target !== 'all' ? HOME_CARDS[target].title : tr("התאמת מסך הבית")}
      sheetStyle={s.sheet}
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

function IconBtn({ icon, label, color = Colors.textSecondary, disabled, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; color?: string;
  disabled?: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[s.iconBtn, disabled && { opacity: 0.25 }]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={22} color={color} />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  sheet:     { paddingHorizontal: Spacing.lg },
  subtitle:  { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', marginBottom: Spacing.md },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  icon:      { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  label:     { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text, marginHorizontal: 4 },
  labelOff:  { color: Colors.textMuted },
  iconBtn:   { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  menuRow:   { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  menuLabel: { fontSize: 16, fontWeight: '700' },
});
