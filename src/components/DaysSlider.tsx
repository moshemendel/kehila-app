import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, PanResponder } from 'react-native';
import { Colors } from '../utils/theme';

const THUMB = 20;

/**
 * A draggable "how many days before" bar: empty at 0, filling to the right up to
 * `max`. Always left-to-right, whatever the app's direction. `onChange` fires
 * once, when the finger lifts.
 */
export default function DaysSlider({ value, max = 7, label, describe, onChange }: {
  value: number;
  max?: number;
  label: string;
  describe: (n: number) => string;
  onChange: (n: number) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const width = useRef(0);
  const startX = useRef(0);
  const shown = drag ?? value;
  const clamp = (n: number) => Math.min(max, Math.max(0, n));
  const at = (x: number) => clamp(Math.round(((x - THUMB / 2) / Math.max(1, width.current - THUMB)) * max));

  // Created once: a responder rebuilt mid-drag would lose how far the finger has
  // moved. The handlers reach the current props through this ref.
  const latest = useRef({ at, onChange });
  latest.current = { at, onChange };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // The screen scrolls; a drag on the bar must not be taken over by it.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      startX.current = e.nativeEvent.locationX;
      setDrag(latest.current.at(startX.current));
    },
    onPanResponderMove: (_, g) => setDrag(latest.current.at(startX.current + g.dx)),
    onPanResponderRelease: (_, g) => {
      latest.current.onChange(latest.current.at(startX.current + g.dx));
      setDrag(null);
    },
    onPanResponderTerminate: () => setDrag(null),
  })).current;

  const share = `${(shown / max) * 100}%` as const;

  return (
    <View style={s.wrap}>
      <View
        style={s.touch}
        onLayout={(e) => { width.current = e.nativeEvent.layout.width; }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: describe(shown) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(clamp(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))}
        {...pan.panHandlers}
      >
        {/* Children ignore touches, so locationX is always measured on the bar itself. */}
        <View style={s.rail} pointerEvents="none">
          <View style={s.track}><View style={[s.fill, { width: share }]} /></View>
          <View style={[s.thumb, { left: share }, shown === 0 && s.thumbEmpty]} />
        </View>
      </View>
      <Text style={s.count}>{shown}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  // Bar then number, the number on the side the fill grows toward.
  wrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, direction: 'ltr' },
  touch: { flex: 1, height: 32, justifyContent: 'center' },
  rail: { marginHorizontal: THUMB / 2, height: THUMB, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: Colors.border, overflow: 'hidden', flexDirection: 'row' },
  fill: { height: 6, backgroundColor: Colors.primary },
  thumb: {
    position: 'absolute', top: 0, marginLeft: -THUMB / 2,
    width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: Colors.primary,
  },
  thumbEmpty: { backgroundColor: Colors.textMuted },
  count: { width: 18, fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'center' },
});
