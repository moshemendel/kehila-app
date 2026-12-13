import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, PanResponder, I18nManager } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HOME_CARDS, HomeCardId, isSeasonalCard } from '../../utils/homeCards';
import { Colors, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const ROW = 52;

interface Props {
  /** The cards on the home screen, in order. */
  shown: HomeCardId[];
  /** The cards that can be added back. */
  off: HomeCardId[];
  onReorder: (shown: HomeCardId[]) => void;
  onAdd: (id: HomeCardId) => void;
  onRemove: (id: HomeCardId) => void;
}

interface Drag { id: HomeCardId; from: number; dy: number }

function moved<T>(list: T[], from: number, to: number): T[] {
  const next = list.filter((_, i) => i !== from);
  next.splice(to, 0, list[from]);
  return next;
}

/** Cards dragged by their handle into a new order, or down onto the bin to take them off. */
export default function CardsReorderList({ shown, off, onReorder, onAdd, onRemove }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const viewport = useRef(0);
  const scrollY = useRef(0);

  const top = (d: Drag) => d.from * ROW - scrollY.current + d.dy;
  const overBin = (d: Drag) => top(d) + ROW / 2 > viewport.current;
  const target = (d: Drag) => Math.min(shown.length - 1, Math.max(0, d.from + Math.round(d.dy / ROW)));

  // How far a resting row steps aside for the one being dragged over it.
  function shift(index: number): number {
    if (!drag || overBin(drag)) return 0;
    const to = target(drag);
    if (index > drag.from && index <= to) return -ROW;
    if (index < drag.from && index >= to) return ROW;
    return 0;
  }

  function drop(d: Drag) {
    setDrag(null);
    if (overBin(d)) onRemove(d.id);
    else if (target(d) !== d.from) onReorder(moved(shown, d.from, target(d)));
  }

  return (
    // Only the list shrinks, so the bin always stays above the phone's navigation bar.
    <View style={s.fit}>
      <ScrollView
        style={s.fit}
        scrollEnabled={!drag}
        scrollEventThrottle={16}
        onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
        onLayout={(e) => { viewport.current = e.nativeEvent.layout.height; }}
      >
        {shown.map((id, index) => (
          <View key={id} style={[{ transform: [{ translateY: shift(index) }] }, drag?.id === id && s.lifted]}>
            <Row id={id}>
              <Handle
                title={HOME_CARDS[id].title}
                onDrag={(dy) => setDrag({ id, from: index, dy })}
                onDrop={(dy) => drop({ id, from: index, dy })}
                onCancel={() => setDrag(null)}
                onStep={(step) => onReorder(moved(shown, index, Math.min(shown.length - 1, Math.max(0, index + step))))}
                onRemove={() => onRemove(id)}
              />
            </Row>
          </View>
        ))}
        {off.map((id) => (
          <Row key={id} id={id} dim>
            <TouchableOpacity style={s.button} onPress={() => onAdd(id)}
              accessibilityRole="button" accessibilityLabel={tr("הוסף: {{title}}", { title: HOME_CARDS[id].title })}>
              <Ionicons name="add-circle" size={22} color={Colors.primary} />
            </TouchableOpacity>
          </Row>
        ))}
      </ScrollView>

      <View style={[s.bin, drag && overBin(drag) && s.binHot]}>
        <Ionicons name="trash-outline" size={20} color={drag && overBin(drag) ? Colors.white : Colors.danger} />
        <Text style={[s.binText, drag && overBin(drag) ? { color: Colors.white } : null]}>{tr("גררו לכאן להסרה")}</Text>
      </View>

      {/* The row in hand is drawn here, outside the list, so it can travel over the bin. */}
      {drag && (
        <View style={[s.floating, { top: top(drag) }]} pointerEvents="none">
          <Row id={drag.id}>
            <View style={s.button}><Ionicons name="reorder-three" size={24} color={Colors.primary} /></View>
          </Row>
        </View>
      )}
    </View>
  );
}

function Row({ id, dim, children }: { id: HomeCardId; dim?: boolean; children: React.ReactNode }) {
  const { title, icon, color, when } = HOME_CARDS[id];
  // The drag handle belongs under the right thumb, whichever way the language runs.
  const handleFirst = I18nManager.isRTL;
  return (
    <View style={s.row}>
      {handleFirst && children}
      <View style={[s.icon, { backgroundColor: color + '1C' }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={s.texts}>
        <Text style={[s.label, dim && { color: Colors.textMuted }]} numberOfLines={1}>{title}</Text>
        <Text style={[s.when, !isSeasonalCard(id) && !dim && s.always]} numberOfLines={1}>
          {isSeasonalCard(id) ? tr("זמני · {{when}}", { when }) : tr("קבוע")}
        </Text>
      </View>
      {!handleFirst && children}
    </View>
  );
}

function Handle(props: {
  title: string;
  onDrag: (dy: number) => void;
  onDrop: (dy: number) => void;
  onCancel: () => void;
  onStep: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  // Created once, or the drag distance is lost when the list redraws mid-drag.
  const latest = useRef(props);
  latest.current = props;
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => latest.current.onDrag(0),
    onPanResponderMove: (_, g) => latest.current.onDrag(g.dy),
    onPanResponderRelease: (_, g) => latest.current.onDrop(g.dy),
    onPanResponderTerminate: () => latest.current.onCancel(),
  })).current;

  return (
    <View
      style={s.button}
      accessible
      accessibilityLabel={props.title}
      accessibilityActions={[
        { name: 'up', label: tr("הזז למעלה") },
        { name: 'down', label: tr("הזז למטה") },
        { name: 'remove', label: tr("הסר מהמסך") },
      ]}
      onAccessibilityAction={(e) => {
        const { actionName } = e.nativeEvent;
        if (actionName === 'remove') props.onRemove();
        else props.onStep(actionName === 'up' ? -1 : 1);
      }}
      {...pan.panHandlers}
    >
      <Ionicons name="reorder-three" size={24} color={Colors.textSecondary} />
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    height: ROW, flexDirection: 'row', alignItems: 'center', gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  fit: { flexShrink: 1 },
  texts: { flex: 1, marginHorizontal: 4 },
  label: { fontSize: 15, fontWeight: '700', color: Colors.text },
  when: { fontSize: 11, color: Colors.textMuted },
  always: { color: Colors.primary, fontWeight: '700' },
  button: { width: 52, height: ROW, alignItems: 'center', justifyContent: 'center' },
  lifted: { opacity: 0 },
  floating: {
    position: 'absolute', left: 0, right: 0, backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md, elevation: 8, shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
  },
  bin: {
    height: 56, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.danger, borderRadius: Radius.md,
  },
  binHot: { backgroundColor: Colors.danger, borderStyle: 'solid' },
  binText: { fontSize: 14, fontWeight: '700', color: Colors.danger },
});
