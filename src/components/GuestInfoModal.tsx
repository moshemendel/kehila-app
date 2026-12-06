import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheetModal from './BottomSheetModal';
import { Colors, Spacing, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

interface Props {
  visible: boolean;
  onClose: () => void;
}

interface Row {
  label: string;
  guest: boolean;
  registered: boolean;
}

const ROWS: Row[] = [
  { get label() { return tr("גלישה בזמני תפילה, בתי כנסת, כשרות, מקוואות ואירועים"); }, guest: true,  registered: true  },
  { get label() { return tr("התראות עירוב וכשרות דחופות"); },                            guest: true,  registered: true  },
  { get label() { return tr("תזכורות תפילה מותאמות אישית ועדכוני קהילה כלליים"); },       guest: false, registered: true  },
  { get label() { return tr("קביעת תורים למקווה"); },                                     guest: false, registered: true  },
  { get label() { return tr("קבלת תפקידי ניהול (גבאי, מנהל עסק וכו׳)"); },                 guest: false, registered: true  },
  { get label() { return tr("שחזור החשבון ממכשיר אחר"); },                                guest: false, registered: true  },
];

function StatusIcon({ ok }: { ok: boolean }) {
  return ok
    ? <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
    : <Ionicons name="close-circle" size={18} color={Colors.textMuted} />;
}

export default function GuestInfoModal({ visible, onClose }: Props) {

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      title={tr("אורח לעומת משתמש רשום")}
      maxHeight="85%"
    >
      <Text style={s.subtitle}>
        {tr("כאורח/ת ניתן לגלוש בכל התוכן באפליקציה ללא צורך בהרשמה. הרשמה עם חשבון פותחת עוד כמה יכולות:")}
      </Text>

      <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
        {/* Column headers */}
        <View style={s.headerRow}>
          <View style={{ flex: 1 }} />
          <Text style={s.colHeader}>{tr("אורח")}</Text>
          <Text style={s.colHeader}>{tr("רשום")}</Text>
        </View>

        {ROWS.map((row) => (
          <View key={row.label} style={s.row}>
            <Text style={s.rowLabel}>{row.label}</Text>
            <View style={s.colCell}><StatusIcon ok={row.guest} /></View>
            <View style={s.colCell}><StatusIcon ok={row.registered} /></View>
          </View>
        ))}
      </ScrollView>

      <TouchableOpacity style={s.closeBtn} onPress={onClose}>
        <Text style={s.closeBtnText}>{tr("הבנתי")}</Text>
      </TouchableOpacity>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  subtitle: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', lineHeight: 19, marginBottom: Spacing.md },

  headerRow: { flexDirection: 'row', alignItems: 'center', paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: Colors.border, marginBottom: 4 },
  colHeader: { width: 56, textAlign: 'center', fontSize: 12, fontWeight: '700', color: Colors.textMuted },

  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  rowLabel: { flex: 1, fontSize: 13, color: Colors.text, textAlign: 'auto', lineHeight: 18 },
  colCell: { width: 56, alignItems: 'center' },

  closeBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.sm,
    paddingVertical: 13, alignItems: 'center', marginTop: Spacing.md,
  },
  closeBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
});
