import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { Colors, Radius, CardShell } from '../utils/theme';
import { MourningService } from '../types';
import { tr } from '../i18n/tr';

/** The Ministry of Religious Services' registration forms. */
const MINISTRY_FORM = /^https:\/\/[a-z0-9-]+\.m-datit\.org\.il\//i;

const ICON: Record<MourningService['kind'], keyof typeof Ionicons.glyphMap> = {
  register: 'document-text-outline',
  gemach: 'heart-outline',
  info: 'information-circle-outline',
  other: 'ellipsis-horizontal-circle-outline',
};

/**
 * One service the religious council offers — a title, a few lines, and the ways
 * to reach it (phone, email, https form). The same record the mourning tab
 * shows, drawn in the accent of whichever tab uses it.
 */
export default function CouncilServiceCard({ item, accent }: { item: MourningService; accent: string }) {
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  // A browser tab over the app, not a WebView: the app can't read what is typed
  // there (ID numbers, documents), which is what the privacy policy promises.
  const openPage = (url: string) => WebBrowser.openBrowserAsync(url).catch(() => open(url));
  return (
    <View style={s.card}>
      <View style={s.header}>
        <Ionicons name={ICON[item.kind] ?? ICON.other} size={20} color={accent} />
        <Text style={s.name}>{item.title}</Text>
      </View>
      {!!item.description && <Text style={s.desc}>{item.description}</Text>}
      <View style={s.actions}>
        {!!item.phone && (
          <TouchableOpacity style={[s.callBtn, { backgroundColor: accent }]} onPress={() => open(`tel:${item.phone}`)} activeOpacity={0.75}>
            <Ionicons name="call-outline" size={13} color={Colors.white} />
            <Text style={s.callTxt}>{item.phone}</Text>
          </TouchableOpacity>
        )}
        {!!item.email && (
          <TouchableOpacity style={[s.outlineBtn, { borderColor: accent + '55' }]} onPress={() => open(`mailto:${item.email}`)} activeOpacity={0.75}>
            <Ionicons name="mail-outline" size={14} color={accent} />
            <Text style={[s.outlineTxt, { color: accent }]}>{tr("שליחת מייל")}</Text>
          </TouchableOpacity>
        )}
        {!!item.url && /^https:\/\//i.test(item.url) && (
          <TouchableOpacity style={[s.outlineBtn, { borderColor: accent + '55' }]} onPress={() => openPage(item.url!)} activeOpacity={0.75}>
            <Ionicons name="open-outline" size={14} color={accent} />
            <Text style={[s.outlineTxt, { color: accent }]}>{tr("טופס / פרטים")}</Text>
          </TouchableOpacity>
        )}
      </View>
      {!!item.url && MINISTRY_FORM.test(item.url) && (
        <Text style={s.source}>{tr("הטופס נמצא באתר המשרד לשירותי דת")}</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { ...CardShell, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, fontWeight: '700', color: Colors.text, flex: 1 },
  desc: { fontSize: 13.5, color: Colors.textSecondary, marginTop: 6, lineHeight: 19 },
  source: { fontSize: 12, color: Colors.textMuted, marginTop: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  callBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full,
  },
  callTxt: { fontSize: 12.5, fontWeight: '700', color: Colors.white },
  outlineBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1,
  },
  outlineTxt: { fontSize: 12.5, fontWeight: '600' },
});
