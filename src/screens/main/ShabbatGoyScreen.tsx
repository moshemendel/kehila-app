import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, FlatList,
  TouchableOpacity, TextInput, ActivityIndicator, Linking, Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import LocationLine from '../../components/LocationLine';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { AppAlert as Alert } from '../../components/AppAlert';
import ScreenHeader, { HeaderButton } from '../../components/ScreenHeader';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useAuth } from '../../context/AuthContext';
import { Colors, Spacing, Radius, CardShell } from '../../utils/theme';
import { ShabbatGoy } from '../../types';
import ReadingModal from '../../components/ReadingModal';
import { Blocks } from '../../components/MarriageReadings';
import LAWS from '../../data/shabbatGoyLaws.json';
import { tr } from '../../i18n/tr';
import AskRabbiLink from '../../components/AskRabbiLink';

const ACCENT = Colors.goldDeep;

/** The approved helpers of one city, by name. */
function useShabbatGoys(cityId: string) {
  const [items, setItems] = useState<ShabbatGoy[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!cityId) return;
    const q = query(collection(db, 'shabbatGoys'), where('cityId', '==', cityId), where('status', '==', 'approved'));
    return onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as ShabbatGoy)
          .sort((a, b) => a.name.localeCompare(b.name, 'he')));
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [cityId]);
  return { items, loading };
}

