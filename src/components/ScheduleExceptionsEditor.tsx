import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheetModal from './BottomSheetModal';
import MultiDateCalendar from './MultiDateCalendar';
import { Colors, Spacing, Radius } from '../utils/theme';
import { PrayerKind, ScheduleException, WeeklySchedule } from '../types';
import { civilDateKey, slotKeyOf, slotRuleLabel, formatDays } from '../utils/prayerUtils';
import { tr } from '../i18n/tr';

const PRAYERS: { key: PrayerKind; label: string }[] = [
  { key: 'shacharit', get label() { return tr("שחרית"); } },
  { key: 'mincha',    get label() { return tr("מנחה"); } },
  { key: 'maariv',    get label() { return tr("ערבית"); } },
];
const PRAYER_LABEL: Record<PrayerKind, string> = { get shacharit() { return tr("שחרית"); }, get mincha() { return tr("מנחה"); }, get maariv() { return tr("ערבית"); } };

const dayMs = 86_400_000;
const parseKey = (k: string) => new Date(`${k}T12:00:00`);

/** "2026-12-03" → "3.12" */
const shortDate = (k: string) => { const [, m, d] = k.split('-'); return `${Number(d)}.${Number(m)}`; };

function rangeLabel(e: ScheduleException): string {
  return e.to && e.to !== e.from ? `${shortDate(e.from)} – ${shortDate(e.to)}` : shortDate(e.from);
}

/**
 * Picked dates → one exception per run of consecutive days, so "Mon–Wed and the
 * following Sunday" is two entries rather than a range wrongly covering Thu–Sat.
 */
function datesToRanges(dates: string[]): { from: string; to?: string }[] {
  const sorted = [...dates].sort();
  const out: { from: string; to?: string }[] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    const prev = last ? last.to ?? last.from : null;
    if (prev && Math.round((parseKey(d).getTime() - parseKey(prev).getTime()) / dayMs) === 1) last.to = d;
    else out.push({ from: d });
  }
  return out;
}

interface Props {
  value: ScheduleException[];
  onChange: (next: ScheduleException[]) => void;
  /** Used to offer the fixed times of each prayer as things to cancel. */
  weeklySchedule: WeeklySchedule;
}

