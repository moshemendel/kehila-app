import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Modal,
  TouchableOpacity, ActivityIndicator, Linking,
} from 'react-native';
import ScreenHeader from '../../components/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCemeteries } from '../../hooks/useCemeteries';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import DeceasedSearch from '../../components/DeceasedSearch';
import { locateGrave, plotCentre } from '../../utils/graveLocator';
import { useAreas } from '../../hooks/useAreas';
import { useNavigateTo } from '../../hooks/useNavigateTo';
import { resolveNavTarget, hasNavTarget, NavTarget } from '../../utils/navigationApps';
import {
  computeAveilut, nextYahrzeit, HDate, monthsOf, daysInMonth, hebrewYearLabel,
  hebrewDayLabel, formatHDate, dateToHDate, hdateToDate,
} from '../../utils/aveilut';
import { formatHebrewDate } from '../../utils/hebrewDate';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { Cemetery, MourningService } from '../../types';

const ACCENT = Colors.cemetery;

const dmy = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayName = (d: Date) => `יום ${WEEKDAYS[d.getDay()]}`;

// ─── Collapsible section ──────────────────────────────────────────────────────

function Section({ icon, title, hint, children, defaultOpen = false }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string;
  children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={s.card}>
      <TouchableOpacity
        style={s.sectionHead} onPress={() => setOpen((o) => !o)} activeOpacity={0.7}
        accessibilityRole="button" accessibilityState={{ expanded: open }}
      >
        <Ionicons name={icon} size={20} color={ACCENT} />
        <View style={{ flex: 1 }}>
          <Text style={s.sectionTitle}>{title}</Text>
          {!!hint && <Text style={s.sectionHint}>{hint}</Text>}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
      </TouchableOpacity>
      {open && <View style={s.sectionBody}>{children}</View>}
    </View>
  );
}

// ─── Council services (phone / email / form) ─────────────────────────────────

const SERVICE_ICON: Record<MourningService['kind'], keyof typeof Ionicons.glyphMap> = {
  register: 'document-text-outline',
  gemach: 'heart-outline',
  info: 'information-circle-outline',
  other: 'ellipsis-horizontal-circle-outline',
};

