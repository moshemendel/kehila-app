import React, { useMemo, useState, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, CardShellFlush } from '../utils/theme';
import { Synagogue } from '../types';
import { parseTimeToMinutes, formatDays } from '../utils/prayerUtils';
import {
  collectCityFrameworks, FrameworkItem, FRAMEWORK_KIND_LABEL, FRAMEWORK_AUDIENCE_LABEL,
} from '../utils/shiurim';
import FilterBar from './FilterBar';
import { fwdIcon } from '../i18n';
import { tr } from '../i18n/tr';

/**
 * Kollelim and midrashiot across the city — the "כוללים ומדרשיות" tab of the
 * Torah-classes screen. They are not shiurim (a kollel runs for hours, a
 * midrashia is avrechim free to learn one-on-one), so they never mix into that list.
 */
export default function FrameworksList({ synagogues, loading, onOpen }: {
  synagogues: Synagogue[];
  loading: boolean;
  onOpen: (syn: Synagogue) => void;
}) {
  const [filters, setFilters] = useState<Record<string, string[]>>({ audience: [], kind: [], neighborhood: [] });
  const all = useMemo(() => collectCityFrameworks(synagogues, parseTimeToMinutes), [synagogues]);

  const neighborhoods = useMemo(() => {
    const set = new Set<string>();
    all.forEach((i) => { if (i.synagogue.neighborhood) set.add(i.synagogue.neighborhood); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he'));
  }, [all]);

  const list = useMemo(() => all
    .filter((i) => filters.audience.length === 0 || filters.audience.includes(i.fw.audience ?? 'all') || i.fw.audience === 'all')
    .filter((i) => filters.kind.length === 0 || filters.kind.includes(i.fw.kind))
    .filter((i) => filters.neighborhood.length === 0 || filters.neighborhood.includes(i.synagogue.neighborhood ?? '')),
    [all, filters]);

  const renderItem = useCallback(({ item }: { item: FrameworkItem }) => {
    const { fw, synagogue, days } = item;
    const range = fw.endTime ? `${fw.time}–${fw.endTime}` : fw.time;
    return (
      <TouchableOpacity style={s.card} onPress={() => onOpen(synagogue)} activeOpacity={0.82}>
        <View style={s.colorBar} />
        <View style={s.cardBody}>
          <View style={s.cardTop}>
            <Text style={s.title} numberOfLines={2}>{fw.title || FRAMEWORK_KIND_LABEL[fw.kind]}</Text>
            <Text style={s.time}>{range}</Text>
          </View>
          {!!fw.rabbi && (
            <View style={s.line}>
              <Ionicons name="person-outline" size={12} color={Colors.textMuted} />
              <Text style={s.rabbi} numberOfLines={1}>{fw.rabbi}</Text>
            </View>
          )}
          <View style={s.line}>
            <Ionicons name="business-outline" size={12} color={Colors.textMuted} />
            <Text style={s.synName} numberOfLines={1}>
              {synagogue.name}{synagogue.neighborhood ? ` · ${synagogue.neighborhood}` : ''}
            </Text>
          </View>
          <View style={s.chips}>
            <View style={s.chip}><Text style={s.chipTxt}>{tr(FRAMEWORK_KIND_LABEL[fw.kind])}</Text></View>
            {!!fw.audience && fw.audience !== 'all' && (
              <View style={s.chip}><Text style={s.chipTxt}>{tr(FRAMEWORK_AUDIENCE_LABEL[fw.audience])}</Text></View>
            )}
            <View style={s.chipPlain}>
              <Text style={s.chipPlainTxt}>{days.length === 7 ? tr("כל יום") : formatDays(days)}</Text>
            </View>
          </View>
          {!!fw.notes && <Text style={s.desc} numberOfLines={2}>{fw.notes}</Text>}
        </View>
        <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted} style={{ marginEnd: 4 }} />
      </TouchableOpacity>
    );
  }, [onOpen]);

  return (
    <View style={{ flex: 1 }}>
      <FilterBar
        values={filters}
        onChange={(key, val) => setFilters((p) => ({ ...p, [key]: val }))}
        filters={[
          {
            key: 'audience', label: tr("קהל"), multiSelect: false, activeColor: Colors.events,
            options: [
              { key: 'baalei-batim', label: tr("בעלי בתים") },
              { key: 'avrechim', label: tr("אברכים") },
            ],
          },
          {
            key: 'kind', label: tr("סוג"), multiSelect: false, activeColor: Colors.primary,
            options: [{ key: 'kollel', label: tr("כולל") }, { key: 'midrashia', label: tr("מדרשיה") }],
          },
          ...(neighborhoods.length > 0 ? [{
            key: 'neighborhood', label: tr("שכונה"), activeColor: Colors.kosher,
            options: neighborhoods.map((n) => ({ key: n, label: n })),
          }] : []),
        ]}
      />
      {loading ? (
        <ActivityIndicator color={Colors.events} style={{ marginTop: 40 }} size="large" />
      ) : list.length === 0 ? (
        <View style={s.emptyState}>
          <Ionicons name="school-outline" size={52} color={Colors.textMuted} />
          <Text style={s.emptyTitle}>
            {all.length === 0 ? tr("עדיין לא פורסמו כוללים") : tr("אין מסגרות שמתאימות לסינון")}
          </Text>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(i) => i.key}
          renderItem={renderItem}
          contentContainerStyle={{ padding: Spacing.md }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card:     { ...CardShellFlush, flexDirection: 'row', alignItems: 'center' },
  colorBar: { width: 4, alignSelf: 'stretch', backgroundColor: Colors.events },
  cardBody: { flex: 1, paddingHorizontal: Spacing.sm, paddingVertical: 10, gap: 4 },
  cardTop:  { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  title:    { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text },
  time:     { fontSize: 17, fontWeight: '800', color: Colors.events },
  line:     { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rabbi:    { flex: 1, fontSize: 12.5, color: Colors.textSecondary, fontWeight: '600' },
  synName:  { flex: 1, fontSize: 12, color: Colors.textMuted },
  desc:     { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  chips:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  chip:     { borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1, borderColor: Colors.events + '50', backgroundColor: Colors.events + '14' },
  chipTxt:  { fontSize: 11, fontWeight: '700', color: Colors.events },
  chipPlain:    { borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1, borderColor: Colors.border },
  chipPlainTxt: { fontSize: 11, fontWeight: '600', color: Colors.textSecondary },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
});
