import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { exercise, Exercise } from '../lib/renfo/exercises';
import { buildSteps, effortLabel, estimateMin, fatigueOf, fatigueText, PLACE_LABEL, plioContacts } from '../lib/renfo/plan';
import { Session } from '../lib/types';
import { ExerciseSheet } from './ExerciseSheet';
import { Mannequin } from './Mannequin';
import { RenfoResultBox } from './RenfoDeclare';
import { Button, Card, COLORS, Muted, Title } from './ui';

/** Contenu d'une séance de renfo guidée, dans le détail de la séance */
export function RenfoCard({ session }: { session: Session }) {
  const plan = session.renfo!;
  const [open, setOpen] = useState<Exercise | null>(null);
  const r = session.renfoResult;
  const fatigue = fatigueOf(buildSteps(plan));
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.muscle }}>
      <Title>Séance guidée</Title>
      <Muted>
        {PLACE_LABEL[plan.place]} · environ {estimateMin(plan)} min · fatigue : {fatigueText(fatigue)}
        {plioContacts(plan) ? ` · ${plioContacts(plan)} sauts` : ''}
      </Muted>
      {plan.blocks.map((b, bi) => (
        <View key={bi} style={{ marginTop: 12 }}>
          <Text style={{ color: COLORS.text, fontWeight: '700' }}>
            {b.name} · {b.rounds} tour{b.rounds > 1 ? 's' : ''}
            {b.rounds > 1 && b.restRoundSec ? ` · récup ${b.restRoundSec} s entre les tours` : ''}
          </Text>
          {b.items.map((it, i) => {
            const ex = exercise(it.ex);
            if (!ex) return null;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                onPress={() => setOpen(ex)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, opacity: pressed ? 0.7 : 1 })}
              >
                <View style={{ backgroundColor: COLORS.cardAlt, borderRadius: 10, overflow: 'hidden' }}>
                  <Mannequin id={ex.id} width={64} height={44} mode="arrivee" bg={COLORS.cardAlt} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: COLORS.textSoft, fontWeight: '600' }}>{ex.name}</Text>
                  <Muted style={{ fontSize: 12 }}>
                    {effortLabel(it, ex)}
                    {it.rpe ? ` · ${it.rpe}/10` : ''}
                    {it.restSec ? ` · repos ${it.restSec} s` : ''}
                    {it.variant ? ` · version plus ${it.variant}` : ''}
                    {it.load ? ` · ${it.load}` : ''}
                  </Muted>
                  {it.note ? <Muted style={{ fontSize: 12, color: COLORS.accentText }}>{it.note}</Muted> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      {r ? <RenfoResultBox session={session} /> : null}
      {session.status !== 'planned' ? (
        <Button label="Refaire la séance guidée" variant="secondary" onPress={() => router.push(`/renfo/${session.id}`)} style={{ marginTop: 12 }} />
      ) : null}
      <ExerciseSheet ex={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
