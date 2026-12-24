import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FondSeance, FONDS, TopBar } from '../../components/Decor';
import { equipText, ExerciseSheet } from '../../components/ExerciseSheet';
import { FOND_MANNEQUIN, Mannequin } from '../../components/Mannequin';
import { Big, Button, COLORS, fitTitle, glue, Group, GroupLabel, Muted, Row, SportBadge } from '../../components/ui';
import { Exercise, EXERCISES, GROUP_LABEL, GROUPS } from '../../lib/renfo/exercises';
import { todayISO } from '../../lib/dates';
import { estimateMin, missingFor, PLACE_LABEL, planExercises, renfoSettings } from '../../lib/renfo/plan';
import { RENFO_TEMPLATES } from '../../lib/renfo/templates';
import { useStore } from '../../lib/store';

// La bibliothèque : chaque exo avec son mannequin et ses consignes, plus des séances types à lancer.
export default function Exercices() {
  const { data } = useStore();
  const s = renfoSettings(data);
  const [open, setOpen] = useState<Exercise | null>(null);
  // Depuis le menu : ?voir=seances (séances types seules) ou ?voir=exos (exercices seuls)
  const { voir } = useLocalSearchParams<{ voir?: string }>();
  const showTpl = voir !== 'exos';
  const showExos = voir !== 'seances';
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const top = insets.top + (showTpl ? 150 : 90);
  const today = todayISO();
  const planned = showTpl ? data.sessions.find((x) => x.date === today && x.renfo && x.status === 'planned') : undefined;
  const title = glue(planned?.title ?? '') || (showTpl ? 'Séances types' : `${EXERCISES.length} exercices`);
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: top, paddingBottom: insets.bottom + 40 }}>
      <FondSeance source={FONDS.renfo} top={top} dim={0.42} />
      {planned ? (
        <>
          <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: '700' }}>
            {["Aujourd'hui", planned.startTime, planned.durationMin ? `${planned.durationMin} min` : ''].filter(Boolean).join(' · ')}
          </Text>
          <Big size={fitTitle(title, width - 40, 62)} style={{ marginTop: 4 }}>
            {title}
          </Big>
          <Text style={{ color: COLORS.text, fontSize: 16, marginTop: 8, marginBottom: 14 }}>
            {planExercises(planned.renfo!).length} exercices · {PLACE_LABEL[planned.renfo!.place]}
          </Text>
          <Button label="Lancer la séance" onPress={() => router.push(`/renfo/${planned.id}`)} />
        </>
      ) : (
        <Big size={fitTitle(title, width - 40, 62)}>{title}</Big>
      )}
      {showTpl ? <Button label="J'ai fait une séance ailleurs" variant="ghost" onPress={() => router.push('/renfo/faite')} /> : null}
      {showTpl ? (
        <View style={{ marginTop: planned ? 14 : 70, marginBottom: 10 }}>
          {planned ? <GroupLabel>Séances types</GroupLabel> : null}
          {RENFO_TEMPLATES.map((t, i) => (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={`Lancer ${t.title}, environ ${estimateMin(t.plan)} min`}
              onPress={() => router.push(`/renfo/tpl-${t.id}`)}
              style={({ pressed }) => [
                { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.line },
                pressed && { opacity: 0.7 },
              ]}
            >
              <SportBadge sport="strength" size={44} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16 }}>{t.title}</Text>
                <Muted>{t.summary.replace(' · sans matériel', '')}</Muted>
              </View>
              <Big size={24}>{estimateMin(t.plan)} min</Big>
            </Pressable>
          ))}
          <Muted style={{ marginTop: 4 }}>Sans matériel. Le coach, lui, les adapte à ton plan.</Muted>
        </View>
      ) : (
        <View style={{ height: 40 }} />
      )}
      {showTpl && !showExos ? (
        <Group>
          <Row title={`Les ${EXERCISES.length} exercices`} onPress={() => router.push('/renfo/exercices?voir=exos')} />
          <Row title="Salle et matériel" onPress={() => router.push('/renfo/reglages')} />
        </Group>
      ) : null}

      {showExos &&
        GROUPS.map((g, gi) => (
          <View key={g} style={{ marginTop: gi === 0 && !showTpl ? 0 : 10 }}>
            <GroupLabel>{GROUP_LABEL[g]}</GroupLabel>
            {EXERCISES.filter((e) => e.group === g).map((e) => {
              const miss = missingFor(e, 'maison', s);
              return (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  onPress={() => setOpen(e)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 8,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <View
                    style={{
                      backgroundColor: FOND_MANNEQUIN,
                      borderRadius: 10,
                      overflow: 'hidden',
                    }}
                  >
                    <Mannequin id={e.id} width={92} height={69} mode="arrivee" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '700' }}>{e.name}</Text>
                    <Muted>{e.muscles}</Muted>
                    <Muted
                      style={{
                        color: miss ? COLORS.faint : COLORS.muted,
                      }}
                    >
                      {equipText(e)}
                      {miss ? ' · pas à la maison' : ''}
                    </Muted>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      <ExerciseSheet ex={open} onClose={() => setOpen(null)} />
    </ScrollView>
      <TopBar />
    </View>
  );
}
