import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, Switch, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { getCity } from '../../services/cities';
import { getUsersByHomeCity, getUsersByCity } from '../../services/users';
import { DEFAULT_TOPICS, EMPTY_SHUT_SETTINGS, linkRabbiAccount, saveShutSettings } from '../../services/shut';
import { isSuperAdmin, managesShutIn } from '../../utils/roles';
import { AppUser, ShutSettings, ShutShift, ShutTopic } from '../../types';
import { Chip, rabbiLabel, shutStyles as ss } from '../../components/ShutParts';
import SelectSheet from '../../components/SelectSheet';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import { SHUT_SETUP_GUIDE_URL } from '../../utils/links';

const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const TARGETS = [30, 60, 120, 240, 720, 1440];
const newId = () => Math.random().toString(36).slice(2, 10);
const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$|^24:00$/;
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

function targetLabel(m: number) {
  if (m < 60) return tr('{{n}} דק׳', { n: m });
  if (m % 1440 === 0) return m === 1440 ? tr('יום') : tr('{{n}} ימים', { n: m / 1440 });
  return m === 60 ? tr('שעה') : tr('{{n}} שעות', { n: m / 60 });
}

type Picker =
  | { kind: 'account'; rabbiId: string }
  | { kind: 'fallback' }
  | { kind: 'shiftRabbi' | 'shiftBackup' | 'shiftTopics'; shiftId: string }
  | null;

/**
 * The שו"ת section's settings: topics, which rabbi answers which topics, the
 * weekly shifts, the answer target and the city's rabbi at the end of the
 * chain — and which account answers as each rabbi.
 */
