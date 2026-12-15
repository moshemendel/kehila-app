import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TextInput, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { useMikvaot } from '../../hooks/useMikvaot';
import { rawOf } from '../../i18n/localize';
import { useCityId } from '../../hooks/useCityId';
import { useAuth } from '../../context/AuthContext';
import { managesContent } from '../../utils/roles';
import { updateMikveh, addMikveh, deleteMikveh, newMikvehId } from '../../services/mikvaot';
import { Mikveh, MikvehAudience } from '../../types';
import { mikvehAudiences, typeFromAudiences, MIKVEH_FEATURES, mikvehFeatureLabel } from '../../utils/mikveh';
import { useNavigation, useRoute } from '@react-navigation/native';
import LocationEditModal from '../../components/LocationEditModal';
import ImageGalleryEditor from '../../components/ImageGalleryEditor';
import MoodCropField from '../../components/MoodCropField';
import AddItemModal from '../../components/AddItemModal';
import AddressField from '../../components/AddressField';
import HoursScheduleEditor from '../../components/HoursScheduleEditor';
import { useNeighborhoodOptions } from '../../hooks/useNeighborhoodOptions';
import NeighborhoodPickerModal from '../../components/NeighborhoodPickerModal';

const AUDIENCE_OPTIONS: { key: MikvehAudience; label: string }[] = [
  { key: 'women', label: 'נשים' },
  { key: 'men',   label: 'גברים' },
  { key: 'kelim', label: 'כלים' },
];

