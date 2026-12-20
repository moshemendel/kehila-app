import React, { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, TextInput, TouchableOpacity, View, StyleSheet } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { uploadImage } from '../utils/uploadImage';
import BottomSheetModal from './BottomSheetModal';
import AddressField from './AddressField';
import MultiDateCalendar from './MultiDateCalendar';
import TimePicker from './TimePicker';
import { AppAlert as Alert } from './AppAlert';
import { submitShivaHouse } from '../services/shiva';
import { useAuth } from '../context/AuthContext';
import { managesContentIn } from '../utils/roles';
import { civilDateKey, israelNow } from '../utils/prayerUtils';
import { Colors, Spacing, Radius } from '../utils/theme';
import { PrayerKind } from '../types';
import { tr } from '../i18n/tr';

const PRAYERS: { key: PrayerKind; label: string }[] = [
  { key: 'shacharit', get label() { return tr("שחרית"); } },
  { key: 'mincha',    get label() { return tr("מנחה"); } },
  { key: 'maariv',    get label() { return tr("ערבית"); } },
];
const NUSACHIM = ['ספרדי', 'אשכנזי', 'עדות המזרח', 'תימני'];

interface Props {
  visible: boolean;
  onClose: () => void;
  cityId: string;
  userId: string;
}

/** A resident asks to publish the minyanim of a mourners' home. */
export default function ShivaFormSheet({ visible, onClose, cityId, userId }: Props) {
  const { appUser } = useAuth();
  const direct = managesContentIn(appUser, cityId);
  const [familyName, setFamilyName] = useState('');
  const [deceasedName, setDeceasedName] = useState('');
  const [mourners, setMourners] = useState('');
  const [visitingHours, setVisitingHours] = useState('');
  const [noticeUrl, setNoticeUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [address, setAddress] = useState('');
  const [nusach, setNusach] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [dates, setDates] = useState<string[]>([]);
  const [times, setTimes] = useState<Record<PrayerKind, string>>({ shacharit: '', mincha: '', maariv: '' });
  const [saving, setSaving] = useState(false);

  const today = civilDateKey(israelNow());
  const chosen = PRAYERS.filter((p) => times[p.key]).map((p) => ({ prayer: p.key, time: times[p.key] }));
  const ready = !!familyName.trim() && !!deceasedName.trim() && !!mourners.trim()
    && !!address.trim() && !!phone.trim() && dates.some((d) => d >= today) && !uploading;

  async function pickNotice() {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 1 });
    const uri = picked.canceled ? null : picked.assets?.[0]?.uri;
    if (!uri) return;
    setUploading(true);
    try {
      setNoticeUrl(await uploadImage(uri, `shiva/${userId}/${Date.now()}.jpg`, () => {}));
    } catch {
      Alert.alert(tr("שגיאה"), tr("העלאת התמונה נכשלה. נסו שוב."));
    } finally {
      setUploading(false);
    }
  }

  async function send() {
    if (!ready || saving) return;
    setSaving(true);
    try {
      await submitShivaHouse({
        cityId,
        createdBy: userId,
        familyName: familyName.trim(),
        address: address.trim(),
        phone: phone.trim(),
        deceasedName: deceasedName.trim(),
        mourners: mourners.trim(),
        ...(visitingHours.trim() ? { visitingHours: visitingHours.trim() } : {}),
        ...(noticeUrl ? { noticeUrl } : {}),
        ...(nusach ? { nusach } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        dates: [...dates].sort(),
        times: chosen,
      }, direct);
      setDeceasedName(''); setMourners(''); setVisitingHours(''); setNoticeUrl('');
      setFamilyName(''); setAddress(''); setNusach(''); setPhone(''); setNote(''); setDates([]);
      setTimes({ shacharit: '', mincha: '', maariv: '' });
      onClose();
      if (direct) Alert.alert(tr("פורסם"), tr("המודעה פורסמה."));
      else Alert.alert(tr("נשלח לאישור"), tr("המודעה תפורסם לאחר אישור."));
    } catch {
      Alert.alert(tr("שגיאה"), tr("השליחה נכשלה. נסו שוב."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={tr("מודעת אבל")} avoidKeyboard maxHeight="90%">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
        <Text style={s.hint}>{tr("המודעה, כולל הכתובת, תהיה גלויה לכל משתמשי האפליקציה. פרסמו בהסכמת המשפחה.")}</Text>

        <Text style={s.label}>{tr("שם הנפטר/ת")}</Text>
        <TextInput style={s.input} value={deceasedName} onChangeText={setDeceasedName} maxLength={60} />

        <Text style={s.label}>{tr("היושבים שבעה")}</Text>
        <TextInput style={s.input} value={mourners} onChangeText={setMourners} maxLength={200} multiline />

        <Text style={s.label}>{tr("שם המשפחה")}</Text>
        <TextInput style={s.input} value={familyName} onChangeText={setFamilyName} maxLength={40} />

        <Text style={s.label}>{tr("כתובת")}</Text>
        <AddressField value={address} onChange={setAddress} cityId={cityId} inputStyle={s.input} />

        <Text style={s.label}>{tr("טלפון ליצירת קשר")}</Text>
        <TextInput style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} />

        <Text style={s.label}>{tr("שעות ניחום אבלים (לא חובה)")}</Text>
        <TextInput style={s.input} value={visitingHours} onChangeText={setVisitingHours} maxLength={100} />

        <Text style={s.label}>{tr("תמונת מודעת האבל (לא חובה)")}</Text>
        {!!noticeUrl && <Image source={{ uri: noticeUrl }} style={s.notice} resizeMode="contain" />}
        <TouchableOpacity style={s.chip} onPress={pickNotice} disabled={uploading}>
          {uploading
            ? <ActivityIndicator size="small" color={Colors.primary} />
            : <Text style={s.chipTxt}>{noticeUrl ? tr("החלפת תמונה") : tr("בחירת תמונה")}</Text>}
        </TouchableOpacity>

        <Text style={s.label}>{tr("נוסח")}</Text>
        <View style={s.chips}>
          {NUSACHIM.map((n) => (
            <TouchableOpacity key={n} style={[s.chip, nusach === n && s.chipOn]} onPress={() => setNusach(nusach === n ? '' : n)}>
              <Text style={[s.chipTxt, nusach === n && s.chipTxtOn]}>{tr(n)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.label}>{tr("מניינים בבית (לא חובה)")}</Text>
        {PRAYERS.map((p) => (
          <View key={p.key} style={s.timeRow}>
            <Text style={s.timeLabel}>{p.label}</Text>
            <TimePicker value={times[p.key]} onChange={(v) => setTimes((t) => ({ ...t, [p.key]: v }))} />
          </View>
        ))}

        <Text style={s.label}>{tr("באילו ימים")}</Text>
        <Text style={s.hint}>{tr("בשבת מתפרסמת רק ערבית של מוצאי שבת, ובשישי בלי ערבית.")}</Text>
        <MultiDateCalendar value={dates} onChange={setDates} color={Colors.primary} initialMode="gregorian" />

        <Text style={s.label}>{tr("הערה (לא חובה)")}</Text>
        <TextInput style={s.input} value={note} onChangeText={setNote} maxLength={120} />

        <TouchableOpacity style={[s.send, (!ready || saving) && { opacity: 0.4 }]} disabled={!ready || saving} onPress={send}>
          <Text style={s.sendTxt}>{direct ? tr("פרסום") : tr("שליחה לאישור")}</Text>
        </TouchableOpacity>
      </ScrollView>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  body: { padding: Spacing.md, gap: Spacing.sm },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm },
  hint: { fontSize: 12, color: Colors.textMuted },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: Colors.text, textAlign: 'auto',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt: { fontSize: 13, fontWeight: '600', color: Colors.text },
  chipTxtOn: { color: Colors.white },
  notice: { width: '100%', height: 200, borderRadius: Radius.md, backgroundColor: Colors.background },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timeLabel: { fontSize: 14, fontWeight: '600', color: Colors.text },
  send: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', marginTop: Spacing.md },
  sendTxt: { color: Colors.white, fontSize: 15, fontWeight: '700' },
});
