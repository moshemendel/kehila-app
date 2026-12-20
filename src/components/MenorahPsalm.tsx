import React, { useState } from 'react';
import {
  View, Text, Image, Modal, ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from './ScreenHeader';
import { Colors, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';
import { useStoredState } from '../hooks/useStoredState';

/**
 * The menorah of a שויתי sheet (psalm 67 in unpointed סת״ם letters) by MShotz,
 * Wikimedia Commons, CC0 (commons.wikimedia.org/wiki/File:למנצח_מנורה_Lamnatzeach_Menorah_Shivisi.png),
 * cut out and set unchanged on a parchment page with a border.
 */
const PICTURE = require('../../assets/images/lamnatzeach-menorah.webp');
const RATIO = 2528 / 1696;
// The letters of the sheet alone, to sit on a page of text.
const INK = require('../../assets/images/lamnatzeach-menorah-ink.webp');
const PAPER = '#f5f3ec';
/** Blank space round the page, so that it does not touch the screen's edges. */
const MARGIN = 4;
/** Widths of the picture, as multiples of the screen's. */
const ZOOMS = [1, 1.5, 2, 2.5, 3];

/** The picture full screen, made larger or smaller by the buttons under it. */
export function MenorahModal({ accent, onClose }: { accent: string; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const [at, setAt] = useState(0);
  const [room, setRoom] = useState(0);
  // At the smallest size the whole page fits the space between the bars, in the middle of it.
  const fit = room ? Math.min(width - 2 * MARGIN, (room - 2 * MARGIN) / RATIO) : width - 2 * MARGIN;
  const w = fit * ZOOMS[at];

  const button = (icon: keyof typeof Ionicons.glyphMap, label: string, to: number) => {
    const disabled = to < 0 || to >= ZOOMS.length;
    return (
      <TouchableOpacity
        style={[s.zoomBtn, disabled && s.off]} onPress={() => setAt(to)} disabled={disabled} activeOpacity={0.7}
        accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      >
        <Ionicons name={icon} size={24} color={Colors.text} />
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.page}>
        <ScreenHeader color={accent} title={tr("למנצח בצורת המנורה")} subtitle={tr("תהילים ס״ז")} onBack={onClose} />
        <ScrollView
          style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
          onLayout={e => setRoom(e.nativeEvent.layout.height)}
        >
          {/* Enlarged, it is wider than the screen and scrolls sideways too. */}
          <ScrollView
            horizontal contentContainerStyle={{ minWidth: width, flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: MARGIN }}
          >
            <Image
              source={PICTURE} style={{ width: w, height: w * RATIO }} resizeMode="contain"
              accessibilityLabel={tr("מזמור ס״ז כתוב בצורת מנורה בת שבעה קנים")}
            />
          </ScrollView>
        </ScrollView>
        <View style={[s.bar, { paddingBottom: bottom + 8 }]}>
          {button('remove', tr('הקטנה'), at - 1)}
          <Text style={s.zoomTxt}>{tr("הגדלה {{n}}", { n: at + 1 })}</Text>
          {button('add', tr('הגדלה'), at + 1)}
        </View>
      </View>
    </Modal>
  );
}

/** The picture in small, which opens it full screen. */
export default function MenorahPsalm({ accent }: { accent: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <TouchableOpacity
        onPress={() => setOpen(true)} activeOpacity={0.85}
        accessibilityRole="button" accessibilityLabel={tr("פתיחת המנורה במסך מלא")}
      >
        <View style={s.frame}>
          <Image source={PICTURE} style={s.small} resizeMode="contain" />
        </View>
        <View style={[s.openBtn, { backgroundColor: accent }]}>
          <Ionicons name="expand" size={20} color={Colors.white} />
          <Text style={s.openTxt}>{tr("קריאה מתוך המנורה")}</Text>
        </View>
      </TouchableOpacity>
      {open && <MenorahModal accent={accent} onClose={() => setOpen(false)} />}
    </View>
  );
}

/** A button that shows the menorah within a page where the psalm is printed.
 *  Whether it is shown is remembered; a tap on it opens it full screen. */
export function MenorahInline({ accent = Colors.primary }: { accent?: string }) {
  const [shown, setShown] = useStoredState('siddur.menorah', false);
  const [full, setFull] = useState(false);
  return (
    <View>
      <TouchableOpacity
        style={[s.toggle, { borderColor: accent }]} onPress={() => setShown(!shown)} activeOpacity={0.7}
        accessibilityRole="button" accessibilityState={{ expanded: shown }}
      >
        <Text style={[s.toggleTxt, { color: accent }]}>{shown ? tr("הסתרת המנורה") : tr("קריאה מתוך המנורה")}</Text>
      </TouchableOpacity>
      {shown && (
        <TouchableOpacity
          onPress={() => setFull(true)} activeOpacity={0.85}
          accessibilityRole="button" accessibilityLabel={tr("פתיחת המנורה במסך מלא")}
        >
          <Image source={INK} style={s.ink} resizeMode="contain" />
        </TouchableOpacity>
      )}
      {full && <MenorahModal accent={accent} onClose={() => setFull(false)} />}
    </View>
  );
}

const s = StyleSheet.create({
  toggle: {
    alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, marginBottom: 12,
    borderRadius: 999, borderWidth: 1,
  },
  toggleTxt: { fontSize: 13, fontWeight: '700', textAlign: 'center', writingDirection: 'rtl' },
  ink: { width: '100%', height: undefined, aspectRatio: 1280 / 2130, marginBottom: 12 },
  frame: { backgroundColor: PAPER, borderRadius: Radius.md, overflow: 'hidden', marginBottom: 12 },
  small: { width: '100%', height: undefined, aspectRatio: 1 / RATIO },
  openBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderRadius: Radius.lg, paddingVertical: 14,
  },
  openTxt: { fontSize: 16, fontWeight: '800', color: Colors.white },

  page: { flex: 1, backgroundColor: PAPER },
  bar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingTop: 8,
    backgroundColor: Colors.cardBackground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border,
  },
  zoomBtn: {
    width: 48, height: 48, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.border,
  },
  off: { opacity: 0.35 },
  zoomTxt: { fontSize: 14, fontWeight: '700', color: Colors.text, minWidth: 70, textAlign: 'center' },
});
