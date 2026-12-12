import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDeviceNotifications } from '../hooks/useDeviceNotifications';
import { Colors, Spacing, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * A slim strip for the screens whose whole value is an alert (eruv, kashrut)
 * when the phone blocks notifications — without them the user would never hear
 * about a change. One row: icon, a two-line message, a pill to fix it.
 */
export default function NotificationsOffBanner({ what }: { what: string }) {
  const allowed = useDeviceNotifications();
  if (allowed !== false) return null;
  return (
    <View style={s.wrap}>
      <View style={s.iconWrap}>
        <Ionicons name="notifications-off-outline" size={18} color={Colors.warning} />
      </View>
      <View style={s.textCol}>
        <Text style={s.title} numberOfLines={1}>{tr("עדכוני {{p0}} לא יגיעו למכשיר", { p0: what })}</Text>
        <Text style={s.sub} numberOfLines={2}>{tr("התראות המכשיר כבויות. עד להפעלת השירות במכשיר לא נוכל לעדכן אותך.")}</Text>
      </View>
      <TouchableOpacity
        onPress={() => { Linking.openSettings().catch(() => {}); }}
        style={s.pill}
        activeOpacity={0.8}
        accessibilityRole="button"
      >
        <Text style={s.pillTxt}>{tr("הפעל")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.warning + '40',
    paddingVertical: 12, paddingHorizontal: Spacing.md,
    marginHorizontal: Spacing.md, marginTop: Spacing.md, marginBottom: Spacing.sm,
  },
  iconWrap: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: Colors.warning + '1F',
    alignItems: 'center', justifyContent: 'center',
  },
  textCol: { flex: 1 },
  title: { fontSize: 14, fontWeight: '800', color: Colors.text },
  sub:   { fontSize: 12, color: Colors.textSecondary, marginTop: 1, lineHeight: 16 },
  pill: {
    backgroundColor: Colors.primary, borderRadius: 999,
    paddingVertical: 7, paddingHorizontal: 16,
  },
  pillTxt: { color: Colors.white, fontSize: 13, fontWeight: '800' },
});
