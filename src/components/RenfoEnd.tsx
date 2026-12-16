import { router, Stack } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { toISO } from '../lib/dates';
import { postStrengthActivity } from '../lib/intervals';
import { fatigueAdvice, fatigueOf, fatigueSentence, fatigueText, PLACE_LABEL, planExercises, renfoLoad, Step } from '../lib/renfo/plan';
import { PlayerState } from '../lib/renfo/player';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { AppData, RenfoResult, Session } from '../lib/types';
import { Button, COLORS, Muted, ToggleRow, FONT_TITLE } from './ui';

/** Renfo prévu ce jour-là, pas encore fait : une séance type faite ce jour-là le remplace */
function plannedRenfo(data: AppData, day: string): Session | undefined {
  return data.sessions.find((s) => s.sport === 'strength' && s.date === day && s.status === 'planned' && !s.activityId && !s.renfoResult);
}

/** Activité renfo de la montre déjà arrivée ce jour-là et liée à aucune autre séance */
function watchStrength(data: AppData, session: Session): string | undefined {
  const linked = new Set(data.sessions.filter((s) => s.id !== session.id).map((s) => s.activityId));
  return data.activities.find((a) => a.sport === 'strength' && a.date === session.date && !linked.has(a.id))?.id;
}

/**
 * Envoie une séance de renfo faite à Intervals.icu (activité « WeightTraining »),
 * sauf si la montre en a déjà envoyé une ce jour-là. Renvoie le message à afficher.
 */
export function useSendRenfo() {
  const { data, updateSession } = useStore();
  const sync = useSync();
  return async (session: Session, result: RenfoResult, rpe: number): Promise<string> => {
    if (!sync.connected) return "Séance enregistrée dans l'app. Intervals.icu n'est pas connecté : elle n'y est pas envoyée.";
    // Séance refaite : elle est déjà partie la première fois, on ne l'envoie pas une deuxième fois
    if (session.activityId && session.renfoResult?.icu === 'sent') {
      updateSession(session.id, { renfoResult: { ...result, icu: 'sent' } });
      return 'Cette séance est déjà sur Intervals.icu : pas de deuxième envoi.';
    }
    try {
      const fresh = await sync.syncNow();
      const after = fresh?.sessions.find((s) => s.id === session.id);
      const watch = after?.activityId ?? session.activityId ?? watchStrength(fresh ?? data, session);
      if (watch) {
        updateSession(session.id, { activityId: watch, renfoResult: { ...result, icu: 'watch' } });
        return 'Ta montre a déjà envoyé une activité de renfo ce jour-là : rien n’est envoyé en double.';
      }
      const started = new Date(result.startedAt);
      const names = session.renfo ? planExercises(session.renfo).map((e) => e.name.toLowerCase()) : [];
      const id = await postStrengthActivity({
        sessionId: session.id,
        name: session.title || 'Renfo',
        description: [
          result.declared
            ? `Renfo fait hors de l'app${result.what ? ` : ${result.what}` : ''}. Déclaré dans AT coach.`
            : `Séance guidée AT coach${session.renfo ? `, ${PLACE_LABEL[session.renfo.place]}` : ''}.`,
          names.length && !result.declared ? `Exos : ${names.join(', ')}.` : '',
          `Fatigue : ${fatigueText(result.fatigue)}.`,
          `Charge estimée : ressenti ${rpe}/10 sur ${result.activeMin} min.`,
        ]
          .filter(Boolean)
          .join('\n'),
        startedAt: started,
        activeSec: result.activeMin * 60,
        elapsedSec: (new Date(result.doneAt).getTime() - started.getTime()) / 1000,
        rpe,
        load: result.load,
      });
      updateSession(session.id, { activityId: id, renfoResult: { ...result, icu: 'sent' } });
      return 'Séance envoyée sur Intervals.icu : elle compte dans ta forme.';
    } catch (e) {
      updateSession(session.id, { renfoResult: { ...result, icu: 'failed' } });
      const why = e instanceof Error ? e.message : String(e);
      return `Pas pu l'envoyer à Intervals.icu (${why}). Elle est bien enregistrée dans l'app : tu peux réessayer depuis la séance.`;
    }
  };
}

