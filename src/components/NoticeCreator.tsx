import React, { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import BottomSheetModal from './BottomSheetModal';
import { AppAlert as Alert } from './AppAlert';
import { uploadImage } from '../utils/uploadImage';
import { submitShivaHouse } from '../services/shiva';
import { useAuth } from '../context/AuthContext';
import { managesContentIn } from '../utils/roles';
import {
  createNoticeDraft, FinishedNotice, NOTICE_PAGE, NOTICE_RETURN, readNoticeDraft, removeNoticeDraft,
} from '../services/noticeDraft';
import { Colors, Spacing, Radius } from '../utils/theme';
import { PrayerKind } from '../types';
import { tr } from '../i18n/tr';

const PRAYER_LABEL: Record<PrayerKind, () => string> = {
  shacharit: () => tr("שחרית"),
  mincha: () => tr("מנחה"),
  maariv: () => tr("ערבית"),
};
const dmy = (iso: string) => iso.split('-').reverse().join('.');

/** Opens the notice generator inside the app, then asks before publishing what came back. */
export default function NoticeCreator({ cityId, userId, color }: { cityId: string; userId: string; color: string }) {
  const { appUser } = useAuth();
  const direct = managesContentIn(appUser, cityId);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<(FinishedNotice & { id: string }) | null>(null);

  async function open() {
    if (busy) return;
    setBusy(true);
    try {
      const id = await createNoticeDraft(userId);
      await WebBrowser.openAuthSessionAsync(`${NOTICE_PAGE}?draft=${id}`, NOTICE_RETURN);
      const finished = await readNoticeDraft(id);
      if (finished) setDraft({ ...finished, id });
      else await removeNoticeDraft(id);
    } catch {
      Alert.alert(tr("שגיאה"), tr("לא הצלחנו לפתוח את עורך המודעה. נסו שוב."));
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    if (draft) removeNoticeDraft(draft.id);
    setDraft(null);
  }

  async function publish() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const noticeUrl = await uploadImage(draft.image, `shiva/${userId}/${Date.now()}.jpg`, () => {});
      const { places, ...who } = draft.notice;
      for (const p of places) {
        await submitShivaHouse({
          ...who,
          cityId,
          createdBy: userId,
          noticeUrl,
          address: p.address,
          times: p.times,
          ...(p.visitingHours ? { visitingHours: p.visitingHours } : {}),
          ...(p.phone ? { phone: p.phone } : {}),
        }, direct);
      }
      removeNoticeDraft(draft.id);
      setDraft(null);
      if (direct) Alert.alert(tr("פורסם"), tr("המודעה פורסמה."));
      else Alert.alert(tr("נשלח לאישור"), tr("המודעה תפורסם לאחר אישור."));
    } catch {
      Alert.alert(tr("שגיאה"), tr("השליחה נכשלה. נסו שוב."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TouchableOpacity style={[s.open, { borderColor: color }]} onPress={open} activeOpacity={0.75} disabled={busy}>
        {busy && !draft
          ? <ActivityIndicator size="small" color={color} />
          : <Ionicons name="newspaper-outline" size={16} color={color} />}
        <Text style={[s.openTxt, { color }]}>{tr("יצירת מודעת אבל")}</Text>
      </TouchableOpacity>

      <BottomSheetModal visible={!!draft} onClose={discard} title={tr("פרסום המודעה באפליקציה")} maxHeight="90%">
        {draft && (
          <ScrollView contentContainerStyle={s.body}>
            <Image source={{ uri: draft.image }} style={s.notice} resizeMode="contain" />
            {draft.notice.places.map((p, i) => (
              <View key={i}>
                <Text style={s.address}>{p.address}</Text>
                {p.times.map((t, j) => (
                  <Text key={j} style={s.line}>{PRAYER_LABEL[t.prayer]()} {t.time}</Text>
                ))}
              </View>
            ))}
            {draft.notice.dates.length > 0 && (
              <Text style={s.line}>{dmy(draft.notice.dates[0])} – {dmy(draft.notice.dates[draft.notice.dates.length - 1])}</Text>
            )}
            <Text style={s.hint}>{tr("המודעה, כולל הכתובת, תהיה גלויה לכל משתמשי האפליקציה. פרסמו בהסכמת המשפחה.")}</Text>
            <TouchableOpacity style={[s.send, { backgroundColor: color }, busy && { opacity: 0.4 }]} disabled={busy} onPress={publish}>
              {busy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.sendTxt}>{direct ? tr("פרסום") : tr("שליחה לאישור")}</Text>}
            </TouchableOpacity>
          </ScrollView>
        )}
      </BottomSheetModal>
    </>
  );
}

const s = StyleSheet.create({
  open: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.md, paddingVertical: Spacing.sm, marginTop: Spacing.sm,
  },
  openTxt: { fontSize: 14, fontWeight: '700' },
  body: { padding: Spacing.md, gap: Spacing.sm },
  notice: { width: '100%', aspectRatio: 297 / 209.6, backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border },
  address: { fontSize: 15, fontWeight: '700', color: Colors.text },
  line: { fontSize: 14, color: Colors.textSecondary },
  hint: { fontSize: 12, color: Colors.textSecondary },
  send: { borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  sendTxt: { color: '#fff', fontWeight: '700' },
});
