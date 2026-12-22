import React, { createContext, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, StyleProp, ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useStoredState } from '../hooks/useStoredState';
import { Colors, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * A page to read from: it scrolls by itself at a chosen speed, and the size of
 * the text can be changed. Both choices are remembered on the device. Only the
 * pause button (or the end of the text) stops the scrolling: it waits while the
 * reader touches or scrolls the page and carries on from where they left it.
 * The screen stays on while it runs.
 *
 * The text inside takes its size from useReadingScale(); outside a ReadingView
 * the scale is 1.
 */

const ScaleContext = createContext(1);
export const useReadingScale = () => useContext(ScaleContext);

/** Points per second. */
const SPEEDS = [8, 12, 18, 26, 36, 50, 70];
const SCALES = [0.85, 1, 1.15, 1.3, 1.5, 1.75];
const KEEP_AWAKE_TAG = 'reading-view';
/** How long the page must be still after the reader's own scrolling. */
const SETTLE_MS = 250;

const clamp = (i: number, list: unknown[]) => Math.max(0, Math.min(list.length - 1, i));

/** One setting of the bar: less, its level, more. */
function Stepper({ label, index, count, lessLabel, moreLabel, onChange }: {
  label: string; index: number; count: number; lessLabel: string; moreLabel: string;
  onChange: (index: number) => void;
}) {
  const button = (icon: keyof typeof Ionicons.glyphMap, a11y: string, to: number) => {
    const disabled = to < 0 || to >= count;
    return (
      <TouchableOpacity
        style={[s.btn, disabled && s.btnOff]} onPress={() => onChange(to)} disabled={disabled} activeOpacity={0.7}
        accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ disabled }}
      >
        <Ionicons name={icon} size={20} color={Colors.text} />
      </TouchableOpacity>
    );
  };
  return (
    // The two sides share the width equally, which keeps play in the middle.
    <View style={s.stepper}>
      {button('remove', lessLabel, index - 1)}
      <View style={s.level}>
        <Text style={s.levelNum}>{index + 1}</Text>
        <Text style={s.levelLabel}>{label}</Text>
      </View>
      {button('add', moreLabel, index + 1)}
    </View>
  );
}

/** Lets the page send the reader to a place in its text. */
export interface ReadingHandle { jumpTo: (y: number) => void }

export default function ReadingView({ children, accent, contentContainerStyle, handle, autoScroll = true }: {
  children: React.ReactNode;
  accent: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  handle?: React.Ref<ReadingHandle>;
  /** Off for text that is looked up rather than read through (halacha): only the text size is offered. */
  autoScroll?: boolean;
}) {
  const { bottom } = useSafeAreaInsets();
  const [speedAt, setSpeedAt] = useStoredState('reading.speed', 2);
  const [scaleAt, setScaleAt] = useStoredState('reading.scale', 1);
  const [playing, setPlaying] = useState(false);
  const speedIndex = clamp(speedAt, SPEEDS);
  const scaleIndex = clamp(scaleAt, SCALES);

  const scroll = useRef<ScrollView>(null);
  // Kept as a fraction: a slow speed moves less than a pixel per frame.
  const position = useRef(0);
  const contentHeight = useRef(0);
  const viewHeight = useRef(0);
  const speed = useRef(SPEEDS[speedIndex]);
  speed.current = SPEEDS[speedIndex];
  const end = () => Math.max(0, contentHeight.current - viewHeight.current);

  // The reader's own hand on the page: while it is there, or the page is still
  // gliding from it, the automatic scrolling holds back instead of fighting it.
  const touching = useRef(false);
  const dragging = useRef(false);
  const movedAt = useRef(0);
  const held = () => touching.current || dragging.current || Date.now() - movedAt.current < SETTLE_MS;

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last: number | null = null;
    const step = (time: number) => {
      if (held()) {
        last = null;
        frame = requestAnimationFrame(step);
        return;
      }
      if (last !== null) {
        // The cap keeps a stalled frame from jumping the text forward.
        const passed = Math.min(time - last, 100) / 1000;
        position.current = Math.min(end(), position.current + speed.current * passed);
        scroll.current?.scrollTo({ y: position.current, animated: false });
        if (position.current >= end()) { setPlaying(false); return; }
      }
      last = time;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      cancelAnimationFrame(frame);
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [playing]);

  // Automatic scrolling, if on, carries on from the new place.
  useImperativeHandle(handle, () => ({
    jumpTo: (y: number) => {
      position.current = Math.min(end(), Math.max(0, y));
      scroll.current?.scrollTo({ y: position.current, animated: false });
    },
  }), []);

  const toggle = () => {
    // Pressing play at the end starts again from the top.
    if (!playing && end() > 0 && position.current >= end() - 1) {
      position.current = 0;
      scroll.current?.scrollTo({ y: 0, animated: false });
    }
    setPlaying(!playing);
  };

  return (
    <ScaleContext.Provider value={SCALES[scaleIndex]}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={contentContainerStyle}
        scrollEventThrottle={16}
        onScroll={(e) => {
          // While playing and not held, these are the automatic scroll's own
          // reports, rounded to whole pixels: keeping them would stall it.
          if (playing && !held()) return;
          position.current = e.nativeEvent.contentOffset.y;
          if (playing) movedAt.current = Date.now();
        }}
        onTouchStart={() => { touching.current = true; }}
        onTouchEnd={() => { touching.current = false; }}
        onTouchCancel={() => { touching.current = false; }}
        onScrollBeginDrag={() => { dragging.current = true; }}
        onScrollEndDrag={(e) => {
          dragging.current = false;
          touching.current = false;
          movedAt.current = Date.now();
          position.current = e.nativeEvent.contentOffset.y;
        }}
        onMomentumScrollEnd={(e) => { position.current = e.nativeEvent.contentOffset.y; }}
        onContentSizeChange={(_, h) => { contentHeight.current = h; }}
        onLayout={(e) => { viewHeight.current = e.nativeEvent.layout.height; }}
      >
        {children}
      </ScrollView>

      <View style={[s.bar, { paddingBottom: bottom + 8 }]}>
        <Stepper
          label={tr("גופן")} index={scaleIndex} count={SCALES.length} onChange={setScaleAt}
          lessLabel={tr("הקטנת הכתב")} moreLabel={tr("הגדלת הכתב")}
        />
        {autoScroll && <>
        <TouchableOpacity
          style={[s.play, { backgroundColor: accent }]} onPress={toggle} activeOpacity={0.8}
          accessibilityRole="button" accessibilityLabel={playing ? tr("עצירת הגלילה") : tr("גלילה אוטומטית")}
        >
          <Ionicons name={playing ? 'pause' : 'play'} size={24} color="#fff" />
        </TouchableOpacity>
        <Stepper
          label={tr("מהירות")} index={speedIndex} count={SPEEDS.length} onChange={setSpeedAt}
          lessLabel={tr("גלילה איטית יותר")} moreLabel={tr("גלילה מהירה יותר")}
        />
        </>}
      </View>
    </ScaleContext.Provider>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', paddingTop: 8, paddingHorizontal: 8,
    backgroundColor: Colors.cardBackground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border,
  },
  stepper: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  btn: {
    minWidth: 44, height: 44, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.border,
  },
  btnOff: { opacity: 0.35 },
  play: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  level: { alignItems: 'center', minWidth: 40 },
  levelNum: { fontSize: 16, fontWeight: '700', color: Colors.text },
  levelLabel: { fontSize: 10.5, color: Colors.textMuted },
});
