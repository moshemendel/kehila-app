import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { AppAlert as Alert } from './AppAlert';

import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { DayKey, HoursBlock, HoursDayKey, HoursTiming, ZmanimAnchor } from '../types';
import { HOLIDAY_DAY_LABEL } from '../utils/yomtov';
import { formatAnchorFormula, SEASON_LABEL } from '../utils/prayerUtils';
import TimePicker from './TimePicker';
import Dropdown from './Dropdown';
import { tr } from '../i18n/tr';

const DAY_CHIPS: [DayKey, string][] = [
  ['sunday',    "א'"], ['monday',   "ב'"], ['tuesday',  "ג'"], ['wednesday', "ד'"],
  ['thursday',  "ה'"], ['friday',   "ו'"], ['saturday', "ש'"],
];

// Only offered where it makes sense (a mikveh): the evening before a Yom Tov and the one it ends.
const HOLIDAY_CHIPS: [HoursDayKey, string][] = [
  ['erevChag', HOLIDAY_DAY_LABEL.erevChag], ['motzeiChag', HOLIDAY_DAY_LABEL.motzeiChag],
];

const ANCHOR_OPTIONS: { key: ZmanimAnchor; label: string }[] = [
  { key: 'netz',         get label() { return tr("הנץ החמה"); } },
  { key: 'shkia',        get label() { return tr("שקיעה"); } },
  { key: 'tzeit',        get label() { return tr("צאת הכוכבים"); } },
  { key: 'chatzot',      get label() { return tr("חצות היום"); } },
  { key: 'plagHamincha', get label() { return tr("פלג המנחה (גר\"א)"); } },
  { key: 'plagHaminchaMga', get label() { return tr("פלג המנחה (מג\"א)"); } },
  { key: 'plagHaminchaBeforeTzet', get label() { return tr("פלג המנחה (אור החיים)"); } },
  { key: 'minchaGedola', get label() { return tr("מנחה גדולה"); } },
  { key: 'minchaKetana', get label() { return tr("מנחה קטנה"); } },
];

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The block's hours with its season, or both seasons' hours. */
function describeBlock(block: HoursBlock): string {
  if (block.winter) {
    return `${SEASON_LABEL.summer} ${formatBlockFormula(block)}\n${SEASON_LABEL.winter} ${formatBlockFormula(block.winter)}`;
  }
  const hours = formatBlockFormula(block);
  return block.season ? `${hours}\n${SEASON_LABEL[block.season]}` : hours;
}

function timingOf(b: HoursTiming): HoursTiming {
  return {
    start: b.start, end: b.end,
    startAnchor: b.startAnchor, startOffsetMin: b.startOffsetMin, startProportional: b.startProportional,
    endAnchor: b.endAnchor, endOffsetMin: b.endOffsetMin, endProportional: b.endProportional,
  };
}

/** Formula text for a whole block's two boundaries, e.g. "שקיעה -30 – 22:00". */
function formatBlockFormula(block: HoursTiming): string {
  const start = block.startAnchor ? formatAnchorFormula(block.startAnchor, block.startOffsetMin ?? 0, block.startProportional) : block.start;
  const end   = block.endAnchor   ? formatAnchorFormula(block.endAnchor,   block.endOffsetMin ?? 0,   block.endProportional)   : block.end;
  return `${start}–${end}`;
}