export default function ScheduleExceptionsEditor({ value, onChange, weeklySchedule }: Props) {
  const [open, setOpen] = useState(false);
  // Selected minyanim, as `${prayer}#${slotKey}`.
  const [picked, setPicked] = useState<string[]>([]);
  const [dates, setDates] = useState<string[]>([]);
  const [reason, setReason] = useState('');

  const today = civilDateKey(new Date());
  // Past cancellations are inert; hide them rather than make the gabbai tidy up.
  const upcoming = useMemo(
    () => value.filter((e) => (e.to || e.from) >= today).sort((a, b) => a.from.localeCompare(b.from)),
    [value, today],
  );

  // Every recurring minyan the shul has, anchored ones included, so the gabbai
  // picks from the real board rather than typing a time. One row per distinct
  // rule: a slot repeated for several day-sets is one minyan to cancel.
  const options = useMemo(() => PRAYERS.map((p) => {
    const seen = new Map<string, { id: string; key: string; label: string; days?: number[] }>();
    for (const slot of weeklySchedule[p.key] ?? []) {
      const key = slotKeyOf(slot);
      if (!key) continue;
      const id = `${p.key}#${key}`;
      const days = slot.days ?? [];
      const prev = seen.get(id);
      seen.set(id, {
        id, key, label: slotRuleLabel(slot),
        days: prev ? Array.from(new Set([...(prev.days ?? []), ...days])).sort() : [...days].sort(),
      });
    }
    return { ...p, items: Array.from(seen.values()) };
  }), [weeklySchedule]);

  function toggle(id: string) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function reset() {
    setPicked([]); setDates([]); setReason('');
  }

  function save() {
    if (dates.length === 0 || picked.length === 0) return;
    const ranges = datesToRanges(dates);
    const created: ScheduleException[] = [];
    for (const id of picked) {
      const [kind, ...rest] = id.split('#');
      const key = rest.join('#');
      const opt = options.find((o) => o.key === kind)?.items.find((i) => i.key === key);
      ranges.forEach((rg, i) => created.push({
        id: `${Date.now()}-${created.length}-${i}`,
        from: rg.from,
        ...(rg.to ? { to: rg.to } : {}),
        prayer: kind as PrayerKind,
        slotKey: key,
        label: opt?.label,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }));
    }
    // Drop long-expired entries on the way: the list would otherwise grow forever.
    const kept = value.filter((e) => (e.to || e.from) >= today);
    onChange([...kept, ...created]);
    setOpen(false);
    reset();
  }

  return (
    <View>
      {upcoming.length === 0 ? (
        <Text style={st.empty}>{tr("אין ביטולים קרובים")}</Text>
      ) : (
        upcoming.map((e) => (
          <View key={e.id} style={st.row}>
            <View style={{ flex: 1 }}>
              <Text style={st.rowTitle}>
                {PRAYER_LABEL[e.prayer]}{e.label ? ` ${e.label}` : e.time ? ` ${e.time}` : tr(" (הכול)")} · {rangeLabel(e)}
              </Text>
              {!!e.reason && <Text style={st.rowSub}>{e.reason}</Text>}
            </View>
            <TouchableOpacity
              onPress={() => onChange(value.filter((x) => x.id !== e.id))}
              hitSlop={10}
              accessibilityLabel={tr("החזר את המניין")}
            >
              <Ionicons name="close-circle" size={22} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
        ))
      )}

      <TouchableOpacity style={st.addBtn} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <Ionicons name="close-circle-outline" size={18} color={Colors.primary} />
        <Text style={st.addBtnTxt}>{tr("בטל מניין")}</Text>
      </TouchableOpacity>

      <BottomSheetModal visible={open} onClose={() => { setOpen(false); reset(); }} title={tr("ביטול מניין")} avoidKeyboard>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm }}>
          <Text style={st.label}>{tr("אילו מניינים (אפשר כמה)")}</Text>
          {options.every((o) => o.items.length === 0) && <Text style={st.empty}>{tr("אין מניינים קבועים בלוח")}</Text>}
          {options.filter((o) => o.items.length > 0).map((o) => (
            <View key={o.key} style={{ gap: 6 }}>
              <Text style={st.group}>{o.label}</Text>
              <View style={st.chips}>
                {o.items.map((it) => {
                  const on = picked.includes(it.id);
                  return (
                    <TouchableOpacity key={it.id} style={[st.chip, on && st.chipOn]} onPress={() => toggle(it.id)}>
                      <Text style={[st.chipTxt, on && st.chipTxtOn]}>
                        {it.label}{it.days && it.days.length > 0 && it.days.length < 7 ? ` · ${formatDays(it.days)}` : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))}

          <Text style={st.label}>{tr("באילו תאריכים")}</Text>
          <MultiDateCalendar value={dates} onChange={setDates} color={Colors.primary} initialMode="gregorian" />

          <Text style={st.label}>{tr("סיבה (יוצג למתפללים)")}</Text>
          <TextInput
            style={st.input}
            value={reason}
            onChangeText={setReason}
            placeholder={tr("למשל: טיול בית הכנסת")}
            placeholderTextColor={Colors.textMuted}
            maxLength={60}
          />

          <TouchableOpacity
            style={[st.saveBtn, (dates.length === 0 || picked.length === 0) && { opacity: 0.4 }]}
            disabled={dates.length === 0 || picked.length === 0}
            onPress={save}
          >
            <Text style={st.saveBtnTxt}>{tr("בטל")}</Text>
          </TouchableOpacity>
        </ScrollView>
      </BottomSheetModal>
    </View>
  );
}

const st = StyleSheet.create({
  empty: { fontSize: 13, color: Colors.textMuted, marginBottom: Spacing.sm },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  rowTitle: { fontSize: 14, fontWeight: '700', color: Colors.text },
  rowSub: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, alignSelf: 'flex-start' },
  addBtnTxt: { fontSize: 14, fontWeight: '700', color: Colors.primary },
  group: { fontSize: 13, fontWeight: '700', color: Colors.primary },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt: { fontSize: 13, fontWeight: '600', color: Colors.text },
  chipTxtOn: { color: '#fff' },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: Colors.text, textAlign: 'auto',
  },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', marginTop: Spacing.md },
  saveBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
