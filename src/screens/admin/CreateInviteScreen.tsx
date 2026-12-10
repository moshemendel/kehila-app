import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput,
  ActivityIndicator, Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useBusinessesFeed } from '../../context/BusinessesContext';
import { useMikvaot } from '../../hooks/useMikvaot';
import { UserRole } from '../../types';
import {
  ROLE_CATALOGUE, ROLE_LABELS, ROLE_COLORS, assignableBy, isCityScoped, rolesOf,
} from '../../utils/roles';
import {
  createInvite, revokeInvite, getMyInvites, inviteUrl, InviteRow,
} from '../../services/invites';

type Item = { id: string; name: string };

/**
 * One role's "what will they manage" list. Collapsed to a summary by default
 * and searchable, because a city can have a hundred synagogues (Netivot) and an
 * always-open list pushed the create button a hundred rows down the page. The
 * list itself scrolls inside a fixed height for the same reason.
 */
function ItemPicker({ title, items, chosen, onToggle, startOpen }: {
  title: string; items: Item[]; chosen: string[]; onToggle: (id: string) => void; startOpen?: boolean;
}) {
  const [open, setOpen] = useState(!!startOpen);
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const term = q.trim();
    const list = term ? items.filter((i) => (i.name ?? '').includes(term)) : items;
    return list;
  }, [items, q]);
  const names = items.filter((i) => chosen.includes(i.id)).map((i) => i.name);
  const empty = chosen.length === 0;

  return (
    <View style={[styles.picker, empty && { borderColor: Colors.danger }]}>
      <TouchableOpacity style={styles.pickerHead} onPress={() => setOpen((o) => !o)} activeOpacity={0.8}>
        <View style={{ flex: 1 }}>
          <Text style={styles.pickerTitle}>{title}</Text>
          <Text style={[styles.pickerSub, empty && { color: Colors.danger }]} numberOfLines={1}>
            {empty ? 'חובה לבחור לפחות אחד' : names.join(', ')}
          </Text>
        </View>
        {!empty && <View style={styles.badge}><Text style={styles.badgeTxt}>{chosen.length}</Text></View>}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.textSecondary} />
      </TouchableOpacity>
      {open && (
        <View>
          {items.length > 8 && (
            <TextInput style={styles.search} value={q} onChangeText={setQ} placeholder="חיפוש..." textAlign="right" />
          )}
          <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {items.length === 0 && <Text style={styles.empty}>אין פריטים בעיר.</Text>}
            {shown.map((it) => {
              const on = chosen.includes(it.id);
              return (
                <TouchableOpacity key={it.id} style={styles.row} onPress={() => onToggle(it.id)}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22}
                    color={on ? Colors.primary : Colors.textMuted} />
                  <Text style={styles.rowTxt}>{it.name}</Text>
                </TouchableOpacity>
              );
            })}
            {shown.length === 0 && items.length > 0 && <Text style={styles.empty}>לא נמצא.</Text>}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

/**
 * Prepare a one-time invitation: pick the role(s) and what they manage, get a
 * link, send it (WhatsApp etc.). The invitee signs in and the role is applied
 * to their account — see functions/src/invites.ts. The link is shown only here,
 * once, in the place the create button was; afterwards the list below can only
 * revoke.
 *
 * Can be opened pre-filled from a screen that knows what is missing a manager:
 * navigate('CreateInvite', { role: 'gabbai', itemId, itemName }).
 */
export default function CreateInviteScreen({ route }: any) {
  const { appUser } = useAuth();
  const browsingCity = useCityId();
  const isSuper = rolesOf(appUser).some((r) => r === 'super_admin' || r === 'dev');
  // A city_admin's authority is their homeCityId, not the city they happen to be browsing.
  const cityId = isSuper ? browsingCity : (appUser?.homeCityId ?? browsingCity);

  const { synagogues } = useSynagoguesFeed();
  const { businesses } = useBusinessesFeed();
  const { mikvaot } = useMikvaot(cityId);

  const roles = useMemo(
    () => assignableBy(appUser).filter((r) => isCityScoped(r) && r !== 'user'),
    [appUser],
  );

  const entry = (r: UserRole) => ROLE_CATALOGUE.find((e) => e.key === r)!;
  const preset = route?.params as { role?: UserRole; itemId?: string; itemName?: string } | undefined;

  const [picked, setPicked]   = useState<UserRole[]>(preset?.role ? [preset.role] : []);
  const [assign, setAssign]   = useState<Record<string, string[]>>(() => {
    const f = preset?.role ? entry(preset.role)?.field : undefined;
    return f && preset?.itemId ? { [f]: [preset.itemId] } : {};
  });
  const [label, setLabel]     = useState(preset?.itemName ? `מנהל ${preset.itemName}` : '');
  const [busy, setBusy]       = useState(false);
  const [link, setLink]       = useState<string | null>(null);
  const [list, setList]       = useState<InviteRow[]>([]);
  const scroller = useRef<ScrollView>(null);

  const refreshList = useCallback(() => { getMyInvites().then(setList).catch(() => {}); }, []);
  useEffect(refreshList, [refreshList]);

  const itemsFor = (manages?: string): Item[] =>
    manages === 'synagogues' ? synagogues.map((s: any) => ({ id: s.id, name: s.name }))
    : manages === 'businesses' ? businesses.map((b: any) => ({ id: b.id, name: b.name }))
    : manages === 'mikvaot' ? (mikvaot as any[]).map((m) => ({ id: m.id, name: m.name }))
    : [];

  function toggleRole(r: UserRole) {
    setPicked((p) => (p.includes(r) ? p.filter((x) => x !== r) : [...p, r]));
  }
  function toggleItem(field: string, id: string) {
    setAssign((a) => {
      const cur = a[field] ?? [];
      return { ...a, [field]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    });
  }

  // Every per-object role needs at least one object, or the grant is empty.
  const missing = picked.some((r) => entry(r).field && !(assign[entry(r).field!]?.length));

  async function create() {
    setBusy(true);
    try {
      const assignments: Record<string, string[]> = {};
      picked.forEach((r) => { const f = entry(r).field; if (f) assignments[f] = assign[f] ?? []; });
      const res = await createInvite({ cityId, roles: picked, assignments, label: label.trim() });
      setLink(inviteUrl(res.token));
      setPicked([]); setAssign({}); setLabel('');
      refreshList();
      // The result replaces the create button at the foot of the form; bring it into view.
      setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 150);
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message ?? 'יצירת ההזמנה נכשלה');
    } finally {
      setBusy(false);
    }
  }

  function share(url: string) {
    Share.share({
      message: 'הוזמנת לנהל את קהילה. אפשר להיכנס מהאפליקציה או ישר מהדפדפן — לא חובה להתקין. הקישור חד-פעמי ותקף ל-7 ימים:\n' + url,
    }).catch(() => {});
  }

  function revoke(row: InviteRow) {
    Alert.alert('לבטל את ההזמנה?', 'הקישור יפסיק לעבוד.', [
      { text: 'חזרה', style: 'cancel' },
      { text: 'בטל הזמנה', style: 'destructive', onPress: async () => {
        try { await revokeInvite(row.id); refreshList(); }
        catch (e: any) { Alert.alert('שגיאה', e?.message ?? ''); }
      } },
    ]);
  }

  const statusText = (r: InviteRow) =>
    r.status === 'used' ? `נוצלה${r.usedByEmail ? ' — ' + r.usedByEmail : ''}`
    : r.status === 'revoked' ? 'בוטלה'
    : r.expired ? 'פג תוקף'
    : 'ממתינה';

  return (
    <ScrollView ref={scroller} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.h}>1. תפקיד</Text>
      <View style={styles.chips}>
        {roles.map((r) => {
          const on = picked.includes(r);
          return (
            <TouchableOpacity key={r} onPress={() => toggleRole(r)}
              style={[styles.chip, on && { backgroundColor: Colors.primary, borderColor: Colors.primary }]}>
              <View style={[styles.dot, { backgroundColor: ROLE_COLORS[r] }]} />
              <Text style={[styles.chipTxt, on && { color: '#fff' }]}>{ROLE_LABELS[r]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {picked.filter((r) => entry(r).field).map((r) => {
        const e = entry(r);
        const label2 = { synagogues: 'בתי כנסת', businesses: 'עסקים', mikvaot: 'מקוואות' }[e.manages as string] ?? '';
        return (
          <View key={r} style={{ marginTop: Spacing.md }}>
            <ItemPicker
              title={`${ROLE_LABELS[r]} — ${label2}`}
              items={itemsFor(e.manages)}
              chosen={assign[e.field!] ?? []}
              onToggle={(id) => toggleItem(e.field!, id)}
              startOpen={!(assign[e.field!]?.length)}
            />
          </View>
        );
      })}

      <Text style={[styles.h, { marginTop: Spacing.lg }]}>2. למי? (לרשימה שלך בלבד)</Text>
      <TextInput style={styles.input} value={label} onChangeText={setLabel} maxLength={80}
        placeholder="למשל: הרב כהן – בית כנסת הגפן" textAlign="right" />

      {link ? (
        <View style={styles.linkBox}>
          <Text style={styles.linkTitle}>ההזמנה מוכנה</Text>
          <Text selectable style={styles.linkText}>{link}</Text>
          <Text style={styles.linkNote}>
            הקישור מוצג רק עכשיו. חד-פעמי, תקף 7 ימים — מי שיפתח אותו ראשון יקבל את התפקיד.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => share(link)}>
            <Ionicons name="share-social-outline" size={18} color="#fff" />
            <Text style={styles.primaryTxt}>שלח בוואטסאפ / הודעה</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} onPress={() => setLink(null)}>
            <Text style={styles.ghostTxt}>הזמנה נוספת</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.primaryBtn, (picked.length === 0 || missing || busy) && { opacity: 0.4 }]}
          disabled={picked.length === 0 || missing || busy} onPress={create}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryTxt}>צור קישור הזמנה</Text>}
        </TouchableOpacity>
      )}

      {list.length > 0 && <Text style={[styles.h, { marginTop: Spacing.xl }]}>ההזמנות שלי</Text>}
      {list.map((r) => (
        <View key={r.id} style={styles.inviteRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTxt}>{r.label || r.roles.map((x) => ROLE_LABELS[x as UserRole] ?? x).join(', ')}</Text>
            <Text style={styles.sub}>
              {r.roles.map((x) => ROLE_LABELS[x as UserRole] ?? x).join(', ')} · {statusText(r)}
            </Text>
          </View>
          {r.status === 'open' && !r.expired && (
            <TouchableOpacity onPress={() => revoke(r)} hitSlop={10}>
              <Ionicons name="close-circle-outline" size={24} color={Colors.danger} />
            </TouchableOpacity>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: Spacing.md, paddingBottom: 80 },
  h: { fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'right', marginBottom: 8 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: Colors.border ?? '#CBD5E8', borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#fff' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipTxt: { fontWeight: '700', color: Colors.text },
  picker: { borderWidth: 1.5, borderColor: Colors.border ?? '#CBD5E8', borderRadius: Radius.md, backgroundColor: '#fff', overflow: 'hidden' },
  pickerHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 12 },
  pickerTitle: { fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'right' },
  pickerSub: { fontSize: 12, color: Colors.textSecondary, textAlign: 'right', marginTop: 2 },
  badge: { backgroundColor: Colors.primary, borderRadius: 11, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeTxt: { color: '#fff', fontWeight: '800', fontSize: 12 },
  search: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.border ?? '#CBD5E8', paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, backgroundColor: Colors.background },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12 },
  rowTxt: { fontSize: 15, color: Colors.text, textAlign: 'right' },
  sub: { fontSize: 12, color: Colors.textSecondary, textAlign: 'right', marginTop: 2 },
  empty: { color: Colors.textMuted, textAlign: 'right', padding: 12 },
  input: { borderWidth: 1, borderColor: Colors.border ?? '#CBD5E8', borderRadius: Radius.md, padding: 12, fontSize: 15, backgroundColor: '#fff' },
  primaryBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 14, marginTop: Spacing.md,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryTxt: { color: '#fff', fontWeight: '800', fontSize: 16 },
  ghostBtn: { alignItems: 'center', paddingVertical: 12 },
  ghostTxt: { color: Colors.primary, fontWeight: '700' },
  linkBox: { backgroundColor: '#EAF6EC', borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.md },
  linkTitle: { fontSize: 17, fontWeight: '800', color: '#1E6B35', textAlign: 'right' },
  linkText: { fontSize: 12, color: Colors.text, marginVertical: 8, textAlign: 'left' },
  linkNote: { fontSize: 12, color: Colors.textSecondary, textAlign: 'right' },
  inviteRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border ?? '#CBD5E8' },
});
