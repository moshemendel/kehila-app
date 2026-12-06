import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, StyleProp, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radius } from '../utils/theme';
import { useAreas } from '../hooks/useAreas';
import { fetchOfficialStreets, resolveCbsCode } from '../services/officialStreets';
import { tr } from '../i18n/tr';

/**
 * Address as street + house number. The street completes from the locality's
 * official street list (data.gov.il, by the area's CBS code); a street that is
 * not on it is flagged. Stored as one string, "street number", as before —
 * the same field the console edits (kehila-admin AddressGeocodeField).
 *
 * The locality is the record's own area, else the city's default area. With
 * no CBS code there, or no list, the street is plain text.
 */

/** "האלמוג 12א" → ["האלמוג", "12א"]. */
function splitAddress(v: string): [string, string] {
  const m = v.trim().match(/^(.*?)\s+(\d+\s*[א-ת]?(?:\/\d+)?)$/);
  return m ? [m[1].trim(), m[2].replace(/\s+/g, '')] : [v.trim(), ''];
}
const joinAddress = (street: string, num: string) => [street.trim(), num.trim()].filter(Boolean).join(' ');

/** Quotes, hyphens and dots ignored, final letters folded, and the definite
 *  article dropped from each word — the registry says "בעלי מלאכה" where Google
 *  and people say "בעלי המלאכה". */
const loose = (s: string) => s.replace(/["'`׳״\-–.,()]/g, ' ').replace(/\s+/g, ' ')
  .split(' ').map((w) => (w.length > 3 && w.startsWith('ה') ? w.slice(1) : w)).join(' ')
  .replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ך/g, 'כ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ').trim();

const MAX_SUGGESTIONS = 6;

interface Props {
  value: string;
  onChange: (address: string) => void;
  cityId?: string;
  areaId?: string;
  /** The screen's own input style, so the field matches the rows around it. */
  inputStyle?: StyleProp<TextStyle>;
  editable?: boolean;
}

export default function AddressField({ value, onChange, cityId, areaId, inputStyle, editable = true }: Props) {
  const { areas } = useAreas(cityId ?? '');
  const area = areas.find((a) => a.id === areaId) ?? areas.find((a) => a.isDefault);
  const [looked, setLooked] = useState<string | null>(null);
  // A plain city's default area carries no cbsCode — find it by the area's name.
  useEffect(() => {
    setLooked(null);
    if (!area || area.cbsCode) return;
    let live = true;
    resolveCbsCode(area.name).then((c) => { if (live) setLooked(c); });
    return () => { live = false; };
  }, [area?.id, area?.cbsCode, area?.name]);
  const cbsCode = area?.cbsCode ?? looked ?? undefined;

  const [official, setOfficial] = useState<string[] | null>(null);
  useEffect(() => {
    if (!cbsCode) return;
    let live = true;
    fetchOfficialStreets(cbsCode).then((list) => { if (live) setOfficial(list.length ? list : null); });
    return () => { live = false; setOfficial(null); };
  }, [cbsCode]);

  // Kept apart while typing; re-split only when the value changes from outside.
  const [parts, setParts] = useState<[string, string]>(() => splitAddress(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== joinAddress(parts[0], parts[1])) setParts(splitAddress(value));
  }
  const [street, num] = parts;
  const update = (s: string, n: string) => {
    setParts([s, n]);
    const joined = joinAddress(s, n);
    setSeen(joined);
    onChange(joined);
  };

  const [focused, setFocused] = useState(false);
  const q = loose(street);
  const exact = official?.find((s) => loose(s) === q);
  const matches = !official || !q || exact === street ? [] : [
    ...official.filter((s) => loose(s).startsWith(q)),
    ...official.filter((s) => !loose(s).startsWith(q) && loose(s).includes(q)),
  ].slice(0, MAX_SUGGESTIONS);
  const flagged = !!official && !!street.trim() && !exact;

  return (
    // Grows in a row (label beside it) without collapsing in a column.
    <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
      <View style={s.row}>
        <TextInput scrollEnabled={false}
          style={[inputStyle, s.street, flagged && s.flagged]}
          value={street}
          onChangeText={(v) => update(v, num)}
          onFocus={() => setFocused(true)}
          // Typed the official name with other punctuation — take the registry's spelling.
          onBlur={() => { setFocused(false); if (exact && exact !== street) update(exact, num); }}
          placeholder={official ? tr("רחוב — הקלידו לחיפוש") : tr("רחוב")}
          placeholderTextColor={Colors.textMuted}
          textAlign="right"
          editable={editable}
          autoCorrect={false}
        />
        <TextInput scrollEnabled={false}
          style={[inputStyle, s.num]}
          value={num}
          onChangeText={(v) => update(street, v.replace(/\s+/g, ''))}
          placeholder={tr("מס׳")}
          placeholderTextColor={Colors.textMuted}
          textAlign="center"
          keyboardType="numbers-and-punctuation"
          editable={editable}
        />
      </View>

      {focused && editable && matches.length > 0 && (
        <View style={s.list}>
          {matches.map((m) => (
            <TouchableOpacity key={m} style={s.item} onPress={() => update(m, num)}>
              <Text style={s.itemTxt}>{m}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {flagged && !(focused && matches.length > 0) && (
        <View style={s.warn}>
          <Ionicons name="warning-outline" size={13} color={Colors.gold} />
          <Text style={s.warnTxt}>{tr("הרחוב לא ברשימת הרחובות הרשמית — בחרו רחוב מהרשימה")}</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row:     { flexDirection: 'row', alignItems: 'center', gap: 8 },
  street:  { flex: 1 },
  num:     { flex: 0, width: 56, borderStartWidth: 1, borderStartColor: Colors.border, paddingHorizontal: 4 },
  flagged: { color: Colors.gold },
  list:    { marginTop: 6, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.cardBackground, overflow: 'hidden' },
  item:    { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  itemTxt: { fontSize: 15, color: Colors.text },
  warn:    { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  warnTxt: { fontSize: 11, color: Colors.gold, flexShrink: 1 },
});
