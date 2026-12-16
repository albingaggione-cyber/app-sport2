import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EQUIP_LABEL, Exercise, FATIGUE_LABEL } from '../lib/renfo/exercises';
import { Mannequin } from './Mannequin';
import { COLORS, Icon, FONT_TITLE } from './ui';

export function equipText(ex: Exercise): string {
  if (ex.gymOnly) return 'En salle (machine)';
  if (ex.needs.length) return ex.needs.map((e) => EQUIP_LABEL[e]).join(' ou ');
  return ex.setup ? `Sans matériel (${ex.setup})` : 'Sans matériel';
}

/** Fiche d'un exo : le mannequin animé, départ et arrivée, et toutes les consignes */
export function ExerciseSheet({ ex, onClose }: { ex: Exercise | null; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const w = Math.min(width, 520) - 36;
  return (
    <Modal visible={!!ex} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer" />
      {ex ? (
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.handle} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <Text style={styles.title}>{ex.name}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} accessibilityLabel="Fermer" style={{ padding: 4 }}>
              <Icon name="x" color={COLORS.muted} size={20} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 600 }} contentContainerStyle={{ paddingBottom: 12 }}>
            <View style={styles.fig}>
              <Mannequin id={ex.id} width={w} height={170} mode="anim" bg={COLORS.cardAlt} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {(['depart', 'arrivee'] as const).map((m) => (
                <View key={m} style={[styles.fig, { flex: 1 }]}>
                  <Mannequin id={ex.id} width={(w - 8) / 2} height={86} mode={m} bg={COLORS.cardAlt} />
                  <Text style={styles.figLabel}>{m === 'depart' ? 'Départ' : 'Arrivée'}</Text>
                </View>
              ))}
            </View>
            <Text style={[styles.p, { marginTop: 10 }]}>
              <Text style={{ fontWeight: '700', color: COLORS.muscle }}>{ex.muscles}</Text>
              {` · ${equipText(ex)}`}
              {ex.hold ? ' · position tenue' : ''}
              {ex.sided ? ' · un côté puis l’autre' : ''}
            </Text>
            <Section title="Placement" text={ex.placement} />
            <Section title="Ressenti" text={ex.ressenti} />
            <Section title="Rythme" text={ex.dynamique} />
            <Section title="À éviter" text={ex.eviter} />
            <Section title="Plus facile" text={ex.easier} />
            <Section title="Plus dur" text={ex.harder} />
            <Section title="Pourquoi en triathlon" text={ex.why} />
            <Section title="Fatigue" text={ex.fatigue.length ? ex.fatigue.map((z) => FATIGUE_LABEL[z]).join(', ') : 'Très peu (échauffement)'} />
          </ScrollView>
        </SafeAreaView>
      ) : null}
    </Modal>
  );
}

function Section({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={styles.h}>{title}</Text>
      <Text style={styles.p}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: COLORS.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 8 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: COLORS.border, marginBottom: 12 },
  title: { flex: 1, color: COLORS.text, fontSize: 26, lineHeight: 28, ...FONT_TITLE },
  fig: { backgroundColor: COLORS.cardAlt, borderRadius: 14, alignItems: 'center', overflow: 'hidden' },
  figLabel: { color: COLORS.muted, fontSize: 11, marginBottom: 6 },
  h: { color: COLORS.accentText, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  p: { color: COLORS.textSoft, fontSize: 14, lineHeight: 21 },
});
