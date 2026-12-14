/** How a charge was paid: the member reporting it, or the gabbai confirming it. */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import BottomSheetModal from './BottomSheetModal';
import type { Payment } from '../services/community';
import { Charge, PaidMethod } from '../types';
import { PAID_METHODS } from '../utils/charges';
import { Colors, Radius, Spacing } from '../utils/theme';

export default function PaymentSheet({ visible, onClose, onSubmit, title, action, initial, translate = (t) => t }: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (payment: Payment) => void;
  title: string;
  action: string;
  /** What the member already said, for the gabbai to check and correct. */
  initial?: Charge | null;
  /** The member's side is translated; management stays Hebrew. */
  translate?: (hebrew: string) => string;
}) {
  const [method, setMethod] = useState<PaidMethod | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!visible) return;
    setMethod(initial?.paidMethod ?? null);
    setNote(initial?.paidNote ?? '');
  // Filled when the sheet opens, not on every snapshot of the charge behind it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={title} avoidKeyboard maxHeight="90%">
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>{translate('איך שילמתם?')}</Text>
        <View style={s.chips}>
          {(Object.keys(PAID_METHODS) as PaidMethod[]).map((k) => (
            <TouchableOpacity key={k} style={[s.chip, method === k && s.chipOn]} onPress={() => setMethod(k)}>
              <Text style={[s.chipTxt, method === k && s.chipTxtOn]}>{translate(PAID_METHODS[k])}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput style={s.input} value={note} onChangeText={setNote} maxLength={100}
          placeholder={translate('אסמכתא או שם המשלם (לא חובה)')} placeholderTextColor={Colors.textMuted} />
        <TouchableOpacity style={[s.button, !method && s.off]} disabled={!method}
          onPress={() => onSubmit({ paidMethod: method!, paidNote: note.trim() })}>
          <Text style={s.buttonTxt}>{action}</Text>
        </TouchableOpacity>
      </ScrollView>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  sheet:     { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  label:     { fontSize: 14, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  chips:     { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip:      { borderWidth: 1, borderColor: Colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt:   { fontSize: 14, color: Colors.text },
  chipTxtOn: { color: '#fff', fontWeight: '700' },
  input:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right' },
  button:    { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  off:       { opacity: 0.4 },
  buttonTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