export default function ManageShutScreen() {
  const navigation = useNavigation<any>();
  const { appUser } = useAuth();
  const cityId = useCityId();
  const { city, refetch } = useCity(cityId);
  const rabbis = city?.halachaRabbis ?? [];
  const [s, setS] = useState<ShutSettings | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [picker, setPicker] = useState<Picker>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [newTopic, setNewTopic] = useState('');

  useEffect(() => {
    getCity(cityId).then((c) => setS({ ...EMPTY_SHUT_SETTINGS, ...(c?.shutSettings ?? {}) }))
      .catch((e) => Alert.alert(tr('שגיאה'), e.message));
    (isSuperAdmin(appUser) ? getUsersByCity(cityId) : getUsersByHomeCity(cityId))
      .then(setUsers).catch(() => setUsers([]));
  }, [cityId]);

  const linkedBy = useMemo(() => {
    const m = new Map<string, AppUser[]>();
    users.forEach((u) => {
      if (!(u.roles ?? [u.role]).includes('halacha_rabbi')) return;
      (u.halachaRabbiIds ?? []).forEach((id) => m.set(id, [...(m.get(id) ?? []), u]));
    });
    return m;
  }, [users]);

  if (!managesShutIn(appUser, cityId)) {
    return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('אין הרשאה לנהל את מדור השו"ת בעיר זו.')}</Text></View>;
  }
  if (!s) return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;

  const edit = (f: (x: ShutSettings) => ShutSettings) => { setS((x) => (x ? f(x) : x)); setDirty(true); };
  const editShift = (id: string, patch: Partial<ShutShift>) =>
    edit((x) => ({ ...x, schedule: x.schedule.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)) }));
  const rabbiTopics = (rabbiId: string) => s.rabbis.find((r) => r.rabbiId === rabbiId)?.topicIds ?? 'all';

  function toggleRabbiTopic(rabbiId: string, topicId: string | 'all') {
    edit((x) => {
      const cur = x.rabbis.find((r) => r.rabbiId === rabbiId)?.topicIds ?? 'all';
      let next: string[] | 'all';
      if (topicId === 'all') next = 'all';
      else {
        const list = cur === 'all' ? [] : cur;
        next = list.includes(topicId) ? list.filter((t) => t !== topicId) : [...list, topicId];
        if (next.length === 0) next = 'all';
      }
      return { ...x, rabbis: [...x.rabbis.filter((r) => r.rabbiId !== rabbiId), { rabbiId, topicIds: next }] };
    });
  }

  function addTopic(name: string) {
    const n = name.trim();
    if (!n || s!.topics.some((t) => t.name === n)) return;
    edit((x) => ({ ...x, topics: [...x.topics, { id: newId(), name: n }] }));
    setNewTopic('');
  }

  async function save() {
    for (const sh of s!.schedule) {
      if (!HHMM.test(sh.from) || !HHMM.test(sh.to) || toMin(sh.from) >= toMin(sh.to)) {
        Alert.alert(tr('שעות לא תקינות'), tr('במשמרת ביום {{d}}: יש לכתוב שעות בפורמט 09:00, ושעת הסיום אחרי שעת ההתחלה.', { d: DAYS[sh.day] }));
        return;
      }
      if (!sh.rabbiId) { Alert.alert(tr('חסר רב'), tr('יש לבחור רב לכל משמרת.')); return; }
    }
    setSaving(true);
    try {
      await saveShutSettings(cityId, s!);
      setDirty(false);
      refetch();
      Alert.alert(tr('נשמר'), s!.enabled ? tr('ההגדרות נשמרו. המדור פעיל.') : tr('ההגדרות נשמרו. המדור עדיין כבוי.'));
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('השמירה נכשלה'));
    } finally {
      setSaving(false);
    }
  }

  async function link(rabbiId: string, user: AppUser | null) {
    try {
      // Unlink whoever answered as this rabbi before, then link the new account.
      for (const old of linkedBy.get(rabbiId) ?? []) {
        if (old.uid !== user?.uid) await linkRabbiAccount(old, null);
      }
      if (user) await linkRabbiAccount(user, rabbiId);
      setUsers(await (isSuperAdmin(appUser) ? getUsersByCity(cityId) : getUsersByHomeCity(cityId)));
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('הקישור נכשל'));
    }
  }

  const shifts = [...s.schedule].sort((a, b) => a.day - b.day || toMin(a.from || '0:0') - toMin(b.from || '0:0'));
  const pickedShift = picker && 'shiftId' in picker ? s.schedule.find((x) => x.id === picker.shiftId) : undefined;
  const userName = (u: AppUser) => u.displayName || u.email || u.uid;
  // The accounts the users rule lets this manager change: never one's own, and
  // never an account with authority (a city_admin) unless a super_admin links it.
  const linkable = users.filter((u) => u.uid !== appUser?.uid
    && (isSuperAdmin(appUser) || !(u.roles ?? [u.role]).some((r) => ['city_admin', 'super_admin', 'dev'].includes(r))));

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={st.linkRow} onPress={() => WebBrowser.openBrowserAsync(SHUT_SETUP_GUIDE_URL).catch(() => {})}
          accessibilityRole="link">
          <Ionicons name="book-outline" size={18} color={Colors.primary} />
          <Text style={[ss.p, { flex: 1, color: Colors.primary, fontWeight: '600' }]}>{tr('מדריך: איך מפעילים את המדור, שלב אחר שלב')}</Text>
          <Ionicons name="open-outline" size={16} color={Colors.primary} />
        </TouchableOpacity>

        {/* Enabled + target */}
        <View style={ss.card}>
          <View style={st.row}>
            <Text style={[ss.h2, { flex: 1 }]}>{tr('מדור השו"ת פעיל')}</Text>
            <Switch value={s.enabled} onValueChange={(v) => edit((x) => ({ ...x, enabled: v }))}
              trackColor={{ true: Colors.primaryLight, false: Colors.border }} />
          </View>
          <Text style={ss.label}>{tr('יעד מענה: אחרי כמה זמן שאלה בלי תשובה עוברת הלאה')}</Text>
          <View style={ss.chips}>
            {TARGETS.map((m) => (
              <Chip key={m} label={targetLabel(m)} active={s.targetMinutes === m}
                onPress={() => edit((x) => ({ ...x, targetMinutes: m }))} />
            ))}
          </View>
        </View>

        {rabbis.length === 0 && (
          <View style={ss.card}>
            <Text style={ss.p}>{tr('עדיין אין רבנים ברשימת הרבנים לשאלות בהלכה. יש להוסיף אותם קודם.')}</Text>
            <TouchableOpacity style={ss.btnGhost} onPress={() => navigation.navigate('ManageHalachaRabbis')}>
              <Text style={ss.btnGhostTxt}>{tr('לרשימת הרבנים')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Topics */}
        <View style={ss.card}>
          <Text style={ss.h2}>{tr('נושאים')}</Text>
          <Text style={ss.p}>{tr('השואל בוחר נושא, והנושא קובע לאיזה רב השאלה תגיע. נושא רגיש לא יופיע בהתראה לרב.')}</Text>
          {s.topics.map((t: ShutTopic) => (
            <View key={t.id} style={st.row}>
              <TextInput style={[ss.input, { flex: 1 }]} value={t.name}
                onChangeText={(v) => edit((x) => ({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, name: v } : y)) }))} />
              <TouchableOpacity onPress={() => edit((x) => ({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, sensitive: !y.sensitive } : y)) }))}
                accessibilityLabel={tr('נושא רגיש')} style={st.iconBtn}>
                <Ionicons name={t.sensitive ? 'eye-off' : 'eye-outline'} size={20} color={t.sensitive ? Colors.warning : Colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => edit((x) => ({
                ...x,
                topics: x.topics.filter((y) => y.id !== t.id),
                rabbis: x.rabbis.map((r) => (r.topicIds === 'all' ? r : { ...r, topicIds: r.topicIds.filter((id) => id !== t.id) })),
                schedule: x.schedule.map((sh) => ({ ...sh, topicIds: sh.topicIds?.filter((id) => id !== t.id) })),
              }))} accessibilityLabel={tr('מחיקה')} style={st.iconBtn}>
                <Ionicons name="trash-outline" size={20} color={Colors.danger} />
              </TouchableOpacity>
            </View>
          ))}
          <View style={st.row}>
            <TextInput style={[ss.input, { flex: 1 }]} value={newTopic} onChangeText={setNewTopic}
              placeholder={tr('נושא חדש')} placeholderTextColor={Colors.textMuted} onSubmitEditing={() => addTopic(newTopic)} />
            <TouchableOpacity onPress={() => addTopic(newTopic)} style={st.iconBtn} accessibilityLabel={tr('הוספה')}>
              <Ionicons name="add-circle" size={26} color={Colors.primary} />
            </TouchableOpacity>
          </View>
          {s.topics.length === 0 && (
            <TouchableOpacity style={ss.btnGhost}
              onPress={() => edit((x) => ({ ...x, topics: DEFAULT_TOPICS.map((name) => ({ id: newId(), name, sensitive: name === 'טהרת המשפחה' || undefined })) }))}>
              <Text style={ss.btnGhostTxt}>{tr('להתחיל מרשימה מוכנה')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Rabbis */}
        {rabbis.length > 0 && (
          <View style={ss.card}>
            <Text style={ss.h2}>{tr('הרבנים המשיבים')}</Text>
            <Text style={ss.p}>{tr('לכל רב: על אילו נושאים הוא עונה, ואיזה חשבון באפליקציה מקבל את השאלות שלו.')}</Text>
            {rabbis.map((r) => {
              const topics = rabbiTopics(r.id);
              const accounts = linkedBy.get(r.id) ?? [];
              return (
                <View key={r.id} style={st.rabbi}>
                  <Text style={[ss.label, { color: Colors.text, fontSize: 15 }]}>{r.name}{r.role ? ` · ${r.role}` : ''}</Text>
                  <View style={ss.chips}>
                    <Chip label={tr('כל הנושאים')} active={topics === 'all'} onPress={() => toggleRabbiTopic(r.id, 'all')} color={Colors.gold} />
                    {s.topics.map((t) => (
                      <Chip key={t.id} label={t.name} active={topics !== 'all' && topics.includes(t.id)}
                        onPress={() => toggleRabbiTopic(r.id, t.id)} />
                    ))}
                  </View>
                  <TouchableOpacity style={st.linkRow} onPress={() => setPicker({ kind: 'account', rabbiId: r.id })}>
                    <Ionicons name={accounts.length ? 'person-circle' : 'person-add-outline'} size={18}
                      color={accounts.length ? Colors.success : Colors.warning} />
                    <Text style={[ss.p, { flex: 1 }]}>
                      {accounts.length
                        ? tr('חשבון: {{name}}', { name: accounts.map(userName).join(', ') })
                        : tr('לא מקושר לחשבון — הרב לא יקבל שאלות')}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <Text style={ss.label}>{tr('רב העיר (אחרון בשרשרת ההעברה)')}</Text>
            <TouchableOpacity style={ss.btnGhost} onPress={() => setPicker({ kind: 'fallback' })}>
              <Text style={ss.btnGhostTxt}>{rabbiLabel(rabbis, s.fallbackRabbiId) || tr('בחירה')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Schedule */}
        {rabbis.length > 0 && (
          <View style={ss.card}>
            <Text style={ss.h2}>{tr('משמרות שבועיות')}</Text>
            <Text style={ss.p}>{tr('כמה רבנים יכולים להיות במשמרת באותו זמן, כל אחד בנושאים שלו. בלי משמרות בכלל, כל רב מקושר מקבל שאלות בכל שעה (חוץ משבת וחג).')}</Text>
            {shifts.map((sh) => (
              <View key={sh.id} style={st.shift}>
                <View style={ss.chips}>
                  {DAYS.map((d, i) => (
                    <Chip key={i} label={d} active={sh.day === i} onPress={() => editShift(sh.id, { day: i })} />
                  ))}
                </View>
                <View style={st.row}>
                  <Text style={ss.label}>{tr('משעה')}</Text>
                  <TextInput style={[ss.input, st.time]} value={sh.from} onChangeText={(v) => editShift(sh.id, { from: v })}
                    placeholder="09:00" keyboardType="numbers-and-punctuation" maxLength={5} />
                  <Text style={ss.label}>{tr('עד')}</Text>
                  <TextInput style={[ss.input, st.time]} value={sh.to} onChangeText={(v) => editShift(sh.id, { to: v })}
                    placeholder="13:00" keyboardType="numbers-and-punctuation" maxLength={5} />
                </View>
                <TouchableOpacity style={st.linkRow} onPress={() => setPicker({ kind: 'shiftRabbi', shiftId: sh.id })}>
                  <Ionicons name="person-outline" size={16} color={Colors.primary} />
                  <Text style={[ss.p, { flex: 1 }]}>{tr('רב: {{name}}', { name: rabbiLabel(rabbis, sh.rabbiId) || tr('בחירה') })}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={st.linkRow} onPress={() => setPicker({ kind: 'shiftBackup', shiftId: sh.id })}>
                  <Ionicons name="people-outline" size={16} color={Colors.primary} />
                  <Text style={[ss.p, { flex: 1 }]}>{tr('גיבוי: {{name}}', { name: rabbiLabel(rabbis, sh.backupRabbiId) || tr('ללא') })}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={st.linkRow} onPress={() => setPicker({ kind: 'shiftTopics', shiftId: sh.id })}>
                  <Ionicons name="pricetags-outline" size={16} color={Colors.primary} />
                  <Text style={[ss.p, { flex: 1 }]}>
                    {sh.topicIds?.length
                      ? tr('נושאים במשמרת: {{t}}', { t: sh.topicIds.map((id) => s.topics.find((t) => t.id === id)?.name).filter(Boolean).join(', ') })
                      : tr('נושאים: כל הנושאים של הרב')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => edit((x) => ({ ...x, schedule: x.schedule.filter((y) => y.id !== sh.id) }))} style={st.linkRow}>
                  <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                  <Text style={[ss.p, { color: Colors.danger }]}>{tr('מחיקת המשמרת')}</Text>
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity style={ss.btnGhost}
              onPress={() => edit((x) => ({ ...x, schedule: [...x.schedule, { id: newId(), day: 0, from: '09:00', to: '13:00', rabbiId: '' }] }))}>
              <Ionicons name="add" size={18} color={Colors.primary} />
              <Text style={ss.btnGhostTxt}>{tr('הוספת משמרת')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <View style={st.footer}>
        <TouchableOpacity style={[ss.btn, (!dirty || saving) && { opacity: 0.5 }]} onPress={save} disabled={!dirty || saving}>
          {saving ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="save-outline" size={18} color={Colors.white} />}
          <Text style={ss.btnTxt}>{tr('שמירה')}</Text>
        </TouchableOpacity>
      </View>

      <SelectSheet
        visible={picker?.kind === 'account'}
        title={tr('איזה חשבון עונה בשם הרב')}
        options={linkable.map((u) => u.uid)}
        labelFor={(uid) => { const u = users.find((x) => x.uid === uid); return u ? userName(u) : uid; }}
        subtitleFor={(uid) => users.find((x) => x.uid === uid)?.email}
        selected={picker?.kind === 'account' ? (linkedBy.get(picker.rabbiId) ?? []).map((u) => u.uid) : []}
        onSelect={(uid) => {
          if (picker?.kind !== 'account') return;
          const u = users.find((x) => x.uid === uid) ?? null;
          setPicker(null);
          link(picker.rabbiId, u);
        }}
        onClear={() => { if (picker?.kind === 'account') { const id = picker.rabbiId; setPicker(null); link(id, null); } }}
        onClose={() => setPicker(null)}
      />
      <SelectSheet
        visible={picker?.kind === 'fallback' || picker?.kind === 'shiftRabbi' || picker?.kind === 'shiftBackup'}
        title={picker?.kind === 'fallback' ? tr('רב העיר') : picker?.kind === 'shiftBackup' ? tr('רב גיבוי') : tr('רב במשמרת')}
        options={rabbis.map((r) => r.id)}
        labelFor={(id) => rabbiLabel(rabbis, id)}
        selected={picker?.kind === 'fallback' ? (s.fallbackRabbiId ? [s.fallbackRabbiId] : [])
          : picker?.kind === 'shiftBackup' ? (pickedShift?.backupRabbiId ? [pickedShift.backupRabbiId] : [])
            : (pickedShift?.rabbiId ? [pickedShift.rabbiId] : [])}
        onSelect={(id) => {
          if (picker?.kind === 'fallback') edit((x) => ({ ...x, fallbackRabbiId: id }));
          else if (picker?.kind === 'shiftRabbi') editShift(picker.shiftId, { rabbiId: id });
          else if (picker?.kind === 'shiftBackup') editShift(picker.shiftId, { backupRabbiId: id });
          setPicker(null);
        }}
        onClear={() => {
          if (picker?.kind === 'fallback') edit((x) => ({ ...x, fallbackRabbiId: undefined }));
          else if (picker?.kind === 'shiftBackup') editShift(picker.shiftId, { backupRabbiId: undefined });
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
      <SelectSheet
        visible={picker?.kind === 'shiftTopics'}
        title={tr('נושאים במשמרת')}
        multi
        options={s.topics.map((t) => t.id)}
        labelFor={(id) => s.topics.find((t) => t.id === id)?.name ?? id}
        selected={pickedShift?.topicIds ?? []}
        onSelect={(id) => {
          if (!pickedShift) return;
          const cur = pickedShift.topicIds ?? [];
          editShift(pickedShift.id, { topicIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
        }}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconBtn: { padding: 6 },
  rabbi: { gap: Spacing.sm, paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  shift: { gap: Spacing.sm, padding: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border },
  time: { width: 72, textAlign: 'center' },
  footer: { padding: Spacing.md, backgroundColor: Colors.background, borderTopWidth: 1, borderTopColor: Colors.border },
});
