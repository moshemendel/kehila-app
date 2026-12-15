import React, { useState, useEffect, useRef, useCallback, useLayoutEffect, useMemo } from 'react';
import { rawOf } from '../../i18n/localize';
import {
  View, Text, ScrollView, StyleSheet,
  TextInput, TouchableOpacity, ActivityIndicator, Switch,
  KeyboardAvoidingView, Platform, Modal,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { useBusinessesFeed } from '../../context/BusinessesContext';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useCityId } from '../../hooks/useCityId';
import { useAuth } from '../../context/AuthContext';
import { updateBusiness, addBusiness, deleteBusiness, businessCategories, allCategoryKeys, isLegacyFoodTypeKey, kindCategoriesFor, DIET_CATEGORIES, FOOD_TYPE_META, CATEGORY_ICONS, detectCertChanges, CertChange, BADATZ_LIST, isLocalRabbanut, rabbanutPaused, setCertActive, withRabbanutRule, CATEGORY_META, BUSINESS_TYPE_META, businessTypesOf } from '../../services/businesses';
import { getUserByEmail, getBusinessManagers, setManagedRestaurants, setUserRole } from '../../services/users';
import { createKashrutUpdate, formatKashrutUpdate, kashrutPushBody, KASHRUT_PUSH_TITLE } from '../../services/kashrutUpdates';
import { sendPushToCity } from '../../services/pushNotifications';
import { addBadatz, addRabbanut } from '../../services/kashrutConfig';
import { useCity } from '../../hooks/useCity';
import { useKashrutConfig } from '../../hooks/useKashrutConfig';
import { Business, BusinessDepartment, KosherCertificate, FoodType, KosherLevel, BusinessType, AppUser } from '../../types';
import ImageGalleryEditor from '../../components/ImageGalleryEditor';
import AddItemModal from '../../components/AddItemModal';
import BottomSheetModal from '../../components/BottomSheetModal';
import Dropdown from '../../components/Dropdown';
import DepartmentsEditor, { cleanDepartments } from '../../components/DepartmentsEditor';
import { managesContent } from '../../utils/roles';
import PendingKashrutChanges from '../../components/PendingKashrutChanges';
import { notifyKashrutManagers, usePendingKashrutChanges } from '../../services/kashrutChanges';

const KOSHER_LEVELS: { key: KosherLevel; label: string }[] = [
  { key: 'mehadrin',       label: 'מהדרין' },
  { key: 'regular',        label: 'רגיל' },
  { key: 'chalav_israel',  label: 'חלב ישראל' },
  { key: 'bishul_israel',  label: 'בישול ישראל' },
  { key: 'glatt',          label: 'גלאט' },
];

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(CATEGORY_META.map((c) => [c.key, `${c.icon} ${c.label}`]));

const catOptions = (keys: string[]) => CATEGORY_META
  .filter((c) => keys.includes(c.key))
  .map((c) => ({ value: c.key, label: `${c.icon} ${c.label}` }));

const BUSINESS_TYPE_CHIPS: { key: BusinessType; label: string }[] = BUSINESS_TYPE_META.map((t) => ({ key: t.key, label: `${t.icon} ${t.label}` }));

