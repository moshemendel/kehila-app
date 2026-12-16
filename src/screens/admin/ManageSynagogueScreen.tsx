import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import { rawOf } from '../../i18n/localize';
import {
  View, Text, ScrollView, StyleSheet,
  TextInput, TouchableOpacity, ActivityIndicator, Switch,
  KeyboardAvoidingView, Platform, Modal,
  LayoutChangeEvent, NativeSyntheticEvent, NativeScrollEvent,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BottomSheetModal from '../../components/BottomSheetModal';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useNavigation, useRoute, usePreventRemove } from '@react-navigation/native';
import { useCityId } from '../../hooks/useCityId';
import { useAuth } from '../../context/AuthContext';
import { useNusachOptions } from '../../hooks/useNusachOptions';
import { useNeighborhoodOptions } from '../../hooks/useNeighborhoodOptions';
import NeighborhoodPickerModal from '../../components/NeighborhoodPickerModal';
import Dropdown from '../../components/Dropdown';
import AddressField from '../../components/AddressField';
import SynagogueHallEditor, { HallSaver } from '../../components/SynagogueHallEditor';
import { deleteHall } from '../../services/halls';
import { updateSynagogue, addSynagogue, deleteSynagogue } from '../../services/synagogues';
import { submitPendingEvent } from '../../services/pendingEvents';
import { Synagogue, PrayerTimeSlot, SeasonTiming, ZmanimAnchor, Shiur, ShiurAudience, StudyFramework, StudyFrameworkKind, StudyFrameworkAudience, EventCategory, SynagogueAnnouncement } from '../../types';
import { SHIUR_TOPICS, AUDIENCE_LABEL, shiurRuleLabel, FRAMEWORK_KIND_LABEL, FRAMEWORK_AUDIENCE_LABEL } from '../../utils/shiurim';
import { gabbaimOf } from '../../utils/synagogueContacts';
import LocationEditModal from '../../components/LocationEditModal';
import AddItemModal from '../../components/AddItemModal';
import ImageGalleryEditor from '../../components/ImageGalleryEditor';
import MoodCropField from '../../components/MoodCropField';
import TimePicker from '../../components/TimePicker';
import MultiDateCalendar from '../../components/MultiDateCalendar';
import ScheduleExceptionsEditor from '../../components/ScheduleExceptionsEditor';
import { synagogueSelichotStart } from '../../utils/selichot';
import ZmanimMethodEditor from '../../components/ZmanimMethodEditor';
import { useCity } from '../../hooks/useCity';
import { useAreas } from '../../hooks/useAreas';
import { cityZmanimSettings, zmanimPoint } from '../../utils/zmanimProfile';
import { presetByKey } from '../../utils/zmanim';
import { splitAnnouncements } from '../../utils/synagogueAnnouncements';
import { managesContent, rolesOf } from '../../utils/roles';
import { getUsersByHomeCity } from '../../services/users';
import { formSnapshot } from '../../utils/formSnapshot';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GabbaiHelperCard, GuideTip, GuideKey } from '../../components/GabbaiHelper';
import { SEASON_LABEL, describeAnchor } from '../../utils/prayerUtils';

// ─── Constants ────────────────────────────────────────────────────────────────

// Days א–ו only (Shabbat is a separate schedule, not a weekday slot)
const DAYS = [
  { num: 1, label: 'א' }, { num: 2, label: 'ב' }, { num: 3, label: 'ג' },
  { num: 4, label: 'ד' }, { num: 5, label: 'ה' }, { num: 6, label: 'ו' },
];
// Days א–ש — for shiurim which can be on Shabbat too
const DAYS_ALL = [
  { num: 1, label: 'א' }, { num: 2, label: 'ב' }, { num: 3, label: 'ג' },
  { num: 4, label: 'ד' }, { num: 5, label: 'ה' }, { num: 6, label: 'ו' }, { num: 7, label: 'ש' },
];

