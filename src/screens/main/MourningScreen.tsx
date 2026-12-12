import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Modal,
  TouchableOpacity, ActivityIndicator, Linking, LayoutChangeEvent,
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
import ReadingModal from '../../components/ReadingModal';
import { useReadingScale } from '../../components/ReadingView';
import { locateGrave, plotCentre } from '../../utils/graveLocator';
import { useAreas } from '../../hooks/useAreas';
import { useNavigateTo } from '../../hooks/useNavigateTo';
import { resolveNavTarget, hasNavTarget, NavTarget } from '../../utils/navigationApps';
import {
  computeAveilut, nextYahrzeits, HDate, monthsOf, daysInMonth, hebrewYearLabel,
  hebrewDayLabel, formatHDate, dateToHDate, hdateToDate, civilToHDate,
} from '../../utils/aveilut';
import { formatHebrewDate } from '../../utils/hebrewDate';
import { usePrayerFont } from '../../utils/prayerFont';
import { useTodayZmanim } from '../../hooks/useTodayZmanim';
import {
  halachicDay, birkatOccasions, withAdditions, Occasion, OCCASION_NAMES,
} from '../../utils/birkatAdditions';
import { liturgyFor, Liturgy, StudyNusach } from '../../utils/soulLetters';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { Cemetery, MourningService } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useShivaHouses } from '../../hooks/useShivaHouses';
import ShivaCard from '../../components/ShivaCard';
import ShivaFormSheet from '../../components/ShivaFormSheet';
import { fwdIcon, currentLang } from '../../i18n';
import { transliterate } from '../../i18n/translit';
import { tr } from '../../i18n/tr';

const ACCENT = Colors.cemetery;

const dmy = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayName = (d: Date) => tr("יום {{p0}}", { p0: tr(WEEKDAYS[d.getDay()]) });

// ─── Collapsible section ──────────────────────────────────────────────────────

