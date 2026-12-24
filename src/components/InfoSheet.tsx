import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { InfoSheetContent } from '../lib/formeInfo';
import { Sheet } from './motion';
import { COLORS, Icon, FONT_TITLE } from './ui';

/** Fiche d'explication qui monte du bas de l'écran (onglet Forme) */
export function InfoSheet({ content, color, onClose }: { content: InfoSheetContent | null; color?: string; onClose: () => void }) {
  return (
    <Sheet
      open={!!content}
      onClose={onClose}
      color={COLORS.card}
      header={
        content ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
            <Text style={styles.title}>{content.title}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} accessibilityLabel="Fermer" style={{ padding: 10 }}>
              <Icon name="x" color={COLORS.muted} size={22} />
            </Pressable>
          </View>
        ) : null
      }
    >
      {content ? (
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 12 }}>
            {content.now ? (
              <View style={styles.now}>
                <Text style={{ color: COLORS.text, fontSize: 16, lineHeight: 23, fontWeight: '600' }}>{content.now}</Text>
              </View>
            ) : null}
            {content.sections.map((s) => (
              <View key={s.title} style={{ marginTop: 12 }}>
                <Text style={styles.h}>{s.title}</Text>
                <Text style={styles.p}>{s.text}</Text>
              </View>
            ))}
          </ScrollView>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  dot: { width: 12, height: 12, borderRadius: 6 },
  title: { flex: 1, color: COLORS.text, fontSize: 32, lineHeight: 34, ...FONT_TITLE },
  now: { backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 12 },
  h: { color: COLORS.text, fontSize: 20, lineHeight: 23, marginBottom: 2, ...FONT_TITLE },
  p: { color: COLORS.textSoft, fontSize: 15, lineHeight: 22 },
});
