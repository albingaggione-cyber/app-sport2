import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { equipText, ExerciseSheet } from '../../components/ExerciseSheet';
import { Mannequin } from '../../components/Mannequin';
import { Button, Card, COLORS, Muted, Title } from '../../components/ui';
import { Exercise, EXERCISES, GROUP_LABEL, GROUPS } from '../../lib/renfo/exercises';
import { estimateMin, missingFor, renfoSettings } from '../../lib/renfo/plan';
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
  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Stack.Screen
        options={{
          title: voir === 'seances' ? 'Séances types' : voir === 'exos' ? 'Exercices' : 'Exercices de renfo',
        }}
      />
      {!voir ? (
        <Button
          label="J'ai fait une séance ailleurs (vidéo, salle…)"
          variant="secondary"
          onPress={() => router.push('/renfo/faite')}
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {showTpl ? (
        <>
          {voir ? null : <Title>Séances types</Title>}
          <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
            Sans matériel, prêtes à lancer. Si un renfo est prévu le même jour, la séance type le remplace. Le coach, lui, compose tes
            séances selon ton plan et ta fatigue.
          </Muted>
          {RENFO_TEMPLATES.map((t) => (
            <Card key={t.id}>
              <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16 }}>{t.title}</Text>
              <Muted style={{ marginTop: 2 }}>
                {t.summary} · environ {estimateMin(t.plan)} min
              </Muted>
              <Button label="Faire maintenant" variant="secondary" onPress={() => router.push(`/renfo/tpl-${t.id}`)} style={{ marginTop: 10 }} />
            </Card>
          ))}
        </>
      ) : null}

      {showExos &&
        GROUPS.map((g, gi) => (
          <View key={g} style={{ marginTop: gi === 0 && !showTpl ? 0 : 14 }}>
            <Title>{GROUP_LABEL[g]}</Title>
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
                    backgroundColor: COLORS.card,
                    borderRadius: 14,
                    padding: 8,
                    marginBottom: 8,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <View
                    style={{
                      backgroundColor: COLORS.cardAlt,
                      borderRadius: 10,
                      overflow: 'hidden',
                    }}
                  >
                    <Mannequin id={e.id} width={92} height={64} mode="arrivee" bg={COLORS.cardAlt} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: COLORS.text, fontWeight: '700' }}>{e.name}</Text>
                    <Muted style={{ fontSize: 12 }}>{e.muscles}</Muted>
                    <Muted
                      style={{
                        fontSize: 12,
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
  );
}
