import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HalachaQuestion, ShutAskerDisplay, ShutEntry, ShutTopic } from '../types';
import { askerLabelPreview, describeDue } from '../services/shut';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { tr } from '../i18n/tr';

/** Pieces the שו"ת screens share: a question's row, its status, topic chips. */

/** The national topics (config/shut.topics). */
export const topicLabel = (topics: ShutTopic[] | undefined, topicId: string) =>
  topicId === 'other' ? tr('אחר') : topics?.find((t) => t.id === topicId)?.name ?? tr('אחר');

export const rabbiLabel = (rabbis: { id: string; name: string }[] | undefined, rabbiId?: string | null) =>
  (rabbiId && rabbis?.find((r) => r.id === rabbiId)?.name) || '';

export function statusText(q: HalachaQuestion): { text: string; color: string } {
  if (q.status === 'answered') return { text: tr('נענתה'), color: Colors.success };
  const due = describeDue(q);
  if (q.status === 'waiting') {
    return { text: due ? tr('ממתינה למשמרת · {{due}}', { due }) : tr('ממתינה לרב'), color: Colors.warning };
  }
  return { text: due ? tr('בטיפול · תשובה צפויה {{due}}', { due }) : tr('בטיפול'), color: Colors.primary };
}

export function QuestionRow({ q, topics, rabbis, onPress, showAssignee, unread, note }: {
  q: HalachaQuestion;
  topics?: ShutTopic[];
  rabbis?: { id: string; name: string }[];
  onPress: () => void;
  showAssignee?: boolean;
  unread?: boolean;
  /** A line under the question, e.g. that it moved to another desk. */
  note?: string;
}) {
  const st = statusText(q);
  const first = q.messages[0]?.text ?? '';
  const who = showAssignee ? rabbiLabel(rabbis, q.assignedRabbiId) : '';
  return (
    <TouchableOpacity style={s.row} onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
      <View style={s.rowTop}>
        <Text style={s.topic}>{topicLabel(topics, q.topicId)}</Text>
        {unread && <View style={s.dot} />}
        <Text style={[s.status, { color: st.color }]} numberOfLines={1}>{st.text}</Text>
      </View>
      <Text style={s.text} numberOfLines={2}>{first}</Text>
      {!!who && <Text style={s.who}>{tr('אצל: {{name}}', { name: who })}</Text>}
      {!!note && <Text style={s.who}>{note}</Text>}
    </TouchableOpacity>
  );
}

/** Who answered: "הרב דוד כהן · נתיבות". */
export const answeredBy = (e: ShutEntry) => [e.rabbiName, e.deskLabel].filter(Boolean).join(' · ');

/** A published question in the archive list. */
export function EntryRow({ e, onPress, followUps = 0 }: { e: ShutEntry; onPress: () => void; followUps?: number }) {
  return (
    <TouchableOpacity style={s.row} onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
      <View style={s.rowTop}>
        {e.topicNames.filter(Boolean).slice(0, 2).map((n) => <Text key={n} style={s.topic}>{n}</Text>)}
        {!!e.shitaName && <Text style={[s.topic, s.shita]} numberOfLines={1}>{e.shitaName}</Text>}
      </View>
      <Text style={[s.text, { fontWeight: '700' }]} numberOfLines={2}>{e.question}</Text>
      <Text style={s.who} numberOfLines={2}>{e.answer}</Text>
      <Text style={[s.who, { color: Colors.primary, fontWeight: '700' }]} numberOfLines={1}>{answeredBy(e)}</Text>
      {(!!e.askerLabel || followUps > 0 || !!e.parentId) && (
        <Text style={s.who} numberOfLines={1}>
          {[
            e.askerLabel ? tr('שאל: {{who}}', { who: e.askerLabel }) : '',
            e.parentId ? tr('שאלת המשך') : '',
            followUps === 1 ? tr('שאלת המשך אחת') : followUps > 1 ? tr('{{n}} שאלות המשך', { n: followUps }) : '',
          ].filter(Boolean).join(' · ')}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const DISPLAY_OPTIONS: { key: ShutAskerDisplay; label: string }[] = [
  { key: 'name', label: 'שם ואות ראשונה' },
  { key: 'initials', label: 'ראשי תיבות' },
  { key: 'anon', label: 'בעילום שם' },
];

/**
 * How the asker appears on a published answer, with a preview of exactly
 * what will be shown. `max` hides the choices above it (the asker's own
 * choice, when the rabbi publishes: he may only make it more private).
 */
export function DisplayChoice({ value, onChange, displayName, cityName, max, disabled }: {
  value: ShutAskerDisplay;
  onChange: (d: ShutAskerDisplay) => void;
  /** The asker's name, for the preview; absent for the rabbi, who does not see it. */
  displayName?: string;
  cityName: string;
  max?: ShutAskerDisplay;
  disabled?: boolean;
}) {
  const allowed = DISPLAY_OPTIONS.slice(max ? DISPLAY_OPTIONS.findIndex((o) => o.key === max) : 0);
  const preview = displayName === undefined ? null : askerLabelPreview(displayName, cityName, value);
  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={shutStyles.chips}>
        {allowed.map((o) => (
          <Chip key={o.key} label={tr(o.label)} active={value === o.key} onPress={() => !disabled && onChange(o.key)} />
        ))}
      </View>
      {preview !== null && (
        <Text style={shutStyles.p}>
          {preview ? tr('יופיע במאגר: {{who}}', { who: preview }) : tr('יופיע במאגר בלי שם')}
        </Text>
      )}
    </View>
  );
}

export function Chip({ label, active, onPress, color = Colors.primary }: {
  label: string; active: boolean; onPress: () => void; color?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[s.chip, active && { backgroundColor: color, borderColor: color }]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[s.chipTxt, active && { color: Colors.white }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function EmptyNote({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={36} color={Colors.textMuted} />
      <Text style={s.emptyTxt}>{text}</Text>
    </View>
  );
}

export const shutStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm, ...Shadow.card },
  h2: { fontSize: 17, fontWeight: '800', color: Colors.text, textAlign: 'left' },
  p: { fontSize: 14, color: Colors.textSecondary, textAlign: 'left', lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textAlign: 'left' },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.white,
    paddingHorizontal: Spacing.sm, paddingVertical: 10, fontSize: 15, color: Colors.text,
    textAlign: 'right', writingDirection: 'rtl',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, paddingHorizontal: Spacing.md,
  },
  btnTxt: { color: Colors.white, fontSize: 15, fontWeight: '800' },
  btnGhost: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: Spacing.md,
  },
  btnGhostTxt: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
});

const s = StyleSheet.create({
  row: { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: 6, ...Shadow.card },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  topic: {
    fontSize: 12, fontWeight: '800', color: Colors.primary, backgroundColor: Colors.primary + '14',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full, overflow: 'hidden',
  },
  shita: { color: Colors.goldDeep, backgroundColor: Colors.gold + '22', flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.danger },
  status: { flex: 1, fontSize: 12, fontWeight: '700', textAlign: 'left' },
  text: { fontSize: 15, color: Colors.text, textAlign: 'left', lineHeight: 21 },
  who: { fontSize: 12, color: Colors.textMuted, textAlign: 'left' },
  chip: {
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white,
    borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6,
  },
  chipTxt: { fontSize: 14, color: Colors.text, fontWeight: '600' },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg },
  emptyTxt: { fontSize: 14, color: Colors.textMuted, textAlign: 'center' },
});