// ─── One boundary (start or end): fixed clock time, or anchor + offset ───────
function BoundaryEditor({
  label, time, anchor, offsetMin, proportional, onSetFixed, onSetAnchor, onSetOffset, onSetProportional,
}: {
  label: string;
  time: string;
  anchor?: ZmanimAnchor;
  offsetMin?: number;
  proportional?: boolean;
  onSetFixed: (time: string) => void;
  onSetAnchor: (anchor: ZmanimAnchor) => void;
  onSetOffset: (offsetMin: number) => void;
  onSetProportional: (proportional: boolean) => void;
}) {
  const isAnchor = !!anchor;
  const anchorLabel = anchor ? (ANCHOR_OPTIONS.find((a) => a.key === anchor)?.label ?? anchor) : '';

  return (
    <View style={s.boundary}>
      <Text style={s.draftLabel}>{label}</Text>

      <View style={s.modeRow}>
        <TouchableOpacity
          style={[s.modeBtn, !isAnchor && s.modeBtnOn]}
          onPress={() => onSetFixed(time || '18:00')}
        >
          <Text style={[s.modeBtnTxt, !isAnchor && s.modeBtnTxtOn]}>{tr("שעה קבועה")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.modeBtn, isAnchor && s.modeBtnOn]}
          onPress={() => onSetAnchor(anchor ?? 'shkia')}
        >
          <Text style={[s.modeBtnTxt, isAnchor && s.modeBtnTxtOn]}>{tr("זמן יחסי")}</Text>
        </TouchableOpacity>
      </View>

      {!isAnchor ? (
        <TimePicker compact value={time} onChange={onSetFixed} />
      ) : (
        <View style={{ gap: 6 }}>
          <Dropdown
            value={anchorLabel}
            placeholder={tr("בחר עוגן")}
            options={ANCHOR_OPTIONS.map((a) => a.label)}
            onSelect={(label) => {
              const picked = ANCHOR_OPTIONS.find((a) => a.label === label);
              if (picked) onSetAnchor(picked.key);
            }}
          />

          <View style={s.offsetRow}>
            <TouchableOpacity style={s.offsetBtn} onPress={() => onSetOffset((offsetMin ?? 0) - 5)} hitSlop={HIT_SLOP}>
              <Text style={s.offsetBtnTxt}>-5</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.offsetBtn} onPress={() => onSetOffset((offsetMin ?? 0) - 1)} hitSlop={HIT_SLOP}>
              <Text style={s.offsetBtnTxt}>-1</Text>
            </TouchableOpacity>
            <Text style={s.offsetValue}>{(offsetMin ?? 0) > 0 ? `+${offsetMin}` : (offsetMin ?? 0)}</Text>
            <TouchableOpacity style={s.offsetBtn} onPress={() => onSetOffset((offsetMin ?? 0) + 1)} hitSlop={HIT_SLOP}>
              <Text style={s.offsetBtnTxt}>+1</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.offsetBtn} onPress={() => onSetOffset((offsetMin ?? 0) + 5)} hitSlop={HIT_SLOP}>
              <Text style={s.offsetBtnTxt}>+5</Text>
            </TouchableOpacity>
          </View>

          <View style={s.modeRow}>
            <TouchableOpacity style={[s.modeBtn, !proportional && s.modeBtnOn]} onPress={() => onSetProportional(false)}>
              <Text style={[s.modeBtnTxt, !proportional && s.modeBtnTxtOn]}>{tr("דקות שוות")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.modeBtn, !!proportional && s.modeBtnOn]} onPress={() => onSetProportional(true)}>
              <Text style={[s.modeBtnTxt, !!proportional && s.modeBtnTxtOn]}>{tr("דקות זמניות")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

export interface HoursScheduleEditorProps {
  value: HoursBlock[];
  onChange: (blocks: HoursBlock[]) => void;
  /** Offer separate summer / winter-clock hours. */
  seasons?: boolean;
  /** Offer "ערב יו\"ט" and "מוצאי יו\"ט" next to the weekdays. */
  holidays?: boolean;
}

// Flexible opening-hours editor: each block is a time range applied to
// whichever days the manager picks — not fixed day groups, since one mikveh
// might have Sunday open late and another might have Sunday closed. Each
// boundary (start/end) can independently be a fixed clock time or relative
// to a halachic anchor (e.g. "30 min before sunset"), mirroring the anchor
// model already used for synagogue prayer times.
export default function HoursScheduleEditor({ value, onChange, seasons, holidays }: HoursScheduleEditorProps) {
  const dayChips: [HoursDayKey, string][] = holidays ? [...DAY_CHIPS, ...HOLIDAY_CHIPS] : DAY_CHIPS;
  const [draft, setDraft] = useState<HoursBlock | null>(null);
  const [side, setSide] = useState<'summer' | 'winter'>('summer');
  // The hours the two boundary editors show and change.
  const timing = draft ? (side === 'winter' && draft.winter ? draft.winter : draft) : null;

  function setTiming(patch: Partial<HoursTiming>) {
    setDraft((d) => {
      if (!d) return d;
      return side === 'winter' && d.winter ? { ...d, winter: { ...d.winter, ...patch } } : { ...d, ...patch };
    });
  }

  function editBlock(block: HoursBlock | null) {
    setSide('summer');
    setDraft(block);
  }

  function pickSeason(key: 'all' | 'summer' | 'winter' | 'split') {
    if (!draft) return;
    setSide('summer');
    if (key === 'split') setDraft({ ...draft, season: undefined, winter: draft.winter ?? timingOf(draft) });
    else setDraft({ ...draft, season: key === 'all' ? undefined : key, winter: undefined });
  }

  function openNew() {
    editBlock({ id: makeId(), days: [], start: '18:00', end: '22:00' });
  }

  function toggleDay(day: HoursDayKey) {
    if (!draft) return;
    setDraft({
      ...draft,
      days: draft.days.includes(day)
        ? draft.days.filter((d) => d !== day)
        : [...draft.days, day],
    });
  }

  function saveDraft() {
    if (!draft) return;
    if (draft.days.length === 0) { Alert.alert(tr("שגיאה"), tr("יש לבחור לפחות יום אחד")); return; }
    // Can't compare unresolved anchor-relative times as strings — only
    // validate ordering when both boundaries are fixed clock times.
    const badOrder = (t: HoursTiming) => !t.startAnchor && !t.endAnchor && t.start >= t.end;
    if (badOrder(draft) || (draft.winter && badOrder(draft.winter))) {
      Alert.alert(tr("שגיאה"), tr("שעת הפתיחה חייבת להיות לפני שעת הסגירה")); return;
    }
    const exists = value.some((b) => b.id === draft.id);
    onChange(exists ? value.map((b) => (b.id === draft.id ? draft : b)) : [...value, draft]);
    setDraft(null);
  }

  function deleteBlock(id: string) {
    Alert.alert(tr("מחיקת שעות פתיחה"), tr("למחוק את בלוק השעות הזה?"), [
      { text: tr("ביטול"), style: 'cancel' },
      { text: tr("מחק"), style: 'destructive', onPress: () => onChange(value.filter((b) => b.id !== id)) },
    ]);
  }

  return (
    <View>
      {value.length === 0 && !draft && (
        <Text style={s.emptyTxt}>{tr("לא הוגדרו שעות פתיחה")}</Text>
      )}

      {value.map((block) => (
        <View key={block.id} style={s.blockRow}>
          <View style={s.blockDays}>
            {dayChips.filter(([key]) => !HOLIDAY_CHIPS.some(([h]) => h === key) || block.days.includes(key)).map(([key, label]) => (
              <View key={key} style={[s.dayDot, key.endsWith('Chag') && s.dayDotWide, block.days.includes(key) && s.dayDotOn]}>
                <Text style={[s.dayDotTxt, block.days.includes(key) && s.dayDotTxtOn]}>{tr(label)}</Text>
              </View>
            ))}
          </View>
          <Text style={s.blockHours}>{describeBlock(block)}</Text>
          <TouchableOpacity onPress={() => editBlock({ ...block })} hitSlop={HIT_SLOP} style={s.blockBtn}>
            <Ionicons name="pencil-outline" size={16} color={Colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => deleteBlock(block.id)} hitSlop={HIT_SLOP} style={s.blockBtn}>
            <Ionicons name="trash-outline" size={16} color={Colors.danger} />
          </TouchableOpacity>
        </View>
      ))}

      {draft ? (
        <View style={s.draftCard}>
          <Text style={s.draftLabel}>{tr("ימים")}</Text>
          <View style={s.draftDaysRow}>
            {dayChips.map(([key, label]) => {
              const active = draft.days.includes(key);
              return (
                <TouchableOpacity
                  key={key}
                  style={[s.dayChip, key.endsWith('Chag') && s.dayChipWide, active && s.dayChipOn]}
                  onPress={() => toggleDay(key)}
                  activeOpacity={0.75}
                >
                  <Text style={[s.dayChipTxt, active && s.dayChipTxtOn]}>{tr(label)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {seasons && (
            <>
              <Text style={s.draftLabel}>{tr("באיזו עונה")}</Text>
              <View style={s.modeRow}>
                {([
                  { key: 'all', label: tr("כל השנה"), active: !draft.winter && !draft.season },
                  { key: 'summer', label: tr("קיץ בלבד"), active: !draft.winter && draft.season === 'summer' },
                  { key: 'winter', label: tr("חורף בלבד"), active: !draft.winter && draft.season === 'winter' },
                  { key: 'split', label: tr("שונה בקיץ ובחורף"), active: !!draft.winter },
                ] as const).map(({ key, label, active }) => (
                  <TouchableOpacity key={key} style={[s.modeBtn, active && s.modeBtnOn]} onPress={() => pickSeason(key)}>
                    <Text style={[s.modeBtnTxt, active && s.modeBtnTxtOn, { textAlign: 'center' }]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {draft.winter && (
                <View style={s.modeRow}>
                  {(['summer', 'winter'] as const).map((k) => (
                    <TouchableOpacity key={k} style={[s.modeBtn, side === k && s.modeBtnOn]} onPress={() => setSide(k)}>
                      <Text style={[s.modeBtnTxt, side === k && s.modeBtnTxtOn]}>{SEASON_LABEL[k]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </>
          )}

          <BoundaryEditor
            key={`start-${side}`}
            label={tr("פתיחה")}
            time={timing!.start}
            anchor={timing!.startAnchor}
            offsetMin={timing!.startOffsetMin}
            proportional={timing!.startProportional}
            onSetFixed={(t) => setTiming({ start: t, startAnchor: undefined, startOffsetMin: undefined, startProportional: undefined })}
            onSetAnchor={(a) => setTiming({ start: '', startAnchor: a, startOffsetMin: timing!.startOffsetMin ?? 0 })}
            onSetOffset={(o) => setTiming({ startOffsetMin: o })}
            onSetProportional={(p) => setTiming({ startProportional: p })}
          />

          <BoundaryEditor
            key={`end-${side}`}
            label={tr("סגירה")}
            time={timing!.end}
            anchor={timing!.endAnchor}
            offsetMin={timing!.endOffsetMin}
            proportional={timing!.endProportional}
            onSetFixed={(t) => setTiming({ end: t, endAnchor: undefined, endOffsetMin: undefined, endProportional: undefined })}
            onSetAnchor={(a) => setTiming({ end: '', endAnchor: a, endOffsetMin: timing!.endOffsetMin ?? 0 })}
            onSetOffset={(o) => setTiming({ endOffsetMin: o })}
            onSetProportional={(p) => setTiming({ endProportional: p })}
          />

          <View style={s.draftActions}>
            <TouchableOpacity style={s.draftCancelBtn} onPress={() => setDraft(null)}>
              <Text style={s.draftCancelTxt}>{tr("ביטול")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.draftSaveBtn} onPress={saveDraft}>
              <Text style={s.draftSaveTxt}>{tr("שמור")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={s.addBtn} onPress={openNew}>
          <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
          <Text style={s.addBtnTxt}>{tr("הוסף שעות פתיחה")}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  emptyTxt: { fontSize: 13, color: Colors.textMuted, paddingVertical: 8, textAlign: 'center' },

  blockRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  blockDays: { flexDirection: 'row', gap: 3 },
  dayDot: {
    width: 20, height: 20, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border,
  },
  dayDotWide:  { width: undefined, paddingHorizontal: 6 },
  dayDotOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dayDotTxt:   { fontSize: 9, fontWeight: '700', color: Colors.textMuted },
  dayDotTxtOn: { color: Colors.white },
  blockHours:  { flex: 1, fontSize: 14, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  blockBtn:    { padding: 2 },

  draftCard: {
    backgroundColor: Colors.background, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: Colors.primary + '40',
    padding: Spacing.sm, marginVertical: 6, gap: 8,
  },
  draftLabel: { fontSize: 11, color: Colors.textMuted, fontWeight: '600' },
  draftDaysRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  dayChip: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  dayChipWide: { width: undefined, paddingHorizontal: 12 },
  dayChipOn:   { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dayChipTxt:  { fontSize: 12, fontWeight: '700', color: Colors.textSecondary },
  dayChipTxtOn:{ color: Colors.white },

  // ── Boundary (start/end) editor ──────────────────────────────────────────
  boundary: { gap: 4 },
  modeRow: { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.primary, overflow: 'hidden' },
  modeBtn: { flex: 1, paddingVertical: 7, alignItems: 'center' },
  modeBtnOn: { backgroundColor: Colors.primary },
  modeBtnTxt: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  modeBtnTxtOn: { color: Colors.white },


  offsetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  offsetBtn: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.cardBackground,
  },
  offsetBtnTxt: { fontSize: 12, fontWeight: '700', color: Colors.textSecondary },
  offsetValue: { fontSize: 15, fontWeight: '800', color: Colors.text, minWidth: 36, textAlign: 'center' },

  draftActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  draftCancelBtn: {
    flex: 1, paddingVertical: 10, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center',
  },
  draftCancelTxt: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  draftSaveBtn:   { flex: 1, paddingVertical: 10, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  draftSaveTxt:   { fontSize: 13, fontWeight: '700', color: Colors.white },

  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, marginTop: 4,
    borderWidth: 1.5, borderStyle: 'dashed',
    borderColor: Colors.primary + '60', borderRadius: Radius.md,
  },
  addBtnTxt: { fontSize: 14, color: Colors.primary, fontWeight: '600' },
});