const PRAYER_TYPES = [
  { key: 'shacharit' as const, label: 'שחרית',  color: Colors.shacharit },
  { key: 'mincha'    as const, label: 'מנחה',   color: Colors.primary },
  { key: 'maariv'   as const, label: 'ערבית',  color: Colors.maariv },
  { key: 'selichot' as const, label: 'סליחות', color: Colors.goldDeep },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** "16/08" — short civil date for the editor's notes. */
function formatDayMonth(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}


function isValidTime(t: string): boolean {
  const [hPart = '', mPart = ''] = t.split(':');
  const h = parseInt(hPart, 10);
  const m = parseInt(mPart, 10);
  return !isNaN(h) && !isNaN(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59 && mPart.length === 2;
}

type ShabbatKey = 'minchaFriday' | 'shacharit' | 'mincha' | 'maariv';
const SHABBAT_PRAYER_TYPES: { key: ShabbatKey; label: string; color: string }[] = [
  { key: 'minchaFriday', label: 'מנחה ע"ש', color: Colors.events },
  { key: 'shacharit',    label: 'שחרית',     color: Colors.shacharit },
  { key: 'mincha',       label: 'מנחה',      color: Colors.primary },
  { key: 'maariv',       label: 'ערבית',     color: Colors.maariv },
];

// ─── Relative time anchors ────────────────────────────────────────────────────
const ANCHOR_OPTIONS: { key: ZmanimAnchor; label: string }[] = [
  { key: 'netz',         label: 'הנץ' },
  { key: 'shkia',        label: 'שקיעה' },
  { key: 'tzeit',        label: 'צאת הכוכבים' },
  { key: 'chatzot',      label: 'חצות' },
  { key: 'plagHamincha', label: 'פלג המנחה (גר"א)' },
  { key: 'plagHaminchaMga', label: 'פלג המנחה (מג"א)' },
  { key: 'plagHaminchaBeforeTzet', label: 'פלג המנחה (אור החיים)' },
  { key: 'minchaGedola', label: 'מנחה גדולה' },
  { key: 'minchaKetana', label: 'מנחה קטנה' },
];

const ANCHOR_SHORT: Record<ZmanimAnchor, string> = {
  netz: 'הנץ', shkia: 'שקיעה', tzeit: 'צאת הכוכבים', chatzot: 'חצות',
  plagHamincha: 'פלג', plagHaminchaMga: 'פלג מג"א', plagHaminchaBeforeTzet: 'פלג א"ח', minchaGedola: 'מנחה גד׳', minchaKetana: 'מנחה קט׳',
};

function formatSlotLabel(slot: PrayerTimeSlot): string {
  if (!slot.anchor) return slot.time || '—';
  const anchor = ANCHOR_SHORT[slot.anchor] ?? slot.anchor;
  if (!slot.offsetMin || slot.offsetMin === 0) return anchor;
  const sign = slot.offsetMin > 0 ? '+' : '';
  const suffix = slot.proportional ? 'ז׳' : '׳';
  return `${anchor} ${sign}${slot.offsetMin}${suffix}`;
}

/** One side of a slot's timing while it is being edited. */
interface SlotTimingDraft { time: string; relative: boolean; anchor?: ZmanimAnchor; offset: number; proportional: boolean }
const timingToDraft = (t: SeasonTiming): SlotTimingDraft => ({
  time: t.time ?? '', relative: !!t.anchor, anchor: t.anchor, offset: t.offsetMin ?? 0, proportional: t.proportional ?? false,
});

// ─── Slot edit bottom-sheet modal ────────────────────────────────────────────
const EMPTY_WEEKDAY_SLOT: PrayerTimeSlot = { time: '', days: [1, 2, 3, 4, 5, 6] };
const EMPTY_SHABBAT_SLOT: PrayerTimeSlot = { time: '' };

type PrayerKey = 'shacharit' | 'mincha' | 'maariv' | 'selichot';

function SlotEditModal({ visible, slot, prayerType: initialType, showTypeSelector = false, typeOptions, hideDays = false, isNew, selichotCustom, onSave, onDelete, onClose }: {
  visible: boolean;
  slot: PrayerTimeSlot;
  prayerType: string;
  showTypeSelector?: boolean;
  typeOptions?: { key: string; label: string; color: string }[];
  hideDays?: boolean;
  /** This shul's selichot custom, so the note can state the actual start date. */
  selichotCustom?: 'sephardi' | 'ashkenazi';
  isNew: boolean;
  onSave: (s: PrayerTimeSlot, type: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [draft,             setDraft]             = useState<PrayerTimeSlot>(slot);
  const [draftType,         setDraftType]         = useState<string>(initialType);
  const [isRelative,        setIsRelative]        = useState<boolean>(!!slot.anchor);
  const [draftAnchor,       setDraftAnchor]       = useState<ZmanimAnchor | undefined>(slot.anchor);
  const [draftOffset,       setDraftOffset]       = useState<number>(slot.offsetMin ?? 0);
  const [draftProportional, setDraftProportional] = useState<boolean>(slot.proportional ?? false);
  // One-off slots (e.g. the first night of selichot, which runs later than the
  // rest of the season) — a weekly `days` pattern would repeat them all season.
  const [isDated,           setIsDated]           = useState<boolean>(slot.dates !== undefined);
  // A minyan whose time differs in summer and winter is ONE entry with two
  // timings. The fields above edit whichever side `side` names; the other
  // side waits in `otherTiming`.
  const [split,       setSplit]       = useState<boolean>(!!slot.winter);
  const [side,        setSide]        = useState<'summer' | 'winter'>('summer');
  const [otherTiming, setOtherTiming] = useState<SlotTimingDraft | undefined>(slot.winter ? timingToDraft(slot.winter) : undefined);
  const resolvedTypeOptions = typeOptions ?? PRAYER_TYPES;

  useEffect(() => {
    if (visible) {
      setDraft(slot);
      setDraftType(initialType);
      setIsRelative(!!slot.anchor);
      setDraftAnchor(slot.anchor);
      setDraftOffset(slot.offsetMin ?? 0);
      setDraftProportional(slot.proportional ?? false);
      setIsDated(slot.dates !== undefined);
      setSplit(!!slot.winter);
      setSide('summer');
      setOtherTiming(slot.winter ? timingToDraft(slot.winter) : undefined);
    }
  }, [visible]);

  const currentTiming = (): SlotTimingDraft => ({
    time: draft.time, relative: isRelative, anchor: draftAnchor, offset: draftOffset, proportional: draftProportional,
  });
  function loadTiming(t: SlotTimingDraft) {
    setIsRelative(t.relative); setDraftAnchor(t.anchor); setDraftOffset(t.offset); setDraftProportional(t.proportional);
    setDraft((d) => ({ ...d, time: t.time }));
  }
  function pickSeason(key: 'all' | 'summer' | 'winter' | 'split') {
    if (key === 'split') {
      if (split) return;
      setSplit(true); setSide('summer'); setOtherTiming(currentTiming());
      setDraft((d) => ({ ...d, season: undefined }));
      return;
    }
    setSplit(false); setSide('summer'); setOtherTiming(undefined);
    setDraft((d) => ({ ...d, season: key === 'all' ? undefined : key }));
  }
  function switchSide(next: 'summer' | 'winter') {
    if (next === side) return;
    const cur = currentTiming();
    loadTiming(otherTiming ?? cur);
    setOtherTiming(cur);
    setSide(next);
  }

  function toggleDay(day: number) {
    const days = draft.days ?? [];
    const next = days.includes(day)
      ? days.filter((d) => d !== day)
      : [...days, day].sort((a, b) => a - b);
    setDraft({ ...draft, days: next });
  }

  /** A slot is either a weekly pattern or a list of dates — never both. */
  function withRecurrence(sl: PrayerTimeSlot): PrayerTimeSlot {
    return isDated
      ? { ...sl, days: undefined, dates: sl.dates ?? [] }
      : { ...sl, dates: undefined };
  }

  /** Checks one timing and turns it into what gets stored; null (after an alert) if unusable. */
  function toTiming(t: SlotTimingDraft, name: string): SeasonTiming | null {
    if (t.relative) {
      if (!t.anchor) { Alert.alert('שגיאה', `יש לבחור עוגן זמן${name}`); return null; }
      return { time: '', anchor: t.anchor, offsetMin: t.offset, proportional: t.proportional || undefined };
    }
    if (!isValidTime(t.time)) {
      Alert.alert('שגיאה', name ? `יש להזין שעה תקינה${name}` : 'יש להזין שעה תקינה (לדוגמה: 07:30)');
      return null;
    }
    const [h, m] = t.time.split(':');
    return { time: `${h.padStart(2, '0')}:${m}` };
  }

  function handleSave() {
    if (isDated && !(draft.dates ?? []).length) {
      Alert.alert('שגיאה', 'יש לבחור לפחות תאריך אחד');
      return;
    }
    const cur = currentTiming();
    const summerSide = side === 'summer' ? cur : (otherTiming ?? cur);
    const winterSide = side === 'summer' ? (otherTiming ?? cur) : cur;
    const summer = toTiming(split ? summerSide : cur, split ? ' לקיץ' : '');
    if (!summer) return;
    const winter = split ? toTiming(winterSide, ' לחורף') : undefined;
    if (split && !winter) return;
    onSave(withRecurrence({
      ...draft, time: summer.time, anchor: summer.anchor, offsetMin: summer.offsetMin, proportional: summer.proportional,
      winter: winter ?? undefined, season: split ? undefined : draft.season,
      // Merging is only meaningful for a sunrise minyan.
      mergeNearby: summer.anchor === 'netz' || winter?.anchor === 'netz' ? draft.mergeNearby : undefined,
    }), draftType);
    onClose();
  }

  function handleDelete() {
    Alert.alert('מחיקת זמן', 'למחוק זמן זה?', [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => { onDelete(); onClose(); } },
    ]);
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      dimOpacity={0.45}
      sheetStyle={sm.sheetPad}
      avoidKeyboard
      header={
        <View style={sm.header}>
          <Text style={sm.title}>{isNew ? 'הוסף זמן תפילה' : 'עריכת זמן'}</Text>
          
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={22} color={Colors.textSecondary} />
          </TouchableOpacity>
          
        </View>
      }
    >

          <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

          {/* Prayer type selector (add mode only) */}
          {showTypeSelector && (
            <>
              <Text style={sm.label}>סוג תפילה</Text>
              <View style={sm.typeRow}>
                {resolvedTypeOptions.map(({ key, label, color }) => {
                  const active = draftType === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[sm.typeChip, active && { borderColor: color, backgroundColor: color + '18' }]}
                      onPress={() => setDraftType(key)}
                    >
                      <Text style={[sm.typeChipTxt, active && { color }]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {/* Selichot are seasonal, unlike the other types — say so here, or
                  a gabbai saves times, sees nothing in the app, and assumes the
                  save failed. */}
              {draftType === 'selichot' && (() => {
                // State the real date, not just "in season" — a gabbai who picks
                // the Ashkenazi custom in mid-Elul otherwise enters times, sees
                // nothing for three weeks, and assumes it is broken.
                const start = synagogueSelichotStart({ selichotCustom });
                return (
                  <View style={sm.seasonNote}>
                    <Ionicons name="information-circle-outline" size={15} color={Colors.gold} />
                    <Text style={sm.seasonNoteTxt}>
                      {start
                        ? `מניין הסליחות יוצג למתפללים החל מ-${formatDayMonth(start)} (לפי מנהג ${
                            selichotCustom === 'ashkenazi' ? 'אשכנז' : 'ספרד'
                          }) ועד ערב יום כיפור, ולא בשבתות ובראש השנה.`
                        : 'מניין הסליחות יוצג למתפללים רק בתקופת הסליחות, ולא בשבתות ובראש השנה.'}
                    </Text>
                  </View>
                );
              })()}
            </>
          )}
                                  <Text style={sm.hint}>
                    לתפילה שאחרי חצות — בחר את התאריך של הבוקר
                    שאחריה (למשל מוצ״ש 00:30 = יום ראשון).
                  </Text>
          {/* Season — one entry holds a summer and a winter time, so a minyan that
              moves with the clock change is entered once. */}
          <Text style={sm.label}>באיזו עונה</Text>
          <View style={sm.modeRow}>
            {([
              { key: 'all', label: 'כל השנה', active: !split && !draft.season },
              { key: 'summer', label: 'קיץ בלבד', active: !split && draft.season === 'summer' },
              { key: 'winter', label: 'חורף בלבד', active: !split && draft.season === 'winter' },
              { key: 'split', label: 'שונה בקיץ ובחורף', active: split },
            ] as const).map(({ key, label, active }) => (
              <TouchableOpacity key={key} style={[sm.modeBtn, active && sm.modeBtnActive]} onPress={() => pickSeason(key)}>
                <Text style={[sm.modeBtnTxt, active && sm.modeBtnTxtActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {split && (
            <>
              <Text style={sm.hint}>מלאו את הזמן של כל עונה בנפרד — המעבר בין הלשוניות שומר את מה שהוזן.</Text>
              <View style={sm.modeRow}>
                {(['summer', 'winter'] as const).map((k) => (
                  <TouchableOpacity key={k} style={[sm.modeBtn, side === k && sm.modeBtnActive]} onPress={() => switchSide(k)}>
                    <Text style={[sm.modeBtnTxt, side === k && sm.modeBtnTxtActive]}>{k === 'summer' ? 'שעון קיץ' : 'שעון חורף'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {/* Mode toggle — fixed vs relative */}
          <View style={sm.modeRow}>
            <TouchableOpacity
              style={[sm.modeBtn, !isRelative && sm.modeBtnActive]}
              onPress={() => setIsRelative(false)}
            >
              <Text style={[sm.modeBtnTxt, !isRelative && sm.modeBtnTxtActive]}>שעה קבועה</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[sm.modeBtn, isRelative && sm.modeBtnActive]}
              onPress={() => setIsRelative(true)}
            >
              <Text style={[sm.modeBtnTxt, isRelative && sm.modeBtnTxtActive]}>זמן יחסי</Text>
            </TouchableOpacity>
          </View>

          {isRelative ? (
            <>
              {/* Anchor picker — dropdown */}
              <Text style={sm.label}>עוגן</Text>
              <Dropdown
                value={ANCHOR_OPTIONS.find((a) => a.key === draftAnchor)?.label}
                placeholder="בחר עוגן"
                options={ANCHOR_OPTIONS.map((a) => a.label)}
                onSelect={(label) => {
                  const picked = ANCHOR_OPTIONS.find((a) => a.label === label);
                  if (picked) setDraftAnchor(picked.key);
                }}
              />

              {/* Offset stepper */}
              <Text style={sm.label}>הזזה (דקות)</Text>
              <View style={sm.offsetRow}>
                <TouchableOpacity
                  style={sm.stepBtn}
                  onPress={() => setDraftOffset((v) => v - 5)}
                >
                  <Ionicons name="remove" size={20} color={Colors.text} />
                </TouchableOpacity>
                <TouchableOpacity style={sm.stepBtn} onPress={() => setDraftOffset((v) => v - 1)}>
                  <Text style={sm.stepSmall}>-1</Text>
                </TouchableOpacity>
                <Text style={sm.offsetVal}>
                  {draftOffset > 0 ? `+${draftOffset}` : draftOffset}׳
                </Text>
                <TouchableOpacity style={sm.stepBtn} onPress={() => setDraftOffset((v) => v + 1)}>
                  <Text style={sm.stepSmall}>+1</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={sm.stepBtn}
                  onPress={() => setDraftOffset((v) => v + 5)}
                >
                  <Ionicons name="add" size={20} color={Colors.text} />
                </TouchableOpacity>
              </View>
              {/* Minute type toggle */}
              <Text style={[sm.label, { marginTop: 12 }]}>סוג דקות</Text>
              <View style={sm.modeRow}>
                <TouchableOpacity
                  style={[sm.modeBtn, !draftProportional && sm.modeBtnActive]}
                  onPress={() => setDraftProportional(false)}
                >
                  <Text style={[sm.modeBtnTxt, !draftProportional && sm.modeBtnTxtActive]}>דקות שוות</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[sm.modeBtn, draftProportional && sm.modeBtnActive]}
                  onPress={() => setDraftProportional(true)}
                >
                  <Text style={[sm.modeBtnTxt, draftProportional && sm.modeBtnTxtActive]}>דקות זמניות</Text>
                </TouchableOpacity>
              </View>

              {/* Sunrise minyanim often coincide with a fixed-time minyan a few
                  minutes away; ask the gabbai whether they are one gathering. */}
              {draftAnchor === 'netz' && (
                <>
                  <Text style={[sm.label, { marginTop: 12 }]}>האם יש איחוד עם מניין סמוך בזמן?</Text>
                  <View style={sm.modeRow}>
                    <TouchableOpacity
                      style={[sm.modeBtn, !draft.mergeNearby && sm.modeBtnActive]}
                      onPress={() => setDraft({ ...draft, mergeNearby: undefined })}
                    >
                      <Text style={[sm.modeBtnTxt, !draft.mergeNearby && sm.modeBtnTxtActive]}>לא</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[sm.modeBtn, !!draft.mergeNearby && sm.modeBtnActive]}
                      onPress={() => setDraft({ ...draft, mergeNearby: draft.mergeNearby ?? { withinMin: 10, keep: 'netz' } })}
                    >
                      <Text style={[sm.modeBtnTxt, !!draft.mergeNearby && sm.modeBtnTxtActive]}>כן</Text>
                    </TouchableOpacity>
                  </View>
                  {draft.mergeNearby && (
                    <>
                      <Text style={sm.label}>מרווח מקסימלי לאיחוד (דקות)</Text>
                      <View style={sm.offsetRow}>
                        <TouchableOpacity
                          style={sm.stepBtn}
                          onPress={() => setDraft({ ...draft, mergeNearby: { ...draft.mergeNearby!, withinMin: Math.max(1, draft.mergeNearby!.withinMin - 1) } })}
                        >
                          <Ionicons name="remove" size={20} color={Colors.text} />
                        </TouchableOpacity>
                        <Text style={sm.offsetVal}>{draft.mergeNearby.withinMin}׳</Text>
                        <TouchableOpacity
                          style={sm.stepBtn}
                          onPress={() => setDraft({ ...draft, mergeNearby: { ...draft.mergeNearby!, withinMin: Math.min(60, draft.mergeNearby!.withinMin + 1) } })}
                        >
                          <Ionicons name="add" size={20} color={Colors.text} />
                        </TouchableOpacity>
                      </View>
                      <Text style={sm.label}>איזה מניין להציג כשהם מתאחדים</Text>
                      <View style={sm.modeRow}>
                        {([
                          { key: 'netz', label: 'מניין הנץ' },
                          { key: 'other', label: 'המניין הסמוך' },
                        ] as const).map(({ key, label }) => {
                          const on = draft.mergeNearby!.keep === key;
                          return (
                            <TouchableOpacity
                              key={key}
                              style={[sm.modeBtn, on && sm.modeBtnActive]}
                              onPress={() => setDraft({ ...draft, mergeNearby: { ...draft.mergeNearby!, keep: key } })}
                            >
                              <Text style={[sm.modeBtnTxt, on && sm.modeBtnTxtActive]}>{label}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <Text style={sm.hint}>מניינים של אותה תפילה שהזמנים שלהם צמודים עד המרווח שנבחר יוצגו כמניין אחד.</Text>
                    </>
                  )}
                </>
              )}

              {draftAnchor && (
                <Text style={sm.relativePreview}>
                  {draftOffset === 0
                    ? `בזמן ${ANCHOR_OPTIONS.find((a) => a.key === draftAnchor)?.label}`
                    : `${Math.abs(draftOffset)} ${draftProportional ? 'דקות זמניות' : 'דקות'} ${draftOffset > 0 ? 'אחרי' : 'לפני'} ${ANCHOR_OPTIONS.find((a) => a.key === draftAnchor)?.label}`}
                </Text>
              )}
            </>
          ) : (
            <>
              {/* <Text style={sm.label}>שעה</Text> */}
              <TimePicker
                value={draft.time}
                onChange={(t) => setDraft({ ...draft, time: t })}
              />
            </>
          )}

          {/* Recurrence — same segmented control as the time mode above, so the
              choice reads as a real mode switch rather than a stray toggle. */}
          {!hideDays && (
            <>
              <Text style={sm.label}>מתי מתקיים</Text>
              <View style={sm.modeRow}>
                <TouchableOpacity
                  style={[sm.modeBtn, !isDated && sm.modeBtnActive]}
                  onPress={() => setIsDated(false)}
                >
                  <Text style={[sm.modeBtnTxt, !isDated && sm.modeBtnTxtActive]}>כל שבוע</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[sm.modeBtn, isDated && sm.modeBtnActive]}
                  onPress={() => setIsDated(true)}
                >
                  <Text style={[sm.modeBtnTxt, isDated && sm.modeBtnTxtActive]}>תאריכים מסוימים</Text>
                </TouchableOpacity>
              </View>

              {isDated ? (
                <>
                  <Text style={sm.hint}>
                    המניין יתקיים רק בתאריכים שנבחרו.
                  </Text>
                  <MultiDateCalendar
                    value={draft.dates ?? []}
                    onChange={(dates) => setDraft({ ...draft, dates })}
                    color={Colors.primary}
                  />
                </>
              ) : (
                <>
                  <Text style={sm.label}>ימים</Text>
                  <View style={sm.daysRow}>
                    {DAYS.map(({ num, label }) => {
                      const active = (draft.days ?? []).includes(num);
                      return (
                        <TouchableOpacity key={num} style={[sm.dayChip, active && sm.dayChipOn]} onPress={() => toggleDay(num)}>
                          <Text style={[sm.dayChipTxt, active && sm.dayChipTxtOn]}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          )}

          {/* Note */}
          <Text style={sm.label}>הערה (אופציונלי)</Text>
          <TextInput scrollEnabled={false}
            style={sm.noteInput}
            value={draft.notes ?? ''}
            onChangeText={(v) => setDraft({ ...draft, notes: v || null })}
            placeholder="לדוגמה: ללא מוסף, בחדר הקטן..."
            placeholderTextColor={Colors.textMuted}
            textAlign="right"
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />

          </ScrollView>

          {/* Actions */}
          <View style={sm.actions}>
            {!isNew && (
              <TouchableOpacity style={sm.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                <Text style={sm.deleteTxt}>מחק</Text>
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }} />
            <TouchableOpacity style={sm.cancelBtn} onPress={onClose}>
              <Text style={sm.cancelTxt}>ביטול</Text>
            </TouchableOpacity>
            <TouchableOpacity style={sm.saveBtn} onPress={handleSave}>
              <Text style={sm.saveTxt}>שמור</Text>
            </TouchableOpacity>
          </View>
    </BottomSheetModal>
  );
}

/** "16/08 (א׳)", or "16/08 (א׳) +3" once several dates are picked — the first
 *  date plus a count, so the card stays one line but still says how many. */
function formatDateList(dates: string[]): string {
  const sorted = [...dates].sort();
  const first = new Date(sorted[0] + 'T12:00:00');
  if (Number.isNaN(first.getTime())) return sorted[0] ?? '';
  const dayLetters = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
  const p = (n: number) => String(n).padStart(2, '0');
  const head = `${p(first.getDate())}/${p(first.getMonth() + 1)} (${dayLetters[first.getDay()]}׳)`;
  return sorted.length > 1 ? `${head} +${sorted.length - 1}` : head;
}

// ─── Compact slot card ────────────────────────────────────────────────────────
function SlotCard({ slot, onPress, hideDays = false }: {
  slot: PrayerTimeSlot; onPress: () => void; hideDays?: boolean;
}) {
  const days = slot.days ?? [];
  // A one-off shows its date instead of a weekly pattern, so a gabbai can see
  // at a glance which slot is the single special night.
  //
  // hideDays is for the Shabbat board, where a day is not a property of the
  // slot: מנחה ע"ש is Friday and the rest are Shabbat, by virtue of being in
  // that schedule at all. These slots carry no `days`, and without this they
  // fell into the "no days means all week" default below and every one of them
  // was labelled א–ו. The editor already hid the day picker for them; only the
  // card was still claiming otherwise.
  const daysLabel = hideDays
    ? ''
    : slot.dates?.length
      ? formatDateList(slot.dates)
      : days.length === 0 || days.length === 6
        ? 'א–ו'
        : days.map((d) => DAYS.find((day) => day.num === d)?.label ?? '').join(' ');

  return (
    <TouchableOpacity style={sm.slotCard} onPress={onPress} activeOpacity={0.75}>
      <Text style={[sm.slotCardTime, !!slot.anchor && sm.slotCardTimeRelative]}>
        {slot.winter ? `${formatSlotLabel(slot)} · ${formatSlotLabel(slot.winter)}` : formatSlotLabel(slot)}
      </Text>
      <View style={{ flex: 1 }}>
        <Text style={sm.slotCardDays}>
          {daysLabel}{slot.winter ? `${daysLabel ? ' · ' : ''}קיץ / חורף` : slot.season ? `${daysLabel ? ' · ' : ''}${SEASON_LABEL[slot.season]}` : ''}
        </Text>
        {!!slot.notes && (
          <Text style={sm.slotCardNote} numberOfLines={1}>{slot.notes}</Text>
        )}
      </View>
      <Ionicons name="pencil-outline" size={16} color={Colors.textMuted} />
    </TouchableOpacity>
  );
}

/** What a shiur is still missing — shown as tags in the list so a gabbai sees what to fill in. */
function shiurMissing(sh: Shiur): string[] {
  const out: string[] = [];
  if (!sh.anchor && !isValidTime(sh.time ?? '')) out.push('חסר זמן — בלי זמן השיעור לא יופיע ברשימת השיעורים היומית של הציבור');
  if (!sh.rabbi?.trim()) out.push('חסר שם מוסר השיעור');
  return out;
}

// ─── Shiur edit modal ─────────────────────────────────────────────────────────
/** One side of a shiur's timing while it is being edited. */
interface ShiurTimingDraft { time: string; endTime: string; relative: boolean; anchor?: ZmanimAnchor; offset: number; proportional: boolean }
const padTime = (t: string) => { const [h, m] = t.split(':'); return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`; };

function ShiurEditModal({ visible, shiur, isNew, onSave, onDelete, onClose }: {
  visible: boolean;
  shiur: Partial<Shiur>;
  isNew: boolean;
  onSave: (s: Shiur) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [title,       setTitle]       = useState('');
  const [rabbi,       setRabbi]       = useState('');
  const [time,        setTime]        = useState('');
  const [endTime,     setEndTime]     = useState('');
  const [days,        setDays]        = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [daily,       setDaily]       = useState(false);
  const [description, setDescription] = useState('');
  const [topic,       setTopic]       = useState<string | undefined>(undefined);
  const [season,      setSeason]      = useState<Shiur['season']>(undefined);
  const [audience,    setAudience]    = useState<ShiurAudience>('all');
  // Fixed clock time, or relative to a zman (e.g. 20 min before sunset).
  const [isRelative,  setIsRelative]  = useState(false);
  const [anchor,      setAnchor]      = useState<ZmanimAnchor | undefined>(undefined);
  const [offset,      setOffset]      = useState(0);
  const [proportional, setProportional] = useState(false);
  // One entry may hold a summer and a winter timing; the fields above edit the
  // side `side` names, the other waits in `otherTiming`.
  const [split,       setSplit]       = useState(false);
  const [side,        setSide]        = useState<'summer' | 'winter'>('summer');
  const [otherTiming, setOtherTiming] = useState<ShiurTimingDraft | undefined>(undefined);

  useEffect(() => {
    if (!visible) return;
    setIsRelative(!!shiur.anchor);
    setAnchor(shiur.anchor);
    setOffset(shiur.offsetMin ?? 0);
    setProportional(shiur.proportional ?? false);
    setTopic(shiur.topic);
    setSeason(shiur.season);
    setSplit(!!shiur.winter);
    setSide('summer');
    setOtherTiming(shiur.winter ? {
      time: shiur.winter.time ?? '', endTime: shiur.winter.endTime ?? '', relative: !!shiur.winter.anchor,
      anchor: shiur.winter.anchor, offset: shiur.winter.offsetMin ?? 0, proportional: shiur.winter.proportional ?? false,
    } : undefined);
    setAudience(shiur.audience ?? 'all');
    setTitle(shiur.title ?? '');
    setRabbi(shiur.rabbi ?? '');
    setTime(shiur.time ?? '');
    setEndTime(shiur.endTime ?? '');
    const d = shiur.days;
    if (d === 'daily') { setDaily(true); setDays([1, 2, 3, 4, 5, 6, 7]); }
    else { setDaily(false); setDays(Array.isArray(d) ? d : [1, 2, 3, 4, 5, 6]); }
    setDescription(shiur.description ?? '');
  }, [visible]);

  function toggleDay(num: number) {
    setDays((prev) => prev.includes(num) ? prev.filter((d) => d !== num) : [...prev, num].sort((a, b) => a - b));
  }

  const currentTiming = (): ShiurTimingDraft => ({ time, endTime, relative: isRelative, anchor, offset, proportional });
  function loadTiming(t: ShiurTimingDraft) {
    setTime(t.time); setEndTime(t.endTime); setIsRelative(t.relative); setAnchor(t.anchor);
    setOffset(t.offset); setProportional(t.proportional);
  }
  function pickSeason(key: 'all' | 'summer' | 'winter' | 'split') {
    if (key === 'split') {
      if (split) return;
      setSplit(true); setSide('summer'); setOtherTiming(currentTiming()); setSeason(undefined);
      return;
    }
    setSplit(false); setSide('summer'); setOtherTiming(undefined); setSeason(key === 'all' ? undefined : key);
  }
  function switchSide(next: 'summer' | 'winter') {
    if (next === side) return;
    const cur = currentTiming();
    loadTiming(otherTiming ?? cur);
    setOtherTiming(cur);
    setSide(next);
  }

  /** Checks one timing and turns it into what gets stored; null (after an alert) if unusable. */
  function toTiming(t: ShiurTimingDraft, name: string): SeasonTiming | null {
    if (t.relative) {
      if (!t.anchor) { Alert.alert('שגיאה', `יש לבחור עוגן זמן${name}`); return null; }
      return { time: '', anchor: t.anchor, offsetMin: t.offset, proportional: t.proportional || undefined };
    }
    if (!isValidTime(t.time)) { Alert.alert('שגיאה', name ? `יש להזין שעה תקינה${name}` : 'יש להזין שעה תקינה (לדוגמה: 20:00)'); return null; }
    if (t.endTime && !isValidTime(t.endTime)) { Alert.alert('שגיאה', `שעת הסיום אינה תקינה${name}`); return null; }
    return { time: padTime(t.time), endTime: t.endTime ? padTime(t.endTime) : undefined };
  }

  function handleSave() {
    if (!title.trim()) { Alert.alert('שגיאה', 'יש להזין שם שיעור'); return; }
    if (!rabbi.trim()) { Alert.alert('שגיאה', 'יש להזין שם מוסר השיעור'); return; }
    const cur = currentTiming();
    // No time is allowed — the shiur still shows on the synagogue page — but the
    // city-wide list needs one, so say so before saving. (Not for a shiur with
    // separate summer and winter times: there both are required.)
    if (!split && !cur.relative && !cur.time.trim()) {
      Alert.alert(
        'השיעור יישמר בלי זמן',
        'בלי זמן, השיעור לא יוצג ברשימת השיעורים היומית שמוצגת לציבור, כי היא תלויה בזמן. הוא יוצג רק בדף בית הכנסת.\n\nאפשר לקבוע שעה קבועה, או זמן יחסי לזמן הלכתי (למשל "20 דקות אחרי השקיעה").',
        [
          { text: 'חזרה להוספת זמן', style: 'cancel' },
          { text: 'שמור בלי זמן', onPress: () => commitSave({ time: '' }, undefined) },
        ],
      );
      return;
    }
    const summerSide = side === 'summer' ? cur : (otherTiming ?? cur);
    const winterSide = side === 'summer' ? (otherTiming ?? cur) : cur;
    const summer = toTiming(split ? summerSide : cur, split ? ' לקיץ' : '');
    if (!summer) return;
    const winter = split ? toTiming(winterSide, ' לחורף') : undefined;
    if (split && !winter) return;
    commitSave(summer, winter ?? undefined);
  }

  function commitSave(summer: SeasonTiming, winter: SeasonTiming | undefined) {
    onSave({
      id:          shiur.id ?? `sh_${Date.now()}`,
      title:       title.trim(),
      rabbi:       rabbi.trim(),
      time:        summer.time,
      endTime:     summer.endTime,
      anchor:      summer.anchor,
      offsetMin:   summer.offsetMin,
      proportional: summer.proportional,
      winter,
      days:        daily ? 'daily' : days,
      description: description.trim() || undefined,
      topic,
      season:      split ? undefined : season,
      audience,
    });
    onClose();
  }

  function handleDelete() {
    Alert.alert('מחיקת שיעור', `למחוק את "${title}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => { onDelete(); onClose(); } },
    ]);
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      dimOpacity={0.45}
      sheetStyle={sm.sheetPad}
      avoidKeyboard
      header={
        <View style={sm.header}>
          <Text style={sm.title}>{isNew ? 'הוסף שיעור' : 'עריכת שיעור'}</Text>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={Colors.textSecondary} /></TouchableOpacity>
        </View>
      }
    >

          <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

          {/* Title */}
          <Text style={sm.label}>שם השיעור *</Text>
          <TextInput scrollEnabled={false}
            style={[sm.noteInput, { minHeight: undefined, paddingVertical: 10 }]}
            value={title} onChangeText={setTitle}
            placeholder="לדוגמה: גמרא מסכת ברכות"
            placeholderTextColor={Colors.textMuted} textAlign="right"
          />

          {/* Rabbi */}
          <Text style={sm.label}>מוסר השיעור *</Text>
          <TextInput scrollEnabled={false}
            style={[sm.noteInput, { minHeight: undefined, paddingVertical: 10 }]}
            value={rabbi} onChangeText={setRabbi}
            placeholder="שם הרב / המרצה"
            placeholderTextColor={Colors.textMuted} textAlign="right"
          />

          {/* Season — one entry holds a summer and a winter time */}
          <Text style={sm.label}>עונה</Text>
          <View style={sm.modeRow}>
            {([
              { key: 'all', label: 'כל השנה', active: !split && !season },
              { key: 'summer', label: 'קיץ בלבד', active: !split && season === 'summer' },
              { key: 'winter', label: 'חורף בלבד', active: !split && season === 'winter' },
              { key: 'split', label: 'שונה בקיץ ובחורף', active: split },
            ] as const).map(({ key, label, active }) => (
              <TouchableOpacity key={key} style={[sm.modeBtn, active && sm.modeBtnActive]} onPress={() => pickSeason(key)}>
                <Text style={[sm.modeBtnTxt, active && sm.modeBtnTxtActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {split && (
            <>
              <Text style={sm.hint}>מלאו את הזמן של כל עונה בנפרד — המעבר בין הלשוניות שומר את מה שהוזן.</Text>
              <View style={sm.modeRow}>
                {(['summer', 'winter'] as const).map((k) => (
                  <TouchableOpacity key={k} style={[sm.modeBtn, side === k && sm.modeBtnActive]} onPress={() => switchSide(k)}>
                    <Text style={[sm.modeBtnTxt, side === k && sm.modeBtnTxtActive]}>{k === 'summer' ? 'שעון קיץ' : 'שעון חורף'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {/* Time */}
          <Text style={sm.label}>שעה</Text>
          <View style={sm.modeRow}>
            <TouchableOpacity style={[sm.modeBtn, !isRelative && sm.modeBtnActive]} onPress={() => setIsRelative(false)}>
              <Text style={[sm.modeBtnTxt, !isRelative && sm.modeBtnTxtActive]}>שעה קבועה</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[sm.modeBtn, isRelative && sm.modeBtnActive]} onPress={() => setIsRelative(true)}>
              <Text style={[sm.modeBtnTxt, isRelative && sm.modeBtnTxtActive]}>זמן יחסי</Text>
            </TouchableOpacity>
          </View>
          {isRelative ? (
            <>
              <Text style={sm.label}>עוגן</Text>
              <Dropdown
                value={ANCHOR_OPTIONS.find((a) => a.key === anchor)?.label}
                placeholder="בחר עוגן"
                options={ANCHOR_OPTIONS.map((a) => a.label)}
                onSelect={(label) => {
                  const picked = ANCHOR_OPTIONS.find((a) => a.label === label);
                  if (picked) setAnchor(picked.key);
                }}
              />
              <Text style={sm.label}>הזזה (דקות)</Text>
              <View style={sm.offsetRow}>
                <TouchableOpacity style={sm.stepBtn} onPress={() => setOffset((v) => v - 5)}>
                  <Ionicons name="remove" size={20} color={Colors.text} />
                </TouchableOpacity>
                <TouchableOpacity style={sm.stepBtn} onPress={() => setOffset((v) => v - 1)}>
                  <Text style={sm.stepSmall}>-1</Text>
                </TouchableOpacity>
                <Text style={sm.offsetVal}>{offset > 0 ? `+${offset}` : offset}׳</Text>
                <TouchableOpacity style={sm.stepBtn} onPress={() => setOffset((v) => v + 1)}>
                  <Text style={sm.stepSmall}>+1</Text>
                </TouchableOpacity>
                <TouchableOpacity style={sm.stepBtn} onPress={() => setOffset((v) => v + 5)}>
                  <Ionicons name="add" size={20} color={Colors.text} />
                </TouchableOpacity>
              </View>
              <Text style={[sm.label, { marginTop: 12 }]}>סוג דקות</Text>
              <View style={sm.modeRow}>
                <TouchableOpacity style={[sm.modeBtn, !proportional && sm.modeBtnActive]} onPress={() => setProportional(false)}>
                  <Text style={[sm.modeBtnTxt, !proportional && sm.modeBtnTxtActive]}>דקות שוות</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[sm.modeBtn, proportional && sm.modeBtnActive]} onPress={() => setProportional(true)}>
                  <Text style={[sm.modeBtnTxt, proportional && sm.modeBtnTxtActive]}>דקות זמניות</Text>
                </TouchableOpacity>
              </View>
              {!!anchor && (
                <Text style={sm.relativePreview}>{describeAnchor(anchor, offset, proportional)}</Text>
              )}
            </>
          ) : (
            <>
              <TimePicker value={time} onChange={setTime} />
              <Text style={sm.label}>שעת סיום (לא חובה)</Text>
              <TimePicker value={endTime} onChange={setEndTime} />
            </>
          )}

          {/* Days */}
          <Text style={sm.label}>ימים</Text>
          <TouchableOpacity
            style={[sm.typeChip, { alignSelf: 'flex-start', paddingHorizontal: 16 },
              daily && { borderColor: Colors.primary, backgroundColor: Colors.primary + '18' }]}
            onPress={() => setDaily((v) => !v)}
          >
            <Text style={[sm.typeChipTxt, daily && { color: Colors.primary }]}>יומי (כל יום)</Text>
          </TouchableOpacity>
          {!daily && (
            <View style={sm.daysRow}>
              {DAYS_ALL.map(({ num, label }) => {
                const active = days.includes(num);
                return (
                  <TouchableOpacity key={num} style={[sm.dayChip, active && sm.dayChipOn]} onPress={() => toggleDay(num)}>
                    <Text style={[sm.dayChipTxt, active && sm.dayChipTxtOn]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Topic + audience — feed the city-wide Torah-classes filters */}
          <Text style={sm.label}>נושא</Text>
          {/* Wrapping row, chips at their natural width: eight topics in the
              single-line row the days use were squeezed into columns so narrow
              the labels ran vertically, one letter per line. */}
          <View style={sm.wrapRow}>
            {SHIUR_TOPICS.map((t) => {
              const active = topic === t;
              return (
                <TouchableOpacity key={t}
                  style={[sm.typeChip, { flex: 0, paddingHorizontal: 14 },
                    active && { borderColor: Colors.primary, backgroundColor: Colors.primary + '18' }]}
                  onPress={() => setTopic(active ? undefined : t)}>
                  <Text style={[sm.typeChipTxt, active && { color: Colors.primary }]}>{t}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={sm.label}>קהל יעד</Text>
          <View style={sm.daysRow}>
            {(['all', 'men', 'women', 'baalei-batim'] as ShiurAudience[]).map((a) => {
              const active = audience === a;
              return (
                <TouchableOpacity key={a}
                  style={[sm.typeChip, { paddingHorizontal: 12 },
                    active && { borderColor: Colors.primary, backgroundColor: Colors.primary + '18' }]}
                  onPress={() => setAudience(a)}>
                  <Text style={[sm.typeChipTxt, active && { color: Colors.primary }]}>{AUDIENCE_LABEL[a]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Description */}
          <Text style={sm.label}>תיאור (אופציונלי)</Text>
          <TextInput scrollEnabled={false}
            style={sm.noteInput}
            value={description} onChangeText={setDescription}
            placeholder="פרטים נוספים על השיעור..."
            placeholderTextColor={Colors.textMuted} textAlign="right"
            multiline numberOfLines={2} textAlignVertical="top"
          />

          </ScrollView>

          {/* Actions */}
          <View style={[sm.actions, { marginTop: 8 }]}>
            {!isNew && (
              <TouchableOpacity style={sm.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                <Text style={sm.deleteTxt}>מחק</Text>
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }} />
            <TouchableOpacity style={sm.cancelBtn} onPress={onClose}>
              <Text style={sm.cancelTxt}>ביטול</Text>
            </TouchableOpacity>
            <TouchableOpacity style={sm.saveBtn} onPress={handleSave}>
              <Text style={sm.saveTxt}>שמור</Text>
            </TouchableOpacity>
          </View>
    </BottomSheetModal>
  );
}

// ─── Kollel / midrashia edit modal ───────────────────────────────────────────
function FrameworkEditModal({ visible, fw, isNew, onSave, onDelete, onClose }: {
  visible: boolean;
  fw: Partial<StudyFramework>;
  isNew: boolean;
  onSave: (f: StudyFramework) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [kind,     setKind]     = useState<StudyFrameworkKind>('kollel');
  const [audience, setAudience] = useState<StudyFrameworkAudience>('baalei-batim');
  const [title,    setTitle]    = useState('');
  const [rabbi,    setRabbi]    = useState('');
  const [time,     setTime]     = useState('');
  const [endTime,  setEndTime]  = useState('');
  const [days,     setDays]     = useState<number[]>([1, 2, 3, 4, 5]);
  const [daily,    setDaily]    = useState(false);
  const [notes,    setNotes]    = useState('');

  useEffect(() => {
    if (!visible) return;
    setKind(fw.kind ?? 'kollel');
    setAudience(fw.audience ?? 'baalei-batim');
    setTitle(fw.title ?? '');
    setRabbi(fw.rabbi ?? '');
    setTime(fw.time ?? '');
    setEndTime(fw.endTime ?? '');
    setDaily(fw.days === 'daily');
    setDays(Array.isArray(fw.days) ? fw.days : [1, 2, 3, 4, 5]);
    setNotes(fw.notes ?? '');
  }, [visible]);

  const toggleDay = (n: number) =>
    setDays((prev) => prev.includes(n) ? prev.filter((d) => d !== n) : [...prev, n].sort((a, b) => a - b));

  function handleSave() {
    if (!isValidTime(time)) { Alert.alert('שגיאה', 'יש להזין שעת התחלה תקינה (לדוגמה: 09:00)'); return; }
    if (endTime && !isValidTime(endTime)) { Alert.alert('שגיאה', 'שעת הסיום אינה תקינה'); return; }
    if (!daily && days.length === 0) { Alert.alert('שגיאה', 'יש לבחור לפחות יום אחד'); return; }
    const pad = (v: string) => v.split(':').map((x) => x.padStart(2, '0')).join(':');
    onSave({
      id:       fw.id ?? `fw_${Date.now()}`,
      kind,
      audience,
      title:    title.trim() || FRAMEWORK_KIND_LABEL[kind],
      rabbi:    rabbi.trim() || undefined,
      time:     pad(time),
      endTime:  endTime ? pad(endTime) : undefined,
      days:     daily ? 'daily' : days,
      notes:    notes.trim() || undefined,
    });
    onClose();
  }

  function handleDelete() {
    Alert.alert('מחיקה', `למחוק את "${title || FRAMEWORK_KIND_LABEL[kind]}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => { onDelete(); onClose(); } },
    ]);
  }

  const chip = (active: boolean) => [sm.typeChip, { paddingHorizontal: 16 },
    active && { borderColor: Colors.primary, backgroundColor: Colors.primary + '18' }];
  const chipTxt = (active: boolean) => [sm.typeChipTxt, active && { color: Colors.primary }];

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      dimOpacity={0.45}
      sheetStyle={sm.sheetPad}
      avoidKeyboard
      header={
        <View style={sm.header}>
          <Text style={sm.title}>{isNew ? 'הוסף כולל / מדרשיה' : 'עריכה'}</Text>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={Colors.textSecondary} /></TouchableOpacity>
        </View>
      }
    >
      <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={sm.label}>סוג</Text>
        <View style={sm.daysRow}>
          {(['kollel', 'midrashia'] as StudyFrameworkKind[]).map((k) => (
            <TouchableOpacity key={k} style={chip(kind === k)} onPress={() => setKind(k)}>
              <Text style={chipTxt(kind === k)}>{FRAMEWORK_KIND_LABEL[k]}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={sm.label}>מיועד ל</Text>
        <View style={sm.daysRow}>
          {(['baalei-batim', 'avrechim', 'all'] as StudyFrameworkAudience[]).map((a) => (
            <TouchableOpacity key={a} style={chip(audience === a)} onPress={() => setAudience(a)}>
              <Text style={chipTxt(audience === a)}>{FRAMEWORK_AUDIENCE_LABEL[a]}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={sm.label}>שם (לא חובה)</Text>
        <TextInput scrollEnabled={false}
          style={[sm.noteInput, { minHeight: undefined, paddingVertical: 10 }]}
          value={title} onChangeText={setTitle}
          placeholder="לדוגמה: כולל בוקר"
          placeholderTextColor={Colors.textMuted} textAlign="right" />

        <Text style={sm.label}>רב</Text>
        <TextInput scrollEnabled={false}
          style={[sm.noteInput, { minHeight: undefined, paddingVertical: 10 }]}
          value={rabbi} onChangeText={setRabbi}
          placeholder="שם הרב / ראש הכולל"
          placeholderTextColor={Colors.textMuted} textAlign="right" />

        <Text style={sm.label}>שעת התחלה *</Text>
        <TimePicker value={time} onChange={setTime} />
        <Text style={sm.label}>שעת סיום</Text>
        <TimePicker value={endTime} onChange={setEndTime} />

        <Text style={sm.label}>ימים</Text>
        <TouchableOpacity style={[...chip(daily), { alignSelf: 'flex-start' }]} onPress={() => setDaily((v) => !v)}>
          <Text style={chipTxt(daily)}>יומי (כל יום)</Text>
        </TouchableOpacity>
        {!daily && (
          <View style={sm.daysRow}>
            {DAYS_ALL.map(({ num, label }) => {
              const active = days.includes(num);
              return (
                <TouchableOpacity key={num} style={[sm.dayChip, active && sm.dayChipOn]} onPress={() => toggleDay(num)}>
                  <Text style={[sm.dayChipTxt, active && sm.dayChipTxtOn]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <Text style={sm.label}>הערות (אופציונלי)</Text>
        <TextInput scrollEnabled={false}
          style={sm.noteInput}
          value={notes} onChangeText={setNotes}
          placeholder="למשל: אברכים זמינים ללמוד בחברותא"
          placeholderTextColor={Colors.textMuted} textAlign="right"
          multiline numberOfLines={2} textAlignVertical="top" />
      </ScrollView>

      <View style={[sm.actions, { marginTop: 8 }]}>
        {!isNew && (
          <TouchableOpacity style={sm.deleteBtn} onPress={handleDelete}>
            <Ionicons name="trash-outline" size={16} color={Colors.danger} />
            <Text style={sm.deleteTxt}>מחק</Text>
          </TouchableOpacity>
        )}
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={sm.cancelBtn} onPress={onClose}><Text style={sm.cancelTxt}>ביטול</Text></TouchableOpacity>
        <TouchableOpacity style={sm.saveBtn} onPress={handleSave}><Text style={sm.saveTxt}>שמור</Text></TouchableOpacity>
      </View>
    </BottomSheetModal>
  );
}

// ─── Prayer type block ────────────────────────────────────────────────────────
function PrayerBlock({ label, color, prayerKey, slots, onChange, hideDays = false, selichotCustom }: {
  label: string; color: string; prayerKey: string;
  slots: PrayerTimeSlot[];
  onChange: (slots: PrayerTimeSlot[]) => void;
  hideDays?: boolean;
  /** This shul's selichot custom, so the editor can state the actual start date. */
  selichotCustom?: 'sephardi' | 'ashkenazi';
}) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);

  return (
    <>
      <View style={[s.prayerBlock, { borderLeftColor: color }]}>
        <Text style={[s.prayerBlockLabel, { color }]}>{label}</Text>
        {slots.length === 0
          ? <Text style={sm.emptySlots}>אין זמנים</Text>
          : slots.map((slot, i) => (
              <SlotCard key={i} slot={slot} hideDays={hideDays} onPress={() => setEditingIdx(i)} />
            ))
        }
      </View>

      {editingIdx !== null && (
        <SlotEditModal
          visible
          slot={slots[editingIdx]}
          prayerType={prayerKey}
          hideDays={hideDays}
          selichotCustom={selichotCustom}
          isNew={false}
          onSave={(updated) => {
            onChange(slots.map((sl, j) => (j === editingIdx ? updated : sl)));
          }}
          onDelete={() => {
            onChange(slots.filter((_, j) => j !== editingIdx));
          }}
          onClose={() => setEditingIdx(null)}
        />
      )}
    </>
  );
}

// ─── Gabay "submit event for public approval" modal ──────────────────────────

const EVENT_CATEGORIES: { key: EventCategory; label: string; icon: string }[] = [
  { key: 'shiur',        label: 'שיעור',  icon: 'book-outline' },
  { key: 'community',   label: 'קהילה',  icon: 'people-outline' },
  { key: 'holiday',     label: 'חג',     icon: 'star-outline' },
  { key: 'announcement',label: 'הודעה',  icon: 'megaphone-outline' },
  { key: 'alert',       label: 'התראה',  icon: 'warning-outline' },
];

function SubmitEventModal({ visible, initial, onSave, onClose }: {
  visible: boolean;
  /** Editing an existing announcement — including a past one being recycled
   *  forward. Its id and createdAt are kept so onSave replaces it in place
   *  instead of adding a duplicate. */
  initial?: SynagogueAnnouncement | null;
  onSave: (ann: SynagogueAnnouncement, submitForApproval: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const isEdit = !!initial;
  const [title,              setTitle]              = useState('');
  const [description,        setDescription]        = useState('');
  const [category,           setCategory]           = useState<EventCategory>('announcement');
  const [location,           setLocation]           = useState('');
  const [isAlert,            setIsAlert]            = useState(false);
  const [evAudience,         setEvAudience]         = useState<ShiurAudience>('all');
  const [submitForApproval,  setSubmitForApproval]  = useState(false);
  const [startDt,     setStartDt]     = useState<Date>(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(20, 0, 0, 0); return d; });
  const [pickerOpen,  setPickerOpen]  = useState(false);
  const [androidTmp,  setAndroidTmp]  = useState<Date>(new Date());
  const [androidStep, setAndroidStep] = useState<'date' | 'time'>('date');
  const [saving,      setSaving]      = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initial) {
      // Recycling a past one forward starts from tomorrow, same default as a
      // fresh announcement — not the original (likely already-past) date,
      // which the gabay would just have to move anyway.
      const startsInPast = new Date(initial.startDate).getTime() < Date.now();
      const d = startsInPast
        ? (() => { const nd = new Date(); nd.setDate(nd.getDate() + 1); nd.setHours(20, 0, 0, 0); return nd; })()
        : new Date(initial.startDate);
      setTitle(initial.title); setDescription(initial.description); setCategory(initial.category);
      setLocation(initial.location ?? ''); setIsAlert(initial.isAlert); setSubmitForApproval(false);
      setEvAudience(initial.audience ?? 'all');
      setStartDt(d);
    } else {
      setTitle(''); setDescription(''); setCategory('announcement');
      setLocation(''); setIsAlert(false); setSubmitForApproval(false); setEvAudience('all');
      const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(20, 0, 0, 0);
      setStartDt(d);
    }
    setPickerOpen(false); setSaving(false);
  }, [visible, initial]);

  function formatDt(d: Date) {
    return d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })
      + ' · ' + d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  }

  async function handleSubmit() {
    if (!title.trim())       { Alert.alert('שגיאה', 'יש להזין כותרת'); return; }
    if (!description.trim()) { Alert.alert('שגיאה', 'יש להזין תיאור'); return; }
    setSaving(true);
    try {
      const ann: SynagogueAnnouncement = {
        // Same id on edit — it is what tells the save handler to replace the
        // entry in place rather than add a second one, and what keeps any
        // reminder a resident already set on it (SynagogueEventReminders-
        // Context keys reminders by synagogueId + announcement id) attached
        // to the recycled announcement instead of orphaning it.
        id:          initial?.id ?? `ev_${Date.now()}`,
        title:       title.trim(),
        description: description.trim(),
        category,
        startDate:   startDt.toISOString(),
        isAlert,
        audience:    evAudience,
        createdAt:   initial?.createdAt ?? new Date().toISOString(),
        // omit location entirely when empty — Firestore rejects undefined values
        ...(location.trim() ? { location: location.trim() } : {}),
      };
      await onSave(ann, submitForApproval);
      onClose();
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן לשמור את האירוע');
    } finally {
      setSaving(false);
    }
  }

  function openPicker() {
    if (Platform.OS === 'android') { setAndroidTmp(startDt); setAndroidStep('date'); setPickerOpen(true); }
    else setPickerOpen(true);
  }

  function handleAndroidChange(_: any, date?: Date) {
    if (!date) { setPickerOpen(false); return; }
    if (androidStep === 'date') {
      setAndroidTmp(date); setAndroidStep('time');
    } else {
      const merged = new Date(androidTmp);
      merged.setHours(date.getHours(), date.getMinutes(), 0, 0);
      setStartDt(merged); setPickerOpen(false); setAndroidStep('date');
    }
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      dimOpacity={0.45}
      sheetStyle={sm.sheetPad}
      avoidKeyboard
      header={
        <View style={sm.header}>
          <Text style={sm.title}>{isEdit ? 'עריכת אירוע' : 'הוספת אירוע לבית הכנסת'}</Text>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={Colors.textSecondary} /></TouchableOpacity>
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ gap: 4, paddingBottom: 24 + bottom }} keyboardShouldPersistTaps="handled">

          {/* Title */}
          <Text style={sm.label}>כותרת *</Text>
          <TextInput scrollEnabled={false}
            style={[sm.noteInput, { minHeight: undefined, paddingVertical: 10 }]}
            value={title} onChangeText={setTitle}
            placeholder="לדוגמה: שיעור גמרא שבועי"
            placeholderTextColor={Colors.textMuted} textAlign="right"
          />

          {/* Category */}
          <Text style={sm.label}>קטגוריה</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {EVENT_CATEGORIES.map(({ key, label, icon }) => {
              const active = category === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[sm.typeChip, active && { borderColor: Colors.events, backgroundColor: Colors.events + '18' }]}
                  onPress={() => setCategory(key)}
                >
                  <Ionicons name={icon as any} size={13} color={active ? Colors.events : Colors.textMuted} />
                  <Text style={[sm.typeChipTxt, active && { color: Colors.events }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Description */}
          <Text style={sm.label}>תיאור *</Text>
          <TextInput scrollEnabled={false}
            style={sm.noteInput}
            value={description} onChangeText={setDescription}
            placeholder="פרטים על האירוע..."
            placeholderTextColor={Colors.textMuted} textAlign="right"
            multiline numberOfLines={3} textAlignVertical="top"
          />

          {/* Date */}
          <Text style={sm.label}>תאריך ושעה</Text>
          {isEdit && initial && new Date(initial.startDate).getTime() < Date.now() && (
            <Text style={{ fontSize: 11, color: Colors.textMuted, marginBottom: 4, textAlign: 'right' }}>
              האירוע הזה כבר עבר — תאריך חדש יחזיר אותו לדף בית הכנסת
            </Text>
          )}
          <TouchableOpacity style={[sm.noteInput, { minHeight: undefined, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }]} onPress={openPicker}>
            <Ionicons name="calendar-outline" size={16} color={Colors.events} />
            <Text style={{ flex: 1, fontSize: 14, color: Colors.text }}>{formatDt(startDt)}</Text>
          </TouchableOpacity>
          {Platform.OS === 'ios' && pickerOpen && (
            <View>
              <DateTimePicker value={startDt} mode="datetime" display="spinner" locale="he"
                onChange={(_, d) => { if (d) setStartDt(d); }} />
              <TouchableOpacity style={[sm.saveBtn, { alignSelf: 'center', paddingHorizontal: 32, marginTop: 4 }]} onPress={() => setPickerOpen(false)}>
                <Text style={sm.saveTxt}>אישור</Text>
              </TouchableOpacity>
            </View>
          )}
          {Platform.OS === 'android' && pickerOpen && (
            <DateTimePicker
              value={androidStep === 'date' ? androidTmp : androidTmp}
              mode={androidStep}
              display="default"
              onChange={handleAndroidChange}
            />
          )}

          {/* Location */}
          <Text style={sm.label}>מיקום (אופציונלי)</Text>
          <TextInput scrollEnabled={false}
            style={[sm.noteInput, { minHeight: undefined, paddingVertical: 10 }]}
            value={location} onChangeText={setLocation}
            placeholder="כתובת / שם האולם"
            placeholderTextColor={Colors.textMuted} textAlign="right"
          />

          {/* Audience — who it is for; also who a published copy's push goes to */}
          <Text style={sm.label}>קהל יעד</Text>
          <View style={sm.daysRow}>
            {(['all', 'men', 'women'] as ShiurAudience[]).map((a) => {
              const active = evAudience === a;
              return (
                <TouchableOpacity key={a}
                  style={[sm.typeChip, { paddingHorizontal: 16 },
                    active && { borderColor: Colors.primary, backgroundColor: Colors.primary + '18' }]}
                  onPress={() => setEvAudience(a)}>
                  <Text style={[sm.typeChipTxt, active && { color: Colors.primary }]}>{AUDIENCE_LABEL[a]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Alert toggle */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
            <Text style={sm.label}>התראה דחופה</Text>
            <Switch value={isAlert} onValueChange={setIsAlert} trackColor={{ true: Colors.danger }} />
          </View>

          {/* Divider */}
          <View style={{ height: 1, backgroundColor: Colors.border, marginVertical: 4 }} />

          {/* Submit for community approval toggle */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Switch
              value={submitForApproval}
              onValueChange={setSubmitForApproval}
              trackColor={{ true: Colors.events }}
            />
            <View style={{ flex: 1 }}>
              <Text style={[sm.label, { marginBottom: 2 }]}>הגש לפרסום קהילתי</Text>
              <Text style={{ fontSize: 11, color: Colors.textMuted, lineHeight: 16 }}>
                {submitForApproval
                  ? 'האירוע יופיע בדף בית הכנסת וישלח לאישור מנהל הקהילה לפרסום בפיד הקהילתי'
                  : 'האירוע יופיע רק בדף בית הכנסת'}
              </Text>
            </View>
          </View>

          {/* Actions */}
          <View style={[sm.actions, { marginTop: 8 }]}>
            <TouchableOpacity style={sm.cancelBtn} onPress={onClose}>
              <Text style={sm.cancelTxt}>ביטול</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[sm.saveBtn, { flex: 1, justifyContent: 'center', flexDirection: 'row', gap: 6, backgroundColor: Colors.events }, saving && { opacity: 0.6 }]}
              onPress={handleSubmit} disabled={saving}
            >
              {saving
                ? <ActivityIndicator size="small" color={Colors.white} />
                : <><Ionicons
                     name={submitForApproval ? 'send-outline' : (isEdit ? 'save-outline' : 'add-circle-outline')}
                     size={15} color={Colors.white}
                   />
                   <Text style={sm.saveTxt}>
                     {submitForApproval ? 'הוסף ושלח לאישור' : (isEdit ? 'שמור שינויים' : 'הוסף לבית הכנסת')}
                   </Text></>}
            </TouchableOpacity>
          </View>
      </ScrollView>
    </BottomSheetModal>
  );
}

// ─── Announcement row (manage screen) ──────────────────────────────────────────
// Tapping the row opens it for edit — same interaction as the shiur rows above
// (pencil affordance, whole row pressable) — with a separate trash icon for
// direct delete. `past` only changes the accent colour, since a past row is
// exactly as editable as an upcoming one: editing it onto a future date is
// how a recurring event's next occurrence gets created.
function AnnouncementAdminRow({ ann, past, onPress, onDelete }: {
  ann: SynagogueAnnouncement; past?: boolean; onPress: () => void; onDelete: () => void;
}) {
  const accent = past ? Colors.textMuted : (ann.isAlert ? Colors.danger : Colors.events);
  return (
    <TouchableOpacity
      style={[sm.slotCard, { borderLeftColor: accent }, past && { opacity: 0.65 }]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View style={{ flex: 1 }}>
        <Text style={sm.slotCardTime}>{ann.title}</Text>
        <Text style={sm.slotCardDays}>
          {new Date(ann.startDate).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
          {ann.location ? ` · ${ann.location}` : ''}
        </Text>
        {!!ann.description && (
          <Text style={sm.slotCardNote} numberOfLines={1}>{ann.description}</Text>
        )}
      </View>
      <Ionicons name="pencil-outline" size={15} color={Colors.textMuted} style={{ marginHorizontal: 4 }} />
      <TouchableOpacity onPress={onDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <Ionicons name="trash-outline" size={16} color={Colors.danger} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

// ─── Section bar (edit form) ──────────────────────────────────────────────────
// The edit form is long; a gabbai looking for the Shabbat times scrolled past
// everything else. This bar sticks to the top of the form: a chip jumps to its
// section, and the chip of the section in view is highlighted as you scroll,
// so inside a long schedule it is still clear which one you are in.
const EDIT_SECTIONS = [
  { key: 'details',  label: 'פרטים' },
  { key: 'contacts', label: 'אנשי קשר' },
  { key: 'images',   label: 'תמונות' },
  { key: 'zmanim',   label: 'זמנים' },
  { key: 'weekday',  label: 'תפילות חול' },
  { key: 'shabbat',  label: 'שבת' },
  { key: 'shiurim',  label: 'שיעורים' },
  { key: 'notices',  label: 'הודעות' },
] as const;
type EditSectionKey = typeof EDIT_SECTIONS[number]['key'];
const HELPER_HIDDEN_KEY = 'gabbaiHelperHidden';

function SectionBar({ sections, active, onPress, onHelp, onLayout }: {
  sections: readonly { key: EditSectionKey; label: string }[];
  active: EditSectionKey;
  onPress: (key: EditSectionKey) => void;
  onHelp: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const listRef = useRef<ScrollView>(null);
  const chipX = useRef<Partial<Record<EditSectionKey, number>>>({});
  // Keep the active chip in view when the page scroll moves it.
  useEffect(() => {
    const x = chipX.current[active];
    if (x !== undefined) listRef.current?.scrollTo({ x: Math.max(0, x - 24), animated: true });
  }, [active]);
  return (
    <View style={[s.sectionBar, { flexDirection: 'row', alignItems: 'center' }]} onLayout={onLayout}>
      {/* Outside the scrolling chips, so help is one tap from anywhere. */}
      <TouchableOpacity onPress={onHelp} style={{ paddingHorizontal: 10 }} accessibilityLabel="עזרה">
        <Ionicons name="help-circle-outline" size={26} color={Colors.primary} />
      </TouchableOpacity>
      <ScrollView style={{ flex: 1 }} ref={listRef} horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.sectionBarRow}>
        {sections.map(({ key, label }) => {
          const on = key === active;
          return (
            <TouchableOpacity key={key} onPress={() => onPress(key)} activeOpacity={0.7}
              onLayout={(e) => { chipX.current[key] = e.nativeEvent.layout.x; }}
              style={[s.sectionChip, on && s.sectionChipOn]}>
              <Text style={[s.sectionChipTxt, on && s.sectionChipTxtOn]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

// ─── Field row ────────────────────────────────────────────────────────────────
function Field({ label, value, onChangeText, placeholder, multiline }: {
  label: string; value: string; onChangeText: (v: string) => void;
  placeholder?: string; multiline?: boolean;
}) {
  return (
    <View style={[s.fieldRow, multiline && { alignItems: 'flex-start' }]}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput scrollEnabled={false}
        style={[s.fieldInput, multiline && s.fieldInputMulti]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        textAlign="right"
        multiline={multiline}
        numberOfLines={multiline ? 3 : 1}
        textAlignVertical={multiline ? 'top' : 'center'}
      />
    </View>
  );
}

// ─── Edit form ────────────────────────────────────────────────────────────────
function EditForm({ syn, onBack, onDirtyChange, isDemo, userId, userName, initialSection }: {
  syn: Synagogue; onBack: () => void; onDirtyChange: (dirty: boolean) => void;
  isDemo: boolean; userId: string; userName: string; initialSection?: EditSectionKey;
}) {
  const { appUser } = useAuth();
  // Content authority or the city's synagogue_manager — mirrors the two
  // city-wide rungs of managesSynagogue() in firestore.rules; a gabbai is the
  // per-shul rung, scoped by managedSynagogueIds.
  const isAdmin = managesContent(appUser)
    || (appUser?.roles ?? (appUser?.role ? [appUser.role] : [])).includes('synagogue_manager');
  const { options: nusachOptions, pending: pendingNusach, suggest: suggestNusach, labelFor: nusachLabel } =
    useNusachOptions(syn.cityId, syn.id, userId);
  const { city: synCity } = useCity(syn.cityId);
  const { areas: synAreas } = useAreas(syn.cityId);
  const [showAddNusach, setShowAddNusach] = useState(false);
  const [newNusachText, setNewNusachText] = useState('');
  const { options: neighborhoodOptions, addOption: addNeighborhood, canAdd: canAddNeighborhood } = useNeighborhoodOptions(syn.cityId);
  const [neighborhoodPickerOpen, setNeighborhoodPickerOpen] = useState(false);

  const toArr = (v: unknown): string[] =>
    Array.isArray(v) ? v as string[] : (v ? [v as string] : []);
  const [form, setForm] = useState<Synagogue>({ ...syn, nusach: toArr(syn.nusach) });
  const [saving,        setSaving]        = useState(false);
  const [editingLoc,    setEditingLoc]    = useState(false);
  const [addSlotOpen,   setAddSlotOpen]   = useState(false);
  // The same form, opened on "specific dates": a one-off or temporary minyan.
  const [addTempOpen,   setAddTempOpen]   = useState(false);
  const [addShabbatOpen,setAddShabbatOpen]= useState(false);
  const [addShiurOpen,   setAddShiurOpen]   = useState(false);
  const [fwEditIdx,      setFwEditIdx]      = useState<number | null>(null);
  const [addFwOpen,      setAddFwOpen]      = useState(false);
  const [shiurEditIdx,   setShiurEditIdx]   = useState<number | null>(null);
  const [submitEventOpen,setSubmitEventOpen]= useState(false);
  const [editingEvent,   setEditingEvent]   = useState<SynagogueAnnouncement | null>(null);
  // Event ids flagged for city-wide approval; submitted on save.
  const [approvalQueue,  setApprovalQueue]  = useState<string[]>([]);

  // Everything above is staged in `form`; a modal's own "שמור" writes nothing.
  // So the screen has to say when something is still waiting to be saved.
  const [savedSnapshot, setSavedSnapshot] = useState(() => formSnapshot(form));
  // The hall is saved apart from the form but counts as part of this screen.
  const hallSaver = useRef<HallSaver | null>(null);
  const [hallDirty, setHallDirty] = useState(false);
  const dirty = approvalQueue.length > 0 || hallDirty || formSnapshot(form) !== savedSnapshot;
  useEffect(() => { onDirtyChange(dirty); }, [dirty]);
  useEffect(() => () => onDirtyChange(false), []);

  function setFrameworks(studyFrameworks: StudyFramework[]) {
    setForm((p) => ({ ...p, studyFrameworks }));
  }
  function setShiurim(shiurim: Shiur[]) {
    setForm((p) => ({ ...p, shiurim }));
  }

  // Events are staged in the form like prayers and shiurim — nothing reaches
  // Firestore (or the city approval queue) until "שמור שינויים" is pressed.
  async function handleSaveEvent(ann: SynagogueAnnouncement, submitForApproval: boolean) {
    // Same id as an existing entry means this is an edit (including
    // recycling a past announcement onto a new date) — replace it in place
    // rather than adding a duplicate.
    const existing = form.synagogueEvents ?? [];
    const isEdit = existing.some((e) => e.id === ann.id);
    const updated = isEdit
      ? existing.map((e) => (e.id === ann.id ? ann : e))
      : [...existing, ann];
    setForm((p) => ({ ...p, synagogueEvents: updated }));
    setApprovalQueue((q) => submitForApproval ? [...q.filter((x) => x !== ann.id), ann.id] : q.filter((x) => x !== ann.id));
    Alert.alert('✓ נוסף לשינויים', submitForApproval
      ? 'האירוע יישמר וישלח לאישור מנהל הקהילה לפרסום קהילתי לאחר לחיצה על "שמור שינויים".'
      : 'האירוע יישמר לאחר לחיצה על "שמור שינויים".');
  }

  function handleDeleteEvent(annId: string) {
    Alert.alert('מחיקת אירוע', 'למחוק אירוע זה?', [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => {
        setForm((p) => ({ ...p, synagogueEvents: (p.synagogueEvents ?? []).filter((e) => e.id !== annId) }));
        setApprovalQueue((q) => q.filter((x) => x !== annId));
      }},
    ]);
  }

  function set(key: keyof Synagogue, value: any) {
    setForm((p) => ({ ...p, [key]: value }));
  }

  /**
   * The first gabbai, editable as two plain fields.
   *
   * Reads through gabbaimOf so a record still on the old flat pair opens with
   * its gabbai filled in, and WRITES only to gabbaim[0] — see the note by the
   * fields. Clearing both empties the seat rather than leaving {name: ""},
   * which would render as a nameless row in the app.
   */
  const gabbaiSeatList = gabbaimOf(form as Synagogue);
  const gabbaiSeat = {
    name:  gabbaiSeatList[0]?.name ?? '',
    phone: gabbaiSeatList[0]?.phone ?? '',
  };
  const gabbaiExtra = Math.max(0, (form.gabbaim?.length ?? 0) - 1);

  function setGabbaiSeat(name: string, phone: string) {
    setForm((p) => {
      const rest = (p.gabbaim ?? []).slice(1);
      const head = name.trim() || phone.trim() ? [{ name: name.trim(), phone: phone.trim() || null }] : [];
      return { ...p, gabbaim: [...head, ...rest] };
    });
  }

  function setSlots(type: PrayerKey, slots: PrayerTimeSlot[]) {
    setForm((p) => ({
      ...p,
      weeklySchedule: { ...p.weeklySchedule, [type]: slots },
    }));
  }

  function setShabbatSlots(type: ShabbatKey, slots: PrayerTimeSlot[]) {
    setForm((p) => ({
      ...p,
      shabbatSchedule: { ...p.shabbatSchedule, [type]: slots },
    }));
  }

  // ── Section bar: jump to a section; highlight the one in view ──
  const scrollRef  = useRef<ScrollView>(null);
  const sectionY   = useRef<Partial<Record<EditSectionKey, number>>>({});
  const contentY   = useRef(0);
  const barHeight  = useRef(0);
  const jumping    = useRef(false);
  const [activeSection, setActiveSection] = useState<EditSectionKey>('details');

  const onSectionLayout = (key: EditSectionKey) => (e: LayoutChangeEvent) => {
    sectionY.current[key] = e.nativeEvent.layout.y;
  };

  function jumpTo(key: EditSectionKey, offset = 0) {
    const sectionTop = sectionY.current[key];
    if (sectionTop === undefined) return;
    const y = sectionTop + offset;
    setActiveSection(key);
    // The bar sticks over the top of the list, so stop just below it.
    jumping.current = true;
    scrollRef.current?.scrollTo({ y: Math.max(0, contentY.current + y - barHeight.current - 4), animated: true });
    setTimeout(() => { jumping.current = false; }, 600);
  }

  // Arriving from a management tile: go to its section, once the form has laid out.
  useEffect(() => {
    if (!initialSection) return;
    const timer = setTimeout(() => jumpTo(initialSection), 400);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSection]);

  function onEditScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (jumping.current) return;
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    // The section whose top has passed the bottom of the bar (plus a little).
    const line = contentOffset.y + barHeight.current + 24 - contentY.current;
    let current: EditSectionKey = 'details';
    for (const { key } of EDIT_SECTIONS) {
      const y = sectionY.current[key];
      if (y !== undefined && y <= line) current = key;
    }
    // The last sections are short and never reach the top: at the end of the
    // page, the last one is the one being looked at.
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 8) {
      current = EDIT_SECTIONS[EDIT_SECTIONS.length - 1].key;
    }
    if (current !== activeSection) setActiveSection(current);
  }

  // ── Helper: "what do you want to do?" ──
  // null until the stored choice is read, so a hidden card never flashes.
  const [helperHidden, setHelperHidden] = useState<boolean | null>(null);
  const [guide, setGuide] = useState<GuideKey | null>(null);
  // Offsets of the two targets that are not at the top of their section group.
  const cancelY = useRef(0);
  const eventsY = useRef(0);
  useEffect(() => {
    AsyncStorage.getItem(HELPER_HIDDEN_KEY)
      .then((v) => setHelperHidden(v === '1'))
      .catch(() => setHelperHidden(false));
  }, []);

  function hideHelper(hidden: boolean) {
    setHelperHidden(hidden);
    AsyncStorage.setItem(HELPER_HIDDEN_KEY, hidden ? '1' : '0').catch(() => {});
  }

  function showHelper() {
    hideHelper(false);
    setGuide(null);
    setActiveSection('details');
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  function openGuide(key: GuideKey) {
    setGuide(key);
    // Scroll after the re-layout: closing a tip higher up moves everything below.
    setTimeout(() => {
      if (key === 'minyan') jumpTo('weekday');
      if (key === 'cancel') jumpTo('weekday', cancelY.current);
      if (key === 'shabbat') jumpTo('shabbat');
      if (key === 'shiur') jumpTo('shiurim');
      if (key === 'notice') jumpTo('notices', eventsY.current);
    }, 150);
  }

  const guideTip = (key: GuideKey, onAction?: () => void) =>
    guide === key && <GuideTip guide={key} onAction={onAction} onClose={() => setGuide(null)} />;

  const missing: { text: string; guide: GuideKey }[] = [];
  if (![form.weeklySchedule.shacharit, form.weeklySchedule.mincha, form.weeklySchedule.maariv].some((l) => l?.length)) {
    missing.push({ text: 'אין עדיין זמני תפילה לימות החול', guide: 'minyan' });
  }
  if (!SHABBAT_PRAYER_TYPES.some(({ key }) => form.shabbatSchedule?.[key]?.length)) {
    missing.push({ text: 'אין עדיין זמני שבת', guide: 'shabbat' });
  }
  const partialShiurim = (form.shiurim ?? []).filter((sh) => shiurMissing(sh).length > 0).length;
  if (partialShiurim > 0) {
    missing.push({
      text: partialShiurim === 1 ? 'בשיעור אחד חסרים פרטים' : `ב-${partialShiurim} שיעורים חסרים פרטים`,
      guide: 'shiur',
    });
  }

  async function handleSave() {
    if (isDemo) {
      Alert.alert(
        'מצב הדגמה',
        'בסביבת הדגמה לא ניתן לשמור שינויים ב-Firestore.\n\nכדי לערוך נתונים אמיתיים, התחבר עם חשבון Firebase שיש לו תפקיד admin.',
        [{ text: 'הבנתי' }],
      );
      return;
    }
    const hallProblem = hallSaver.current?.problem();
    if (hallProblem) { Alert.alert('אולם להשכרה', hallProblem); return; }
    setSaving(true);
    try {
      await updateSynagogue(form.id, form);
      for (const ann of (form.synagogueEvents ?? []).filter((e) => approvalQueue.includes(e.id))) {
        await submitPendingEvent({
          cityId:          form.cityId,
          synagogueId:     form.id,
          synagogueName:   form.name,
          submittedBy:     userId,
          submittedByName: userName,
          title:           ann.title,
          description:     ann.description,
          category:        ann.category,
          startDate:       ann.startDate,
          location:        ann.location,
          organizer:       form.name,
          isAlert:         ann.isAlert,
          audience:        ann.audience ?? 'all',
        });
      }
      setApprovalQueue([]);
      setSavedSnapshot(formSnapshot(form));
      try {
        await hallSaver.current?.save();
      } catch (e: any) {
        Alert.alert('פרטי האולם לא נשמרו', `שאר פרטי בית הכנסת נשמרו.\n${e.message}`);
        return;
      }
      Alert.alert('✓ נשמר', 'הנתונים עודכנו בהצלחה', [{ text: 'אישור', onPress: onBack }]);
    } catch (e: any) {
      Alert.alert('שגיאה', e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={s.editContent}
      keyboardShouldPersistTaps="handled"
      stickyHeaderIndices={[0]}
      onScroll={onEditScroll}
      scrollEventThrottle={32}
    >
      <SectionBar sections={EDIT_SECTIONS} active={activeSection} onPress={(key) => jumpTo(key)}
        onHelp={showHelper}
        onLayout={(e) => { barHeight.current = e.nativeEvent.layout.height; }} />
      {isDemo && (
        <View style={s.demoBanner}>
          <Ionicons name="warning-outline" size={14} color={Colors.gold} />
          <Text style={s.demoBannerTxt}>מצב הדגמה — שמירה לא תישמר ב-DB</Text>
        </View>
      )}

      <View style={s.content} onLayout={(e) => { contentY.current = e.nativeEvent.layout.y; }}>

        {helperHidden === false && (
          <GabbaiHelperCard missing={missing} onPick={openGuide} onHide={() => hideHelper(true)} />
        )}

        <View style={s.sectionGroup} onLayout={onSectionLayout('details')}>
          {/* ── Synagogue info: one card, every field a row ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>מידע בית הכנסת</Text>
            <View style={s.card}>
              <Field label="שם" value={form.name} onChangeText={(v) => set('name', v)} />

              {/* Nusach — labels are the keys (shared list). Anyone editing the
                  shul, a gabbai too, may propose one that is not on the list;
                  the קהילה team approves it. */}
              <View style={s.fieldRow}>
                <Text style={s.fieldLabel}>נוסח</Text>
                <View style={{ flex: 1 }}>
                  <Dropdown
                    placeholder="בחר נוסח"
                    options={nusachOptions.map(o => o.label)}
                    values={(form.nusach ?? []).map(nusachLabel)}
                    onSelect={(label) => {
                      const key = nusachOptions.find(o => o.label === label)?.key ?? label;
                      const cur = form.nusach ?? [];
                      set('nusach', cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key]);
                    }}
                    onAddNew={(query) => { setShowAddNusach(true); setNewNusachText(query); }}
                    addLabel="נוסח שלא ברשימה"
                    plain
                  />
                </View>
              </View>
              {pendingNusach.length > 0 && (
                <View style={s.nusachRow}>
                  {pendingNusach.map((n) => (
                    <View key={n} style={[s.nusachChip, s.nusachChipPending]}>
                      <Text style={[s.nusachChipTxt, s.nusachChipPendingTxt]}>{n} · ממתין לאישור</Text>
                    </View>
                  ))}
                </View>
              )}
              {showAddNusach && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                  <TextInput scrollEnabled={false}
                    style={[s.fieldInput, { flex: 1 }]}
                    value={newNusachText}
                    onChangeText={setNewNusachText}
                    placeholder="שם הנוסח"
                    autoFocus
                  />
                  <TouchableOpacity
                    style={{ backgroundColor: Colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: Radius.md }}
                    onPress={async () => {
                      try {
                        const r = await suggestNusach(newNusachText, {
                          synagogueId: syn.id, synagogueName: form.name || syn.name, cityId: syn.cityId,
                          userId, userName,
                        });
                        if (!r) return;
                        setShowAddNusach(false);
                        if (r.kind === 'existing') {
                          const cur = form.nusach ?? [];
                          if (!cur.includes(r.label)) set('nusach', [...cur, r.label]);
                          Alert.alert('הנוסח כבר ברשימה', `"${r.label}" סומן עבור בית הכנסת.`);
                        } else {
                          Alert.alert('ההצעה נשלחה', `"${r.label}" נשלח לצוות קהילה לאישור. אחרי האישור הוא יתווסף לרשימה ויסומן עבור בית הכנסת.`);
                        }
                      } catch (e: any) {
                        Alert.alert('שגיאה', e?.message ?? 'שליחת ההצעה נכשלה');
                      }
                    }}>
                    <Text style={{ color: Colors.white, fontWeight: '600', fontSize: 13 }}>שליחה לאישור</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setShowAddNusach(false)}>
                    <Ionicons name="close-circle-outline" size={24} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              )}

              <View style={[s.fieldRow, { alignItems: 'flex-start' }]}>
                <Text style={[s.fieldLabel, { paddingTop: 2 }]}>כתובת</Text>
                <AddressField value={form.address?.he ?? ''} onChange={(v) => set('address', { ...form.address, he: v })}
                  cityId={syn.cityId} areaId={form.areaId} inputStyle={s.fieldInput} />
              </View>

              {/* Neighborhood — from the city's list, not free text, so it stays
                  consistent across synagogues and mikvaot. */}
              <TouchableOpacity style={s.fieldRow} onPress={() => setNeighborhoodPickerOpen(true)} activeOpacity={0.7}>
                <Text style={s.fieldLabel}>שכונה</Text>
                <Text style={[s.fieldInput, !form.neighborhood && { color: Colors.textMuted }]}>
                  {form.neighborhood ?? 'בחר שכונה'}
                </Text>
                <Ionicons name="chevron-down" size={16} color={Colors.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity style={s.locBtn} onPress={() => setEditingLoc(true)}>
                <Ionicons name={form.latitude ? 'location' : 'location-outline'} size={18} color={Colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={s.locBtnTitle}>{form.latitude ? 'מיקום מוצמד' : 'הוסף מיקום מדויק'}</Text>
                  {form.latitude
                    ? <Text style={s.locBtnSub}>{form.latitude.toFixed(5)}, {form.longitude?.toFixed(5)}</Text>
                    : <Text style={s.locBtnSub}>לא הוגדר — ניווט לפי כתובת</Text>}
                </View>
                <Ionicons name="pencil-outline" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
              {/* The link is a fallback now, not an override — see NavTarget.wazeLink.
                  Saying so here stops a gabbai pasting one and expecting it to win. */}
              <Field label="קישור Waze"    value={form.wazeLink ?? ''}        onChangeText={(v) => set('wazeLink', v || undefined)}
                     placeholder="משמש רק כשאין מיקום מדויק" />
              <Field label="הוראות ניווט" value={form.navigationNote ?? ''} onChangeText={(v) => set('navigationNote', v || undefined)} multiline />
            </View>
          </View>

          <NeighborhoodPickerModal
            visible={neighborhoodPickerOpen}
            options={neighborhoodOptions}
            selected={form.neighborhood}
            canAdd={canAddNeighborhood}
            onSelect={(name) => set('neighborhood', name)}
            onAddNew={addNeighborhood}
            onClose={() => setNeighborhoodPickerOpen(false)}
          />
        </View>

        <View style={s.sectionGroup} onLayout={onSectionLayout('contacts')}>
          {/* ── Contact ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>אנשי קשר</Text>
            <View style={s.card}>
              <Field label="רב"          value={form.rabbiName ?? form.rabbi ?? ''}  onChangeText={(v) => set('rabbiName', v)} />
              <Field label="טלפון רב"    value={form.rabbiPhone ?? ''}               onChangeText={(v) => set('rabbiPhone', v)} />
              {/* Writes into gabbaim[0], never back into gabbaiName/gabbaiPhone.
                  Those two are being retired from the documents, and an editor
                  still writing them would quietly restore them on the next save.
                  Any further gabbaim on the record are preserved untouched —
                  editing more than one of them needs a list editor this is not. */}
              <Field label="גבאי"        value={gabbaiSeat.name}                     onChangeText={(v) => setGabbaiSeat(v, gabbaiSeat.phone)} />
              <Field label="טלפון גבאי"  value={gabbaiSeat.phone}                    onChangeText={(v) => setGabbaiSeat(gabbaiSeat.name, v)} />
              {gabbaiExtra > 0 && (
                <Text style={s.sectionHint}>ועוד {gabbaiExtra} גבאים ברשומה — נשמרים כמו שהם</Text>
              )}
              <Field label="טלפון כללי"  value={form.phone ?? ''}                    onChangeText={(v) => set('phone', v)} />
            </View>
          </View>
        </View>

        {!isDemo && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>אולם להשכרה</Text>
            <SynagogueHallEditor synagogue={form} saverRef={hallSaver} onDirtyChange={setHallDirty} />
          </View>
        )}

        <View style={s.sectionGroup} onLayout={onSectionLayout('images')}>
          {/* ── Images ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>תמונות</Text>
            <Text style={s.sectionHint}>תמונה ראשית מוצגת בכרטיס בית הכנסת, תמונות נוספות יוצגו בעיגולים</Text>
            <View style={s.card}>
              <ImageGalleryEditor
                images={[form.imageUrl, ...(form.images ?? [])].filter(Boolean) as string[]}
                onChange={(imgs) => setForm((p) => ({ ...p, imageUrl: imgs[0] ?? undefined, images: imgs.slice(1) }))}
                storagePath={`synagogues/${form.id}/gallery`}
                maxImages={4}
              />
              <MoodCropField
                uri={form.imageUrl}
                crop={form.imageCrop}
                onChange={(imageCrop) => setForm((p) => ({ ...p, imageCrop }))}
              />
            </View>
          </View>
        </View>

        <View style={s.sectionGroup} onLayout={onSectionLayout('zmanim')}>
          {/* ── Zmanim method ──
              What this shul's anchored times ("30 min before sunset", "after
              tzeit") are measured by. Default is the city's method; choosing one
              here moves only this shul's anchored minyanim — fixed clock times
              and the resident's own zmanim screen are untouched. */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>שיטת חישוב הזמנים</Text>
            <Text style={s.sectionHint}>משפיעה על זמני תפילה שמוגדרים לפי שקיעה, צאת הכוכבים וכד'</Text>
            <View style={s.card}>
              {[
                { custom: false, title: 'לפי העיר', sub: presetByKey(cityZmanimSettings(synCity).presetKey)?.label ?? 'שיטת העיר' },
                { custom: true,  title: 'שיטה משלנו', sub: 'בחירה והתאמה של שיטה לבית הכנסת' },
              ].map((opt, i) => {
                const on = !!form.zmanimSettings === opt.custom;
                return (
                  <TouchableOpacity
                    key={opt.title}
                    style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: Spacing.md }, i === 0 && { borderBottomWidth: 1, borderBottomColor: Colors.border }]}
                    onPress={() => set('zmanimSettings', opt.custom ? (form.zmanimSettings ?? cityZmanimSettings(synCity)) : undefined)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? Colors.primary : Colors.textMuted} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: on ? '700' : '500', color: Colors.text }}>{opt.title}</Text>
                      <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 2 }}>{opt.sub}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            {form.zmanimSettings && (
              <ZmanimMethodEditor
                value={form.zmanimSettings}
                onChange={(v) => set('zmanimSettings', v)}
                point={zmanimPoint(synCity, synAreas, form.areaId)}
              />
            )}
          </View>
        </View>

        <View style={s.sectionGroup} onLayout={onSectionLayout('weekday')}>
          {/* ── Weekly schedule ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>לוח שבועי</Text>
            {guideTip('minyan', () => setAddSlotOpen(true))}
            <Text style={s.sectionHint}>לחץ על זמן קיים לעריכה</Text>
            <View style={s.card}>
              {PRAYER_TYPES.map(({ key, label, color }) => (
                <PrayerBlock
                  key={key}
                  label={label}
                  color={color}
                  prayerKey={key}
                  slots={form.weeklySchedule[key] ?? []}
                  onChange={(slots) => setSlots(key, slots)}
                  selichotCustom={form.selichotCustom}
                />
              ))}

              {/* Only meaningful once selichot times exist — otherwise it is a
                  setting for a minyan the shul doesn't run. */}
              {(form.weeklySchedule.selichot ?? []).length > 0 && (
                <View style={s.selichotStart}>
                  <Text style={s.selichotStartLabel}>מתי מתחילים סליחות</Text>
                  <Text style={s.selichotStartHint}>
                    קובע ממתי הסליחות יופיעו למתפללים. המנהג מחושב מחדש בכל שנה.
                  </Text>
                  {(() => {
                    // Immediate feedback on the choice — the whole point of failure
                    // last time was a custom picked without seeing its consequence.
                    const start = synagogueSelichotStart({ selichotCustom: form.selichotCustom });
                    return start ? (
                      <Text style={s.selichotStartResult}>
                        יוצג למתפללים החל מ-{formatDayMonth(start)}
                      </Text>
                    ) : null;
                  })()}

                  <View style={s.customRow}>
                    {[
                      { key: 'sephardi'  as const, label: 'מר״ח אלול', sub: 'ספרדים / עדות המזרח' },
                      { key: 'ashkenazi' as const, label: 'מוצ״ש שלפני ר״ה', sub: 'אשכנזים' },
                    ].map(({ key, label, sub }) => {
                      const active = form.selichotCustom === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[s.customChip, active && s.customChipOn]}
                          onPress={() => set('selichotCustom', key)}
                        >
                          <Text style={[s.customChipTxt, active && s.customChipTxtOn]}>{label}</Text>
                          <Text style={[s.customChipSub, active && s.customChipTxtOn]}>{sub}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                </View>
              )}
              <TouchableOpacity style={s.addSlotBtn} onPress={() => setAddSlotOpen(true)}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
                <Text style={[s.addSlotTxt, { color: Colors.primary }]}>הוסף זמן תפילה</Text>
              </TouchableOpacity>
            </View>
          </View>

          <SlotEditModal
            visible={addSlotOpen || addTempOpen}
            slot={addTempOpen ? { time: '', dates: [] } : { ...EMPTY_WEEKDAY_SLOT }}
            prayerType="shacharit"
            showTypeSelector
            isNew
            selichotCustom={form.selichotCustom}
            onSave={(slot, type) => setSlots(type as PrayerKey, [...(form.weeklySchedule[type as PrayerKey] ?? []), slot])}
            onDelete={() => {}}
            onClose={() => { setAddSlotOpen(false); setAddTempOpen(false); }}
          />

          {/* ── Temporary minyan ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>מניין זמני</Text>
            <Text style={s.sectionHint}>מניין חד-פעמי או לתקופה (אזכרה, חופשה…). מתקיים רק בתאריכים שנבחרו, ונעלם אחריהם.</Text>
            <View style={s.card}>
              <TouchableOpacity style={s.addSlotBtn} onPress={() => setAddTempOpen(true)}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
                <Text style={[s.addSlotTxt, { color: Colors.primary }]}>הוסף מניין זמני</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ── Cancelled minyanim ── */}
          <View style={s.section} onLayout={(e) => { cancelY.current = e.nativeEvent.layout.y; }}>
            <Text style={s.sectionTitle}>ביטולים חד-פעמיים</Text>
            {guideTip('cancel')}
            <Text style={s.sectionHint}>מניין שלא יתקיים בתאריכים מסוימים (טיול, חופשה…). הלוח הקבוע נשאר, והביטול פג מעצמו.</Text>
            <View style={s.card}>
              <ScheduleExceptionsEditor
                value={form.scheduleExceptions ?? []}
                onChange={(next) => set('scheduleExceptions', next)}
                weeklySchedule={form.weeklySchedule}
              />
            </View>
          </View>
        </View>

        <View style={s.sectionGroup} onLayout={onSectionLayout('shabbat')}>
          {/* ── Shabbat schedule ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>לוח שבת</Text>
            {guideTip('shabbat', () => setAddShabbatOpen(true))}
            <Text style={s.sectionHint}>זמני שבת — מוצגים בנפרד בפרופיל בית הכנסת</Text>
            <View style={s.card}>
              {SHABBAT_PRAYER_TYPES.map(({ key, label, color }) => (
                <PrayerBlock
                  key={key}
                  label={label}
                  color={color}
                  prayerKey={key}
                  hideDays
                  slots={form.shabbatSchedule?.[key] ?? []}
                  onChange={(slots) => setShabbatSlots(key, slots)}
                />
              ))}
              <Field
                label="הערות שבת"
                value={form.shabbatSchedule?.notes ?? ''}
                onChangeText={(v) => setForm((p) => ({ ...p, shabbatSchedule: { ...p.shabbatSchedule, notes: v || undefined } }))}
                placeholder="לדוגמה: קבלת שבת בזמן הדלקת נרות"
                multiline
              />
              <TouchableOpacity style={s.addSlotBtn} onPress={() => setAddShabbatOpen(true)}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.events} />
                <Text style={[s.addSlotTxt, { color: Colors.events }]}>הוסף זמן שבת</Text>
              </TouchableOpacity>
            </View>
          </View>

          <SlotEditModal
            visible={addShabbatOpen}
            slot={{ ...EMPTY_SHABBAT_SLOT }}
            prayerType="minchaFriday"
            showTypeSelector
            typeOptions={SHABBAT_PRAYER_TYPES}
            hideDays
            isNew
            onSave={(slot, type) => setShabbatSlots(type as ShabbatKey, [...(form.shabbatSchedule?.[type as ShabbatKey] ?? []), slot])}
            onDelete={() => {}}
            onClose={() => setAddShabbatOpen(false)}
          />
        </View>

        <View style={s.sectionGroup} onLayout={onSectionLayout('shiurim')}>
          {/* ── Shiurim ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>שיעורי תורה</Text>
            {guideTip('shiur', () => setAddShiurOpen(true))}
            <Text style={s.sectionHint}>שיעורים קבועים — יוצגו בפרופיל בית הכנסת</Text>
            <View style={s.card}>
              {(form.shiurim ?? []).length === 0 ? (
                <Text style={sm.emptySlots}>אין שיעורים רשומים</Text>
              ) : (
                (form.shiurim ?? []).map((sh, i) => (
                  <TouchableOpacity
                    key={sh.id ?? i}
                    style={[sm.slotCard, { borderLeftColor: Colors.primary }]}
                    onPress={() => setShiurEditIdx(i)}
                    activeOpacity={0.75}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={sm.slotCardTime}>{sh.title}</Text>
                      <Text style={sm.slotCardDays}>{sh.rabbi} · {shiurRuleLabel(sh)}{sh.winter ? ` / ${shiurRuleLabel({ ...sh, time: sh.winter.time, anchor: sh.winter.anchor, offsetMin: sh.winter.offsetMin, proportional: sh.winter.proportional })} (קיץ / חורף)` : sh.season ? ` · ${sh.season === 'summer' ? 'קיץ' : 'חורף'}` : ''}</Text>
                      {!!sh.description && <Text style={sm.slotCardNote} numberOfLines={1}>{sh.description}</Text>}
                      {shiurMissing(sh).map((m) => (
                        <Text key={m} style={sm.missingTag}>⚠ {m}</Text>
                      ))}
                    </View>
                    <Text style={{ fontSize: 11, color: Colors.textMuted, textAlign: 'center', marginHorizontal: 6 }}>
                      {sh.days === 'daily' ?'יומי' :
                        (sh.days as number[]).map((d) => DAYS_ALL.find((da) => da.num === d)?.label ?? '').join(' ')}
                    </Text>
                    <Ionicons name="pencil-outline" size={16} color={Colors.textMuted} />
                  </TouchableOpacity>
                ))
              )}
              <TouchableOpacity style={s.addSlotBtn} onPress={() => setAddShiurOpen(true)}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
                <Text style={[s.addSlotTxt, { color: Colors.primary }]}>הוסף שיעור</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Shiur edit modal — for existing shiurim */}
          {shiurEditIdx !== null && (
            <ShiurEditModal
              visible
              shiur={form.shiurim?.[shiurEditIdx] ?? {}}
              isNew={false}
              onSave={(updated) => setShiurim((form.shiurim ?? []).map((sh, j) => (j === shiurEditIdx ? updated : sh)))}
              onDelete={() => setShiurim((form.shiurim ?? []).filter((_, j) => j !== shiurEditIdx))}
              onClose={() => setShiurEditIdx(null)}
            />
          )}

          {/* Shiur add modal */}
          <ShiurEditModal
            visible={addShiurOpen}
            shiur={{}}
            isNew
            onSave={(sh) => setShiurim([...(form.shiurim ?? []), sh])}
            onDelete={() => {}}
            onClose={() => setAddShiurOpen(false)}
          />

          {/* ── Kollelim and midrashiot ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>כוללים ומדרשיות</Text>
            <Text style={s.sectionHint}>מסגרות לימוד קבועות שאינן שיעור — מוצגות בפרופיל בית הכנסת בנפרד</Text>
            <View style={s.card}>
              {(form.studyFrameworks ?? []).length === 0 ? (
                <Text style={sm.emptySlots}>אין כוללים רשומים</Text>
              ) : (
                (form.studyFrameworks ?? []).map((fw, i) => (
                  <TouchableOpacity
                    key={fw.id ?? i}
                    style={[sm.slotCard, { borderLeftColor: Colors.primary }]}
                    onPress={() => setFwEditIdx(i)}
                    activeOpacity={0.75}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={sm.slotCardTime}>{fw.title || FRAMEWORK_KIND_LABEL[fw.kind]}</Text>
                      <Text style={sm.slotCardDays}>
                        {[fw.rabbi, fw.endTime ? `${fw.time}–${fw.endTime}` : fw.time,
                          fw.audience ? FRAMEWORK_AUDIENCE_LABEL[fw.audience] : ''].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: Colors.textMuted, textAlign: 'center', marginHorizontal: 6 }}>
                      {fw.days === 'daily' ? 'יומי' :
                        (fw.days as number[]).map((d) => DAYS_ALL.find((da) => da.num === d)?.label ?? '').join(' ')}
                    </Text>
                    <Ionicons name="pencil-outline" size={16} color={Colors.textMuted} />
                  </TouchableOpacity>
                ))
              )}
              <TouchableOpacity style={s.addSlotBtn} onPress={() => setAddFwOpen(true)}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
                <Text style={[s.addSlotTxt, { color: Colors.primary }]}>הוסף כולל / מדרשיה</Text>
              </TouchableOpacity>
            </View>
          </View>

          {fwEditIdx !== null && (
            <FrameworkEditModal
              visible
              fw={form.studyFrameworks?.[fwEditIdx] ?? {}}
              isNew={false}
              onSave={(updated) => setFrameworks((form.studyFrameworks ?? []).map((f, j) => (j === fwEditIdx ? updated : f)))}
              onDelete={() => setFrameworks((form.studyFrameworks ?? []).filter((_, j) => j !== fwEditIdx))}
              onClose={() => setFwEditIdx(null)}
            />
          )}
          <FrameworkEditModal
            visible={addFwOpen}
            fw={{}}
            isNew
            onSave={(f) => setFrameworks([...(form.studyFrameworks ?? []), f])}
            onDelete={() => {}}
            onClose={() => setAddFwOpen(false)}
          />
        </View>

        <View style={s.sectionGroup} onLayout={onSectionLayout('notices')}>
          {/* ── Notes ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>הערות לציבור</Text>
            <View style={s.card}>
              <TextInput scrollEnabled={false} style={s.notesInput} value={form.notes ?? ''}
                onChangeText={(v) => set('notes', v || undefined)}
                multiline numberOfLines={4} textAlign="right"
                textAlignVertical="top" placeholder="הערות..." placeholderTextColor={Colors.textMuted} />
            </View>
          </View>

          {/* ── Synagogue events / announcements ── */}
          {/* Split past from upcoming: the resident page only ever shows
              upcoming ones (see splitAnnouncements), so a past entry sitting
              here is otherwise invisible and easy to forget existed at all —
              worth surfacing on its own, since it is exactly what a recurring
              event's next occurrence starts from. */}
          <View style={s.section} onLayout={(e) => { eventsY.current = e.nativeEvent.layout.y; }}>
            <Text style={s.sectionTitle}>אירועים והודעות</Text>
            {guideTip('notice', () => { setEditingEvent(null); setSubmitEventOpen(true); })}
            <Text style={s.sectionHint}>יוצגו בדף בית הכנסת — ניתן גם לשלוח לאישור לפרסום קהילתי</Text>
            <View style={s.card}>
              {(() => {
                const { upcoming, past } = splitAnnouncements(form.synagogueEvents ?? []);
                if (upcoming.length === 0 && past.length === 0) {
                  return <Text style={sm.emptySlots}>אין אירועים רשומים</Text>;
                }
                return (
                  <>
                    {upcoming.length === 0 && (
                      <Text style={sm.emptySlots}>אין אירועים עתידיים</Text>
                    )}
                    {upcoming.map((ann) => (
                      <AnnouncementAdminRow
                        key={ann.id}
                        ann={ann}
                        onPress={() => { setEditingEvent(ann); setSubmitEventOpen(true); }}
                        onDelete={() => handleDeleteEvent(ann.id)}
                      />
                    ))}
                    {past.length > 0 && (
                      <>
                        <Text style={sm.pastDivider}>אירועים שעברו · לחצו כדי לשכפל לתאריך חדש</Text>
                        {past.map((ann) => (
                          <AnnouncementAdminRow
                            key={ann.id}
                            ann={ann}
                            past
                            onPress={() => { setEditingEvent(ann); setSubmitEventOpen(true); }}
                            onDelete={() => handleDeleteEvent(ann.id)}
                          />
                        ))}
                      </>
                    )}
                  </>
                );
              })()}
              <TouchableOpacity
                style={s.addSlotBtn}
                onPress={() => { setEditingEvent(null); setSubmitEventOpen(true); }}
              >
                <Ionicons name="add-circle-outline" size={18} color={Colors.events} />
                <Text style={[s.addSlotTxt, { color: Colors.events }]}>הוסף אירוע</Text>
              </TouchableOpacity>
            </View>
          </View>

          <SubmitEventModal
            visible={submitEventOpen}
            initial={editingEvent}
            onSave={handleSaveEvent}
            onClose={() => { setSubmitEventOpen(false); setEditingEvent(null); }}
          />
        </View>

        <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={saving}>
          {saving
            ? <ActivityIndicator color={Colors.white} />
            : <><Ionicons name="save-outline" size={20} color={Colors.white} /><Text style={s.saveBtnTxt}>שמור שינויים</Text></>}
        </TouchableOpacity>
      </View>
    </ScrollView>

    {dirty && (
      <View style={s.unsavedBar}>
        <Text style={s.unsavedTxt}>יש שינויים שלא נשמרו</Text>
        <TouchableOpacity style={s.unsavedBtn} onPress={handleSave} disabled={saving}>
          {saving
            ? <ActivityIndicator color={Colors.white} />
            : <Text style={s.unsavedBtnTxt}>שמור שינויים</Text>}
        </TouchableOpacity>
      </View>
    )}

    <LocationEditModal
      visible={editingLoc}
      name={form.name}
      address={form.address?.he ?? form.address?.en ?? ''}
      latitude={form.latitude}
      longitude={form.longitude}
      onSave={async (lat, lon) => {
        set('latitude', lat);
        set('longitude', lon);
      }}
      onClear={async () => {
        set('latitude', undefined);
        set('longitude', undefined);
      }}
      onClose={() => setEditingLoc(false)}
    />
    </KeyboardAvoidingView>
  );
}

// ─── List view ────────────────────────────────────────────────────────────────
export default function ManageSynagogueScreen() {
  const cityId = useCityId();
  const { appUser, isDemo } = useAuth();
  const navigation = useNavigation();
  const { synagogues: shownSynagogues, loading } = useSynagoguesFeed();
  // Edit from what is stored (Hebrew), never from the translated view.
  const synagogues = useMemo(() => shownSynagogues.map(rawOf), [shownSynagogues]);
  const [search,   setSearch]   = useState('');
  const [selected, setSelected] = useState<Synagogue | null>(null);
  // Deep-link from a content report ("פתח לתיקון") — preselect the reported
  // item once the list has loaded so the manager lands straight on it.
  const route = useRoute<any>();
  const focusId = route.params?.focusId as string | undefined;
  // Arriving with a focusId means the list was never on screen — back should
  // return wherever the jump came from (the reports queue, or the listing's own
  // public page via its edit button), not drop the user into a list they never
  // saw. Any deep link into one entity gets this, which is what lets a manager
  // edit and check the result without walking the stack in both directions.
  const deepLinked = useRef(!!focusId);
  const [adding,   setAdding]   = useState(false);
  const [creating, setCreating] = useState(false);
  // Content authority or the city's synagogue_manager — mirrors the two
  // city-wide rungs of managesSynagogue() in firestore.rules; a gabbai is the
  // per-shul rung, scoped by managedSynagogueIds.
  const isAdmin = managesContent(appUser)
    || (appUser?.roles ?? (appUser?.role ? [appUser.role] : [])).includes('synagogue_manager');
  const managed = appUser?.managedSynagogueIds ?? [];
  const { options: nusachOptions } = useNusachOptions(cityId);
  // Who runs each synagogue, so one with nobody can say so and offer an
  // invitation right there. Only those who may invite (and may therefore read the
  // city's accounts) get it; for everyone else the load is skipped and the
  // list looks as before. Fails closed: no answer shows nothing, never "no manager".
  const canInvite = !isDemo && rolesOf(appUser).some((r) => ['super_admin', 'dev', 'city_admin', 'synagogue_manager'].includes(r));
  const [managersBySyn, setManagersBySyn] = useState<Record<string, string[]> | null>(null);
  useEffect(() => {
    if (!canInvite) return;
    getUsersByHomeCity(cityId).then((users) => {
      const map: Record<string, string[]> = {};
      users.forEach((u) => (u.managedSynagogueIds ?? []).forEach((id) => {
        (map[id] ??= []).push(u.displayName || u.email || '');
      }));
      setManagersBySyn(map);
    }).catch(() => setManagersBySyn(null));
  }, [canInvite, cityId]);

  async function handleCreate(values: Record<string, string>) {
    setCreating(true);
    try {
      const base: Omit<Synagogue, 'id'> = {
        cityId,
        name: values.name.trim(),
        nusach: (values.nusach ?? '').split(',').filter(Boolean),
        address: { he: values.address.trim() },
        weeklySchedule: { shacharit: [], mincha: [], maariv: [] },
      };
      const id = await addSynagogue(base);
      setAdding(false);
      setSelected({ id, ...base });
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן ליצור בית כנסת');
    } finally {
      setCreating(false);
    }
  }

  function handleDeleteSynagogue(syn: Synagogue) {
    Alert.alert('מחיקת בית כנסת', `למחוק את "${syn.name}"?`, [
      { text: 'ביטול', style: 'cancel' },
      {
        text: 'מחק', style: 'destructive',
        onPress: async () => {
          try {
            // The hall first: its rule reads the synagogue, so once that is
            // gone a synagogue manager may no longer remove it.
            await deleteHall(syn.id).catch(() => {}); // most shuls have none
            await deleteSynagogue(syn.id);
          } catch (e: any) {
            Alert.alert('שגיאה', e.message);
          }
        },
      },
    ]);
  }

  const visible = synagogues
    .filter((s) => isAdmin || managed.includes(s.id))
    .filter((s) => !search || s.name.includes(search) || (s.address.he ?? s.address.en ?? '').includes(search));

  // Matched against `visible`, not the whole collection: `visible` is where this
  // screen encodes who may edit what, and a deep link that searched past it
  // would hand someone an editor the list would never have offered them. A
  // kosher_manager reached this screen that way and got owner-level access to
  // every business in the city.
  useEffect(() => {
    if (!focusId) return;
    const hit = visible.find((x: any) => x.id === focusId);
    if (hit) setSelected(hit);
  }, [focusId, visible]);

  // A gabbai with one shul has no list to choose from: open it, and let back
  // leave the screen, as for any other deep link.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (focusId || autoOpened.current || isAdmin || managed.length !== 1) return;
    const hit = visible.find((x) => x.id === managed[0]);
    if (!hit) return;
    autoOpened.current = true;
    deepLinked.current = true;
    setSelected(hit);
  }, [focusId, isAdmin, managed, visible]);

  useLayoutEffect(() => {
    // Reuses the native header (title + back button) to show which synagogue is
    // open, instead of a second colored bar duplicating it below.
    navigation.setOptions({
      title: selected ? selected.name : 'ניהול בית כנסת',
      // Hidden while viewing/editing a synagogue — the "+" (add) button belongs
      // to the list view only.
      headerRight: (isAdmin && !selected) ? () => (
        <TouchableOpacity
          onPress={() => setAdding((a) => !a)}
          style={{ marginRight: 4, padding: 6 }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name={adding ? 'close' : 'add'} size={26} color={Colors.white} />
        </TouchableOpacity>
      ) : undefined,
    });
  }, [navigation, isAdmin, adding, selected]);

  // Native back (header button, hardware back, swipe gesture) should return to
  // the list first, not pop this whole screen off the stack — and never drop
  // unsaved edits without asking. usePreventRemove covers all three, including
  // the iOS swipe on a native stack.
  const [dirty, setDirty] = useState(false);
  usePreventRemove(!!selected && (dirty || !deepLinked.current), ({ data }) => {
    const leave = () => {
      if (deepLinked.current) navigation.dispatch(data.action);
      else setSelected(null);
    };
    if (!dirty) { leave(); return; }
    Alert.alert('יש שינויים שלא נשמרו', 'לצאת בלי לשמור? השינויים יימחקו.', [
      { text: 'להמשיך לערוך', style: 'cancel' },
      { text: 'לצאת בלי לשמור', style: 'destructive', onPress: leave },
    ]);
  });

  if (selected) {
    return (
      <EditForm
        syn={selected}
        onBack={() => {
          if (deepLinked.current) navigation.goBack();
          else setSelected(null);
        }}
        onDirtyChange={setDirty}
        isDemo={isDemo}
        userId={appUser?.uid ?? ''}
        userName={appUser?.displayName ?? ''}
        initialSection={route.params?.section}
      />
    );
  }

  return (
    <View style={s.container}>
      {!adding && (
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput scrollEnabled={false} style={s.searchInput} placeholder="חפש בית כנסת..." value={search}
            onChangeText={setSearch} textAlign="right" />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {adding ? (
          <AddItemModal
            visible
            inline
            cityId={cityId}
            title="הוספת בית כנסת"
            accentColor={Colors.primary}
            submitting={creating}
            onClose={() => setAdding(false)}
            onSubmit={handleCreate}
            fields={[
              { key: 'name', label: 'שם בית הכנסת', placeholder: 'לדוגמה: בית כנסת הגדול', required: true },
              { key: 'address', label: 'כתובת', type: 'address', required: true },
              { key: 'nusach', label: 'נוסח', type: 'multidropdown', required: true, placeholder: 'בחר נוסח',
                options: nusachOptions.map(o => ({ value: o.key, label: o.label })) },
            ]}
          />
        ) : loading ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} size="large" />
        ) : visible.length === 0 ? (
          <View style={s.emptyState}>
            <Ionicons name="business-outline" size={56} color={Colors.textMuted} />
            <Text style={s.emptyTitle}>
              {managed.length === 0 && !isAdmin ? 'אין בתי כנסת מוקצים' : 'לא נמצאו תוצאות'}
            </Text>
            <Text style={s.emptySubtitle}>
              {managed.length === 0 && !isAdmin
                ? 'פנה למנהל המערכת כדי לקבל הרשאות ניהול'
                : 'נסה לשנות את החיפוש'}
            </Text>
          </View>
        ) : (
          <>
            <Text style={s.listCount}>{visible.length} בתי כנסת</Text>
            {visible.map((syn) => (
              <TouchableOpacity key={syn.id} style={s.listCard}
                onPress={() => setSelected(syn)} activeOpacity={0.8}>
                <View style={{ flex: 1 }}>
                  <Text style={s.listCardName}>{syn.name}</Text>
                  <Text style={s.listCardSub}>
                    {(syn.nusach ?? []).join(' / ')}{' '}
                    · {syn.address.he ?? syn.address.en ?? ''}
                  </Text>
                  {(syn.rabbiName ?? syn.rabbi) && (
                    <Text style={s.listCardDetail}>רב: {syn.rabbiName ?? syn.rabbi}</Text>
                  )}
                  {managersBySyn && (managersBySyn[syn.id]?.length ? (
                    <Text style={s.listCardDetail}>מנהל: {managersBySyn[syn.id].join(', ')}</Text>
                  ) : (
                    <TouchableOpacity style={s.noManager}
                      onPress={() => (navigation as any).navigate('CreateInvite', { role: 'gabbai', itemId: syn.id, itemName: syn.name })}>
                      <Ionicons name="alert-circle-outline" size={15} color={Colors.warning} />
                      <Text style={s.noManagerTxt}>אין מנהל לבית הכנסת</Text>
                      <Text style={s.noManagerCta}>הזמן גבאי ›</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity onPress={() => handleDeleteSynagogue(syn)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                </TouchableOpacity>
                <Ionicons name="chevron-back-outline" size={20} color={Colors.textMuted} />
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  selichotStart: {
    marginTop: Spacing.md, paddingTop: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.border, gap: 6,
  },
  selichotStartLabel: { fontSize: 14, fontWeight: '800', color: Colors.text },
  selichotStartHint:  { fontSize: 11, color: Colors.textMuted, lineHeight: 16 },
  selichotStartResult:{ fontSize: 12.5, fontWeight: '800', color: Colors.goldDeep },
  customRow:  { flexDirection: 'row', gap: 8, marginTop: 4 },
  customChip: {
    flex: 1, paddingVertical: 9, paddingHorizontal: 8, alignItems: 'center',
    borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  customChipOn:    { backgroundColor: Colors.goldDeep, borderColor: Colors.goldDeep },
  customChipTxt:   { fontSize: 12.5, fontWeight: '700', color: Colors.text },
  customChipSub:   { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  customChipTxtOn: { color: Colors.white },

  container:    { flex: 1, backgroundColor: Colors.background },
  searchBar:    { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.cardBackground, margin: Spacing.md, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, borderWidth: 1, borderColor: Colors.border },
  searchInput:  { flex: 1, fontSize: 15, color: Colors.text },
  listCount:    { fontSize: 13, color: Colors.textMuted, marginBottom: Spacing.sm },
  listCard:     { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, ...Shadow.card },
  listCardName: { fontSize: 16, fontWeight: '700', color: Colors.text },
  listCardSub:  { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  listCardDetail: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  noManager:    { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, alignSelf: 'flex-start', backgroundColor: '#FFF4E0', borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  noManagerTxt: { fontSize: 12, color: '#7A4A00', fontWeight: '600' },
  noManagerCta: { fontSize: 12, color: Colors.primary, fontWeight: '800' },
  emptyState:   { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  emptyTitle:   { fontSize: 18, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
  emptySubtitle:{ fontSize: 14, color: Colors.textMuted, textAlign: 'center', lineHeight: 20 },

  // Edit form
  editContent:  { paddingBottom: 40 },
  demoBanner:   { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF9C3', paddingHorizontal: Spacing.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F9E547' },
  demoBannerTxt:{ fontSize: 13, fontWeight: '600', color: Colors.goldDeep, flex: 1 },
  content:      { padding: Spacing.md, gap: Spacing.lg },
  section:      { gap: 6 },
  sectionGroup: { gap: Spacing.lg },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 1 },
  sectionHint:  { fontSize: 11, color: Colors.textMuted },
  card:         { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, ...Shadow.card, gap: 2 },

  sectionBar:      { backgroundColor: Colors.background, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sectionBarRow:   { flexDirection: 'row', gap: 6, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  sectionChip:     { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.cardBackground },
  sectionChipOn:   { backgroundColor: Colors.primary, borderColor: Colors.primary },
  sectionChipTxt:  { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  sectionChipTxtOn:{ color: Colors.white },
  fieldRow:     { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 10, gap: 8 },
  fieldLabel:   { fontSize: 12, color: Colors.textMuted, width: 80,  },
  fieldInput:   { flex: 1, fontSize: 15, color: Colors.text },
  fieldInputMulti: { minHeight: 60, textAlignVertical: 'top', paddingTop: 4 },

  nusachRow:    { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 8 },
  nusachChip:   { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  nusachChipTxt:{ fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  nusachChipPending: { borderStyle: 'dashed', borderColor: Colors.gold, backgroundColor: Colors.gold + '14' },
  nusachChipPendingTxt: { color: Colors.textSecondary },


  prayerBlock:  { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border, borderLeftWidth: 3, paddingLeft: 8, marginBottom: 4 },
  prayerBlockLabel: { fontSize: 13, fontWeight: '800', marginBottom: 6 },
  addSlotBtn:   { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 6 },
  addSlotTxt:   { fontSize: 13, fontWeight: '600' },

  notesInput:   { fontSize: 14, color: Colors.text, minHeight: 80, textAlignVertical: 'top' },
  saveBtn:           { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  unsavedBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md,
                paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
                backgroundColor: Colors.cardBackground, borderTopWidth: 2, borderTopColor: Colors.warning },
  unsavedTxt: { flex: 1, fontSize: 14, fontWeight: '600', color: Colors.text },
  unsavedBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: 18, paddingVertical: 10,
                minWidth: 120, alignItems: 'center' },
  unsavedBtnTxt: { color: Colors.white, fontWeight: '700', fontSize: 14 },
  saveBtnTxt:        { fontSize: 16, fontWeight: '700', color: Colors.white },
  submitEventBtn:    { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.events + '10', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.events + '40', paddingHorizontal: Spacing.md, paddingVertical: 14 },
  submitEventTitle:  { fontSize: 15, fontWeight: '700', color: Colors.text },
  submitEventSub:    { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },
  locBtn:       { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  locBtnTitle:  { fontSize: 14, fontWeight: '600', color: Colors.text },
  locBtnSub:    { fontSize: 11, color: Colors.textMuted },
});

// ─── Slot modal styles ────────────────────────────────────────────────────────
const sm = StyleSheet.create({
  seasonNote: {
    flexDirection: 'row', gap: 6, alignItems: 'flex-start',
    backgroundColor: Colors.gold + '12', borderRadius: Radius.sm,
    borderWidth: 1, borderColor: Colors.gold + '35',
    padding: 8, marginTop: 8,
  },
  seasonNoteTxt: { flex: 1, fontSize: 11.5, color: Colors.text, lineHeight: 16 },

  oneOffRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.sm },

  hint: { fontSize: 11, color: Colors.textMuted, marginTop: 6, lineHeight: 16 },

  sheetPad:     { paddingHorizontal: Spacing.lg, paddingBottom: 36, gap: 6 },
  header:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  title:        { fontSize: 18, fontWeight: '800', color: Colors.text },
  label:        { fontSize: 12, fontWeight: '700', color: Colors.textSecondary, marginTop: 8 },
  timeRow:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  timeHalf:     { width: 80, borderWidth: 2, borderColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 14, fontSize: 28, fontWeight: '800', color: Colors.text, textAlign: 'center' },
  timeHalfError:{ borderColor: Colors.danger },
  timeSep:      { fontSize: 32, fontWeight: '800', color: Colors.textSecondary },
  timeErrorTxt: { fontSize: 12, color: Colors.danger, textAlign: 'center', marginTop: 4 },
  daysRow:      { flexDirection: 'row', gap: 8, justifyContent: 'space-between', marginTop: 4 },
  dayChip:      { flex: 1, paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center', backgroundColor: Colors.background },
  dayChipOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dayChipTxt:   { fontSize: 14, fontWeight: '700', color: Colors.textMuted },
  dayChipTxtOn: { color: Colors.white },
  noteInput:    { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: Colors.text, minHeight: 80, textAlignVertical: 'top', marginTop: 4 },
  actions:      { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, marginBottom: 14 },
  deleteBtn:    { flexDirection: 'row', alignItems: 'center', gap: 4 },
  deleteTxt:    { fontSize: 13, color: Colors.danger, fontWeight: '600' },
  cancelBtn:    { paddingHorizontal: 16, paddingVertical: 10 },
  cancelTxt:    { fontSize: 14, color: Colors.textSecondary, fontWeight: '600' },
  saveBtn:      { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: 24, paddingVertical: 10 },
  saveTxt:      { fontSize: 14, color: Colors.white, fontWeight: '700' },

  // Prayer type selector
  typeRow:      { flexDirection: 'row', gap: 8, marginTop: 4 },
  wrapRow:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  typeChip:     { flex: 1, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center', backgroundColor: Colors.background },
  typeChipTxt:  { fontSize: 14, fontWeight: '700', color: Colors.textMuted },

  // Fixed / relative mode toggle
  modeRow:      { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.primary, overflow: 'hidden', marginTop: 8, marginBottom: 4 },
  modeBtn:      { flex: 1, paddingVertical: 9, alignItems: 'center' },
  modeBtnActive:{ backgroundColor: Colors.primary },
  modeBtnTxt:   { fontSize: 13, fontWeight: '700', color: Colors.primary },
  modeBtnTxtActive: { color: Colors.white },

  // Offset stepper
  offsetRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 4 },
  stepBtn:      { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.background, borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  stepSmall:    { fontSize: 13, fontWeight: '700', color: Colors.text },
  offsetVal:    { fontSize: 22, fontWeight: '800', color: Colors.text, minWidth: 60, textAlign: 'center' },
  relativePreview: { fontSize: 12, color: Colors.primary, textAlign: 'center', marginTop: 4, fontWeight: '600' },

  // Slot card
  slotCard:     { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.background, borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 6, borderWidth: 1, borderColor: Colors.border },
  slotCardTime: { fontSize: 18, fontWeight: '800', color: Colors.text, minWidth: 50, textAlign: 'center' },
  slotCardTimeRelative: { fontSize: 14, color: Colors.primary },
  slotCardDays: { fontSize: 13, color: Colors.textSecondary, fontWeight: '600' },
  slotCardNote: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  missingTag: { fontSize: 11, color: Colors.warning, fontWeight: '600', marginTop: 3 },
  emptySlots:   { fontSize: 12, color: Colors.textMuted, paddingVertical: 4 },
  pastDivider:  {
    fontSize: 11, fontWeight: '700', color: Colors.textMuted, textAlign: 'right',
    marginTop: 10, marginBottom: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border,
  },
});
