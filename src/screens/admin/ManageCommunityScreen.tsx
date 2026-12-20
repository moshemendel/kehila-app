/** A synagogue's management: its listing, and its community (requests, members, messages). */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { managesContent } from '../../utils/roles';
import BottomSheetModal from '../../components/BottomSheetModal';
import { AppAlert as Alert } from '../../components/AppAlert';
import {
  addManualMember, approveAndMerge, removeMember, sendCommunityMessage, setMemberStatus,
  updateMember, watchMembers, watchMessages,
} from '../../services/community';
import { CommunityMember, CommunityMessage } from '../../types';
import { Colors, Radius, Spacing } from '../../utils/theme';
import { nameTaken } from '../../utils/charges';

type Editing = { id: string | null; name: string; phone: string; groups: string };
/** null = every active member. */
type Target = { label: string; ids: string[] } | null;

/** The parts of the synagogue editor, one tile each. */
const EDIT_TILES = [
  { section: 'details', label: 'פרטים', icon: 'information-circle-outline' },
  { section: 'weekday', label: 'תפילות חול', icon: 'time-outline' },
  { section: 'shabbat', label: 'שבת', icon: 'flame-outline' },
  { section: 'shiurim', label: 'שיעורים', icon: 'book-outline' },
  { section: 'notices', label: 'מודעות ואירועים', icon: 'megaphone-outline' },
  { section: 'images', label: 'תמונות', icon: 'images-outline' },
] as const;

const parseGroups = (text: string) => [...new Set(text.split(',').map((g) => g.trim()).filter(Boolean))];