function Section({ icon, title, hint, children, open, onToggle, onLayout, closeAtEnd = false }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string;
  children: React.ReactNode;
  /** Held by the screen, which keeps one section open at a time. */
  open: boolean; onToggle: () => void; onLayout: (e: LayoutChangeEvent) => void;
  /** For long texts: a second close button under the content, so finishing
   *  reading does not mean scrolling back up to the title. */
  closeAtEnd?: boolean;
}) {
  return (
    <View style={s.card} onLayout={onLayout}>
      <TouchableOpacity
        style={s.sectionHead} onPress={onToggle} activeOpacity={0.7}
        accessibilityRole="button" accessibilityState={{ expanded: open }}
      >
        <Ionicons name={icon} size={20} color={ACCENT} />
        <View style={{ flex: 1 }}>
          <Text style={s.sectionTitle}>{title}</Text>
          {!!hint && <Text style={s.sectionHint}>{hint}</Text>}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
      </TouchableOpacity>
      {open && (
        <View style={s.sectionBody}>
          {children}
          {closeAtEnd && (
            <TouchableOpacity style={s.closeEnd} onPress={onToggle} activeOpacity={0.75}>
              <Ionicons name="chevron-up" size={15} color={ACCENT} />
              <Text style={s.closeEndTxt}>{tr("סגירה")}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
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
            <Text style={s.outlineTxt}>{tr("שליחת מייל")}</Text>
          </TouchableOpacity>
        )}
        {!!item.url && /^https:\/\//i.test(item.url) && (
          <TouchableOpacity style={s.outlineBtn} onPress={() => open(item.url!)} activeOpacity={0.75}>
            <Ionicons name="open-outline" size={14} color={ACCENT} />
            <Text style={s.outlineTxt}>{tr("טופס / פרטים")}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

// ─── Date fields ─────────────────────────────────────────────────────────────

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

/** A labelled date button that opens a sheet of picker columns. */
function DateSheet({ label, value, draft, onOpen, onConfirm, children }: {
  label: string; value: string; draft: string;
  onOpen: () => void; onConfirm: () => void; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.fieldRow}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TouchableOpacity style={s.dateBtn} activeOpacity={0.75} onPress={() => { onOpen(); setOpen(true); }}>
        <Ionicons name="calendar-outline" size={15} color={ACCENT} />
        <Text style={s.dateBtnTxt}>{value}</Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>{label}</Text>
            <Text style={s.sheetValue}>{draft}</Text>
            <View style={s.pickRow}>{children}</View>
            <View style={s.sheetBtns}>
              <TouchableOpacity style={s.sheetCancel} onPress={() => setOpen(false)} activeOpacity={0.75}>
                <Text style={s.sheetCancelTxt}>{tr("ביטול")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.sheetOk} activeOpacity={0.75}
                onPress={() => { onConfirm(); setOpen(false); }}
              >
                <Text style={s.sheetOkTxt}>{tr("אישור")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
    <DateSheet
      label={label} value={formatHDate(value)} draft={formatHDate(draft)}
      onOpen={() => setDraft(value)} onConfirm={() => onChange(draft)}
    >
      <PickerColumn items={days} value={draft.day} onPick={(day) => set({ day })} />
      <PickerColumn items={months} value={draft.month} onPick={(month) => set({ month })} flex={1.4} />
      <PickerColumn items={years} value={draft.year} onPick={(year) => set({ year })} />
    </DateSheet>
  );
}

const CIVIL_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

/** The same, by the civil calendar; a day still to come becomes today. */
function CivilDateField({ label, value, onChange, minYear }: {
  label: string; value: Date; onChange: (d: Date) => void; minYear: number;
}) {
  const parts = (d: Date) => ({ year: d.getFullYear(), month: d.getMonth(), day: d.getDate() });
  const [draft, setDraft] = useState(parts(value));
  const length = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const date = new Date(draft.year, draft.month, draft.day, 12);

  const years = [];
  for (let y = new Date().getFullYear(); y >= minYear; y--) years.push({ value: y, label: String(y) });
  const months = CIVIL_MONTHS.map((name, i) => ({ value: i, label: tr(name) }));
  const days = Array.from({ length: length(draft.year, draft.month) }, (_, i) =>
    ({ value: i + 1, label: String(i + 1) }));

  const set = (p: Partial<typeof draft>) => setDraft((d) => {
    const n = { ...d, ...p };
    n.day = Math.min(n.day, length(n.year, n.month));
    return n;
  });

  return (
    <DateSheet
      label={label} value={dmy(value)} draft={dmy(date)}
      onOpen={() => setDraft(parts(value))}
      onConfirm={() => onChange(date > new Date() ? new Date() : date)}
    >
      <PickerColumn items={days} value={draft.day} onPick={(day) => set({ day })} />
      <PickerColumn items={months} value={draft.month} onPick={(month) => set({ month })} flex={1.4} />
      <PickerColumn items={years} value={draft.year} onPick={(year) => set({ year })} />
    </DateSheet>
  );
}

// ─── A date in either calendar ───────────────────────────────────────────────

/** A pair or more of choices, one of them taken. */
function Chips<T extends string>({ choices, value, onPick }: {
  choices: [T, string][]; value: T; onPick: (v: T) => void;
}) {
  return (
    <View style={s.chipRow}>
      {choices.map(([k, label]) => (
        <TouchableOpacity
          key={k} style={[s.chip, value === k && s.chipOn]} onPress={() => onPick(k)}
          activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: value === k }}
        >
          <Text style={[s.chipTxt, value === k && s.chipTxtOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

type EventName = 'פטירה' | 'קבורה';
type TimeOfDay = 'day' | 'night' | 'unknown';

/** One Hebrew date the entry may come to. `when` is set only while the time is
 *  unknown, and says which of the two this is. */
interface Outcome { date: HDate; when?: string }

interface DateEntry {
  event: EventName;
  calendar: 'hebrew' | 'civil';
  /** None until the time is answered, two when it is not known. */
  outcomes: Outcome[];
  fields: React.ReactNode;
}

/** Where the time of day can be looked up. */
const FIND_THE_TIME: Record<EventName, string> = {
  get ['פטירה']() { return tr("אפשר לברר את השעה בתעודת הפטירה או אצל החברה קדישא. על המצבה כתוב בדרך כלל התאריך העברי."); },
  get ['קבורה']() { return tr("אפשר לברר את השעה אצל החברה קדישא."); },
};

/**
 * The date of a death or a burial, in whichever calendar it is remembered.
 * A civil date holds two Hebrew ones, parted at sunset, so the time of day is
 * asked and never assumed.
 */
function useDateEntry({ event, yearsBack }: { event: EventName; yearsBack: number }): DateEntry {
  const today = dateToHDate(new Date());
  const [calendar, setCalendar] = useState<'hebrew' | 'civil'>('hebrew');
  const [hebrew, setHebrew] = useState<HDate>(today);
  const [hebrewPicked, setHebrewPicked] = useState(false);
  const [civil, setCivil] = useState(() => new Date());
  const [time, setTime] = useState<TimeOfDay | null>(null);

  const before = { date: civilToHDate(civil, false), when: tr("לפני השקיעה") };
  const after = { date: civilToHDate(civil, true), when: tr("אחרי השקיעה") };
  const outcomes: Outcome[] = calendar === 'hebrew' ? [{ date: hebrew }]
    : time === 'day' ? [{ date: before.date }]
    : time === 'night' ? [{ date: after.date }]
    : time === 'unknown' ? [before, after]
    : [];
  const label = tr("תאריך ה{{event}}", { event: tr(event) });

  // The date already entered carries over to the other calendar, as far as it
  // is known: a civil date without its time does not settle a Hebrew one.
  const pickCalendar = (next: 'hebrew' | 'civil') => {
    if (next === calendar) return;
    if (next === 'hebrew') {
      if (outcomes.length === 1) setHebrew(outcomes[0].date);
      setHebrewPicked(false);
    } else if (hebrewPicked) {
      setCivil(hdateToDate(hebrew));
      setTime(null);
    }
    setCalendar(next);
  };

  const fields = (
    <>
      <Chips
        choices={[['hebrew', tr("תאריך עברי")], ['civil', tr("תאריך לועזי")]]}
        value={calendar} onPick={pickCalendar}
      />
      {calendar === 'hebrew' ? (
        <HebrewDateField
          label={label} value={hebrew}
          onChange={(d) => { setHebrew(d); setHebrewPicked(true); }}
          minYear={today.year - yearsBack} maxYear={today.year}
        />
      ) : (
        <>
          <CivilDateField
            label={label} value={civil} onChange={setCivil}
            minYear={new Date().getFullYear() - yearsBack}
          />
          <Text style={s.fieldLabel}>{tr("שעת ה{{event}}", { event: tr(event) })}</Text>
          <Chips<TimeOfDay | 'none'>
            choices={[['day', tr("לפני השקיעה")], ['night', tr("אחרי השקיעה")], ['unknown', tr("לא ידוע")]]}
            value={time ?? 'none'} onPick={(v) => v !== 'none' && setTime(v)}
          />
          <Text style={s.resultNote}>
            {tr("״אחרי השקיעה״ הוא עד חצות הלילה; אחרי חצות בוחרים ״לפני השקיעה״. ב{{event}} בין השקיעה לצאת הכוכבים יש לשאול רב.", { event: tr(event) })}
          </Text>
          {time === null && <Text style={s.askTime}>{tr("בחרו את שעת ה{{event}} כדי לראות את התוצאה.", { event: tr(event) })}</Text>}
          {time === 'unknown' && (
            <Text style={s.askTime}>
              {tr("מוצגות שתי האפשרויות. {{p0}} לקביעה יש לשאול רב.", { p0: FIND_THE_TIME[event] })}
            </Text>
          )}
        </>
      )}
    </>
  );
  return { event, calendar, outcomes, fields };
}

/** What follows from each Hebrew date the entry may come to. */
function Outcomes({ entry, children }: { entry: DateEntry; children: (date: HDate) => React.ReactNode }) {
  return (
    <>
      {entry.outcomes.map(({ date, when }) => (
        <View key={when ?? 'one'} style={!!when && s.outcome}>
          {entry.calendar === 'civil' && (
            <View style={s.resultRow}>
              <Text style={s.resultLabel}>
                {tr("תאריך ה{{event}} העברי{{p1}}", { event: tr(entry.event), p1: when ? tr(", אם {{when}}", { when }) : '' })}
              </Text>
              <Text style={s.resultValue}>{formatHDate(date)}</Text>
            </View>
          )}
          {children(date)}
        </View>
      ))}
    </>
  );
}

// ─── Yahrzeit ────────────────────────────────────────────────────────────────

/** The date of death, and the next yahrzeit that follows from it. */
function YahrzeitCalculator() {
  const death = useDateEntry({ event: "פטירה", yearsBack: 120 });
  return (
    <View>
      {death.fields}
      <Outcomes entry={death}>
        {(date) => nextYahrzeits(hdateToDate(date)).map((yz) => (
          <DayRow key={yz.custom ?? 'all'} label={tr("יום השנה ה-{{years}}", { years: yz.years })} date={yz.date} note={yz.custom} />
        ))}
      </Outcomes>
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

/** The ends of the mourning periods for a burial on one Hebrew date. */
function AveilutDays({ burial }: { burial: HDate }) {
  const a = computeAveilut(hdateToDate(burial));
  return (
    <>
      <DayRow label={tr("סיום השבעה")} date={a.shivaEnd} note={tr("בבוקר היום השביעי, אחרי תפילת שחרית")} />
      <DayRow label={tr("סיום השלושים")} date={a.shloshimEnd} note={tr("בבוקר היום השלושים")} />
      <DayRow
        label={tr("י״ב חודש (לבנים על הורים)")} date={a.twelveMonthEnd}
        note={a.twelveMonthInLeapYear ? tr("שנה מעוברת: האבלות היא י״ב חודשים, ומסתיימת לפני יום השנה") : undefined}
      />
    </>
  );
}

function AveilutCalculator() {
  const burial = useDateEntry({ event: "קבורה", yearsBack: 1 });

  return (
    <View>
      {burial.fields}
      <Outcomes entry={burial}>{(date) => <AveilutDays burial={date} />}</Outcomes>

      <Text style={s.disclaimer}>
        {tr("החישוב כללי: יום הקבורה נחשב יום ראשון, וקבורה בלילה שייכת ליום שאחריו. חגים משנים את הספירה — לשאלות הלכתיות יש לפנות לרב.")}
      </Text>
    </View>
  );
}

// ─── Cemetery blessing ───────────────────────────────────────────────────────

/** Ashkenaz and Sefard share a wording; the Eastern communities have theirs. */
const BLESSING_CHOICES: [StudyNusach, string][] = [['ashkenaz', 'אשכנז וספרד'], ['edot', 'עדות המזרח']];

function CemeteryBlessing({ council }: { council?: Liturgy }) {
  const font = usePrayerFont();
  const [nusach, setNusach] = useState<StudyNusach>('ashkenaz');
  const found = liturgyFor('cemeteryBlessing', nusach, council);
  return (
    <View>
      <View style={s.chipRow}>
        {BLESSING_CHOICES.map(([k, label]) => (
          <TouchableOpacity
            key={k} style={[s.chip, nusach === k && s.chipOn]} onPress={() => setNusach(k)}
            activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: nusach === k }}
          >
            <Text style={[s.chipTxt, nusach === k && s.chipTxtOn]}>{tr(label)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {found?.lines.map((line, i) => (
        // A line wholly in parentheses is the rule for saying it.
        <Text key={i} style={line.startsWith('(') && line.endsWith(')') ? s.blessingRule : [s.blessing, font]}>{line}</Text>
      ))}
    </View>
  );
}

// ─── A prayer of the Eastern communities ─────────────────────────────────────

/** A prayer's paragraphs, in the size chosen on the reading page. */
function PrayerLines({ lines, draft }: { lines: string[]; draft: boolean }) {
  const font = usePrayerFont();
  const scale = useReadingScale();
  return (
    <>
      {draft && <Text style={s.blessingRule}>{tr("הנוסח טרם אושר על ידי המועצה הדתית.")}</Text>}
      {lines.map((line, i) => (
        <Text
          key={i}
          style={line.startsWith('(') && line.endsWith(')')
            ? [s.rubric, { fontSize: 13 * scale, lineHeight: 20 * scale }]
            : [s.blessing, font, { fontSize: 21 * scale, lineHeight: 34 * scale }]}
        >
          {line}
        </Text>
      ))}
    </>
  );
}

/** A text that so far exists only in the Eastern communities' wording. */
function EasternPrayer({ title, prayer, council, compose }: {
  title: string; prayer: string; council?: Liturgy;
  /** Changes the paragraphs before they are drawn (the day's additions). */
  compose?: (lines: string[]) => string[];
}) {
  const [reading, setReading] = useState(false);
  const found = liturgyFor(prayer, 'edot', council);
  if (!found) return null;
  const lines = compose ? compose(found.lines) : found.lines;
  return (
    <View>
      <TouchableOpacity
        style={s.readBtn} onPress={() => setReading(true)} activeOpacity={0.75} accessibilityRole="button"
      >
        <Ionicons name="play-circle-outline" size={18} color={ACCENT} />
        <Text style={s.readBtnTxt}>{tr("קריאה עם גלילה")}</Text>
      </TouchableOpacity>
      <PrayerLines lines={lines} draft={found.draft} />
      {reading && (
        <ReadingModal accent={ACCENT} title={title} subtitle={tr("נוסח עדות המזרח")} onClose={() => setReading(false)}>
          <View style={s.card}>
            <PrayerLines lines={lines} draft={found.draft} />
          </View>
        </ReadingModal>
      )}
    </View>
  );
}

// ─── Birkat HaMazon for mourners ─────────────────────────────────────────────

const ALL_OCCASIONS: Occasion[] = ['roshChodesh', 'chanukah', 'purim'];

/**
 * The blessing with today's additions already in place. The Hebrew day turns at
 * the city's sunset; a meal that began before it is a question for a rabbi, so
 * every addition can also be shown by hand.
 */
function BirkatAvelim({ cityId, council }: { cityId: string; council?: Liturgy }) {
  const zmanim = useTodayZmanim(cityId);
  const [showAll, setShowAll] = useState(false);
  const day = halachicDay(new Date(), zmanim?.shkia);
  const today = birkatOccasions(day);
  const names = today.map((o) => OCCASION_NAMES[o]).join(' ו');

  return (
    <View>
      <View style={s.todayBox}>
        <Text style={s.todayTxt}>
          {formatHebrewDate(day)}
          {today.length ? tr(" · היום {{names}}, והתוספות מופיעות במקומן.", { names }) : tr(" · היום אין תוספות.")}
          {' '}{tr("התאריך מתחלף בשקיעה.")}
        </Text>
        <TouchableOpacity onPress={() => setShowAll((v) => !v)} activeOpacity={0.75} accessibilityRole="button">
          <Text style={s.todayBtn}>{showAll ? tr("הצגה לפי היום בלבד") : tr("הצגת כל התוספות")}</Text>
        </TouchableOpacity>
      </View>
      <EasternPrayer
        title={tr("ברכת המזון לאבלים")} prayer="birkatAvelim" council={council}
        compose={(lines) => withAdditions(lines, showAll ? ALL_OCCASIONS : today)}
      />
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
          <Text style={s.directionsTxt}>{tr("ניווט")}</Text>
        </TouchableOpacity>
      )}

      {!!item.notes && <Text style={s.notes}>{item.notes}</Text>}
    </View>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────

/** The collapsible sections, top to bottom. */
const SECTIONS = ['cemeteries', 'calculator', 'yahrzeit', 'blessing', 'tziduk', 'birkat'] as const;
type SectionKey = typeof SECTIONS[number];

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
      .map((id) => { const n = areas.find((a) => a.id === id)?.name; return n ? transliterate(n, currentLang()) : n; })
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
        label: at ? tr("ניווט לקבר (בקירוב)") : tr("ניווט לחלקה {{plot}}", { plot }),
        go: () => navigateTo({ latitude: target.latitude, longitude: target.longitude, walking: true }),
      };
    }
    const pin = plot ? c.plots?.[key] : undefined;
    if (pin) {
      return {
        label: tr("ניווט לחלקה {{plot}}", { plot }),
        go: () => navigateTo({ latitude: pin.latitude, longitude: pin.longitude }),
      };
    }
    const target = navTargetFor(c);
    return hasNavTarget(target) ? { label: tr("ניווט לבית העלמין"), go: () => navigateTo(target) } : undefined;
  }

  const services = city?.mourningServices ?? [];
  const { appUser, isGuest } = useAuth();
  const shivaHouses = useShivaHouses(cityId);
  const [shivaForm, setShivaForm] = useState(false);

  // One section open at a time: opening another closes it.
  const [openSection, setOpenSection] = useState<SectionKey | null>('cemeteries');
  const scroller = useRef<ScrollView>(null);
  // A section opened below the one that closes moves up by its length; this is
  // the one to bring back into view once it has been laid out in its new place.
  const showNext = useRef<SectionKey | null>(null);
  const section = (key: SectionKey) => ({
    open: openSection === key,
    onToggle: () => {
      const closesAbove = !!openSection && openSection !== key
        && SECTIONS.indexOf(openSection) < SECTIONS.indexOf(key);
      showNext.current = closesAbove ? key : null;
      setOpenSection(openSection === key ? null : key);
    },
    onLayout: (e: LayoutChangeEvent) => {
      if (showNext.current !== key) return;
      showNext.current = null;
      scroller.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - Spacing.md), animated: false });
    },
  });

  return (
    <View style={s.container}>
      <ScreenHeader
        color={ACCENT}
        title={tr("אבלות")}
        subtitle={tr("מידע ושירותים למשפחות האבלות")}
      />

      <ScrollView
        ref={scroller}
        contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Who is sitting shiva now; a family's notice reaches here once approved. */}
        <Text style={[s.sectionTitle, { marginBottom: Spacing.sm }]}>{tr("יושבים שבעה")}</Text>
        {shivaHouses.length === 0
          ? <Text style={s.emptyText}>{tr("אין כרגע מודעות אבל")}</Text>
          : shivaHouses.map((h) => <ShivaCard key={h.id} house={h} cityName={city?.name} />)}
        {!!appUser && !isGuest && (
          <TouchableOpacity style={s.directionsBtn} onPress={() => setShivaForm(true)} activeOpacity={0.75}>
            <Ionicons name="add-circle-outline" size={16} color={ACCENT} />
            <Text style={s.directionsTxt}>{tr("פרסום מודעת אבל")}</Text>
          </TouchableOpacity>
        )}
        <View style={{ height: Spacing.md }} />

        <Section icon="flower-outline" title={tr("בתי עלמין")} hint={tr("אנשי קשר, כתובות וניווט")} {...section('cemeteries')}>
          {loading ? (
            <ActivityIndicator color={ACCENT} style={{ marginVertical: 20 }} />
          ) : cemeteries.length === 0 ? (
            <Text style={s.emptyText}>{tr("אין עדיין מידע על בתי עלמין")}</Text>
          ) : (
            cemeteries.map((c) => (
              <CemeteryCard
                key={c.id} item={c} areaNames={areaNamesFor(c)}
                navTarget={navTargetFor(c)} onNavigate={navigateTo}
              />
            ))
          )}
        </Section>

        {services.map((sv) => <ServiceCard key={sv.id} item={sv} />)}

        {city?.deceasedSearch && <DeceasedSearch cityId={cityId} onNavigate={navigateToGrave} />}

        <Section {...section('calculator')} icon="calculator-outline" title={tr("מחשבון אבלות")} hint={tr("שבעה, שלושים וי״ב חודש")}>
          <AveilutCalculator />
        </Section>

        <Section {...section('yahrzeit')} icon="calendar-outline" title={tr("יום השנה (יארצייט)")} hint={tr("לפי תאריך פטירה עברי או לועזי")}>
          <YahrzeitCalculator />
        </Section>

        <TouchableOpacity
          style={[s.card, s.studyCard]} activeOpacity={0.75}
          onPress={() => navigation.navigate('MourningStudy' as never)}
          accessibilityRole="button"
        >
          <Ionicons name="book-outline" size={20} color={ACCENT} />
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>{tr("לימוד לעילוי נשמה")}</Text>
            <Text style={s.sectionHint}>{tr("תהילים, משניות ומזמורי בית העלמין לפי שם הנפטר/ת")}</Text>
          </View>
          <Ionicons name={fwdIcon()} size={18} color={Colors.textMuted} />
        </TouchableOpacity>

        <Section {...section('blessing')} icon="chatbubble-ellipses-outline" title={tr("ברכת בית העלמין")} hint={tr("נאמרת בראיית קברי ישראל")}>
          <CemeteryBlessing council={city?.mourningLiturgy} />
        </Section>

        <Section {...section('tziduk')} icon="reader-outline" title={tr("צידוק הדין")} hint={tr("נוסח עדות המזרח")} closeAtEnd>
          <EasternPrayer title={tr("צידוק הדין")} prayer="tzidukHaDin" council={city?.mourningLiturgy} />
        </Section>

        <Section {...section('birkat')} icon="restaurant-outline" title={tr("ברכת המזון לאבלים")} hint={tr("נוסח עדות המזרח")} closeAtEnd>
          <BirkatAvelim cityId={cityId} council={city?.mourningLiturgy} />
        </Section>
      </ScrollView>
      {navSheet}
      {!!appUser && (
        <ShivaFormSheet visible={shivaForm} onClose={() => setShivaForm(false)} cityId={cityId} userId={appUser.uid} />
      )}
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
  askTime:     { fontSize: 13, fontWeight: '700', color: ACCENT, marginTop: 10, lineHeight: 19 },
  outcome:     { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, marginTop: 14 },
  resultNote:  { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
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

  blessing: { fontSize: 21, lineHeight: 34, color: Colors.text, marginBottom: 10, writingDirection: 'rtl' },
  blessingRule: {
    fontSize: 13.5, lineHeight: 21, color: Colors.textSecondary, backgroundColor: ACCENT + '14',
    borderRadius: Radius.md, padding: 10, marginBottom: 12, writingDirection: 'rtl',
  },
  rubric: { fontSize: 13, lineHeight: 20, color: Colors.textMuted, marginVertical: 6, writingDirection: 'rtl' },
  readBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 12,
    paddingVertical: 10, borderRadius: Radius.full, borderWidth: 1.5, borderColor: ACCENT,
  },
  readBtnTxt: { fontSize: 14, fontWeight: '700', color: ACCENT },
  closeEnd: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14,
    paddingVertical: 10, borderRadius: Radius.full, borderWidth: 1, borderColor: ACCENT + '55',
  },
  closeEndTxt: { fontSize: 14, fontWeight: '700', color: ACCENT },
  todayBox: { borderWidth: 1, borderColor: ACCENT + '55', borderRadius: Radius.md, padding: 10, marginBottom: 12 },
  todayTxt: { fontSize: 13.5, lineHeight: 21, color: Colors.textSecondary, writingDirection: 'rtl' },
  todayBtn: { fontSize: 13.5, fontWeight: '700', color: ACCENT, marginTop: 6 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: Colors.border,
  },
  chipOn: { borderColor: ACCENT, backgroundColor: ACCENT + '18' },
  chipTxt: { fontSize: 13.5, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: ACCENT, fontWeight: '700' },

  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', paddingVertical: 12 },
});
