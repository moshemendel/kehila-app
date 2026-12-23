import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, Switch, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { useShutConfig } from '../../hooks/useShutConfig';
import { getCity } from '../../services/cities';
import { getUserByEmail, getUsersByHomeCity, getUsersByCity } from '../../services/users';
import {
  EMPTY_SHUT_SETTINGS, getKehilaRabbiAccounts, linkKehilaRabbi, linkRabbiAccount, saveShutConfig, saveShutSettings,
} from '../../services/shut';
import { isSuperAdmin, managesShutIn } from '../../utils/roles';
import { AppUser, ShutNationalConfig, ShutRabbi, ShutSettings, ShutShift } from '../../types';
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
 * The שו"ת section's settings for one desk: which rabbi answers which topics
 * and by which traditions, the weekly shifts, the answer target, the rabbi at
 * the end of the chain, and which account answers as each rabbi.
 *
 * A city's desk (cities/{id}.shutSettings), for its city_admin or
 * rabbis_manager; or, with route param desk 'kehila', קהילה's national desk
 * (config/shut) for a super_admin — who there also edits the national topics,
 * the traditions and the national team's roster.
 */
export default function ManageShutScreen() {
  const navigation = useNavigation<any>();
  const kehila = ((useRoute().params ?? {}) as { desk?: string }).desk === 'kehila';
  const { appUser } = useAuth();
  const cityId = useCityId();
  const { city, refetch } = useCity(kehila ? '' : cityId);
  const cfg = useShutConfig();
  const [s, setS] = useState<ShutSettings | null>(null);
  // קהילה mode only: the national lists, edited here and saved with its desk.
  const [nat, setNat] = useState<ShutNationalConfig | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [picker, setPicker] = useState<Picker>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [newTopic, setNewTopic] = useState('');
  const [newShita, setNewShita] = useState('');
  const [newRabbi, setNewRabbi] = useState('');
  const [emails, setEmails] = useState<Record<string, string>>({});

  const loadUsers = () => (kehila ? getKehilaRabbiAccounts()
    : isSuperAdmin(appUser) ? getUsersByCity(cityId) : getUsersByHomeCity(cityId))
    .then(setUsers).catch(() => setUsers([]));

  useEffect(() => {
    if (kehila) return;
    getCity(cityId).then((c) => setS({ ...EMPTY_SHUT_SETTINGS, ...(c?.shutSettings ?? {}) }))
      .catch((e) => Alert.alert(tr('שגיאה'), e.message));
  }, [cityId, kehila]);
  // קהילה's settings come from config/shut, once: later snapshots must not undo edits.
  useEffect(() => {
    if (!kehila || !cfg || nat) return;
    setNat(cfg);
    setS({ ...EMPTY_SHUT_SETTINGS, ...cfg.kehila });
  }, [kehila, cfg, nat]);
  useEffect(() => { loadUsers(); }, [cityId, kehila]);

  const topics = (kehila ? nat?.topics : cfg?.topics) ?? [];
  const shitot = (kehila ? nat?.shitot : cfg?.shitot) ?? [];
  const rabbis = (kehila ? nat?.kehilaRabbis : city?.halachaRabbis) ?? [];

  const linkedBy = useMemo(() => {
    const m = new Map<string, AppUser[]>();
    users.forEach((u) => {
      const ids = kehila ? (u.kehilaRabbiId ? [u.kehilaRabbiId] : [])
        : (u.roles ?? [u.role]).includes('halacha_rabbi') ? u.halachaRabbiIds ?? [] : [];
      ids.forEach((id) => m.set(id, [...(m.get(id) ?? []), u]));
    });
    return m;
  }, [users, kehila]);

  if (kehila ? !isSuperAdmin(appUser) : !managesShutIn(appUser, cityId)) {
    return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('אין הרשאה לנהל את מדור השו"ת כאן.')}</Text></View>;
  }
  if (!s || (kehila && !nat)) return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;

  const edit = (f: (x: ShutSettings) => ShutSettings) => { setS((x) => (x ? f(x) : x)); setDirty(true); };
  const editNat = (f: (x: ShutNationalConfig) => ShutNationalConfig) => { setNat((x) => (x ? f(x) : x)); setDirty(true); };
  const editShift = (id: string, patch: Partial<ShutShift>) =>
    edit((x) => ({ ...x, schedule: x.schedule.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)) }));
  const rabbiOf = (rabbiId: string): ShutRabbi => s.rabbis.find((r) => r.rabbiId === rabbiId) ?? { rabbiId, topicIds: 'all' };
  const setRabbi = (rabbiId: string, patch: Partial<ShutRabbi>) =>
    edit((x) => {
      const cur = x.rabbis.find((r) => r.rabbiId === rabbiId) ?? { rabbiId, topicIds: 'all' as const };
      return { ...x, rabbis: [...x.rabbis.filter((r) => r.rabbiId !== rabbiId), { ...cur, ...patch }] };
    });

  function toggleRabbiTopic(rabbiId: string, topicId: string | 'all') {
    const cur = rabbiOf(rabbiId).topicIds;
    let next: string[] | 'all';
    if (topicId === 'all') next = 'all';
    else {
      const list = cur === 'all' ? [] : cur;
      next = list.includes(topicId) ? list.filter((t) => t !== topicId) : [...list, topicId];
      if (next.length === 0) next = 'all';
    }
    setRabbi(rabbiId, { topicIds: next });
  }
  function toggleRabbiShita(rabbiId: string, shitaId: string) {
    const cur = rabbiOf(rabbiId).shitaIds ?? [];
    setRabbi(rabbiId, { shitaIds: cur.includes(shitaId) ? cur.filter((x) => x !== shitaId) : [...cur, shitaId] });
  }

  // ── קהילה: the national lists ──
  function addTopic() {
    const n = newTopic.trim();
    if (!n || topics.some((t) => t.name === n)) return;
    editNat((x) => ({ ...x, topics: [...x.topics, { id: newId(), name: n }] }));
    setNewTopic('');
  }
  function removeTopic(id: string) {
    editNat((x) => ({ ...x, topics: x.topics.filter((t) => t.id !== id) }));
    edit((x) => ({
      ...x,
      rabbis: x.rabbis.map((r) => (r.topicIds === 'all' ? r : { ...r, topicIds: r.topicIds.filter((t) => t !== id) })),
      schedule: x.schedule.map((sh) => ({ ...sh, topicIds: sh.topicIds?.filter((t) => t !== id) })),
    }));
  }
  function addShita() {
    const n = newShita.trim();
    if (!n || shitot.some((t) => t.name === n)) return;
    editNat((x) => ({ ...x, shitot: [...x.shitot, { id: newId(), name: n }] }));
    setNewShita('');
  }
  function addRosterRabbi() {
    const n = newRabbi.trim();
    if (!n) return;
    editNat((x) => ({ ...x, kehilaRabbis: [...x.kehilaRabbis, { id: newId(), name: n }] }));
    setNewRabbi('');
  }
  function removeRosterRabbi(id: string) {
    if (linkedBy.get(id)?.length) {
      Alert.alert(tr('הרב מקושר לחשבון'), tr('יש לנתק קודם את החשבון שעונה בשמו.'));
      return;
    }
    editNat((x) => ({ ...x, kehilaRabbis: x.kehilaRabbis.filter((r) => r.id !== id) }));
    edit((x) => ({
      ...x,
      rabbis: x.rabbis.filter((r) => r.rabbiId !== id),
      schedule: x.schedule.filter((sh) => sh.rabbiId !== id)
        .map((sh) => (sh.backupRabbiId === id ? { ...sh, backupRabbiId: undefined } : sh)),
      fallbackRabbiId: x.fallbackRabbiId === id ? undefined : x.fallbackRabbiId,
    }));
  }

  async function save() {
    for (const sh of s!.schedule) {
      if (!HHMM.test(sh.from) || !HHMM.test(sh.to) || toMin(sh.from) >= toMin(sh.to)) {
        Alert.alert(tr('שעות לא תקינות'), tr('במשמרת ביום {{d}}: יש לכתוב שעות בפורמט 09:00, ושעת הסיום אחרי שעת ההתחלה.', { d: DAYS[sh.day] }));
        return;
      }
      if (!sh.rabbiId) { Alert.alert(tr('חסר רב'), tr('יש לבחור רב לכל משמרת.')); return; }
    }
    if (kehila && nat!.topics.some((t) => !t.name.trim())) { Alert.alert(tr('חסר שם'), tr('לכל נושא צריך שם.')); return; }
    setSaving(true);
    try {
      if (kehila) await saveShutConfig({ ...nat!, kehila: s! }, appUser!.uid);
      else { await saveShutSettings(cityId, s!); refetch(); }
      setDirty(false);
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
        if (old.uid === user?.uid) continue;
        if (kehila) await linkKehilaRabbi(old.uid, null); else await linkRabbiAccount(old, null);
      }
      if (user) { if (kehila) await linkKehilaRabbi(user.uid, rabbiId); else await linkRabbiAccount(user, rabbiId); }
      await loadUsers();
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('הקישור נכשל'));
    }
  }

  async function linkByEmail(rabbiId: string) {
    const email = (emails[rabbiId] ?? '').trim().toLowerCase();
    if (!email) return;
    const u = await getUserByEmail(email).catch(() => null);
    if (!u) { Alert.alert(tr('לא נמצא'), tr('אין חשבון באפליקציה עם הכתובת הזו.')); return; }
    if (u.uid === appUser?.uid) { Alert.alert(tr('לא אפשרי'), tr('אי אפשר לקשר את החשבון שלך. מנהל-על אחר יכול.')); return; }
    if (u.kehilaRabbiId && u.kehilaRabbiId !== rabbiId) {
      Alert.alert(tr('החשבון כבר מקושר'), tr('החשבון עונה כבר בשם רב אחר בצוות. יש לנתק אותו קודם.'));
      return;
    }
    await link(rabbiId, u);
    setEmails((m) => ({ ...m, [rabbiId]: '' }));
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
        {!kehila && (
          <TouchableOpacity style={st.linkRow} onPress={() => WebBrowser.openBrowserAsync(SHUT_SETUP_GUIDE_URL).catch(() => {})}
            accessibilityRole="link">
            <Ionicons name="book-outline" size={18} color={Colors.primary} />
            <Text style={[ss.p, { flex: 1, color: Colors.primary, fontWeight: '600' }]}>{tr('מדריך: איך מפעילים את המדור, שלב אחר שלב')}</Text>
            <Ionicons name="open-outline" size={16} color={Colors.primary} />
          </TouchableOpacity>
        )}

        {/* Enabled + target */}
        <View style={ss.card}>
          <View style={st.row}>
            <Text style={[ss.h2, { flex: 1 }]}>{kehila ? tr('צוות הרבנים של קהילה פעיל') : tr('מדור השו"ת של העיר פעיל')}</Text>
            <Switch value={s.enabled} onValueChange={(v) => edit((x) => ({ ...x, enabled: v }))}
              trackColor={{ true: Colors.primaryLight, false: Colors.border }} />
          </View>
          <Text style={ss.p}>
            {kehila
              ? tr('כשהצוות פעיל, כל משתמש באפליקציה יכול לשאול: שאלה מעיר בלי מדור, או כשאין בעיר רב במשמרת, מגיעה לצוות.')
              : tr('כשהמדור פעיל, שאלות של תושבי העיר מגיעות קודם לרבני העיר. כשאין רב במשמרת, הן עוברות לצוות הרבנים של קהילה.')}
          </Text>
          <Text style={ss.label}>{tr('יעד מענה: אחרי כמה זמן שאלה בלי תשובה עוברת הלאה')}</Text>
          <View style={ss.chips}>
            {TARGETS.map((m) => (
              <Chip key={m} label={targetLabel(m)} active={s.targetMinutes === m}
                onPress={() => edit((x) => ({ ...x, targetMinutes: m }))} />
            ))}
          </View>
        </View>

        {kehila ? (
          <>
            {/* National topics */}
            <View style={ss.card}>
              <Text style={ss.h2}>{tr('נושאים (ארצי)')}</Text>
              <Text style={ss.p}>{tr('הרשימה האחת של כל הערים ושל המאגר. נושא רגיש לא נכתב בהתראה לרב, והשואל בו מופיע בעילום שם כברירת מחדל.')}</Text>
              {nat!.topics.map((t) => (
                <View key={t.id} style={st.row}>
                  <TextInput style={[ss.input, { flex: 1 }]} value={t.name}
                    onChangeText={(v) => editNat((x) => ({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, name: v } : y)) }))} />
                  <TouchableOpacity onPress={() => editNat((x) => ({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, sensitive: !y.sensitive || undefined } : y)) }))}
                    accessibilityLabel={tr('נושא רגיש')} style={st.iconBtn}>
                    <Ionicons name={t.sensitive ? 'eye-off' : 'eye-outline'} size={20} color={t.sensitive ? Colors.warning : Colors.textMuted} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => removeTopic(t.id)} accessibilityLabel={tr('מחיקה')} style={st.iconBtn}>
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              ))}
              <View style={st.row}>
                <TextInput style={[ss.input, { flex: 1 }]} value={newTopic} onChangeText={setNewTopic}
                  placeholder={tr('נושא חדש')} placeholderTextColor={Colors.textMuted} onSubmitEditing={addTopic} />
                <TouchableOpacity onPress={addTopic} style={st.iconBtn} accessibilityLabel={tr('הוספה')}>
                  <Ionicons name="add-circle" size={26} color={Colors.primary} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Traditions */}
            <View style={ss.card}>
              <Text style={ss.h2}>{tr('שיטות הלכתיות')}</Text>
              <Text style={ss.p}>{tr('השואל יכול לבחור שיטה, והשאלה תגיע לרב הבקי בה, בעיר או בצוות.')}</Text>
              {nat!.shitot.map((x) => (
                <View key={x.id} style={st.row}>
                  <TextInput style={[ss.input, { flex: 1 }]} value={x.name}
                    onChangeText={(v) => editNat((n) => ({ ...n, shitot: n.shitot.map((y) => (y.id === x.id ? { ...y, name: v } : y)) }))} />
                  <TouchableOpacity onPress={() => editNat((n) => ({ ...n, shitot: n.shitot.filter((y) => y.id !== x.id) }))}
                    accessibilityLabel={tr('מחיקה')} style={st.iconBtn}>
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              ))}
              <View style={st.row}>
                <TextInput style={[ss.input, { flex: 1 }]} value={newShita} onChangeText={setNewShita}
                  placeholder={tr('שיטה חדשה')} placeholderTextColor={Colors.textMuted} onSubmitEditing={addShita} />
                <TouchableOpacity onPress={addShita} style={st.iconBtn} accessibilityLabel={tr('הוספה')}>
                  <Ionicons name="add-circle" size={26} color={Colors.primary} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Roster */}
            <View style={ss.card}>
              <Text style={ss.h2}>{tr('רבני הצוות')}</Text>
              {nat!.kehilaRabbis.map((r) => (
                <View key={r.id} style={st.row}>
                  <TextInput style={[ss.input, { flex: 1 }]} value={r.name}
                    onChangeText={(v) => editNat((n) => ({ ...n, kehilaRabbis: n.kehilaRabbis.map((y) => (y.id === r.id ? { ...y, name: v } : y)) }))} />
                  <TouchableOpacity onPress={() => removeRosterRabbi(r.id)} accessibilityLabel={tr('מחיקה')} style={st.iconBtn}>
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              ))}
              <View style={st.row}>
                <TextInput style={[ss.input, { flex: 1 }]} value={newRabbi} onChangeText={setNewRabbi}
                  placeholder={tr('שם הרב, למשל: הרב משה לוי')} placeholderTextColor={Colors.textMuted} onSubmitEditing={addRosterRabbi} />
                <TouchableOpacity onPress={addRosterRabbi} style={st.iconBtn} accessibilityLabel={tr('הוספה')}>
                  <Ionicons name="add-circle" size={26} color={Colors.primary} />
                </TouchableOpacity>
              </View>
            </View>
          </>
        ) : (
          <View style={ss.card}>
            <Text style={ss.p}>{tr('הנושאים והשיטות ההלכתיות משותפים לכל הערים ומנוהלים בידי קהילה. כאן קובעים איזה רב עונה על מה, ומתי.')}</Text>
            {rabbis.length === 0 && (
              <>
                <Text style={ss.p}>{tr('עדיין אין רבנים ברשימת הרבנים לשאלות בהלכה. יש להוסיף אותם קודם.')}</Text>
                <TouchableOpacity style={ss.btnGhost} onPress={() => navigation.navigate('ManageHalachaRabbis')}>
                  <Text style={ss.btnGhostTxt}>{tr('לרשימת הרבנים')}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {/* Rabbis */}
        {rabbis.length > 0 && (
          <View style={ss.card}>
            <Text style={ss.h2}>{tr('הרבנים המשיבים')}</Text>
            <Text style={ss.p}>{tr('לכל רב: על אילו נושאים הוא עונה, באילו שיטות הוא בקי, ואיזה חשבון באפליקציה מקבל את השאלות שלו.')}</Text>
            {rabbis.map((r) => {
              const rb = rabbiOf(r.id);
              const accounts = linkedBy.get(r.id) ?? [];
              return (
                <View key={r.id} style={st.rabbi}>
                  <Text style={[ss.label, { color: Colors.text, fontSize: 15 }]}>{r.name}{r.role ? ` · ${r.role}` : ''}</Text>
                  <View style={ss.chips}>
                    <Chip label={tr('כל הנושאים')} active={rb.topicIds === 'all'} onPress={() => toggleRabbiTopic(r.id, 'all')} color={Colors.gold} />
                    {topics.map((t) => (
                      <Chip key={t.id} label={t.name} active={rb.topicIds !== 'all' && rb.topicIds.includes(t.id)}
                        onPress={() => toggleRabbiTopic(r.id, t.id)} />
                    ))}
                  </View>
                  {shitot.length > 0 && (
                    <>
                      <Text style={ss.label}>{tr('בקי בשיטה (בלי בחירה: רב כללי)')}</Text>
                      <View style={ss.chips}>
                        {shitot.map((x) => (
                          <Chip key={x.id} label={x.name} active={!!rb.shitaIds?.includes(x.id)} color={Colors.goldDeep}
                            onPress={() => toggleRabbiShita(r.id, x.id)} />
                        ))}
                      </View>
                    </>
                  )}
                  {kehila ? (
                    <>
                      {accounts.map((u) => (
                        <View key={u.uid} style={st.linkRow}>
                          <Ionicons name="person-circle" size={18} color={Colors.success} />
                          <Text style={[ss.p, { flex: 1 }]}>{tr('חשבון: {{name}}', { name: `${userName(u)}${u.email && u.displayName ? ` (${u.email})` : ''}` })}</Text>
                          <TouchableOpacity onPress={() => link(r.id, null)} accessibilityLabel={tr('ניתוק')} style={st.iconBtn}>
                            <Ionicons name="close-circle-outline" size={20} color={Colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                      {!accounts.length && (
                        <View style={st.row}>
                          <TextInput style={[ss.input, { flex: 1, textAlign: 'left', writingDirection: 'ltr' }]}
                            value={emails[r.id] ?? ''} onChangeText={(v) => setEmails((m) => ({ ...m, [r.id]: v }))}
                            placeholder={tr('אימייל החשבון של הרב')} placeholderTextColor={Colors.textMuted}
                            autoCapitalize="none" keyboardType="email-address" onSubmitEditing={() => linkByEmail(r.id)} />
                          <TouchableOpacity onPress={() => linkByEmail(r.id)} style={st.iconBtn} accessibilityLabel={tr('קישור')}>
                            <Ionicons name="link-outline" size={24} color={Colors.primary} />
                          </TouchableOpacity>
                        </View>
                      )}
                      {!accounts.length && <Text style={[ss.p, { color: Colors.warning }]}>{tr('לא מקושר לחשבון — הרב לא יקבל שאלות')}</Text>}
                    </>
                  ) : (
                    <TouchableOpacity style={st.linkRow} onPress={() => setPicker({ kind: 'account', rabbiId: r.id })}>
                      <Ionicons name={accounts.length ? 'person-circle' : 'person-add-outline'} size={18}
                        color={accounts.length ? Colors.success : Colors.warning} />
                      <Text style={[ss.p, { flex: 1 }]}>
                        {accounts.length
                          ? tr('חשבון: {{name}}', { name: accounts.map(userName).join(', ') })
                          : tr('לא מקושר לחשבון — הרב לא יקבל שאלות')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
            <Text style={ss.label}>{kehila ? tr('רב אחרון בשרשרת ההעברה') : tr('רב העיר (אחרון בשרשרת ההעברה)')}</Text>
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
                      ? tr('נושאים במשמרת: {{t}}', { t: sh.topicIds.map((id) => topics.find((t) => t.id === id)?.name).filter(Boolean).join(', ') })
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
        title={picker?.kind === 'fallback' ? tr('רב אחרון בשרשרת') : picker?.kind === 'shiftBackup' ? tr('רב גיבוי') : tr('רב במשמרת')}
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
        options={topics.map((t) => t.id)}
        labelFor={(id) => topics.find((t) => t.id === id)?.name ?? id}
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
