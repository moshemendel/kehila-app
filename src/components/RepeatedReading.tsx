import React, { useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Colors, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * A text said a set number of times: it is written once, and the button under it
 * counts a reading and brings the page back to its start. Only the button counts
 * — scrolling past the text does not. The count belongs to the caller, so that
 * closing the text does not lose it.
 */
export default function RepeatedReading({ times, done, onChange, onBackToStart, accent, children }: {
  times: number;
  /** Readings completed, 0..times. */
  done: number;
  onChange: (done: number) => void;
  /** Scrolls so that `start` is at the top of the page. */
  onBackToStart: (start: View) => void;
  accent: string;
  children: React.ReactNode;
}) {
  const start = useRef<View>(null);
  const finished = done >= times;
  const back = () => { if (start.current) onBackToStart(start.current); };

  const next = () => {
    const now = done + 1;
    onChange(now);
    if (now >= times) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    back();
  };

  const restart = () => { onChange(0); back(); };

  return (
    // collapsable: Android must keep this view for it to be measured.
    <View ref={start} collapsable={false}>
      <Text style={[s.count, { color: accent }]} accessibilityLiveRegion="polite">
        {finished ? tr("הושלמו {{times}} קריאות", { times }) : tr("קריאה {{n}} מתוך {{times}}", { n: done + 1, times })}
      </Text>

      {children}

      {finished ? (
        <View style={[s.btn, s.doneBox, { borderColor: accent }]}>
          <Ionicons name="checkmark-circle" size={20} color={accent} />
          <Text style={[s.btnTxt, { color: accent }]}>{tr("הושלמו {{times}} קריאות", { times })}</Text>
        </View>
      ) : (
        <TouchableOpacity
          style={[s.btn, { backgroundColor: accent, borderColor: accent }]}
          onPress={next} activeOpacity={0.8} accessibilityRole="button"
        >
          <Ionicons name="checkmark" size={20} color={Colors.white} />
          <Text style={[s.btnTxt, { color: Colors.white }]}>{tr("סיימתי · {{n}} מתוך {{times}}", { n: done + 1, times })}</Text>
        </TouchableOpacity>
      )}

      {done > 0 && (
        <TouchableOpacity style={s.restart} onPress={restart} accessibilityRole="button">
          <Text style={s.restartTxt}>{tr("התחלה מחדש")}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  count: { fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderRadius: Radius.lg, paddingVertical: 14,
  },
  doneBox: { backgroundColor: 'transparent' },
  btnTxt: { fontSize: 16, fontWeight: '800' },
  restart: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, marginTop: 4 },
  restartTxt: { fontSize: 13.5, fontWeight: '700', color: Colors.textMuted },
});
