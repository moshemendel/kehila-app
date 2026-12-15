/**
 * The community block on a synagogue's page: join, wait, read the messages,
 * leave; and the way into management for whoever runs it.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import BottomSheetModal from './BottomSheetModal';
import MyCharges from './MyCharges';
import { AppAlert as Alert } from './AppAlert';
import { useAuth } from '../context/AuthContext';
import { isCommunityAdmin, removeMember, requestToJoin, watchCommunityEnabled, watchMembership, watchMessages } from '../services/community';
import { CommunityMember, CommunityMessage, Synagogue } from '../types';
import { Colors, Radius, Spacing } from '../utils/theme';
import { dateLocale } from '../i18n';
import { tr } from '../i18n/tr';

export default function CommunitySection({ syn, color }: { syn: Synagogue; color: string }) {
  const navigation = useNavigation<any>();
  const { firebaseUser, appUser, isGuest, isDemo } = useAuth();
  const uid = !isGuest && !isDemo ? firebaseUser?.uid ?? null : null;

  // undefined while the first answer is on its way, so the join button does not
  // flash at someone who is already a member.
  const [membership, setMembership] = useState<CommunityMember | null | undefined>(undefined);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [admin, setAdmin] = useState<boolean | undefined>(undefined);
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  // The stored copy of the city may be behind; the server's answer wins once it arrives.
  const [serverEnabled, setServerEnabled] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (isDemo) return;
    setServerEnabled(undefined);
    return watchCommunityEnabled(syn.id, setServerEnabled);
  }, [syn.id, isDemo]);

  const enabled = (serverEnabled ?? !!syn.communityEnabled) && !isDemo;
  const active = membership?.status === 'active';

  useEffect(() => {
    if (!enabled || !uid) { setAdmin(false); setMembership(null); return; }
    setAdmin(undefined);
    setMembership(undefined);
    isCommunityAdmin(syn.id, uid).then(setAdmin);
    return watchMembership(syn.id, uid, setMembership);
  }, [enabled, syn.id, uid]);

  useEffect(() => {
    if (!active || !uid) { setMessages([]); return; }
    return watchMessages(syn.id, uid, setMessages);
  }, [active, syn.id, uid]);

  if (!enabled) return null;

  const failed = () => Alert.alert(tr("שגיאה"), tr("הפעולה נכשלה. נסו שוב."));

  function askToSignIn() {
    Alert.alert(tr("הצטרפות לקהילה"), tr("כדי להצטרף לקהילה צריך להתחבר או להירשם."), [
      { text: tr("ביטול"), style: 'cancel' },
      { text: tr("התחברות או הרשמה"), onPress: () =>
        navigation.navigate('Auth', { returnTo: 'SynagogueDetail', returnParams: { synagogueId: syn.id } }) },
    ]);
  }

  function openJoin() {
    setName(appUser?.displayName || firebaseUser?.displayName || '');
    setPhone('');
    setJoining(true);
  }

  async function send() {
    if (!uid || !name.trim()) return;
    setBusy(true);
    try {
      await requestToJoin(syn.id, uid, name.trim().slice(0, 60), phone.trim().slice(0, 20));
      setJoining(false);
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  }

  function leave(title: string, message: string, action: string) {
    Alert.alert(title, message, [
      { text: tr("ביטול"), style: 'cancel' },
      { text: action, style: 'destructive', onPress: () => { removeMember(syn.id, uid!).catch(failed); } },
    ]);
  }

  const primary = (label: string, onPress: () => void) => (
    <TouchableOpacity style={[st.primary, { backgroundColor: color }]} onPress={onPress} disabled={busy}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.primaryTxt}>{label}</Text>}
    </TouchableOpacity>
  );

  let body: React.ReactNode;
  if (!uid) {
    body = (
      <>
        <Text style={st.note}>{tr("הצטרפו כדי לקבל הודעות ותזכורות מגבאי בית הכנסת.")}</Text>
        {primary(tr("הצטרפות לקהילה"), askToSignIn)}
      </>
    );
  } else if (membership === undefined || admin === undefined) {
    body = <ActivityIndicator color={color} />;
  } else if (!membership) {
    // Whoever runs the community has nothing to ask to join.
    body = admin ? null : (
      <>
        <Text style={st.note}>{tr("הצטרפו כדי לקבל הודעות ותזכורות מגבאי בית הכנסת.")}</Text>
        {primary(tr("הצטרפות לקהילה"), openJoin)}
      </>
    );
  } else if (membership.status === 'pending') {
    body = (
      <>
        <Text style={st.note}>{tr("הבקשה נשלחה וממתינה לאישור הגבאי.")}</Text>
        <TouchableOpacity onPress={() => leave(tr("ביטול בקשה"), tr("לבטל את בקשת ההצטרפות?"), tr("ביטול הבקשה"))}>
          <Text style={st.link}>{tr("ביטול הבקשה")}</Text>
        </TouchableOpacity>
      </>
    );
  } else if (!active) {
    body = (
      <>
        <Text style={st.note}>{tr("הבקשה לא אושרה. אפשר לפנות לגבאי ולשלוח שוב.")}</Text>
        {primary(tr("שליחה מחדש"), () => { removeMember(syn.id, uid).then(openJoin).catch(failed); })}
      </>
    );
  } else {
    body = (
      <>
        <MyCharges syn={syn} uid={uid} name={membership.displayName} color={color} />
        {messages.length === 0 ? <Text style={st.note}>{tr("אתם חברים בקהילה. אין הודעות עדיין.")}</Text> : messages.slice(0, 10).map((m) => (
          <View key={m.id} style={st.message}>
            <Text style={st.messageTitle}>{m.title}</Text>
            <Text style={st.messageBody}>{m.body}</Text>
            {!!m.createdAt && <Text style={st.messageDate}>{m.createdAt.toDate().toLocaleDateString(dateLocale())}</Text>}
          </View>
        ))}
        <TouchableOpacity onPress={() => leave(tr("יציאה מהקהילה"), tr("לצאת מקהילת בית הכנסת?"), tr("יציאה"))}>
          <Text style={st.link}>{tr("יציאה מהקהילה")}</Text>
        </TouchableOpacity>
      </>
    );
  }

  return (
    <View style={st.section}>
      <View style={st.header}>
        <Ionicons name="people-outline" size={18} color={color} />
        <Text style={st.title}>{tr("קהילת בית הכנסת")}</Text>
      </View>
      <View style={st.card}>
        {body}
        {admin && (
          <TouchableOpacity style={[st.secondary, { borderColor: color }]}
            onPress={() => navigation.navigate('ManageCommunity', { synagogueId: syn.id })}>
            <Text style={[st.secondaryTxt, { color }]}>ניהול בית הכנסת</Text>
          </TouchableOpacity>
        )}
      </View>

      <BottomSheetModal visible={joining} onClose={() => setJoining(false)} title={tr("הצטרפות לקהילה")} avoidKeyboard maxHeight="90%">
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={st.sheet} keyboardShouldPersistTaps="handled">
          <TextInput style={st.input} value={name} onChangeText={setName} maxLength={60}
            placeholder={tr("שם מלא")} placeholderTextColor={Colors.textMuted} />
          <TextInput style={st.input} value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad"
            placeholder={tr("טלפון (לא חובה)")} placeholderTextColor={Colors.textMuted} />
          <Text style={st.consent}>
            {tr("הגבאים של {{name}} יראו את שמי ואת הטלפון אם מסרתי, ויוכלו לשלוח לי הודעות ולרשום חיובים על שמי, כמו עליות ונדרים. אפשר לצאת מהקהילה בכל עת. זהו שירות בתקופת ניסיון. בשליחה אני מאשר/ת שאני בן/בת 18 ומעלה.", { name: syn.name })}
          </Text>
          {primary(tr("אישור ושליחת בקשה"), send)}
        </ScrollView>
      </BottomSheetModal>
    </View>
  );
}

const st = StyleSheet.create({
  section:      { marginHorizontal: Spacing.md, marginTop: Spacing.lg, marginBottom: Spacing.md },
  header:       { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.sm },
  title:        { fontSize: 16, fontWeight: '800', color: Colors.text },
  card:         { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  note:         { fontSize: 14, color: Colors.textSecondary, lineHeight: 20, textAlign: 'left' },
  primary:      { borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  primaryTxt:   { color: '#fff', fontWeight: '700', fontSize: 15 },
  secondary:    { borderRadius: Radius.md, borderWidth: 1.5, paddingVertical: 10, alignItems: 'center' },
  secondaryTxt: { fontWeight: '700', fontSize: 14 },
  link:         { color: Colors.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 4 },
  message:      { borderBottomWidth: 1, borderBottomColor: Colors.border, paddingBottom: Spacing.sm, gap: 2 },
  messageTitle: { fontSize: 14, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  messageBody:  { fontSize: 14, color: Colors.text, lineHeight: 20, textAlign: 'left' },
  messageDate:  { fontSize: 12, color: Colors.textMuted, textAlign: 'left' },
  sheet:        { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  input:        { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right' },
  consent:      { fontSize: 13, color: Colors.textSecondary, lineHeight: 19, textAlign: 'left' },
});