export function RenfoEnd({ session, steps, state, topInset }: { session: Session; steps: Step[]; state: PlayerState; topInset: number }) {
  const { data, updateSession, addSessions } = useStore();
  const send = useSendRenfo();
  const [rpe, setRpe] = useState<number | null>(null);
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [msg, setMsg] = useState<string | null>(null);
  // Séance type lancée depuis la bibliothèque alors qu'un renfo était prévu ce jour-là : elle le remplace
  const isDraft = !data.sessions.some((s) => s.id === session.id);
  const plannedToday = isDraft ? plannedRenfo(data, toISO(new Date(state.startedAt ?? Date.now()))) : undefined;
  const [replace, setReplace] = useState(true);

  const activeMin = Math.max(1, Math.round(state.activeMs / 60000));
  const doneSteps = steps.filter((_, i) => state.doneWork.includes(i));
  const workTotal = steps.filter((s) => s.kind === 'work').length;
  const fatigue = fatigueOf(doneSteps);
  const load = rpe ? renfoLoad(activeMin, rpe) : 0;

  const validate = async () => {
    if (!rpe || phase !== 'idle') return;
    const doneAt = new Date();
    const startedAt = new Date(state.startedAt ?? doneAt.getTime() - state.activeMs);
    const result: RenfoResult = {
      doneAt: doneAt.toISOString(),
      startedAt: startedAt.toISOString(),
      activeMin,
      workDone: state.doneWork.length,
      workTotal,
      fatigue,
      load,
    };
    // Séance type lancée depuis la bibliothèque : elle entre dans le calendrier maintenant
    // La durée devient celle réellement faite (calendrier, volume de la semaine) ;
    // une séance faite un autre jour que prévu passe au jour où elle a été faite.
    const day = toISO(startedAt);
    const moved = day !== session.date ? { date: day, startTime: `${String(startedAt.getHours()).padStart(2, '0')}:${String(startedAt.getMinutes()).padStart(2, '0')}` } : {};
    const patch = { status: 'done' as const, rpe, renfoResult: result, durationMin: activeMin, renfo: session.renfo, ...moved };
    let target: Session = { ...session, ...moved };
    if (plannedToday && replace) {
      target = { ...plannedToday, ...moved };
      updateSession(plannedToday.id, { ...patch, title: plannedToday.title || session.title });
    } else if (isDraft) addSessions([{ ...session, ...patch }]);
    else updateSession(session.id, patch);
    setPhase('saving');
    setMsg(await send({ ...target, renfo: session.renfo }, result, rpe));
    setPhase('saved');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 20, paddingTop: topInset + 20, paddingBottom: 40 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <Text style={{ color: COLORS.text, fontSize: 30, fontWeight: '800' }}>Séance terminée</Text>
      <Muted style={{ marginTop: 4 }}>{session.title}</Muted>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Stat label="Durée" value={`${activeMin} min`} />
        <Stat label="Efforts faits" value={`${state.doneWork.length}/${workTotal}`} />
        <Stat label="Charge" value={rpe ? String(load) : '–'} />
      </View>

      <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '700', marginTop: 24 }}>Ton ressenti sur toute la séance ?</Text>
      <Muted style={{ marginTop: 4 }}>1 = très facile · 10 = impossible d'en faire plus</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const on = rpe === n;
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`Ressenti ${n} sur 10`}
              disabled={phase !== 'idle'}
              onPress={() => setRpe(n)}
              style={{
                width: '18%',
                height: 46,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: on ? COLORS.accent : COLORS.border,
                backgroundColor: on ? COLORS.accent : COLORS.card,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 17, fontWeight: '800', color: on ? COLORS.onAccent : COLORS.text }}>{n}</Text>
            </Pressable>
          );
        })}
      </View>

      {rpe ? (
        <View style={{ marginTop: 18, backgroundColor: COLORS.card, borderRadius: 18, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Text style={{ color: COLORS.muted, fontSize: 14 }}>Charge estimée</Text>
            <Text style={{ color: COLORS.accentText, fontSize: 30, fontWeight: '800' }}>{load}</Text>
          </View>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 19 }}>
            {activeMin} min dans la séance (pauses exclues) à un ressenti de {rpe}/10, sur l'échelle d'Intervals.icu où 1 h à fond vaut 100. C'est une estimation prudente.
          </Text>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 19 }}>
            <Text style={{ fontWeight: '700', color: COLORS.text }}>Fatigue · </Text>
            {fatigueSentence(fatigue)}. {fatigueAdvice(fatigue, rpe, activeMin)}
          </Text>
        </View>
      ) : null}

      {plannedToday && phase === 'idle' ? (
        <View style={{ marginTop: 18 }}>
          <ToggleRow
            title={`Elle remplace « ${plannedToday.title || 'Renfo'} »`}
            sub="Le renfo prévu ce jour-là dans ton calendrier. Sinon, elle s'ajoute en plus."
            value={replace}
            onChange={setReplace}
          />
        </View>
      ) : null}

      <View style={{ marginTop: 24 }}>
        {phase === 'saved' ? (
          <>
            {msg ? <Text style={{ color: COLORS.success, fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 12 }}>{msg}</Text> : null}
            <Button label="Fermer" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <Button label={phase === 'saving' ? 'Enregistrement…' : 'Valider la séance'} disabled={!rpe || phase !== 'idle'} onPress={validate} />
            {!rpe ? <Muted style={{ textAlign: 'center', marginTop: 6 }}>Choisis ton ressenti pour valider.</Muted> : null}
            <Button label="Ne pas enregistrer" variant="ghost" onPress={() => router.back()} />
          </>
        )}
      </View>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.card, borderRadius: 16, padding: 12 }}>
      <Text style={{ color: COLORS.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: COLORS.text, fontSize: 26, lineHeight: 28, marginTop: 4, ...FONT_TITLE }}>{value}</Text>
    </View>
  );
}
