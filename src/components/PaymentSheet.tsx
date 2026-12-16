/** How a charge was paid: the member reporting it, or the gabbai confirming it. */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import BottomSheetModal from './BottomSheetModal';
import Dropdown from './Dropdown';
import type { Payment } from '../services/community';
import { Charge, PaidMethod } from '../types';
import { PAID_METHODS } from '../utils/charges';
import { Colors, Radius, Spacing } from '../utils/theme';

export default function PaymentSheet({ visible, onClose, onSubmit, title, action, initial, translate = (t) => t, editNote, secondary }: {
  visible: boolean;
  onClose: () => void;
  /** `chargeNote` is given back only with `editNote`. */
  onSubmit: (payment: Payment, chargeNote: string) => void;
  /** Editing a settled charge: its own note can be fixed too. */
  editNote?: boolean;
  secondary?: { label: string; onPress: () => void };
  title: string;
  action: string;
  /** What the member already said, for the gabbai to check and correct. */
  initial?: Charge | null;
  /** The member's side is translated; management stays Hebrew. */
  translate?: (hebrew: string) => string;
}) {
  const [method, setMethod] = useState<PaidMethod | null>(null);
  const [note, setNote] = useState('');
  /** What "אחר" means; stored at the head of the note. */
  const [other, setOther] = useState('');
  const [chargeNote, setChargeNote] = useState('');
  const methods = Object.keys(PAID_METHODS) as PaidMethod[];

  useEffect(() => {
    if (!visible) return;
    setMethod(initial?.paidMethod ?? null);
    setChargeNote(initial?.note ?? '');
    const [head = '', ...rest] = (initial?.paidNote ?? '').split(' · ');
    const isOther = initial?.paidMethod === 'other';
    setOther(isOther ? head : '');
    setNote(isOther ? rest.join(' · ') : initial?.paidNote ?? '');
  // Filled when the sheet opens, not on every snapshot of the charge behind it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const ready = !!method && (method !== 'other' || !!other.trim());
  const paidNote = () => [method === 'other' ? other.trim() : '', note.trim()].filter(Boolean).join(' · ').slice(0, 100);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={title} avoidKeyboard maxHeight="90%">
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <View style={[s.input, s.methodRow]}>
          <Text style={s.caption}>{translate('אמצעי תשלום')}:</Text>
          <View style={{ flex: 1 }}>
            <Dropdown plain searchable={false} title={translate('אמצעי תשלום')} placeholder={translate('בחירה')} value={method ? translate(PAID_METHODS[method]) : undefined}
              options={methods.map((k) => translate(PAID_METHODS[k]))}
              onSelect={(label) => setMethod(methods.find((k) => translate(PAID_METHODS[k]) === label) ?? null)} />
          </View>
        </View>
        {method === 'other' && (
          <TextInput style={s.input} value={other} onChangeText={setOther} maxLength={40} autoFocus
            placeholder={translate('כתבו איך שילמתם')} placeholderTextColor={Colors.textMuted} />
        )}
        <TextInput style={s.input} value={note} onChangeText={setNote} maxLength={100}
          placeholder={translate('אסמכתא או שם המשלם (לא חובה)')} placeholderTextColor={Colors.textMuted} />
        {editNote && (
          <TextInput style={s.input} value={chargeNote} onChangeText={setChargeNote} maxLength={110}
            placeholder="הערה" placeholderTextColor={Colors.textMuted} />
        )}
        <TouchableOpacity style={[s.button, !ready && s.off]} disabled={!ready}
          onPress={() => onSubmit({ paidMethod: method!, paidNote: paidNote() }, chargeNote.trim())}>
          <Text style={s.buttonTxt}>{action}</Text>
        </TouchableOpacity>
        {secondary && (
          <TouchableOpacity style={s.secondary} onPress={secondary.onPress}>
            <Text style={s.secondaryTxt}>{secondary.label}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  sheet:     { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  label:     { fontSize: 14, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  methodRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  caption:   { fontSize: 15, color: Colors.textMuted },
  input:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right' },
  button:    { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  off:       { opacity: 0.4 },
  secondary: { borderWidth: 1.5, borderColor: Colors.danger, borderRadius: Radius.md, paddingVertical: 11, alignItems: 'center' },
  secondaryTxt: { fontSize: 15, fontWeight: '700', color: Colors.danger },
  buttonTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
