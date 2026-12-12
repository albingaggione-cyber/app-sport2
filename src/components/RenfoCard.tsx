import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { exercise, Exercise } from '../lib/renfo/exercises';
import { buildSteps, describeResult, effortLabel, estimateMin, fatigueOf, fatigueText, PLACE_LABEL } from '../lib/renfo/plan';
import { Session } from '../lib/types';
import { ExerciseSheet } from './ExerciseSheet';
import { Mannequin } from './Mannequin';
import { useSendRenfo } from './RenfoEnd';
import { Button, Card, COLORS, Muted, Title } from './ui';

const ICU_TEXT = {
  sent: 'Envoyée sur Intervals.icu.',
  watch: 'Déjà sur Intervals.icu grâce à ta montre : pas d’envoi en double.',
  failed: "Pas encore sur Intervals.icu : l'envoi a échoué.",
};

/** Contenu d'une séance de renfo guidée, dans le détail de la séance */
export function RenfoCard({ session }: { session: Session }) {
  const plan = session.renfo!;
  const [open, setOpen] = useState<Exercise | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = useSendRenfo();
  const r = session.renfoResult;
  const fatigue = fatigueOf(buildSteps(plan));
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.muscle }}>
      <Title>Séance guidée</Title>
      <Muted>
        {PLACE_LABEL[plan.place]} · environ {estimateMin(plan)} min · fatigue : {fatigueText(fatigue)}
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
                  {it.note ? <Muted style={{ fontSize: 12, color: COLORS.accent }}>{it.note}</Muted> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      {r ? (
        <View style={{ marginTop: 14, backgroundColor: COLORS.cardAlt, borderRadius: 12, padding: 12 }}>
          <Text style={{ color: COLORS.success, fontWeight: '700' }}>Faite avec le lecteur</Text>
          <Muted style={{ marginTop: 2, lineHeight: 18 }}>{describeResult(r)}</Muted>
          {r.icu ? <Muted style={{ marginTop: 4, color: r.icu === 'failed' ? COLORS.warning : COLORS.muted }}>{ICU_TEXT[r.icu]}</Muted> : null}
          {r.icu === 'failed' ? (
            <Button
              label={busy ? 'Envoi…' : 'Renvoyer à Intervals.icu'}
              variant="secondary"
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                setMsg(await send(session, r, session.rpe ?? 5));
                setBusy(false);
              }}
            />
          ) : null}
          {msg ? <Muted style={{ marginTop: 4 }}>{msg}</Muted> : null}
        </View>
      ) : null}
      <Button
        label={session.status === 'planned' ? 'Lancer la séance guidée' : 'Refaire la séance guidée'}
        variant={session.status === 'planned' ? 'primary' : 'secondary'}
        onPress={() => router.push(`/renfo/${session.id}`)}
        style={{ marginTop: 12 }}
      />
      <ExerciseSheet ex={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
