import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { InfoSheetContent } from '../lib/formeInfo';
import { COLORS, Icon, FONT_TITLE } from './ui';

/** Fiche d'explication qui monte du bas de l'écran (onglet Forme) */
export function InfoSheet({ content, color, onClose }: { content: InfoSheetContent | null; color?: string; onClose: () => void }) {
  return (
    <Modal visible={!!content} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer" />
      {content ? (
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.handle} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
            <Text style={styles.title}>{content.title}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} accessibilityLabel="Fermer" style={{ padding: 4 }}>
              <Icon name="x" color={COLORS.muted} size={20} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 12 }}>
            {content.now ? (
              <View style={[styles.now, color ? { borderLeftColor: color } : null]}>
                <Text style={{ color: COLORS.text, fontSize: 14.5, lineHeight: 21, fontWeight: '600' }}>{content.now}</Text>
              </View>
            ) : null}
            {content.sections.map((s) => (
              <View key={s.title} style={{ marginTop: 12 }}>
                <Text style={styles.h}>{s.title}</Text>
                <Text style={styles.p}>{s.text}</Text>
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: COLORS.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 8 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: COLORS.border, marginBottom: 12 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  title: { flex: 1, color: COLORS.text, fontSize: 26, lineHeight: 28, ...FONT_TITLE },
  now: { backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 12, borderLeftWidth: 4, borderLeftColor: COLORS.accent },
  h: { color: COLORS.accentText, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  p: { color: COLORS.textSoft, fontSize: 14, lineHeight: 21 },
});
