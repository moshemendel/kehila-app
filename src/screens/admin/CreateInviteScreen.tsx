import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
 * Prepare a one-time invitation: pick the role(s) and what they manage, get a
 * link, send it (WhatsApp etc.). The invitee signs in and the role is applied
 * to their account — see functions/src/invites.ts. The link is shown only here,
 * once; afterwards the list below can only revoke.
 */
export default function CreateInviteScreen() {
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

  const [picked, setPicked]   = useState<UserRole[]>([]);
  const [assign, setAssign]   = useState<Record<string, string[]>>({});
  const [label, setLabel]     = useState('');
  const [busy, setBusy]       = useState(false);
  const [link, setLink]       = useState<string | null>(null);
  const [list, setList]       = useState<InviteRow[]>([]);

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

  const entry = (r: UserRole) => ROLE_CATALOGUE.find((e) => e.key === r)!;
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
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {link && (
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
        </View>
      )}

      <Text style={styles.h}>1. תפקיד</Text>
      <View style={styles.chips}>
        {roles.map((r) => {
          const on = picked.includes(r);
          return (
            <TouchableOpacity key={r} onPress={() => toggleRole(r)}
              style={[styles.chip, on && { backgroundColor: ROLE_COLORS[r], borderColor: ROLE_COLORS[r] }]}>
              <Text style={[styles.chipTxt, on && { color: '#fff' }]}>{ROLE_LABELS[r]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {picked.filter((r) => entry(r).field).map((r) => {
        const e = entry(r);
        const items = itemsFor(e.manages);
        return (
          <View key={r} style={{ marginTop: Spacing.md }}>
            <Text style={styles.h}>{ROLE_LABELS[r]} — אחראי על:</Text>
            {items.length === 0 && <Text style={styles.empty}>אין פריטים בעיר.</Text>}
            {items.map((it) => {
              const on = (assign[e.field!] ?? []).includes(it.id);
              return (
                <TouchableOpacity key={it.id} style={styles.row} onPress={() => toggleItem(e.field!, it.id)}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22}
                    color={on ? Colors.primary : Colors.textMuted} />
                  <Text style={styles.rowTxt}>{it.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        );
      })}

      <Text style={[styles.h, { marginTop: Spacing.lg }]}>2. למי? (לרשימה שלך בלבד)</Text>
      <TextInput style={styles.input} value={label} onChangeText={setLabel} maxLength={80}
        placeholder="למשל: הרב כהן – בית כנסת הגפן" textAlign="right" />

      <TouchableOpacity
        style={[styles.primaryBtn, (picked.length === 0 || missing || busy) && { opacity: 0.4 }]}
        disabled={picked.length === 0 || missing || busy} onPress={create}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryTxt}>צור קישור הזמנה</Text>}
      </TouchableOpacity>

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
  container: { padding: Spacing.md, paddingBottom: 60 },
  h: { fontSize: 15, fontWeight: '800', color: Colors.text, textAlign: 'right', marginBottom: 8 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderColor: Colors.border ?? '#CBD5E8', borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 8 },
  chipTxt: { fontWeight: '700', color: Colors.text },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rowTxt: { fontSize: 15, color: Colors.text, textAlign: 'right' },
  sub: { fontSize: 12, color: Colors.textSecondary, textAlign: 'right', marginTop: 2 },
  empty: { color: Colors.textMuted, textAlign: 'right' },
  input: { borderWidth: 1, borderColor: Colors.border ?? '#CBD5E8', borderRadius: Radius.md, padding: 12, fontSize: 15, backgroundColor: '#fff' },
  primaryBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 14, marginTop: Spacing.md,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryTxt: { color: '#fff', fontWeight: '800', fontSize: 16 },
  linkBox: { backgroundColor: '#EAF6EC', borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg },
  linkTitle: { fontSize: 17, fontWeight: '800', color: Colors.success, textAlign: 'right' },
  linkText: { fontSize: 12, color: Colors.text, marginVertical: 8, textAlign: 'left' },
  linkNote: { fontSize: 12, color: Colors.textSecondary, textAlign: 'right' },
  inviteRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border ?? '#CBD5E8' },
});
