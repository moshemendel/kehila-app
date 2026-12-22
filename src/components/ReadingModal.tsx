import React from 'react';
import { Modal, View, StyleSheet } from 'react-native';
import ScreenHeader from './ScreenHeader';
import ReadingView from './ReadingView';
import { Colors, Spacing } from '../utils/theme';

/** A full-screen reading page over the current screen. Mount it to open it. */
export default function ReadingModal({ accent, title, subtitle, onClose, children, autoScroll }: {
  accent: string; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode;
  /** See ReadingView: off for halacha. */
  autoScroll?: boolean;
}) {
  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.container}>
        <ScreenHeader color={accent} title={title} subtitle={subtitle} onBack={onClose} />
        <ReadingView accent={accent} autoScroll={autoScroll} contentContainerStyle={s.content}>
          {children}
        </ReadingView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
});
