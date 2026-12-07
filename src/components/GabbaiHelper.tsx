import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius } from '../utils/theme';

/**
 * The gabbai's helper on the synagogue edit form: pick what you want to do, get
 * taken there with the steps. Admin screen, so Hebrew only.
 *
 * The steps quote button labels from the form and its modals — change one there
 * and change it here.
 */
export type GuideKey = 'minyan' | 'shabbat' | 'shiur' | 'cancel' | 'notice';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const GUIDES: Record<GuideKey, { title: string; icon: IconName; steps: string[]; action?: string }> = {
  minyan: {
    title: 'הוספה או שינוי של מניין', icon: 'time-outline', action: 'הוסף זמן תפילה',
    steps: [
      'לשינוי: לחצו על הזמן הקיים בלוח. להוספה: "הוסף זמן תפילה".',
      'מלאו את הפרטים ולחצו "שמור" בחלון.',
      'לסיום לחצו "שמור שינויים" בתחתית המסך.',
    ],
  },
  shabbat: {
    title: 'עדכון זמני שבת', icon: 'flame-outline', action: 'הוסף זמן שבת',
    steps: [
      'לשינוי: לחצו על הזמן הקיים. להוספה: "הוסף זמן שבת".',
      'מלאו את הפרטים ולחצו "שמור" בחלון.',
      'לסיום לחצו "שמור שינויים" בתחתית המסך.',
    ],
  },
  shiur: {
    title: 'הוספה או עדכון של שיעור', icon: 'book-outline', action: 'הוסף שיעור',
    steps: [
      'לשינוי: לחצו על השיעור ברשימה. להוספה: "הוסף שיעור".',
      'מלאו את הפרטים ולחצו "שמור" בחלון.',
      'לסיום לחצו "שמור שינויים" בתחתית המסך.',
    ],
  },
  cancel: {
    title: 'ביטול חד-פעמי של מניין', icon: 'close-circle-outline',
    steps: [
      'לחצו "בטל מניין".',
      'בחרו מניין ותאריכים (אפשר להוסיף סיבה) ולחצו "בטל".',
      'לסיום לחצו "שמור שינויים" בתחתית המסך.',
    ],
  },
  notice: {
    title: 'פרסום הודעה או אירוע', icon: 'megaphone-outline', action: 'הוסף אירוע',
    steps: [
      'לחצו "הוסף אירוע" ומלאו את הפרטים.',
      'לפרסום לכל הקהילה הפעילו "הגש לפרסום קהילתי".',
      'לסיום לחצו "שמור שינויים" בתחתית המסך.',
    ],
  },
};

export function GabbaiHelperCard({ missing, onPick, onHide }: {
  /** Things the record still lacks; each one leads to its guide. */
  missing: { text: string; guide: GuideKey }[];
  onPick: (key: GuideKey) => void;
  onHide: () => void;
}) {
  return (
    <View style={s.card}>
      <View style={s.head}>
        <Text style={s.title}>מה תרצו לעשות?</Text>
        <TouchableOpacity onPress={onHide} hitSlop={10} accessibilityLabel="הסתרת העזרה">
          <Ionicons name="close" size={20} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>
      {(Object.keys(GUIDES) as GuideKey[]).map((key) => (
        <TouchableOpacity key={key} style={s.row} onPress={() => onPick(key)} activeOpacity={0.7}>
          <Ionicons name={GUIDES[key].icon} size={19} color={Colors.primary} />
          <Text style={s.rowTxt}>{GUIDES[key].title}</Text>
          <Ionicons name="chevron-back" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      ))}
      {missing.length > 0 && (
        <View style={s.missing}>
          <Text style={s.missingTitle}>כדאי להשלים</Text>
          {missing.map((m) => (
            <TouchableOpacity key={m.text} onPress={() => onPick(m.guide)} hitSlop={6}>
              <Text style={s.missingTxt}>⚠ {m.text}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

/** The steps, shown inside the section the gabbai was taken to. */
export function GuideTip({ guide, onAction, onClose }: {
  guide: GuideKey; onAction?: () => void; onClose: () => void;
}) {
  const { title, steps, action } = GUIDES[guide];
  return (
    <View style={s.tip}>
      <Text style={s.tipTitle}>{title}</Text>
      {steps.map((step, i) => (
        <Text key={step} style={s.step}>{i + 1}. {step}</Text>
      ))}
      <View style={s.tipActions}>
        {!!action && !!onAction && (
          <TouchableOpacity style={s.btn} onPress={onAction}>
            <Text style={s.btnTxt}>{action}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={onClose} hitSlop={8}>
          <Text style={s.close}>הבנתי</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card:   { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md },
  head:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm },
  title:  { fontSize: 16, fontWeight: '700', color: Colors.text },
  row:    { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11,
            borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  rowTxt: { flex: 1, fontSize: 14, fontWeight: '600', color: Colors.text, textAlign: 'auto' },
  missing:      { marginTop: Spacing.sm, paddingTop: Spacing.sm, gap: 6,
                  borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  missingTitle: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  missingTxt:   { fontSize: 13, color: Colors.warning },
  tip:        { backgroundColor: Colors.primary + '12', borderWidth: 1, borderColor: Colors.primary,
                borderRadius: Radius.md, padding: Spacing.md, gap: 6, marginBottom: Spacing.sm },
  tipTitle:   { fontSize: 14, fontWeight: '700', color: Colors.primary },
  step:       { fontSize: 13, lineHeight: 19, color: Colors.text },
  tipActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  btn:        { backgroundColor: Colors.primary, borderRadius: Radius.sm, paddingHorizontal: 14, paddingVertical: 8 },
  btnTxt:     { color: Colors.white, fontSize: 13, fontWeight: '700' },
  close:      { fontSize: 13, fontWeight: '700', color: Colors.primary, padding: 6 },
});