function ServiceCard({ item }: { item: MourningService }) {
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  return (
    <View style={s.card}>
      <View style={s.cardHeader}>
        <Ionicons name={SERVICE_ICON[item.kind] ?? SERVICE_ICON.other} size={20} color={ACCENT} />
        <Text style={s.cardName}>{item.title}</Text>
      </View>
      {!!item.description && <Text style={s.serviceDesc}>{item.description}</Text>}
      <View style={s.actionRow}>
        {!!item.phone && (
          <TouchableOpacity style={s.callBtn} onPress={() => open(`tel:${item.phone}`)} activeOpacity={0.75}>
            <Ionicons name="call-outline" size={13} color={Colors.white} />
            <Text style={s.callTxt}>{item.phone}</Text>
          </TouchableOpacity>
        )}
        {!!item.email && (
          <TouchableOpacity style={s.outlineBtn} onPress={() => open(`mailto:${item.email}`)} activeOpacity={0.75}>
            <Ionicons name="mail-outline" size={14} color={ACCENT} />
            <Text style={s.outlineTxt}>שליחת מייל</Text>
          </TouchableOpacity>
        )}
        {!!item.url && /^https:\/\//i.test(item.url) && (
          <TouchableOpacity style={s.outlineBtn} onPress={() => open(item.url!)} activeOpacity={0.75}>
            <Ionicons name="open-outline" size={14} color={ACCENT} />
            <Text style={s.outlineTxt}>טופס / פרטים</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

// ─── Hebrew date field ───────────────────────────────────────────────────────

const ITEM_H = 44;

/** One scrolling column of choices; opens scrolled to the chosen one. */
function PickerColumn<T extends number>({ items, value, onPick, flex = 1 }: {
  items: { value: T; label: string }[]; value: T; onPick: (v: T) => void; flex?: number;
}) {
  const ref = React.useRef<ScrollView>(null);
  const at = Math.max(0, items.findIndex((i) => i.value === value));
  return (
    <ScrollView
      ref={ref} style={{ flex, height: ITEM_H * 5 }} showsVerticalScrollIndicator={false}
      contentOffset={{ x: 0, y: Math.max(0, at - 2) * ITEM_H }}
    >
      {items.map((i) => (
        <TouchableOpacity
          key={i.value} style={[s.pickItem, i.value === value && s.pickItemOn]}
          onPress={() => onPick(i.value)} activeOpacity={0.7}
        >
          <Text style={[s.pickTxt, i.value === value && s.pickTxtOn]}>{i.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

/**
 * A Hebrew date chosen by day, month and year — the way a death is dated.
 * Months follow the year picked (Adar I and II in a leap year) and the day is
 * kept inside the month.
 */
function HebrewDateField({ label, value, onChange, minYear, maxYear }: {
  label: string; value: HDate; onChange: (d: HDate) => void; minYear: number; maxYear: number;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);

  const years = [];
  for (let y = maxYear; y >= minYear; y--) years.push({ value: y, label: hebrewYearLabel(y) });
  const months = monthsOf(draft.year).map((m) => ({ value: m.value, label: m.name }));
  const days = Array.from({ length: daysInMonth(draft.year, draft.month) }, (_, i) =>
    ({ value: i + 1, label: hebrewDayLabel(i + 1) }));

  // Moving to a year without the chosen month (Adar II) or a shorter month
  // lands on the nearest valid one instead of an impossible date.
  const set = (p: Partial<HDate>) => setDraft((d) => {
    const n = { ...d, ...p };
    if (!monthsOf(n.year).some((m) => m.value === n.month)) n.month = 12;
    n.day = Math.min(n.day, daysInMonth(n.year, n.month));
    return n;
  });

  return (
    <View style={s.fieldRow}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TouchableOpacity
        style={s.dateBtn} activeOpacity={0.75}
        onPress={() => { setDraft(value); setOpen(true); }}
      >
        <Ionicons name="calendar-outline" size={15} color={ACCENT} />
        <Text style={s.dateBtnTxt}>{formatHDate(value)}</Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>{label}</Text>
            <Text style={s.sheetValue}>{formatHDate(draft)}</Text>
            <View style={s.pickRow}>
              <PickerColumn items={days} value={draft.day} onPick={(day) => set({ day })} />
              <PickerColumn items={months} value={draft.month} onPick={(month) => set({ month })} flex={1.4} />
              <PickerColumn items={years} value={draft.year} onPick={(year) => set({ year })} />
            </View>
            <View style={s.sheetBtns}>
              <TouchableOpacity style={s.sheetCancel} onPress={() => setOpen(false)} activeOpacity={0.75}>
                <Text style={s.sheetCancelTxt}>ביטול</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.sheetOk} activeOpacity={0.75}
                onPress={() => { onChange(draft); setOpen(false); }}
              >
                <Text style={s.sheetOkTxt}>אישור</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ─── Mourning calculator ─────────────────────────────────────────────────────

/** A day as the Hebrew date first, with its weekday and civil date beneath. */
function DayRow({ label, date, note }: { label: string; date: Date; note?: string }) {
  return (
    <View style={s.resultRow}>
      <Text style={s.resultLabel}>{label}</Text>
      <Text style={s.resultValue}>{formatHebrewDate(date)}</Text>
      <Text style={s.resultHe}>{dayName(date)} · {dmy(date)}</Text>
      {!!note && <Text style={s.resultNote}>{note}</Text>}
    </View>
  );
}

function AveilutCalculator() {
  const today = dateToHDate(new Date());
  const [burial, setBurial] = useState<HDate>(today);
  const [death, setDeath] = useState<HDate | null>(null);
  const a = computeAveilut(hdateToDate(burial));
  const yz = death ? nextYahrzeit(hdateToDate(death)) : null;

  return (
    <View>
      <HebrewDateField
        label="תאריך הקבורה" value={burial} onChange={setBurial}
        minYear={today.year - 1} maxYear={today.year}
      />
      <DayRow label="סיום השבעה" date={a.shivaEnd} note="בבוקר היום השביעי, אחרי תפילת שחרית" />
      <DayRow label="סיום השלושים" date={a.shloshimEnd} note="בבוקר היום השלושים" />
      <DayRow label="י״ב חודש (לבנים על הורים)" date={a.twelveMonthEnd} />

      <View style={s.divider} />
      <Text style={s.subTitle}>יום השנה (יארצייט)</Text>
      {death ? (
        <>
          <HebrewDateField
            label="תאריך הפטירה" value={death} onChange={setDeath}
            minYear={today.year - 120} maxYear={today.year}
          />
          {yz && <DayRow label={`יום השנה ה-${yz.years}`} date={yz.date} />}
        </>
      ) : (
        <TouchableOpacity style={s.outlineBtn} onPress={() => setDeath(today)} activeOpacity={0.75}>
          <Ionicons name="calendar-outline" size={14} color={ACCENT} />
          <Text style={s.outlineTxt}>חישוב יום השנה</Text>
        </TouchableOpacity>
      )}

      <Text style={s.disclaimer}>
        החישוב כללי: יום הקבורה נחשב יום ראשון. חגים, ראש חודש, שנה מעוברת וקבורה בלילה
        משנים את הספירה — לשאלות הלכתיות יש לפנות לרב.
      </Text>
    </View>
  );
}

// ─── Cemetery card ───────────────────────────────────────────────────────────

function CemeteryCard({ item, areaNames, navTarget, onNavigate }: {
  item: Cemetery; areaNames: string; navTarget: NavTarget; onNavigate: (t: NavTarget) => void;
}) {
  const call = () => { if (item.contactPhone) Linking.openURL(`tel:${item.contactPhone}`); };
  return (
    <View style={s.innerCard}>
      <View style={s.cardHeader}>
        <Ionicons name="flower-outline" size={18} color={ACCENT} />
        <Text style={s.cardName}>{item.name}</Text>
      </View>
      {!!areaNames && <Text style={s.areaNames}>{areaNames}</Text>}

      {(item.contactName || item.contactPhone) && (
        <View style={s.contactRow}>
          {!!item.contactName && <Text style={s.contactName}>{item.contactName}</Text>}
          {!!item.contactPhone && (
            <TouchableOpacity style={s.callBtn} onPress={call} activeOpacity={0.75}>
              <Ionicons name="call-outline" size={13} color={Colors.white} />
              <Text style={s.callTxt}>{item.contactPhone}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {hasNavTarget(navTarget) && (
        <TouchableOpacity style={s.directionsBtn} onPress={() => onNavigate(navTarget)} activeOpacity={0.75}>
          <Ionicons name="navigate-outline" size={14} color={ACCENT} />
          <Text style={s.directionsTxt}>ניווט</Text>
        </TouchableOpacity>
      )}

      {!!item.notes && <Text style={s.notes}>{item.notes}</Text>}
    </View>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────

export default function MourningScreen() {
  useAnalyticsTrack('cemeteries');
  const { bottom } = useSafeAreaInsets();
  const navigation = useNavigation();
  const cityId = useCityId();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const { cemeteries, loading } = useCemeteries(cityId, focused);
  // Areas do double duty here: naming which settlement(s) a cemetery serves
  // (nothing extra rendered for a plain city's one area), and as the
  // fallback pin for the ~4 of these 18 that only have a bare Waze link and
  // no coordinates of their own — see resolveNavTarget.
  const { areas } = useAreas(cityId);
  const { city } = useCity(cityId);
  const { go: navigateTo, sheet: navSheet } = useNavigateTo();

  function areaNamesFor(c: Cemetery): string {
    return (c.areaIds ?? [])
      .map((id) => areas.find((a) => a.id === id)?.name)
      .filter(Boolean)
      .join(' + ');
  }

  // A cemetery's areaIds can be plural (shared between two kibbutzim); the
  // fallback only needs one point to aim at, so the first is enough.
  function navTargetFor(c: Cemetery): NavTarget {
    return resolveNavTarget(
      { latitude: c.latitude, longitude: c.longitude, areaId: c.areaIds?.[0], wazeLink: c.directionsUrl },
      areas,
    );
  }

  // A search result names its cemetery and plot; this turns them into a way
  // there — to the plot itself when it has been pinned in the console, else
  // to the cemetery — or nothing when there is nowhere to aim.
  function navigateToGrave(
    cemeteryId: string, plot: string, row: string, grave: string, block?: string,
  ): { label: string; go: () => void } | undefined {
    const c = cemeteries.find((x) => x.id === cemeteryId);
    if (!c) return undefined;
    const key = block ? `${block}/${plot}` : plot;
    // Best first: the grave itself, worked out from the plot's outline and the
    // row and grave numbers; then the plot's middle; then its pin.
    const shape = plot ? c.plotShapes?.[key] : undefined;
    if (shape) {
      const at = shape.rows && shape.graves ? locateGrave(shape, row, grave, { rows: shape.rows, graves: shape.graves }) : null;
      const target = at ?? plotCentre(shape);
      return {
        label: at ? 'ניווט לקבר (בקירוב)' : `ניווט לחלקה ${plot}`,
        go: () => navigateTo({ latitude: target.latitude, longitude: target.longitude, walking: true }),
      };
    }
    const pin = plot ? c.plots?.[key] : undefined;
    if (pin) {
      return {
        label: `ניווט לחלקה ${plot}`,
        go: () => navigateTo({ latitude: pin.latitude, longitude: pin.longitude }),
      };
    }
    const target = navTargetFor(c);
    return hasNavTarget(target) ? { label: 'ניווט לבית העלמין', go: () => navigateTo(target) } : undefined;
  }

  const services = city?.mourningServices ?? [];

  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title="אבלות"
        subtitle="מידע ושירותים למשפחות האבלות"
      />

      <ScrollView
        contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {services.map((sv) => <ServiceCard key={sv.id} item={sv} />)}

        {city?.deceasedSearch && <DeceasedSearch cityId={cityId} onNavigate={navigateToGrave} />}

        <Section icon="calculator-outline" title="מחשבון אבלות" hint="שבעה, שלושים, שנה ויום השנה">
          <AveilutCalculator />
        </Section>

        <TouchableOpacity
          style={[s.card, s.studyCard]} activeOpacity={0.75}
          onPress={() => navigation.navigate('MourningStudy' as never)}
          accessibilityRole="button"
        >
          <Ionicons name="book-outline" size={20} color={ACCENT} />
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>לימוד לעילוי נשמה</Text>
            <Text style={s.sectionHint}>תהילים, משניות ומזמורי בית העלמין לפי שם הנפטר/ת</Text>
          </View>
          <Ionicons name="chevron-back" size={18} color={Colors.textMuted} />
        </TouchableOpacity>

        <Section icon="flower-outline" title="בתי עלמין" hint="אנשי קשר, כתובות וניווט" defaultOpen>
          {loading ? (
            <ActivityIndicator color={ACCENT} style={{ marginVertical: 20 }} />
          ) : cemeteries.length === 0 ? (
            <Text style={s.emptyText}>אין עדיין מידע על בתי עלמין</Text>
          ) : (
            cemeteries.map((c) => (
              <CemeteryCard
                key={c.id} item={c} areaNames={areaNamesFor(c)}
                navTarget={navTargetFor(c)} onNavigate={navigateTo}
              />
            ))
          )}
        </Section>
      </ScrollView>
      {navSheet}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  list: { padding: Spacing.md },

  card: { ...CardShell },
  innerCard: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border,
    paddingTop: 12, marginTop: 12,
  },
  cardHeader:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardName:    { fontSize: 16, fontWeight: '700', color: Colors.text, flex: 1 },
  areaNames:   { fontSize: 12.5, color: Colors.textMuted, marginTop: 2, marginRight: 26 },

  sectionHead:  { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  sectionHint:  { fontSize: 12.5, color: Colors.textMuted, marginTop: 1 },
  sectionBody:  { marginTop: 12 },

  serviceDesc: { fontSize: 13.5, color: Colors.textSecondary, marginTop: 6, lineHeight: 19 },
  actionRow:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },

  contactRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 10,
  },
  contactName: { fontSize: 13.5, color: Colors.textSecondary, fontWeight: '500' },
  callBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: ACCENT, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.full,
  },
  callTxt: { fontSize: 12.5, fontWeight: '700', color: Colors.white },

  outlineBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.full, borderWidth: 1, borderColor: ACCENT + '55',
  },
  outlineTxt: { fontSize: 12.5, fontWeight: '600', color: ACCENT },

  directionsBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    marginTop: 8, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: Radius.full, borderWidth: 1, borderColor: ACCENT + '55',
  },
  directionsTxt: { fontSize: 12, fontWeight: '600', color: ACCENT },

  notes: { fontSize: 12.5, color: Colors.textMuted, marginTop: 8, lineHeight: 17 },

  fieldRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: Colors.text },
  dateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full,
    borderWidth: 1, borderColor: ACCENT + '55',
  },
  dateBtnTxt: { fontSize: 14, fontWeight: '600', color: ACCENT },

  resultRow:   { marginTop: 10 },
  resultLabel: { fontSize: 12.5, color: Colors.textMuted },
  resultValue: { fontSize: 15, fontWeight: '700', color: Colors.text, marginTop: 1 },
  resultHe:    { fontSize: 13, color: Colors.textSecondary, marginTop: 1 },
  resultNote:  { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
  divider:     { height: StyleSheet.hairlineWidth, backgroundColor: Colors.border, marginVertical: 14 },
  subTitle:    { fontSize: 14, fontWeight: '700', color: Colors.text, marginTop: 10, marginBottom: 6 },
  disclaimer:  { fontSize: 12, color: Colors.textMuted, marginTop: 14, lineHeight: 17 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: Spacing.lg },
  sheet: { backgroundColor: Colors.white, borderRadius: Radius.lg, padding: Spacing.md },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, textAlign: 'center' },
  sheetValue: { fontSize: 14, color: ACCENT, fontWeight: '600', textAlign: 'center', marginTop: 2, marginBottom: 8 },
  pickRow: { flexDirection: 'row', gap: 6 },
  pickItem: { height: ITEM_H, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  pickItemOn: { backgroundColor: ACCENT + '18' },
  pickTxt: { fontSize: 16, color: Colors.textSecondary },
  pickTxtOn: { color: ACCENT, fontWeight: '700' },
  sheetBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  sheetCancel: {
    flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: Radius.full,
    borderWidth: 1, borderColor: ACCENT + '55',
  },
  sheetCancelTxt: { fontSize: 15, fontWeight: '600', color: ACCENT },
  sheetOk: { flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: Radius.full, backgroundColor: ACCENT },
  sheetOkTxt: { fontSize: 15, fontWeight: '700', color: Colors.white },

  studyCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', paddingVertical: 12 },
});