export default function ManageCommunityScreen() {
  const { synagogueId } = useRoute<any>().params;
  const navigation = useNavigation<any>();
  const { appUser } = useAuth();
  // Who the editor itself would let in; running the community does not grant it.
  const canEdit = managesContent(appUser)
    || (appUser?.roles ?? (appUser?.role ? [appUser.role] : [])).includes('synagogue_manager')
    || !!appUser?.managedSynagogueIds?.includes(synagogueId);
  const [members, setMembers] = useState<CommunityMember[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [merging, setMerging] = useState<CommunityMember | null>(null);
  const [composing, setComposing] = useState(false);
  const [target, setTarget] = useState<Target>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => watchMembers(synagogueId, setMembers, () => setDenied(true)), [synagogueId]);
  useEffect(() => watchMessages(synagogueId, null, setMessages), [synagogueId]);

  const pending = useMemo(() => (members ?? []).filter((m) => m.status === 'pending'), [members]);
  const active = useMemo(() => (members ?? []).filter((m) => m.status === 'active'), [members]);
  const manual = useMemo(() => active.filter((m) => m.source === 'manual'), [active]);
  const groups = useMemo(() => [...new Set(active.flatMap((m) => m.groups))].sort(), [active]);
  const shown = active.filter((m) => `${m.displayName} ${m.phone}`.includes(search.trim()));
  const reachable = (ids: string[] | null) => active.filter((m) => m.uid && (!ids || ids.includes(m.id))).length;

  const failed = () => Alert.alert('שגיאה', 'הפעולה נכשלה. נסו שוב.');

  if (denied) return <Text style={s.empty}>אין לחשבון הזה הרשאה לנהל את הקהילה.</Text>;
  if (!members) return <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />;

  async function save() {
    if (!editing?.name.trim()) return;
    const name = editing.name.trim().slice(0, 60);
    const phone = editing.phone.trim().slice(0, 20);
    if (nameTaken(members!, name, editing.id)) {
      Alert.alert('שם קיים', `כבר יש מתפלל בשם ${name}. הוסיפו תוספת ייחודית, למשל "${name} נץ".`);
      return;
    }
    try {
      if (editing.id) await updateMember(synagogueId, editing.id, { displayName: name, phone, groups: parseGroups(editing.groups) });
      else await addManualMember(synagogueId, name, phone, parseGroups(editing.groups));
      setEditing(null);
    } catch { failed(); }
  }

  function remove(id: string, name: string) {
    Alert.alert('הסרה מהקהילה', `להסיר את ${name}?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'הסרה', style: 'destructive', onPress: () => { removeMember(synagogueId, id).then(() => setEditing(null)).catch(failed); } },
    ]);
  }

  function compose(to: Target) {
    setEditing(null);
    setTarget(to);
    setComposing(true);
  }

  async function send() {
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      const res = await sendCommunityMessage(synagogueId, title.trim(), body.trim(), target?.ids ?? null);
      setComposing(false);
      setTitle('');
      setBody('');
      Alert.alert('נשלח', `ההודעה נשלחה ל-${res.recipients} מתפללים.`);
    } catch (e: any) {
      // The function words its refusals for the gabbai (Shabbat, daily limit…).
      Alert.alert('ההודעה לא נשלחה', e?.message ?? 'נסו שוב.');
    } finally { setBusy(false); }
  }

  const chip = (label: string, on: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} style={[s.chip, on && s.chipOn]} onPress={onPress}>
      <Text style={[s.chipTxt, on && s.chipTxtOn]}>{label}</Text>
    </TouchableOpacity>
  );
  const button = (label: string, onPress: () => void, outline = false) => (
    <TouchableOpacity style={[s.button, outline && s.buttonOutline]} onPress={onPress} disabled={busy}>
      <Text style={[s.buttonTxt, outline && s.buttonOutlineTxt]}>{label}</Text>
    </TouchableOpacity>
  );
  const input = (value: string, onChangeText: (v: string) => void, placeholder: string, extra: object = {}) => (
    <TextInput style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder}
      placeholderTextColor={Colors.textMuted} {...extra} />
  );

  return (
    <>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {canEdit && (
          <>
            <Text style={s.heading}>בית הכנסת</Text>
            <View style={s.grid}>
              {EDIT_TILES.map((t) => (
                <TouchableOpacity key={t.section} style={s.tile}
                  onPress={() => navigation.navigate('ManageSynagogue', { focusId: synagogueId, section: t.section })}>
                  <Ionicons name={t.icon} size={26} color={Colors.primary} />
                  <Text style={s.tileTxt}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        <Text style={s.heading}>הקהילה</Text>
        {button('עליות, נדרים ותשלומים', () => navigation.navigate('ManageCharges', { synagogueId }))}
        {button('הוצאות', () => navigation.navigate('ManageExpenses', { synagogueId }))}
        {button('אזכרות', () => navigation.navigate('ManageMemorials', { synagogueId }))}
        {button('שמחות והקדשות', () => navigation.navigate('ManageBoardItems', { synagogueId }))}
        {button('הודעה לקהילה', () => compose(null), true)}

        {pending.length > 0 && <Text style={s.heading}>בקשות הצטרפות ({pending.length})</Text>}
        {pending.map((m) => (
          <View key={m.id} style={s.card}>
            <Text style={s.name}>{m.displayName}</Text>
            {!!m.phone && <Text style={s.sub}>{m.phone}</Text>}
            <View style={s.row}>
              {button('אישור', () => { setMemberStatus(synagogueId, m.id, 'active').catch(failed); })}
              {manual.length > 0 && button('איחוד עם רשום', () => setMerging(m), true)}
              {button('דחייה', () => { setMemberStatus(synagogueId, m.id, 'rejected').catch(failed); }, true)}
            </View>
          </View>
        ))}

        <View style={s.headingRow}>
          <Text style={s.heading}>מתפללים ({active.length})</Text>
          <TouchableOpacity onPress={() => setEditing({ id: null, name: '', phone: '', groups: '' })}>
            <Text style={s.link}>+ הוספה ידנית</Text>
          </TouchableOpacity>
        </View>
        {active.length > 8 && input(search, setSearch, 'חיפוש לפי שם או טלפון')}
        {shown.map((m) => (
          <TouchableOpacity key={m.id} style={[s.card, s.memberRow]}
            onPress={() => setEditing({ id: m.id, name: m.displayName, phone: m.phone, groups: m.groups.join(', ') })}>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{m.displayName}</Text>
              <Text style={s.sub}>{[m.phone, ...m.groups, m.uid ? '' : 'ללא אפליקציה'].filter(Boolean).join(' · ')}</Text>
            </View>
            {!!m.phone && (
              <TouchableOpacity onPress={() => Linking.openURL(`tel:${m.phone}`)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="call-outline" size={20} color={Colors.primary} />
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        ))}
        {active.length === 0 && <Text style={s.empty}>עדיין אין מתפללים. שתפו את ברקוד בית הכנסת או הוסיפו ידנית.</Text>}

        {messages.length > 0 && <Text style={s.heading}>הודעות שנשלחו</Text>}
        {messages.slice(0, 20).map((m) => (
          <View key={m.id} style={s.card}>
            <Text style={s.name}>{m.title}</Text>
            <Text style={s.messageBody}>{m.body}</Text>
            <Text style={s.sub}>
              {m.createdAt?.toDate().toLocaleDateString('he-IL')} · {m.recipientUids.length} נמענים
            </Text>
          </View>
        ))}
      </ScrollView>

      <BottomSheetModal visible={!!editing} onClose={() => setEditing(null)} avoidKeyboard maxHeight="90%"
        title={editing?.id ? 'פרטי מתפלל' : 'הוספת מתפלל'}>
        {editing && (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            {input(editing.name, (name) => setEditing({ ...editing, name }), 'שם מלא', { maxLength: 60 })}
            {input(editing.phone, (phone) => setEditing({ ...editing, phone }), 'טלפון', { keyboardType: 'phone-pad', maxLength: 20 })}
            {input(editing.groups, (g) => setEditing({ ...editing, groups: g }), 'קבוצות, מופרדות בפסיק (למשל: ותיקין)')}
            {!editing.id && <Text style={s.sub}>הוסיפו רק מתפלל שיודע שהוא נרשם.</Text>}
            {button('שמירה', save)}
            {editing.id && active.some((m) => m.id === editing.id && m.uid) &&
              button('שליחת הודעה', () => compose({ label: editing.name, ids: [editing.id!] }), true)}
            {editing.id && (
              <TouchableOpacity onPress={() => remove(editing.id!, editing.name)}>
                <Text style={s.danger}>הסרה מהקהילה</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
      </BottomSheetModal>

      <BottomSheetModal visible={!!merging} onClose={() => setMerging(null)} title="איחוד עם מתפלל רשום">
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet}>
          <Text style={s.sub}>הרשומה הידנית תימחק, והקבוצות שלה יעברו אל {merging?.displayName}.</Text>
          {manual.map((m) => (
            <TouchableOpacity key={m.id} style={s.card}
              onPress={() => { approveAndMerge(synagogueId, merging!, m).then(() => setMerging(null)).catch(failed); }}>
              <Text style={s.name}>{m.displayName}</Text>
              {!!m.phone && <Text style={s.sub}>{m.phone}</Text>}
            </TouchableOpacity>
          ))}
        </ScrollView>
      </BottomSheetModal>

      <BottomSheetModal visible={composing} onClose={() => setComposing(false)} title="הודעה לקהילה" avoidKeyboard maxHeight="90%">
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
          <View style={s.row}>
            {chip('כולם', target === null, () => setTarget(null))}
            {groups.map((g) => chip(g, target?.label === g,
              () => setTarget({ label: g, ids: active.filter((m) => m.groups.includes(g)).map((m) => m.id) })))}
            {target && !groups.includes(target.label) && chip(target.label, true, () => {})}
          </View>
          {input(title, setTitle, 'כותרת', { maxLength: 60 })}
          {input(body, setBody, 'תוכן ההודעה', { maxLength: 500, multiline: true, style: [s.input, s.multiline] })}
          <Text style={s.sub}>תגיע ל-{reachable(target?.ids ?? null)} מתפללים עם האפליקציה. אין לכתוב בהודעה סכומים או חובות של אדם.</Text>
          {busy ? <ActivityIndicator color={Colors.primary} /> : button('שליחה', send)}
        </ScrollView>
      </BottomSheetModal>
    </>
  );
}

const s = StyleSheet.create({
  body:             { padding: Spacing.md, gap: Spacing.sm },
  heading:          { fontSize: 16, fontWeight: '800', color: Colors.text, marginTop: Spacing.md, textAlign: 'left' },
  headingRow:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  link:             { color: Colors.primary, fontWeight: '700', fontSize: 14 },
  grid:             { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tile:             { width: '31%', flexGrow: 1, alignItems: 'center', gap: 6, backgroundColor: Colors.cardBackground, borderRadius: Radius.md, paddingVertical: Spacing.md, paddingHorizontal: 4 },
  tileTxt:          { fontSize: 13, fontWeight: '700', color: Colors.text, textAlign: 'center' },
  card:             { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
  memberRow:        { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name:             { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  sub:              { fontSize: 13, color: Colors.textSecondary, textAlign: 'left' },
  messageBody:      { fontSize: 14, color: Colors.text, textAlign: 'left' },
  row:              { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: 6 },
  button:           { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center' },
  buttonOutline:    { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.primary },
  buttonTxt:        { color: '#fff', fontWeight: '700', fontSize: 14 },
  buttonOutlineTxt: { color: Colors.primary },
  chip:             { borderWidth: 1, borderColor: Colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn:           { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt:          { fontSize: 13, color: Colors.text },
  chipTxtOn:        { color: '#fff', fontWeight: '700' },
  empty:            { textAlign: 'center', color: Colors.textSecondary, padding: Spacing.lg },
  sheet:            { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  input:            { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right', backgroundColor: Colors.cardBackground },
  multiline:        { minHeight: 100, textAlignVertical: 'top' },
  danger:           { color: Colors.danger, textAlign: 'center', paddingVertical: 8, fontWeight: '700' },
});
