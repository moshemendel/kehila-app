import React, { createContext, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated, View, Text, ScrollView, StyleSheet, TouchableOpacity, StyleProp, ViewStyle,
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

/** The paragraphs on the page, which are how it finds its place again when the text changes size. */
type Paragraphs = Set<React.RefObject<Text | View | null>>;
const ParagraphsContext = createContext<Paragraphs | null>(null);

/** Makes a paragraph one of those; the ref goes on its outermost element. */
export function useReadingParagraph() {
  const page = useContext(ParagraphsContext);
  const ref = useRef<Text | View | null>(null);
  useEffect(() => {
    page?.add(ref);
    return () => { page?.delete(ref); };
  }, [page]);
  return ref;
}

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

/** Lets the page send the reader to a place in its text, or hold them where they are. */
export interface ReadingHandle {
  jumpTo: (y: number) => void;
  /**
   * Runs a change that adds or removes text all along the page, without moving
   * the passage being read. `frames` are the places of the page's first direct
   * children, in order.
   */
  keepPlace: (frames: { y: number; height: number }[], change: () => void) => void;
}

/** How long the page is held once the new layout is known, and at the most. */
const KEEP_MS = 600;
const KEEP_MAX_MS = 4000;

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

  // How much of the page has been read, 0 to 1. Set without a render, as it
  // changes on every frame of a scroll.
  const progress = useRef(new Animated.Value(0)).current;
  const showProgress = (y: number) => progress.setValue(end() < 1 ? 0 : Math.max(0, Math.min(1, y / end())));

  // The child the native scroll view holds in place while the text changes.
  const [anchor, setAnchor] = useState<number | null>(null);
  const keepTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(keepTimer.current), []);
  const releaseAfter = (ms: number) => {
    clearTimeout(keepTimer.current);
    keepTimer.current = setTimeout(() => {
      const kept = hold.current;
      hold.current = null;
      setAnchor(null);
      const to = kept && !kept.moved ? kept.target() : null;
      if (to === null) return;
      const y = Math.min(end(), Math.max(0, to));
      if (Math.abs(y - position.current) < 2) return;
      position.current = y;
      scroll.current?.scrollTo({ y, animated: false });
    }, ms);
  };

  // The reader's own hand on the page: while it is there, or the page is still
  // gliding from it, the automatic scrolling holds back instead of fighting it.
  const touching = useRef(false);
  const dragging = useRef(false);
  const movedAt = useRef(0);
  // The place being kept while the text changes: where the page has to be for it, as now laid out.
  const hold = useRef<{ target: () => number | null; moved: boolean } | null>(null);
  const held = () => !!hold.current || touching.current || dragging.current || Date.now() - movedAt.current < SETTLE_MS;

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
  useImperativeHandle(handle, () => {
    const jumpTo = (y: number) => {
      position.current = Math.min(end(), Math.max(0, y));
      scroll.current?.scrollTo({ y: position.current, animated: false });
    };
    const keepPlace: ReadingHandle['keepPlace'] = (frames, change) => {
      const top = position.current;
      // A second change before the first has landed holds the same place.
      if (!hold.current) {
        // The passage that begins near the top of the screen, or else the one that fills it.
        let index = frames.findIndex((f) => f && f.y >= top && f.y < top + viewHeight.current / 3);
        if (index < 0) index = frames.findIndex((f) => f && f.y + f.height > top);
        if (index < 0) { change(); return; }
        const offset = top - frames[index].y;
        hold.current = {
          moved: false,
          // Past its end, the reader was in a part of the passage that is now gone.
          target: () => { const f = frames[index]; return f ? (offset < f.height ? f.y + offset : f.y - 8) : null; },
        };
        setAnchor(index);
      }
      // The native side has to know the anchor before the text around it changes.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        change();
        releaseAfter(KEEP_MAX_MS);
      }));
    };
    return { jumpTo, keepPlace };
  }, []);

  const paragraphs = useRef<Paragraphs>(new Set()).current;
  /** A paragraph's place on the page, as last laid out. */
  const frameOf = (ref: React.RefObject<Text | View | null>) => {
    const page = (scroll.current as unknown as { getInnerViewRef: () => View | null } | null)?.getInnerViewRef();
    let frame: { y: number; height: number } | null = null;
    // On the new architecture this answers at once.
    if (page) ref.current?.measureLayout(page, (_x, y, _w, height) => { frame = { y, height }; }, () => {});
    return frame as { y: number; height: number } | null;
  };

  // Another size moves every line: the one being read, a little below the top
  // of the screen, is kept where it is.
  const resize = (to: number) => {
    if (position.current > 1 && (!hold.current || hold.current.moved)) {
      const below = viewHeight.current / 4;
      const at = position.current + below;
      // The paragraph there, or else the nearest one.
      let nearest: { ref: React.RefObject<Text | View | null>; y: number; height: number; far: number } | null = null;
      for (const ref of paragraphs) {
        const f = frameOf(ref);
        if (!f || !f.height) continue;
        const far = Math.max(f.y - at, at - f.y - f.height, 0);
        if (!nearest || far < nearest.far) nearest = { ref, ...f, far };
        if (!far) break;
      }
      const whole = contentHeight.current;
      if (nearest && nearest.far < viewHeight.current) {
        const { ref, y, height } = nearest;
        const part = Math.max(0, Math.min(1, (at - y) / height));
        const past = at - y - part * height;
        hold.current = {
          moved: false,
          target: () => { const f = frameOf(ref); return f && f.y + part * f.height + past - below; },
        };
      } else {
        // No paragraph to go by: the same part of the whole page.
        hold.current = { moved: false, target: () => (whole ? (at / whole) * contentHeight.current - below : null) };
      }
    }
    setScaleAt(to);
    if (hold.current) releaseAfter(KEEP_MAX_MS);
  };
  // The new layout is known here before it is drawn, so the page moves with it.
  useLayoutEffect(() => {
    const y = hold.current && !hold.current.moved ? hold.current.target() : null;
    if (y !== null) scroll.current?.scrollTo({ y: Math.max(0, y), animated: false });
  }, [scaleIndex]);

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
    <ParagraphsContext.Provider value={paragraphs}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={contentContainerStyle}
        scrollEventThrottle={16}
        maintainVisibleContentPosition={anchor === null ? undefined : { minIndexForVisible: anchor }}
        onScroll={(e) => {
          showProgress(e.nativeEvent.contentOffset.y);
          // While playing and not held, these are the automatic scroll's own
          // reports, rounded to whole pixels: keeping them would stall it.
          if (playing && !held()) return;
          position.current = e.nativeEvent.contentOffset.y;
          if (playing) movedAt.current = Date.now();
        }}
        onTouchStart={() => { touching.current = true; }}
        onTouchEnd={() => { touching.current = false; }}
        onTouchCancel={() => { touching.current = false; }}
        onScrollBeginDrag={() => { dragging.current = true; if (hold.current) hold.current.moved = true; }}
        onScrollEndDrag={(e) => {
          dragging.current = false;
          touching.current = false;
          movedAt.current = Date.now();
          position.current = e.nativeEvent.contentOffset.y;
        }}
        onMomentumScrollEnd={(e) => { position.current = e.nativeEvent.contentOffset.y; }}
        onContentSizeChange={(_, h) => { contentHeight.current = h; showProgress(position.current); if (hold.current) releaseAfter(KEEP_MS); }}
        onLayout={(e) => { viewHeight.current = e.nativeEvent.layout.height; showProgress(position.current); }}
      >
        {children}
      </ScrollView>

      {/* Fills from the right in every language: the text is Hebrew. */}
      <View style={s.track} accessible={false} importantForAccessibility="no-hide-descendants">
        <Animated.View style={[s.fill, { backgroundColor: accent, transform: [{ scaleX: progress }] }]} />
      </View>
      <View style={[s.bar, { paddingBottom: bottom + 8 }]}>
        <Stepper
          label={tr("גופן")} index={scaleIndex} count={SCALES.length} onChange={resize}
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
    </ParagraphsContext.Provider>
    </ScaleContext.Provider>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', paddingTop: 8, paddingHorizontal: 8,
    backgroundColor: Colors.cardBackground,
  },
  track: { height: 4, backgroundColor: Colors.border, overflow: 'hidden' },
  fill: { height: 4, width: '100%', transformOrigin: 'right' },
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