// ─── Cert editor ──────────────────────────────────────────────────────────────
function CertEditor({ rest, onBack, onDelete, canEditIdentity }: {
  rest: Business; onBack: () => void; onDelete: () => void;
  /** The kashrut authority, not a mashgiach: business type and categories are not kashrut keys. */
  canEditIdentity: boolean;
}) {
  const cityId = useCityId();
  const config = useKashrutConfig(cityId);
  const mashgiachMayPublish = useCity(cityId).city?.permissions?.mashgiachPublishKashrut === true;
  const [certs, setCerts] = useState<KosherCertificate[]>(rest.kosherCertificates ?? []);
  const [mashgiachName, setMashgiachName]   = useState(rest.mashgiachName ?? '');
  const [mashgiachPhone, setMashgiachPhone] = useState(rest.mashgiachPhone ?? '');
  const [businessTypes, setBusinessTypes]   = useState<BusinessType[]>(businessTypesOf(rest));
  // A business is at least one thing, so the last chip stays on.
  const toggleType = (t: BusinessType) => setBusinessTypes((p) =>
    !p.includes(t) ? [...p, t] : p.length > 1 ? p.filter((x) => x !== t) : p);
  const [departments, setDepartments]         = useState<BusinessDepartment[]>(rest.departments ?? []);
  const [categories, setCategories]         = useState<string[]>(allCategoryKeys(rest)); // keeps the hidden legacy keys
  const [saving, setSaving]         = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [expandedIdx, setExpandedIdx]             = useState<number | null>(null);
  const [addList, setAddList]                     = useState<null | 'badatz' | 'rabbanut'>(null);
  const [addingList, setAddingList]               = useState(false);
  const [alertsToConfirm, setAlertsToConfirm]     = useState<CertChange[] | null>(null);
  const [selectedAlerts, setSelectedAlerts]       = useState<Set<number>>(new Set());
  const [managerEmail, setManagerEmail]           = useState('');
  const [checkingManagerEmail, setCheckingManagerEmail] = useState(false);
  const [foundManager, setFoundManager]           = useState<AppUser | null>(null);
  const [managerEmailChecked, setManagerEmailChecked]   = useState(false);
  const [assigningManager, setAssigningManager]   = useState(false);
  const [managers, setManagers]                   = useState<AppUser[]>([]);
  const [loadingManagers, setLoadingManagers]     = useState(true);
  const [removingManagerUid, setRemovingManagerUid] = useState<string | null>(null);

  const loadManagers = useCallback(() => {
    setLoadingManagers(true);
    getBusinessManagers(rest.id)
      .then(setManagers)
      .catch(() => setManagers([]))
      .finally(() => setLoadingManagers(false));
  }, [rest.id]);

  useEffect(() => { loadManagers(); }, [loadManagers]);

  function confirmRemoveManager(u: AppUser) {
    Alert.alert(
      'הסרת מנהל עסק',
      `להסיר את ${u.displayName || u.email} מניהול "${rest.name}"?`,
      [
        { text: 'ביטול', style: 'cancel' },
        { text: 'הסר', style: 'destructive', onPress: () => performRemoveManager(u) },
      ],
    );
  }

  async function performRemoveManager(u: AppUser) {
    setRemovingManagerUid(u.uid);
    try {
      const remaining = (u.managedRestaurantIds ?? []).filter((id) => id !== rest.id);
      await setManagedRestaurants(u.uid, remaining);
      // Only demote if this was their last managed business and they were never
      // promoted beyond business_manager (mirrors the primary-role bump on assign).
      if (remaining.length === 0 && u.role === 'business_manager') {
        await setUserRole(u.uid, 'user');
      }
      loadManagers();
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן להסיר מנהל');
    } finally {
      setRemovingManagerUid(null);
    }
  }

  // Debounced lookup-as-you-type — avoids a query per keystroke while still
  // giving inline feedback (red field + note) before the admin presses assign.
  useEffect(() => {
    const email = managerEmail.trim();
    if (!email.includes('@') || !email.includes('.')) {
      setFoundManager(null);
      setManagerEmailChecked(false);
      setCheckingManagerEmail(false);
      return;
    }
    setCheckingManagerEmail(true);
    setManagerEmailChecked(false);
    const timer = setTimeout(() => {
      getUserByEmail(email)
        .then((u) => { setFoundManager(u); setManagerEmailChecked(true); })
        .catch(() => { setFoundManager(null); setManagerEmailChecked(true); })
        .finally(() => setCheckingManagerEmail(false));
    }, 500);
    return () => clearTimeout(timer);
  }, [managerEmail]);

  // Built-in defaults + the authority's custom additions
  const badatzOptions   = [...new Set([...BADATZ_LIST, ...config.badatzList])];
  const rabbanutOptions = [...new Set(config.rabbanutList)];

  function toggleCategory(cat: string) {
    setCategories((p) => (p.includes(cat) ? p.filter((c) => c !== cat) : [...p, cat]));
  }

  async function handleAddCertifier(values: Record<string, string>) {
    const name = (values.name ?? '').trim();
    if (!name) return;
    setAddingList(true);
    try {
      if (addList === 'rabbanut') await addRabbanut(cityId, name);
      else                        await addBadatz(cityId, name);
      setAddList(null);
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן להוסיף לרשימה');
    } finally {
      setAddingList(false);
    }
  }

  // New certs are third-party badatzim (the local rabbanut is the pinned primary).
  function addCert() {
    const newCert: KosherCertificate = {
      id: `cert-${Date.now()}`,
      certifierType: 'badatz',
      issuedBy: '',
      kosherLevel: ['mehadrin'],
      validFrom: new Date().toISOString().split('T')[0],
      validUntil: '',
      isActive: true,
    };
    setCerts((p) => [...p, newCert]);
    setExpandedIdx(certs.length);
  }

  function updateCert(idx: number, patch: Partial<KosherCertificate>) {
    setCerts((p) => p.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  }

  function switchCert(idx: number, on: boolean) {
    setCerts((p) => setCertActive(p, rest.kosherCertificates ?? [], p[idx].id, on));
  }

  function toggleFoodType(idx: number, type: FoodType) {
    setCerts((p) => p.map((c, i) => (i !== idx ? c : {
      ...c,
      foodTypes: c.foodTypes?.includes(type) ? c.foodTypes.filter((t) => t !== type) : [...(c.foodTypes ?? []), type],
    })));
  }

  function toggleLevel(idx: number, level: KosherLevel) {
    const cert = certs[idx];
    const has = cert.kosherLevel.includes(level);
    updateCert(idx, {
      kosherLevel: has
        ? cert.kosherLevel.filter((l) => l !== level)
        : [...cert.kosherLevel, level],
    });
  }

  function removeCert(idx: number) {
    Alert.alert('מחיקת תעודה', 'האם אתה בטוח?', [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => {
        setCerts((p) => p.filter((_, i) => i !== idx));
        setExpandedIdx(null);
      }},
    ]);
  }

  // Assigns a business manager by email instead of at creation time, so the
  // admin doesn't need to know the user's uid or pick from a dropdown. The
  // lookup already ran (see the debounced effect above) — this just confirms
  // and commits it.
  function confirmAssignManager() {
    if (!foundManager) return;
    Alert.alert(
      'שיוך מנהל עסק',
      `לשייך את ${foundManager.displayName || foundManager.email} כמנהל העסק "${rest.name}"?`,
      [
        { text: 'ביטול', style: 'cancel' },
        { text: 'שייך', onPress: performAssignManager },
      ],
    );
  }

  async function performAssignManager() {
    if (!foundManager) return;
    setAssigningManager(true);
    try {
      await setManagedRestaurants(foundManager.uid, [...(foundManager.managedRestaurantIds ?? []), rest.id]);
      if (foundManager.role === 'user') await setUserRole(foundManager.uid, 'business_manager');
      setManagerEmail('');
      setFoundManager(null);
      setManagerEmailChecked(false);
      loadManagers();
      Alert.alert('✓ שויך', `${foundManager.displayName || foundManager.email} שויך כמנהל העסק`);
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן לשייך מנהל');
    } finally {
      setAssigningManager(false);
    }
  }

  // ── Display helpers for the confirmation modal ──────────────────────────────
  function toggleAlert(i: number) {
    setSelectedAlerts((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }

  // ── Permanently delete this business ────────────────────────────────────────
  function handleDelete() {
    Alert.alert(
      'מחיקת עסק לצמיתות',
      `למחוק את "${rest.name}"? לא ניתן לשחזר פעולה זו.`,
      [
        { text: 'ביטול', style: 'cancel' },
        { text: 'מחק', style: 'destructive', onPress: async () => {
          try {
            await deleteBusiness(rest.id);
            onDelete();
          } catch (e: any) {
            Alert.alert('שגיאה', e.message);
          }
        }},
      ],
    );
  }

  // ── Save: persist data, then open the confirmation modal if needed ───────────
  async function handleSave() {
    setSaving(true);
    try {
      // Covers a certificate added while the rabbanut's is paused.
      const savedCerts = withRabbanutRule(certs);
      const certChanges = detectCertChanges(rest.kosherCertificates ?? [], savedCerts);

      // Sync isHidden with rabbanut cert active state
      const rabbanutDeactivated = certChanges.some((c) => c.certType === 'local_rabbanut' && c.direction === 'down' && c.tags.includes('הושבתה'));
      const rabbanutReactivated = certChanges.some((c) => c.certType === 'local_rabbanut' && c.direction === 'up'   && c.tags.includes('הופעלה'));

      await updateBusiness(rest.id, {
        kosherCertificates: savedCerts,
        mashgiachName:  mashgiachName.trim()  || undefined,
        mashgiachPhone: mashgiachPhone.trim() || undefined,
        // Sent only when changed: they are identity fields, which a mashgiach may
        // not write, and the rules refuse the whole save for one such field.
        ...(businessTypes.join() !== businessTypesOf(rest).join()
          ? { businessType: businessTypes[0], businessTypes } : {}),
        departments: cleanDepartments(departments),
        ...(categories.join() !== allCategoryKeys(rest).join()
          ? { categories, category: categories.find((c) => !isLegacyFoodTypeKey(c)) ?? categories[0] ?? '' } : {}),
        ...(rabbanutDeactivated ? { isHidden: true  } : {}),
        ...(rabbanutReactivated ? { isHidden: false } : {}),
      });

      // Publishing a change belongs to the kashrut authority, not the mashgiach
      // (canEditIdentity is that authority; the rules refuse anyone else).
      if (certChanges.length > 0 && canEditIdentity) {
        // Let the admin choose which alerts to publish
        setAlertsToConfirm(certChanges);
        setSelectedAlerts(new Set(certChanges.map((_, i) => i))); // all checked by default
      } else {
        // A certificate pulled or returned (not a level change).
        const toAnnounce = certChanges.some((c) => c.certType === 'badatz' || c.tags.includes('הופעלה') || c.tags.includes('הושבתה'));
        if (toAnnounce && !mashgiachMayPublish) notifyKashrutManagers(rest.id).catch(() => {});
        Alert.alert('✓ נשמר', certChanges.length === 0
          ? 'פרטי הכשרות עודכנו בהצלחה'
          : toAnnounce && mashgiachMayPublish
            ? 'פרטי הכשרות עודכנו. כדי להודיע לתושבים, לחצו "פרסם" בראש רשימת העסקים.'
            : 'פרטי הכשרות עודכנו. פרסום העדכון לציבור נעשה על ידי אחראי הכשרות.',
          [{ text: 'אישור', onPress: onBack }]);
      }
    } catch (e: any) {
      Alert.alert('שגיאה', e.message);
    } finally {
      setSaving(false);
    }
  }

  // ── Publish: send only the alerts the admin confirmed ────────────────────────
  async function handlePublish() {
    setPublishing(true);
    try {
      const toPublish = (alertsToConfirm ?? []).filter((_, i) => selectedAlerts.has(i));
      for (const ch of toPublish) {
        await createKashrutUpdate({
          cityId: rest.cityId, businessId: rest.id, businessName: rest.name,
          direction: ch.direction, certType: ch.certType, tags: ch.tags, note: ch.note,
        });
      }
      // Awaited (unlike a typical fire-and-forget push call) because handlePublish
      // navigates away right after this — an un-awaited fetch here could get
      // abandoned mid-flight when the screen unmounts before it resolves.
      if (toPublish.length) {
        await sendPushToCity(
          rest.cityId,
          KASHRUT_PUSH_TITLE,
          kashrutPushBody(rest.name, toPublish),
          { screen: 'KashrutUpdates' },
          undefined,
          undefined,
          {
            type: 'kashrut', businessId: rest.id, businessName: rest.name,
            changes: toPublish.map(({ certType, direction, tags, note }) => ({ certType, direction, tags, note })),
          },
        );
      }
      setAlertsToConfirm(null);
      onBack();
    } catch (e: any) {
      Alert.alert('שגיאה בפרסום', e.message ?? 'נסה שנית');
    } finally {
      setPublishing(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Suspended banner */}
      {rest.isHidden && (
        <View style={s.suspendedBanner}>
          <Ionicons name="eye-off-outline" size={20} color={Colors.danger} />
          <View style={{ flex: 1 }}>
            <Text style={s.suspendedTitle}>העסק מושהה ומוסתר מהציבור</Text>
            <Text style={s.suspendedSub}>הפעל את תעודת הרבנות כדי להסיר את ההשהיה</Text>
          </View>
        </View>
      )}

      <View style={s.content}>
        {canEditIdentity && (<>
          {/* Business classification — kashrut-controlled */}
          <Text style={s.sectionTitle}>אופי העסק (בחירה מרובה)</Text>
          <View style={s.certCard}>
            <View style={s.certBody}>
              <View style={s.levelsRow}>
                {BUSINESS_TYPE_CHIPS.map(({ key, label }) => {
                  const active = businessTypes.includes(key);
                  return (
                    <TouchableOpacity key={key} style={[s.levelChip, active && s.levelChipActive]} onPress={() => toggleType(key)}>
                      <Text style={[s.levelChipText, active && s.levelChipTextActive]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {([
            { title: !businessTypes.includes('store') ? 'סוג אוכל (בחירה מרובה)'
                : businessTypes.length === 1 ? 'סוג חנות (בחירה מרובה)' : 'סוג אוכל / חנות (בחירה מרובה)',
              keys: kindCategoriesFor(businessTypes) },
            ...(businessTypes.includes('serving') || businessTypes.includes('catering')
              ? [{ title: 'אפשרויות בתפריט', keys: DIET_CATEGORIES }] : []),
          ]).map(({ title, keys }) => (
            <View key={title}>
              <Text style={[s.sectionTitle, { marginTop: Spacing.lg }]}>{title}</Text>
              <View style={s.certCard}>
                <View style={s.certBody}>
                  <View style={s.levelsRow}>
                    {catOptions(keys).map(({ value, label }) => {
                      const active = categories.includes(value);
                      return (
                        <TouchableOpacity key={value} style={[s.levelChip, active && s.levelChipActive]} onPress={() => toggleCategory(value)}>
                          <Text style={[s.levelChipText, active && s.levelChipTextActive]}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>
            </View>
          ))}
        </>)}

        {/* Departments — a supermarket/chain whose sections have different kashrut */}
        <Text style={[s.sectionTitle, canEditIdentity && { marginTop: Spacing.lg }]}>מחלקות עם כשרות נפרדת</Text>
        <View style={s.certCard}>
          <View style={s.certBody}>
            <DepartmentsEditor value={departments} onChange={setDepartments} />
          </View>
        </View>

        {/* Mashgiach (supervisor) — business-level contact, controlled by the kashrut authority */}
        <Text style={[s.sectionTitle, { marginTop: Spacing.lg }]}>פרטי משגיח כשרות</Text>
        <View style={s.certCard}>
          <View style={s.certBody}>
            <View style={s.fieldRow}>
              <Text style={s.fieldLabel}>שם המשגיח</Text>
              <TextInput scrollEnabled={false}
                style={s.fieldInput}
                value={mashgiachName}
                onChangeText={setMashgiachName}
                textAlign="right"
                placeholder="שם מלא"
              />
            </View>
            <View style={[s.fieldRow, { borderBottomWidth: 0 }]}>
              <Text style={s.fieldLabel}>טלפון המשגיח</Text>
              <TextInput scrollEnabled={false}
                style={s.fieldInput}
                value={mashgiachPhone}
                onChangeText={setMashgiachPhone}
                textAlign="right"
                placeholder="050-0000000"
                keyboardType="phone-pad"
              />
            </View>
          </View>
        </View>

        {/* Business manager — assigned by email, after creation (not at create time) */}
        <Text style={[s.sectionTitle, { marginTop: Spacing.lg }]}>מנהלי העסק</Text>
        <View style={s.certCard}>
          <View style={s.certBody}>
            {loadingManagers ? (
              <ActivityIndicator color={Colors.success} style={{ marginVertical: Spacing.sm }} />
            ) : managers.length === 0 ? (
              <Text style={s.managerEmptyText}>אין מנהלים משויכים לעסק זה</Text>
            ) : (
              managers.map((u) => (
                <View key={u.uid} style={s.managerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.managerName}>{u.displayName || u.email}</Text>
                    {!!u.displayName && <Text style={s.managerEmail}>{u.email}</Text>}
                  </View>
                  {removingManagerUid === u.uid ? (
                    <ActivityIndicator size="small" color={Colors.danger} />
                  ) : (
                    <TouchableOpacity onPress={() => confirmRemoveManager(u)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}

            <View style={s.managerDivider} />

            {(() => {
              const managerNotFound = managerEmailChecked && !checkingManagerEmail && !foundManager;
              return (
                <>
                  <View style={[s.fieldRow, { borderBottomWidth: 0 }]}>
                    <Text style={s.fieldLabel}>אימייל</Text>
                    <TextInput scrollEnabled={false}
                      style={[s.fieldInput, managerNotFound && s.fieldInputError]}
                      value={managerEmail}
                      onChangeText={setManagerEmail}
                      textAlign="right"
                      placeholder="כתובת אימייל של משתמש רשום"
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>
                  {managerNotFound && (
                    <Text style={s.managerNotFoundText}>לא נמצא משתמש רשום עם כתובת אימייל זו</Text>
                  )}
                  <TouchableOpacity
                    style={[s.addBtn, (!foundManager || assigningManager) && { opacity: 0.5 }]}
                    onPress={confirmAssignManager}
                    disabled={!foundManager || assigningManager}
                  >
                    {assigningManager || checkingManagerEmail
                      ? <ActivityIndicator color={Colors.success} />
                      : <><Ionicons name="person-add-outline" size={18} color={Colors.success} /><Text style={s.addBtnText}>שייך כמנהל העסק</Text></>}
                  </TouchableOpacity>
                </>
              );
            })()}
          </View>
        </View>

        <Text style={[s.sectionTitle, { marginTop: Spacing.lg }]}>תעודות כשרות</Text>

        {certs.length === 0 && (
          <View style={s.emptyState}>
            <Ionicons name="shield-outline" size={40} color={Colors.textMuted} />
            <Text style={s.emptyText}>אין תעודות כשרות. לחץ על "הוסף" כדי להוסיף.</Text>
          </View>
        )}

        {certs.map((cert, idx) => {
          const isExpanded = expandedIdx === idx;
          return (
            <View key={cert.id} style={s.certCard}>
              <View style={s.certHeader}>
                <View style={s.certHeaderLeft}>
                  <Switch
                    value={cert.isActive}
                    onValueChange={(v) => switchCert(idx, v)}
                    disabled={!cert.isActive && !isLocalRabbanut(cert) && rabbanutPaused(certs)}
                    trackColor={{ true: Colors.success }}
                  />
                  <View style={{ flexShrink: 1 }}>
                    <Text style={s.certTitle}>
                      {cert.issuedBy || (isLocalRabbanut(cert) ? 'רבנות מקומית' : `תעודה #${idx + 1}`)}
                    </Text>
                    {isLocalRabbanut(cert) && <Text style={s.primaryTag}>ראשי · חובה</Text>}
                  </View>
                </View>
                <View style={s.certHeaderActions}>
                  <TouchableOpacity onPress={() => setExpandedIdx(isExpanded ? null : idx)}>
                    <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.textSecondary} />
                  </TouchableOpacity>
                  {!isLocalRabbanut(cert) && (
                    <TouchableOpacity onPress={() => removeCert(idx)}>
                      <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {!cert.isActive && (
                <View style={s.inactiveBanner}>
                  <Text style={s.inactiveBannerText}>
                    {!isLocalRabbanut(cert) && rabbanutPaused(certs) ? 'לא פעילה: כשרות הרבנות מושהית' : 'תעודה לא פעילה'}
                  </Text>
                </View>
              )}

              {!isExpanded && (
                <View style={s.certSummary}>
                  <Text style={s.certSummaryText}>
                    {cert.kosherLevel.map((l) => KOSHER_LEVELS.find((k) => k.key === l)?.label ?? l).join(', ')}
                  </Text>
                  <Text style={s.certSummaryDate}>תוקף עד: {cert.validUntil || '—'}</Text>
                </View>
              )}

              {isExpanded && (
                <View style={s.certBody}>
                  {/* Certifier dropdown — rabbanut list for the primary, badatz list for additions */}
                  {(isLocalRabbanut(cert) || cert.certifierType === 'badatz') && (
                    <View style={{ marginBottom: Spacing.sm }}>
                      <Text style={s.levelsTitle}>{isLocalRabbanut(cert) ? 'רבנות' : 'גוף מכשיר (בד"ץ)'}</Text>
                      <Dropdown
                        value={cert.issuedBy}
                        placeholder={isLocalRabbanut(cert) ? 'בחר רבנות' : 'בחר בד"ץ'}
                        options={isLocalRabbanut(cert) ? rabbanutOptions : badatzOptions}
                        onSelect={(v) => updateCert(idx, { issuedBy: v })}
                        onAddNew={() => setAddList(isLocalRabbanut(cert) ? 'rabbanut' : 'badatz')}
                        accentColor={Colors.success}
                      />
                      <Text style={[s.fieldLabel, { marginTop: 6 }]}>או הקלד שם אחר בשדה למטה</Text>
                    </View>
                  )}

                  {([
                    { label: isLocalRabbanut(cert) ? 'שם הרבנות' : 'גוף מנפיק', key: 'issuedBy', placeholder: isLocalRabbanut(cert) ? 'רבנות מקומית' : 'בד"ץ...' },
                    { label: 'מספר תעודה',  key: 'certNumber',  placeholder: '' },
                    { label: 'תוקף מ',      key: 'validFrom',   placeholder: 'YYYY-MM-DD' },
                    { label: 'תוקף עד',     key: 'validUntil',  placeholder: 'YYYY-MM-DD' },
                  ] as { label: string; key: keyof KosherCertificate; placeholder: string }[]).map(({ label, key, placeholder }) => (
                    <View key={key} style={s.fieldRow}>
                      <Text style={s.fieldLabel}>{label}</Text>
                      <TextInput scrollEnabled={false}
                        style={s.fieldInput}
                        value={(cert[key] as string) ?? ''}
                        onChangeText={(v) => updateCert(idx, { [key]: v } as any)}
                        textAlign="right"
                        placeholder={placeholder}
                      />
                    </View>
                  ))}

                  <Text style={s.levelsTitle}>סוג כשרות: בשרי / חלבי / פרווה</Text>
                  <View style={s.levelsRow}>
                    {FOOD_TYPE_META.map(({ key, label, icon }) => {
                      const active = cert.foodTypes?.includes(key);
                      return (
                        <TouchableOpacity key={key} style={[s.levelChip, active && s.levelChipActive]} onPress={() => toggleFoodType(idx, key)}>
                          <Text style={[s.levelChipText, active && s.levelChipTextActive]}>{icon} {label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={s.levelsTitle}>רמות כשרות</Text>
                  <View style={s.levelsRow}>
                    {KOSHER_LEVELS.map(({ key, label }) => {
                      const active = cert.kosherLevel.includes(key);
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[s.levelChip, active && s.levelChipActive]}
                          onPress={() => toggleLevel(idx, key)}
                        >
                          <Text style={[s.levelChipText, active && s.levelChipTextActive]}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={s.fieldRow}>
                    <Text style={s.fieldLabel}>הערות</Text>
                    <TextInput scrollEnabled={false}
                      style={[s.fieldInput, { minHeight: 50, textAlignVertical: 'top' }]}
                      value={cert.notes ?? ''}
                      onChangeText={(v) => updateCert(idx, { notes: v })}
                      textAlign="right"
                      multiline
                    />
                  </View>

                  {/* Certificate image */}
                  <View style={{ marginTop: Spacing.sm }}>
                    <ImageGalleryEditor
                      label="תמונת תעודת הכשרות"
                      images={cert.imageUrl ? [cert.imageUrl] : []}
                      onChange={(imgs) => updateCert(idx, { imageUrl: imgs[0] ?? undefined })}
                      storagePath={`businesses/${rest.id}/certificates/${cert.id}`}
                      maxImages={1}
                    />
                  </View>
                </View>
              )}
            </View>
          );
        })}

        <TouchableOpacity style={s.addBtn} onPress={addCert}>
          <Ionicons name="add-circle-outline" size={20} color={Colors.success} />
          <Text style={s.addBtnText}>הוסף תעודת כשרות</Text>
        </TouchableOpacity>

        <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={saving}>
          {saving
            ? <ActivityIndicator color={Colors.white} />
            : <><Ionicons name="save-outline" size={20} color={Colors.white} /><Text style={s.saveBtnText}>שמור שינויים</Text></>}
        </TouchableOpacity>

        <TouchableOpacity style={s.deleteBtn} onPress={handleDelete}>
          <Ionicons name="trash-outline" size={18} color={Colors.danger} />
          <Text style={s.deleteBtnText}>מחק עסק לצמיתות</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>

    {/* Add a certifier to the city-wide list */}
    <AddItemModal
      visible={!!addList}
      title={addList === 'rabbanut' ? 'הוספת רבנות לרשימה' : 'הוספת בד"ץ לרשימה'}
      accentColor={Colors.success}
      submitting={addingList}
      onClose={() => setAddList(null)}
      onSubmit={handleAddCertifier}
      fields={[{ key: 'name', label: 'שם הגוף המכשיר', placeholder: addList === 'rabbanut' ? 'רבנות...' : 'בד"ץ...', required: true }]}
    />

    {/* ── Pre-publish confirmation sheet ── */}
    <BottomSheetModal
      visible={!!alertsToConfirm}
      onClose={() => setAlertsToConfirm(null)}
      title="עדכוני כשרות לפרסום"
      dimOpacity={0.45}
      sheetStyle={s.modalSheetPad}
    >
      <Text style={s.modalSub}>בחר אילו שינויים לפרסם לציבור</Text>

          {/* Scrolls, so a long list never pushes the buttons off the screen. */}
          <ScrollView style={{ flexShrink: 1 }}>
          {(alertsToConfirm ?? []).map((ch, i) => {
            const sel  = selectedAlerts.has(i);
            const down = ch.direction === 'down';
            return (
              <TouchableOpacity key={i} style={[s.alertRow, sel && s.alertRowSel]} onPress={() => toggleAlert(i)} activeOpacity={0.75}>
                <Ionicons name={sel ? 'checkbox' : 'square-outline'} size={22} color={sel ? Colors.primary : Colors.textMuted} />
                <Ionicons name={down ? 'warning' : 'arrow-up-circle'} size={18} color={down ? Colors.danger : Colors.success} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.alertRowTitle, { color: down ? Colors.danger : Colors.success }]}>{formatKashrutUpdate(ch)}</Text>
                  {ch.note && (
                    <View style={s.alertRowNoteRow}>
                      <Ionicons name="shield-checkmark-outline" size={11} color={Colors.success} />
                      <Text style={s.alertRowNote}>{ch.note}</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
          </ScrollView>

          <TouchableOpacity
            style={[s.publishBtn, selectedAlerts.size === 0 && s.publishBtnDim]}
            onPress={handlePublish}
            disabled={publishing}
            activeOpacity={0.85}
          >
            {publishing ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <Text style={s.publishBtnText}>
                {selectedAlerts.size > 0 
                  ? `פרסם ${selectedAlerts.size} ${selectedAlerts.size === 1 ? 'עדכון' : 'עדכונים'}`
                  : 'לא נבחרו עדכונים'}
              </Text>
            )}
          </TouchableOpacity>

          <View style={s.alertFooterRow}>
            <TouchableOpacity style={s.skipBtn} onPress={() => { setAlertsToConfirm(null); onBack(); }}>
              <Text style={s.skipBtnText}>דלג על הפרסום</Text>
            </TouchableOpacity>
            {/* Dismisses the dialog only — the business stays open, and the
                publish decision can be revisited by saving again. */}
            <TouchableOpacity style={s.skipBtn} onPress={() => setAlertsToConfirm(null)}>
              <Text style={s.skipBtnText}>ביטול</Text>
            </TouchableOpacity>
          </View>
    </BottomSheetModal>
    </KeyboardAvoidingView>
  );
}

// ─── List view ────────────────────────────────────────────────────────────────
export default function ManageKosherScreen() {
  const cityId = useCityId();
  const { appUser } = useAuth();
  const navigation = useNavigation();
  const { city } = useCity(cityId);
  const { businesses: shownBusinesses, loading } = useBusinessesFeed();
  // Edit from what is stored (Hebrew), never from the translated view.
  const businesses = useMemo(() => shownBusinesses.map(rawOf), [shownBusinesses]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Business | null>(null);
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

  const roles = appUser?.roles ?? (appUser?.role ? [appUser.role] : []);
  const isAdmin = managesContent(appUser);
  // Kosher certification review is a city-wide responsibility, not tied to specific
  // assigned businesses — mirrors managesBusiness() in firestore.rules, which already
  // grants kosher_manager access to every business regardless of managedRestaurantIds.
  const isKosherManager = roles.includes('kosher_manager');
  const managed = appUser?.managedRestaurantIds ?? [];
  // A mashgiach is the per-shop rung under kosher_manager — the shops in
  // supervisedBusinessIds, kashrut keys only (supervisesBusiness in the rules).
  const supervised = roles.includes('mashgiach') ? (appUser?.supervisedBusinessIds ?? []) : [];
  const pending = usePendingKashrutChanges(cityId, isAdmin || isKosherManager, supervised);
  const mashgiachMayPublish = city?.permissions?.mashgiachPublishKashrut === true;

  // A kosher business is born here (in kashrut management), then it appears in
  // "ניהול עסקים" for editing business info. A manager can be assigned afterwards,
  // by email, from the cert editor — not at creation time.
  async function handleCreate(values: Record<string, string>) {
    setCreating(true);
    try {
      const cats = (values.categories ?? '').split(',').filter(Boolean);
      const picked = (values.businessTypes ?? '').split(',').filter(Boolean) as BusinessType[];
      const types: BusinessType[] = picked.length ? picked : ['serving'];
      // Every kosher business starts with the mandatory, pinned local-rabbinate cert.
      const localCert: KosherCertificate = {
        id: `cert-local-${Date.now()}`,
        certifierType: 'local_rabbanut',
        issuedBy: city?.name ? `רבנות ${city.name}` : 'רבנות מקומית',
        kosherLevel: ['regular'],
        validFrom: new Date().toISOString().split('T')[0],
        validUntil: '',
        isActive: true,
      };
      const base: Omit<Business, 'id'> = {
        cityId,
        name: values.name.trim(),
        address: values.address.trim(),
        category: cats[0] ?? '',
        categories: cats,
        businessType: types[0],
        businessTypes: types,
        openingHours: {},
        kosherCertificates: [localCert],
      };
      const id = await addBusiness(base);
      setAdding(false);
      setSelected({ id, ...base }); // continue into certificates + mashgiach
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן ליצור עסק');
    } finally {
      setCreating(false);
    }
  }

  const visible = businesses
    .filter((r) => isAdmin || isKosherManager || managed.includes(r.id) || supervised.includes(r.id))
    .filter((r) => !search || r.name.includes(search) || r.address.includes(search));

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
    // Reuses the native header (title + back button) to show which business is
    // open, instead of a second colored bar duplicating it below.
    navigation.setOptions({
      title: selected ? selected.name : 'ניהול כשרות',
      // Hidden while viewing/editing a business — the "+" (add) button belongs
      // to the list view only.
      headerRight: ((isAdmin || isKosherManager) && !selected) ? () => (
        <TouchableOpacity
          onPress={() => setAdding((a) => !a)}
          style={{ marginRight: 4, padding: 6 }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name={adding ? 'close' : 'add'} size={26} color={Colors.white} />
        </TouchableOpacity>
      ) : undefined,
    });
  }, [navigation, isAdmin, isKosherManager, adding, selected]);

  // Native back (header button, hardware back, swipe gesture) should return to
  // the list first, not pop this whole screen off the stack — beforeRemove is
  // the single event React Navigation fires for all three of those triggers.
  useEffect(() => {
    return navigation.addListener('beforeRemove', (e) => {
      if (!selected || deepLinked.current) return;
      e.preventDefault();
      setSelected(null);
    });
  }, [navigation, selected]);

  if (selected) {
    return <CertEditor rest={selected} onBack={onBackFromItem} onDelete={() => setSelected(null)}
             canEditIdentity={isAdmin || isKosherManager} />;
  }

  return (
    <View style={s.container}>
      {!adding && (
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput scrollEnabled={false} style={s.searchInput} placeholder="חפש מסעדה..." value={search}
            onChangeText={setSearch} textAlign="right" />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {!adding && (
          <PendingKashrutChanges changes={pending} manager={isAdmin || isKosherManager} mayPublish={mashgiachMayPublish} />
        )}
        {adding ? (
          <AddItemModal
            visible
            inline
            cityId={cityId}
            title="הוספת עסק כשר"
            accentColor={Colors.success}
            submitting={creating}
            onClose={() => setAdding(false)}
            onSubmit={handleCreate}
            fields={[
              { key: 'name', label: 'שם העסק', placeholder: 'לדוגמה: מסעדת הגליל', required: true },
              { key: 'address', label: 'כתובת', type: 'address', required: true },
              { key: 'businessTypes', label: 'אופי העסק (ניתן לבחור כמה)', type: 'multiselect', required: true,
                options: BUSINESS_TYPE_CHIPS.map(({ key, label }) => ({ value: key, label })) },
              { key: 'categories', label: 'סוג אוכל / חנות (ניתן לבחור כמה)', type: 'multiselect', options: catOptions([...kindCategoriesFor([]), ...DIET_CATEGORIES]) },
            ]}
          />
        ) : loading ? (
          <ActivityIndicator color={Colors.success} style={{ marginTop: 40 }} size="large" />
        ) : visible.length === 0 ? (
          <View style={s.emptyState}>
            <Ionicons name="shield-checkmark-outline" size={56} color={Colors.textMuted} />
            <Text style={s.emptyTitle}>
              {managed.length === 0 && !isAdmin && !isKosherManager ? 'אין מסעדות מוקצות' : 'לא נמצאו תוצאות'}
            </Text>
            <Text style={s.emptySubtitle}>
              {managed.length === 0 && !isAdmin && !isKosherManager
                ? 'פנה למנהל המערכת כדי לקבל הרשאות ניהול'
                : 'נסה לשנות את החיפוש'}
            </Text>
          </View>
        ) : (
          <>
            <Text style={s.listCount}>{visible.length} מסעדות</Text>
            {visible.map((rest) => {
              const certs = rest.kosherCertificates ?? [];
              const activeCerts = certs.filter((c) => c.isActive);
              return (
                <TouchableOpacity key={rest.id} style={[s.listCard, rest.isHidden && s.listCardHidden]} onPress={() => setSelected(rest)} activeOpacity={0.8}>
                  <Text style={s.listCardEmoji}>
                    {CATEGORY_ICONS[businessCategories(rest)[0]] ?? '🍽️'}
                  </Text>
                  <View style={s.listCardLeft}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={s.listCardName}>{rest.name}</Text>
                      {rest.isHidden && (
                        <View style={s.suspendedChip}>
                          <Text style={s.suspendedChipText}>מושהה</Text>
                        </View>
                      )}
                    </View>
                    <Text style={s.listCardSub}>{CATEGORY_LABELS[businessCategories(rest)[0]] ?? ''} · {rest.address}</Text>
                    {rest.isHidden ? (
                      <Text style={s.listCardHiddenSub}>מוסתר מהציבור · הרבנות לא פעילה</Text>
                    ) : activeCerts.length > 0 ? (
                      <Text style={s.listCardCert}>✓ {activeCerts.map((c) => c.issuedBy).join(', ')}</Text>
                    ) : (
                      <Text style={s.listCardNoCert}>⚠ אין תעודת כשרות פעילה</Text>
                    )}
                    <Text style={s.listCardCount}>{certs.length} תעודות</Text>
                  </View>
                  <Ionicons name="chevron-back-outline" size={20} color={Colors.textMuted} />
                </TouchableOpacity>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.cardBackground, margin: Spacing.md, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, borderWidth: 1, borderColor: Colors.border },
  searchInput: { flex: 1, fontSize: 15, color: Colors.text },
  listCount: { fontSize: 13, color: Colors.textMuted, marginBottom: Spacing.sm },
  listCard: { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, ...Shadow.card },
  listCardEmoji: { fontSize: 28 },
  listCardLeft: { flex: 1 },
  listCardName: { fontSize: 16, fontWeight: '700', color: Colors.text },
  listCardSub: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  listCardCert: { fontSize: 11, color: Colors.success, marginTop: 2 },
  listCardNoCert: { fontSize: 11, color: Colors.warning, marginTop: 2 },
  listCardCount: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', lineHeight: 20 },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', lineHeight: 20 },
  // Cert editor
  content: { padding: Spacing.md },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm },
  certCard: { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, marginBottom: Spacing.md, overflow: 'hidden', ...Shadow.card },
  certHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.md, backgroundColor: Colors.background },
  certHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1 },
  certTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
  primaryTag: { fontSize: 10, fontWeight: '700', color: Colors.kosher, marginTop: 1 },
  certHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  inactiveBanner: { backgroundColor: Colors.danger + '22', padding: 6, alignItems: 'center' },
  inactiveBannerText: { fontSize: 12, color: Colors.danger, fontWeight: '700' },
  certSummary: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: 2 },
  certSummaryText: { fontSize: 13, color: Colors.textSecondary },
  certSummaryDate: { fontSize: 11, color: Colors.textMuted },
  certBody: { padding: Spacing.md },
  fieldRow: { borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: Spacing.sm },
  fieldLabel: { fontSize: 11, color: Colors.textMuted, marginBottom: 2 },
  fieldInput: { fontSize: 15, color: Colors.text, paddingVertical: 2 },
  fieldInputError: { borderWidth: 1.5, borderColor: Colors.danger, borderRadius: Radius.sm, paddingHorizontal: 8 },
  managerNotFoundText: { fontSize: 12, color: Colors.danger, marginBottom: Spacing.sm },
  managerEmptyText: { fontSize: 13, color: Colors.textMuted, paddingVertical: Spacing.sm },
  managerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  managerName: { fontSize: 14, fontWeight: '600', color: Colors.text },
  managerEmail: { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
  managerDivider: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.sm },
  levelsTitle: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm, marginBottom: 6 },
  levelsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: Spacing.sm },
  levelChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border },
  levelChipActive: { backgroundColor: Colors.success, borderColor: Colors.success },
  levelChipText: { fontSize: 12, color: Colors.textSecondary, fontWeight: '600' },
  levelChipTextActive: { color: Colors.white },
  addChip: { flexDirection: 'row', alignItems: 'center', gap: 3, borderColor: Colors.kosher, borderStyle: 'dashed' },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.success, borderStyle: 'dashed', marginBottom: Spacing.lg },
  addBtnText: { fontSize: 15, color: Colors.success, fontWeight: '700' },
  saveBtn: { backgroundColor: Colors.success, borderRadius: Radius.md, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveBtnText: { fontSize: 16, fontWeight: '700', color: Colors.white },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: Spacing.md, paddingVertical: 14, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.danger },
  deleteBtnText: { fontSize: 15, fontWeight: '700', color: Colors.danger },
  // Suspended state
  suspendedBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, margin: Spacing.md, padding: Spacing.md, backgroundColor: Colors.danger + '12', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.danger + '40' },
  suspendedTitle: { fontSize: 14, fontWeight: '800', color: Colors.danger },
  suspendedSub: { fontSize: 12, color: Colors.danger + 'CC', marginTop: 2 },
  listCardHidden: { borderWidth: 1.5, borderColor: Colors.danger + '50' },
  listCardHiddenSub: { fontSize: 11, color: Colors.danger, marginTop: 2, fontWeight: '600' },
  suspendedChip: { backgroundColor: Colors.danger, borderRadius: Radius.full, paddingHorizontal: 7, paddingVertical: 2 },
  suspendedChipText: { fontSize: 10, fontWeight: '800', color: Colors.white },
  // Pre-publish confirmation modal
  modalSheetPad:   { paddingHorizontal: Spacing.lg, paddingBottom: 40 },
  modalTitle:      { fontSize: 19, fontWeight: '800', color: Colors.text, textAlign: 'center', marginBottom: 4 },
  modalSub:        { fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginBottom: Spacing.lg },
  alertRow:        { flexDirection: 'row', alignItems: 'center', gap: 10, padding: Spacing.sm, borderRadius: Radius.md, marginBottom: Spacing.sm, borderWidth: 1.5, borderColor: Colors.border },
  alertRowSel:     { borderColor: Colors.primary, backgroundColor: Colors.primary + '0C' },
  alertRowTitle:   { fontSize: 13, fontWeight: '800' },
  alertRowDetail:  { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  alertRowNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  alertRowNote:    { fontSize: 11, color: Colors.success, fontWeight: '600' },
  publishBtn:      { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.md },
  publishBtnDim:   { backgroundColor: Colors.textMuted },
  publishBtnText:  { fontSize: 16, fontWeight: '800', color: Colors.white },
  alertFooterRow:  { flexDirection: 'row' },
  skipBtn:         { flex: 1, alignItems: 'center', paddingVertical: Spacing.md },
  skipBtnText:     { fontSize: 14, color: Colors.textMuted },
});
