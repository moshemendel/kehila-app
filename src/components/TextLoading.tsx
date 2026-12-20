import React from 'react';
import { Text, ActivityIndicator, StyleSheet } from 'react-native';
import { Colors } from '../utils/theme';
import { tr } from '../i18n/tr';

/** In the place of a text until its file is read. */
export default function TextLoading({ failed }: { failed: boolean }) {
  return failed
    ? <Text style={s.failed}>{tr('לא הצלחנו לטעון את הטקסט.')}</Text>
    : <ActivityIndicator color={Colors.primary} style={s.spin} />;
}

const s = StyleSheet.create({
  spin: { marginVertical: 24 },
  failed: { marginVertical: 24, textAlign: 'center', color: Colors.textSecondary, writingDirection: 'rtl' },
});