function GoyCard({ item }: { item: ShabbatGoy }) {
  return (
    <View style={s.card}>
      <Text style={s.cardName}>{item.name}</Text>
      {!!item.area && <LocationLine style={s.cardMeta}>{item.area}</LocationLine>}
      {!!item.notes && <Text style={s.cardNotes}>{item.notes}</Text>}
      {/* Shown, not dialled for you: on Shabbat the call itself is the question. */}
      <TouchableOpacity style={s.callBtn} onPress={() => Linking.openURL(`tel:${item.phone}`)} activeOpacity={0.75}>
        <Ionicons name="call-outline" size={14} color={Colors.white} />
        <Text style={s.callTxt}>{item.phone}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Non-Jews in the city who can be asked for help on Shabbat where halacha allows. */
export default function ShabbatGoyScreen() {
  useAnalyticsTrack('shabbat_goy');
  const navigation = useNavigation<any>();
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const { isGuest } = useAuth();
  const { items, loading } = useShabbatGoys(cityId);
  const [lawsOpen, setLawsOpen] = useState(false);

  function add() {
    if (isGuest) {
      Alert.alert(tr("נדרשת התחברות"), tr("כדי להוסיף לרשימה יש להתחבר עם חשבון."), [
        { text: tr("ביטול"), style: 'cancel' },
        { text: tr("התחבר"), onPress: () => navigation.navigate('Auth', { returnTo: 'ShabbatGoySubmit' }) },
      ]);
      return;
    }
    navigation.navigate('ShabbatGoySubmit');
  }

  const note = (
    <>
      <Text style={s.note}>
        {tr("אמירה לנכרי בשבת מותרת רק במקרים מסוימים. בכל שאלה יש להתייעץ עם רב מוסמך, ועדיף לתאם מראש לפני השבת.")}
      </Text>
      <TouchableOpacity style={s.lawsBtn} onPress={() => setLawsOpen(true)} activeOpacity={0.8} accessibilityRole="button">
        <Ionicons name="list-outline" size={20} color={ACCENT} />
        <Text style={s.lawsTxt}>{tr("עיקרי הדינים – אמירה לנכרי בשבת")}</Text>
        <Ionicons name="chevron-back" size={18} color={Colors.textMuted} />
      </TouchableOpacity>
      <AskRabbiLink color={ACCENT} />
    </>
  );

  return (
    <View style={s.root}>
      <ScreenHeader
        color={ACCENT}
        title={tr("גוי של שבת")}
        subtitle={tr("מי שאפשר לפנות אליו בשבת במקרה הצורך")}
        onBack={() => navigation.goBack()}
        actions={<HeaderButton icon="add" onPress={add} label={tr("הוספה לרשימה")} />}
      />
      {loading ? (
        <ActivityIndicator color={ACCENT} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <GoyCard item={item} />}
          ListHeaderComponent={note}
          ListEmptyComponent={(
            <View style={s.empty}>
              <Ionicons name="hand-left-outline" size={48} color={Colors.border} />
              <Text style={s.emptyTitle}>{tr("הרשימה עדיין ריקה")}</Text>
              <TouchableOpacity style={s.emptyBtn} onPress={add} activeOpacity={0.8}>
                <Text style={s.emptyBtnTxt}>{tr("הוספה לרשימה")}</Text>
              </TouchableOpacity>
            </View>
          )}
          contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        />
      )}
      {lawsOpen && (
        <ReadingModal accent={ACCENT} title={tr("אמירה לנכרי בשבת")} onClose={() => setLawsOpen(false)} autoScroll={false}>
          <Blocks blocks={LAWS as string[][]} />
          <AskRabbiLink color={ACCENT} onBeforeNavigate={() => setLawsOpen(false)} />
        </ReadingModal>
      )}
    </View>
  );
}

/** A resident's suggestion; it waits for a content manager before anyone sees it. */
export function ShabbatGoySubmitScreen() {
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const { appUser, firebaseUser } = useAuth();
  const cityId = useCityId();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [notes, setNotes] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit() {
    const uid = appUser?.uid ?? firebaseUser?.uid;
    if (!cityId || !uid) { Alert.alert(tr("שגיאה"), tr("אין הרשאה לשלוח — ודא שהינך מחובר")); return; }
    if (!name.trim())  { Alert.alert(tr("שגיאה"), tr("יש להזין שם")); return; }
    if (!phone.trim()) { Alert.alert(tr("שגיאה"), tr("יש להזין מספר טלפון")); return; }
    if (!agreed)       { Alert.alert(tr("שגיאה"), tr("יש לאשר שהאדם הסכים לפרסום פרטיו")); return; }

    setSaving(true);
    try {
      await addDoc(collection(db, 'shabbatGoys'), {
        cityId,
        name: name.trim(),
        phone: phone.trim(),
        area: area.trim() || null,
        notes: notes.trim() || null,
        status: 'pending',
        createdBy: uid,
        createdByName: appUser?.displayName ?? null,
        createdAt: serverTimestamp(),
      });
      Alert.alert(tr("תודה!"), tr("הפרטים נשלחו לאישור. לאחר בדיקה הם יופיעו ברשימה."),
        [{ text: tr("סגור"), onPress: () => navigation.goBack() }]);
    } catch (err: any) {
      Alert.alert(tr("שגיאה"), err?.code === 'permission-denied'
        ? tr("אין הרשאה לשלוח — ודא שהינך מחובר") : tr("לא ניתן לשלוח. נסה שנית."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={s.root}>
      <ScreenHeader
        color={ACCENT}
        title={tr("הוספת גוי של שבת")}
        subtitle={tr("הבקשה תשלח לאישור מנהל")}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={[s.form, { paddingBottom: bottom + 40 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.label}>{tr("שם")}{' '}<Text style={s.required}>*</Text></Text>
        <TextInput scrollEnabled={false} style={s.input} value={name} onChangeText={setName}
          placeholder={tr("שם מלא")} placeholderTextColor={Colors.textMuted} textAlign="right" />

        <Text style={s.label}>{tr("טלפון")}{' '}<Text style={s.required}>*</Text></Text>
        <TextInput scrollEnabled={false} style={s.input} value={phone} onChangeText={setPhone}
          placeholder="050-0000000" placeholderTextColor={Colors.textMuted} keyboardType="phone-pad" textAlign="right" />

        <Text style={s.label}>{tr("אזור בעיר")}</Text>
        <TextInput scrollEnabled={false} style={s.input} value={area} onChangeText={setArea}
          placeholder={tr("שכונה או רחוב")} placeholderTextColor={Colors.textMuted} textAlign="right" />

        <Text style={s.label}>{tr("הערות")}</Text>
        <TextInput scrollEnabled={false} style={[s.input, s.textarea]} value={notes} onChangeText={setNotes}
          placeholder={tr("שפות, מתי זמין, וכדומה")} placeholderTextColor={Colors.textMuted}
          multiline numberOfLines={3} textAlign="right" textAlignVertical="top" />

        <View style={s.agreeRow}>
          <Switch value={agreed} onValueChange={setAgreed} trackColor={{ true: ACCENT }} thumbColor={Colors.white} />
          <Text style={s.agreeTxt}>{tr("האדם הסכים ששמו ומספר הטלפון שלו יפורסמו באפליקציה")}</Text>
        </View>

        <TouchableOpacity style={[s.submitBtn, saving && { opacity: 0.6 }]} onPress={submit} disabled={saving} activeOpacity={0.8}>
          {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={s.submitTxt}>{tr("שלח לאישור")}</Text>}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  lawsBtn: { ...CardShell, flexDirection: 'row', alignItems: 'center', gap: 10 },
  lawsTxt: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text, writingDirection: 'rtl' },
  root: { flex: 1, backgroundColor: Colors.background },
  list: { padding: Spacing.md, gap: 12 },
  note: { fontSize: 13, lineHeight: 19, color: Colors.textSecondary },

  card: { ...CardShell },
  cardName: { fontSize: 16, fontWeight: '700', color: Colors.text },
  cardMeta: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  cardNotes: { fontSize: 13, color: Colors.textSecondary, lineHeight: 18, marginTop: 4 },
  callBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10,
    backgroundColor: ACCENT, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 8,
  },
  callTxt: { fontSize: 13, fontWeight: '700', color: Colors.white },

  empty: { alignItems: 'center', padding: 40, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textSecondary },
  emptyBtn: { marginTop: 8, backgroundColor: ACCENT, borderRadius: Radius.md, paddingHorizontal: 20, paddingVertical: 12 },
  emptyBtnTxt: { fontSize: 15, fontWeight: '700', color: Colors.white },

  form: { padding: Spacing.md, gap: 4 },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginTop: 14, marginBottom: 6 },
  required: { color: Colors.danger },
  input: {
    backgroundColor: Colors.cardBackground, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: 12, fontSize: 15, color: Colors.text,
  },
  textarea: { height: 90, paddingTop: 12 },
  agreeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  agreeTxt: { flex: 1, fontSize: 13.5, lineHeight: 19, color: Colors.text },
  submitBtn: { marginTop: 24, backgroundColor: ACCENT, borderRadius: Radius.md, paddingVertical: 16, alignItems: 'center' },
  submitTxt: { fontSize: 16, fontWeight: '800', color: Colors.white },
});