// ─── Edit form ─────────────────────────────────────────────────────────────────
function EditForm({ mikveh, onBack }: { mikveh: Mikveh; onBack: () => void }) {
  const navigation = useNavigation<any>();
  const { appUser } = useAuth();
  // Gates adding a neighbourhood option to the CITY, which is not something an
  // attendant does — the mikveh itself is already hers by the time this renders
  // (the list only offers what `visible` allows).
  const isAdmin = managesContent(appUser);
  const [form, setForm] = useState<Mikveh>({ ...mikveh });
  const [saving, setSaving] = useState(false);
  const [editingLoc, setEditingLoc] = useState(false);
  const { options: neighborhoodOptions, addOption: addNeighborhood, canAdd: canAddNeighborhood } = useNeighborhoodOptions(mikveh.cityId);
  const [neighborhoodPickerOpen, setNeighborhoodPickerOpen] = useState(false);

  function set(key: keyof Mikveh, value: any) {
    setForm((p) => ({ ...p, [key]: value }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      await updateMikveh(form.id, form);
      Alert.alert('✓ נשמר', 'פרטי המקווה עודכנו', [{ text: 'אישור', onPress: onBack }]);
    } catch (e: any) {
      Alert.alert('שגיאה', e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={s.content}>
          {/* ── Basic info ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>פרטים כלליים</Text>
            <View style={s.card}>
              {([['name','שם המקווה'],['address','כתובת'],['phone','טלפון']] as [keyof Mikveh, string][]).map(([key, label]) => (
                key === 'address' ? (
                  <View key={key} style={[s.fieldRow, { alignItems: 'flex-start' }]}>
                    <Text style={[s.fieldLabel, { paddingTop: 2 }]}>{label}</Text>
                    <AddressField value={form.address ?? ''} onChange={(v) => set('address', v)}
                      cityId={mikveh.cityId} areaId={form.areaId} inputStyle={s.fieldInput} />
                  </View>
                ) : (
                  <View key={key} style={s.fieldRow}>
                    <Text style={s.fieldLabel}>{label}</Text>
                    <TextInput scrollEnabled={false} style={s.fieldInput} value={(form[key] as string) ?? ''}
                      onChangeText={(v) => set(key, v)} textAlign="right" autoCapitalize="none" />
                  </View>
                )
              ))}
              <View style={s.fieldRow}>
                <Text style={s.fieldLabel}>תיאור</Text>
                <TextInput scrollEnabled={false}
                  style={[s.fieldInput, { minHeight: 60, textAlignVertical: 'top' }]}
                  value={form.description ?? ''}
                  onChangeText={(v) => set('description', v || undefined)}
                  textAlign="right"
                  multiline
                  placeholder="תיאור קצר על המקווה..."
                />
              </View>
            </View>
          </View>

          {/* ── Neighborhood — picked from the city's list, not free text, so it
               stays consistent across synagogues/mikvaot instead of drifting
               ("רמת אשכול" vs "רמת אשכול ב'" vs typos) ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>שכונה</Text>
            <View style={s.card}>
              <TouchableOpacity style={s.dropdownField} onPress={() => setNeighborhoodPickerOpen(true)} activeOpacity={0.7}>
                <Text style={form.neighborhood ? s.dropdownValue : s.dropdownPlaceholder}>
                  {form.neighborhood ?? 'בחר שכונה'}
                </Text>
                <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          <NeighborhoodPickerModal
            visible={neighborhoodPickerOpen}
            options={neighborhoodOptions}
            selected={form.neighborhood}
            canAdd={canAddNeighborhood}
            onSelect={(name) => set('neighborhood', name)}
            onAddNew={addNeighborhood}
            onClose={() => setNeighborhoodPickerOpen(false)}
          />

          {/* ── Images ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>תמונות</Text>
            <View style={s.card}>
              {(() => {
                const allImages = [form.imageUrl, ...(form.images ?? [])].filter(Boolean) as string[];
                return (
                  <>
                    <ImageGalleryEditor
                      images={allImages}
                      onChange={(imgs) => setForm((p) => ({ ...p, imageUrl: imgs[0] ?? undefined, images: imgs.slice(1) }))}
                      storagePath={`mikvaot/${form.id}/gallery`}
                      maxImages={3}
                    />
                    <MoodCropField
                      uri={form.imageUrl}
                      crop={form.imageCrop}
                      onChange={(imageCrop) => setForm((p) => ({ ...p, imageCrop }))}
                    />
                  </>
                );
              })()}
            </View>
          </View>

          {/* ── Type ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>למי המקווה (אפשר כמה)</Text>
            <View style={s.card}>
              <View style={s.typeRow}>
                {AUDIENCE_OPTIONS.map(({ key, label }) => {
                  const current = mikvehAudiences(form);
                  const active = current.includes(key);
                  return (
                    <TouchableOpacity key={key} style={[s.typeChip, active && s.typeChipOn]} onPress={() => {
                      const next = active ? current.filter((a) => a !== key) : [...current, key];
                      if (next.length === 0) return; // a mikveh serves someone
                      setForm((p) => ({ ...p, audiences: next, type: typeFromAudiences(next) }));
                    }}>
                      <Text style={[s.typeChipTxt, active && s.typeChipTxtOn]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* ── Amenity tags ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>מאפיינים</Text>
            <View style={s.card}>
              <View style={[s.typeRow, { flexWrap: 'wrap' }]}>
                {MIKVEH_FEATURES.map((f) => {
                  const current = form.features ?? [];
                  const active = current.includes(f);
                  return (
                    <TouchableOpacity key={f} style={[s.typeChip, { flex: 0, paddingHorizontal: 14 }, active && s.typeChipOn]}
                      onPress={() => set('features', active ? current.filter((x) => x !== f) : [...current, f])}>
                      <Text style={[s.typeChipTxt, active && s.typeChipTxtOn]}>{mikvehFeatureLabel(f)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* ── Opening hours ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>שעות פתיחה</Text>
            <View style={s.card}>
              <HoursScheduleEditor
                seasons
                holidays
                value={form.hoursSchedule ?? []}
                onChange={(v) => set('hoursSchedule', v)}
              />
            </View>
          </View>

          {/* ── Settings ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>הגדרות</Text>
            <View style={s.card}>
              <TouchableOpacity style={s.toggleRow} onPress={() => set('requiresAppointment', !form.requiresAppointment)}>
                <Text style={s.toggleLabel}>נדרשת הזמנה מראש</Text>
                <View style={[s.toggle, form.requiresAppointment && s.toggleOn]}>
                  <View style={[s.toggleThumb, form.requiresAppointment && s.toggleThumbOn]} />
                </View>
              </TouchableOpacity>
              {form.requiresAppointment && (
                <View style={s.fieldRow}>
                  <Text style={s.fieldLabel}>טלפון הזמנות</Text>
                  <TextInput scrollEnabled={false} style={s.fieldInput} value={form.appointmentPhone ?? ''}
                    onChangeText={(v) => set('appointmentPhone', v)} textAlign="right" keyboardType="phone-pad" />
                </View>
              )}
              <View style={s.fieldRow}>
                <Text style={s.fieldLabel}>הערות</Text>
                <TextInput scrollEnabled={false} style={[s.fieldInput, { minHeight: 50, textAlignVertical: 'top' }]}
                  value={form.notes ?? ''} onChangeText={(v) => set('notes', v || undefined)}
                  textAlign="right" multiline />
              </View>
            </View>
          </View>

          {/* ── Location ── */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>מיקום</Text>
            <View style={s.card}>
              <TouchableOpacity style={s.locBtn} onPress={() => setEditingLoc(true)}>
                <Ionicons name={form.latitude ? 'location' : 'location-outline'} size={18} color={Colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={s.locBtnTitle}>{form.latitude ? 'מיקום מוצמד' : 'הוסף מיקום מדויק'}</Text>
                  {form.latitude
                    ? <Text style={s.locBtnSub}>{form.latitude.toFixed(5)}, {form.longitude?.toFixed(5)}</Text>
                    : <Text style={s.locBtnSub}>לא הוגדר — ניווט לפי כתובת</Text>}
                </View>
                <Ionicons name="pencil-outline" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          {/* ── Appointment management ── */}
          <TouchableOpacity
            style={s.apptMgmtBtn}
            onPress={() => navigation.navigate('ManageAppointments', { mikvehId: form.id, mikvehName: form.name })}
            activeOpacity={0.8}
          >
            <Ionicons name="calendar-outline" size={20} color={Colors.mikveh} />
            <View style={{ flex: 1 }}>
              <Text style={s.apptMgmtTitle}>ניהול תורים</Text>
              <Text style={s.apptMgmtSub}>
                {form.appointmentConfig
                  ? `${form.appointmentConfig.slotDurationMin} דקות לתור · הגדרות פעילות`
                  : 'הגדר לוח זמנים ואפשר קביעת תורים אונליין'}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={18} color={Colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={saving}>
            {saving
              ? <ActivityIndicator color={Colors.white} />
              : <><Ionicons name="save-outline" size={20} color={Colors.white} /><Text style={s.saveBtnText}>שמור שינויים</Text></>}
          </TouchableOpacity>
        </View>
      </ScrollView>

      <LocationEditModal
        visible={editingLoc}
        name={form.name}
        address={form.address}
        latitude={form.latitude}
        longitude={form.longitude}
        onSave={async (lat, lon) => setForm((p) => ({ ...p, latitude: lat, longitude: lon }))}
        onClear={async () => setForm((p) => ({ ...p, latitude: undefined, longitude: undefined }))}
        onClose={() => setEditingLoc(false)}
      />
    </KeyboardAvoidingView>
  );
}

// ─── List view ─────────────────────────────────────────────────────────────────
export default function ManageMikvehScreen() {
  const cityId = useCityId();
  const { appUser } = useAuth();
  const navigation = useNavigation<any>();
  const { mikvaot: shownMikvaot, loading } = useMikvaot(cityId);
  // Edit from the stored Hebrew, never from the translated text on screen.
  const mikvaot = useMemo(() => shownMikvaot.map(rawOf), [shownMikvaot]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Mikveh | null>(null);
  // Deep-link from a content report ("פתח לתיקון") — preselect the reported
  // item once the list has loaded so the manager lands straight on it.
  const route = useRoute<any>();
  const focusId = route.params?.focusId as string | undefined;
  // Arriving with a focusId means the list was never on screen — back should
  // return wherever the jump came from (the reports queue, or the listing's own
  // public page via its edit button), not drop the user into a list they never
  // saw. Any deep link into one entity gets this, which is what lets a manager
  // edit and check the result without walking the stack in both directions.
  const deepLinked = useRef(!!focusId);
  const onBackFromItem = () => {
    if (deepLinked.current) navigation.goBack();
    else setSelected(null);
  };
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);

  // Mirrors the mikvaot rules. Content authority and the city's mikveh_manager
  // create, duplicate and see every mikveh; an attendant (mikveh_attendant)
  // sees and edits the ones in her managedMikvehIds and nothing else — the
  // same shape as a gabbai and managedSynagogueIds in ManageSynagogueScreen.
  const roles = appUser?.roles ?? (appUser?.role ? [appUser.role] : []);
  const isAdmin = managesContent(appUser) || roles.includes('mikveh_manager');
  const managed = roles.includes('mikveh_attendant') ? (appUser?.managedMikvehIds ?? []) : [];

  async function handleCreate(values: Record<string, string>) {
    setCreating(true);
    try {
      const base: Omit<Mikveh, 'id'> = {
        cityId,
        name: values.name.trim(),
        address: values.address.trim(),
        ...(values.type === 'kelim'
          ? { type: typeFromAudiences(['kelim']), audiences: ['kelim' as const] }
          : { type: (values.type as Mikveh['type']) || 'women', audiences: mikvehAudiences({ type: (values.type as Mikveh['type']) || 'women' }) }),
        hoursSchedule: [],
        requiresAppointment: false,
      };
      const id = await addMikveh(base);
      setAdding(false);
      setSelected({ id, ...base });
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן ליצור מקווה');
    } finally {
      setCreating(false);
    }
  }

  // Most fields (hours, type, appointment config) are legitimately the same
  // across a city's mikvaot and tedious to re-enter — copy those, leave the
  // per-location fields (name/address/contacts/photos/pin) blank so the admin
  // only has to fill in what's actually unique to the new one. Nothing is
  // written to Firestore here — just an id reserved client-side (newMikvehId)
  // — so backing out of EditForm without saving leaves no orphaned record.
  function handleDuplicateMikveh(m: Mikveh) {
    const base: Omit<Mikveh, 'id'> = {
      cityId: m.cityId,
      name: `${m.name} (העתק)`,
      type: m.type,
      audiences: m.audiences,
      features: m.features,
      address: '',
      requiresAppointment: m.requiresAppointment,
      hoursSchedule: m.hoursSchedule ?? [],
      appointmentConfig: m.appointmentConfig,
    };
    setSelected({ id: newMikvehId(), ...base });
  }

  function handleDeleteMikveh(m: Mikveh) {
    Alert.alert('מחיקת מקווה', `למחוק את "${m.name}"?`, [
      { text: 'ביטול', style: 'cancel' },
      {
        text: 'מחק', style: 'destructive',
        onPress: async () => {
          try {
            await deleteMikveh(m.id);
          } catch (e: any) {
            Alert.alert('שגיאה', e.message);
          }
        },
      },
    ]);
  }

  const visible = mikvaot
    .filter((m) => isAdmin || managed.includes(m.id))
    .filter((m) => !search || m.name.includes(search) || m.address.includes(search));

  // Matched against `visible`, not the whole collection: `visible` is where this
  // screen encodes who may edit what, and a deep link that searched past it
  // would hand someone an editor the list would never have offered them. A
  // kosher_manager reached this screen that way and got owner-level access to
  // every business in the city.
  useEffect(() => {
    if (!focusId) return;
    const hit = visible.find((x: any) => x.id === focusId);
    if (hit) setSelected(hit);
  }, [focusId, visible]);

  useLayoutEffect(() => {
    // Reuses the native header (title + back button) to show which mikveh is
    // open, instead of a second colored bar duplicating it below.
    navigation.setOptions({
      title: selected ? selected.name : 'ניהול מקוואות',
      // Hidden while viewing/editing a mikveh — the "+" (add) button belongs
      // to the list view only.
      headerRight: (isAdmin && !selected) ? () => (
        <TouchableOpacity
          onPress={() => setAdding((a) => !a)}
          style={{ marginRight: 4, padding: 6 }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name={adding ? 'close' : 'add'} size={26} color={Colors.white} />
        </TouchableOpacity>
      ) : undefined,
    });
  }, [navigation, isAdmin, adding, selected]);

  // Native back (header button, hardware back, swipe gesture) should return to
  // the list first, not pop this whole screen off the stack — beforeRemove is
  // the single event React Navigation fires for all three of those triggers.
  useEffect(() => {
    return navigation.addListener('beforeRemove', (e: any) => {
      if (!selected || deepLinked.current) return;
      e.preventDefault();
      setSelected(null);
    });
  }, [navigation, selected]);

  if (selected) return <EditForm mikveh={selected} onBack={onBackFromItem} />;

  return (
    <View style={s.container}>
      {!adding && (
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput scrollEnabled={false} style={s.searchInput} placeholder="חפש מקווה..." value={search}
            onChangeText={setSearch} textAlign="right" />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {/* A city-wide list, so not an attendant's: mirrors the cities rule. */}
        {isAdmin && !adding && (
          <TouchableOpacity style={s.apptMgmtBtn} onPress={() => navigation.navigate('ManageTaharaRabbis')} activeOpacity={0.8}>
            <Ionicons name="people-outline" size={22} color={Colors.mikveh} />
            <View style={{ flex: 1 }}>
              <Text style={s.apptMgmtTitle}>מורי הוראה לבדיקת מראות</Text>
              <Text style={s.apptMgmtSub}>הרשימה שמוצגת בראש המקוואות</Text>
            </View>
            <Ionicons name="chevron-back-outline" size={20} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
        {adding ? (
          <AddItemModal
            visible
            inline
            cityId={cityId}
            title="הוספת מקווה"
            accentColor={Colors.mikveh}
            submitting={creating}
            onClose={() => setAdding(false)}
            onSubmit={handleCreate}
            fields={[
              { key: 'name', label: 'שם המקווה', placeholder: 'לדוגמה: מקווה מרכזי', required: true },
              { key: 'address', label: 'כתובת', type: 'address', required: true },
              { key: 'type', label: 'סוג', type: 'select', required: true, options: [
                { value: 'women', label: 'נשים' },
                { value: 'men',   label: 'גברים' },
                { value: 'both',  label: 'שניהם' },
                { value: 'kelim', label: 'כלים' },
              ] },
            ]}
          />
        ) : loading ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} size="large" />
        ) : visible.length === 0 ? (
          <View style={s.emptyState}>
            <Text style={s.emptyTitle}>לא נמצאו מקוואות</Text>
          </View>
        ) : (
          <>
            <Text style={s.listCount}>{visible.length} מקוואות</Text>
            {visible.map((m) => (
              <TouchableOpacity key={m.id} style={s.listCard} onPress={() => setSelected(m)} activeOpacity={0.8}>
                <Ionicons name="water-outline" size={22} color={Colors.mikveh} />
                <View style={s.listCardInfo}>
                  <Text style={s.listCardName}>{m.name}</Text>
                  <Text style={s.listCardSub}>{m.address}</Text>
                  {m.latitude && (
                    <View style={s.locPill}>
                      <Ionicons name="location" size={10} color={Colors.success} />
                      <Text style={s.locPillText}>מיקום מוצמד</Text>
                    </View>
                  )}
                </View>
                {isAdmin && (
                  <TouchableOpacity onPress={() => handleDuplicateMikveh(m)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name="copy-outline" size={20} color={Colors.primary} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => handleDeleteMikveh(m)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                </TouchableOpacity>
                <Ionicons name="chevron-back-outline" size={20} color={Colors.textMuted} />
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container:    { flex: 1, backgroundColor: Colors.background },
  searchBar:    { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.cardBackground, margin: Spacing.md, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, borderWidth: 1, borderColor: Colors.border },
  searchInput:  { flex: 1, fontSize: 15, color: Colors.text },
  listCount:    { fontSize: 13, color: Colors.textMuted, marginBottom: Spacing.sm },
  listCard:     { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, ...Shadow.card },
  listCardEmoji:{ fontSize: 26 },
  listCardInfo: { flex: 1 },
  listCardName: { fontSize: 16, fontWeight: '700', color: Colors.text },
  listCardSub:  { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  locPill:      { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 },
  locPillText:  { fontSize: 11, color: Colors.success, fontWeight: '600' },
  emptyState:   { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  emptyTitle:   { fontSize: 18, fontWeight: '700', color: Colors.textSecondary },
  // Edit form
  content:      { padding: Spacing.md, gap: Spacing.lg },
  section:      { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 1 },
  card:         { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, ...Shadow.card },
  fieldRow:     { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 10, gap: 8 },
  fieldLabel:   { fontSize: 12, color: Colors.textMuted, width: 80 },
  fieldInput:   { flex: 1, fontSize: 15, color: Colors.text },
  typeRow:      { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  typeChip:     { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  typeChipOn:   { backgroundColor: Colors.mikveh, borderColor: Colors.mikveh },
  typeChipTxt:  { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  typeChipTxtOn:{ color: Colors.white },
  dropdownField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  dropdownValue: { fontSize: 15, color: Colors.text },
  dropdownPlaceholder: { fontSize: 15, color: Colors.textMuted },
  toggleRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  toggleLabel:  { fontSize: 14, fontWeight: '600', color: Colors.text },
  toggle:       { width: 44, height: 24, borderRadius: 12, backgroundColor: Colors.border, justifyContent: 'center', paddingHorizontal: 2 },
  toggleOn:     { backgroundColor: Colors.success },
  toggleThumb:  { width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.white },
  toggleThumbOn:{ alignSelf: 'flex-end' },
  locBtn:       { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  locBtnTitle:  { fontSize: 14, fontWeight: '600', color: Colors.text },
  locBtnSub:    { fontSize: 11, color: Colors.textMuted },
  saveBtn:      { backgroundColor: Colors.mikveh, borderRadius: Radius.md, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveBtnText:  { fontSize: 16, fontWeight: '700', color: Colors.white },
  apptMgmtBtn:  { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1.5, borderColor: Colors.mikveh + '40', marginBottom: Spacing.sm },
  apptMgmtTitle:{ fontSize: 15, fontWeight: '700', color: Colors.mikveh },
  apptMgmtSub:  { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
});
