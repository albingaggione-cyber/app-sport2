import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { BikeWorkout } from '../../components/BikeWorkout';
import { RenfoCard } from '../../components/RenfoCard';
import { StrengthPanel } from '../../components/RenfoDeclare';
import { Button, Card, Chip, COLORS, Field, Muted, Title } from '../../components/ui';
import { formatDuration, formatLong } from '../../lib/dates';
import { activityLine } from '../../lib/forme';
import { INTENSITY_FR, SOURCE_LABEL, sportInfo } from '../../lib/sports';
import { useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';
import { Session } from '../../lib/types';

export default function SessionDetail() {
  const { id, check } = useLocalSearchParams<{ id: string; check?: string }>();
  const { data, updateSession, deleteSession } = useStore();
  const session = data.sessions.find((s) => s.id === id);
  const [notes, setNotes] = useState(session?.notes ?? '');

  useEffect(() => setNotes(session?.notes ?? ''), [session?.id]);

  if (!session) {
    return (
      <View style={{ padding: 24 }}>
        <Muted>Cette séance n'existe plus.</Muted>
      </View>
    );
  }
  const sport = sportInfo(session.sport);
  const activity = session.activityId ? data.activities.find((a) => a.id === session.activityId) : undefined;

  const confirmDelete = () =>
    Alert.alert('Supprimer la séance ?', session.title, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: () => {
          deleteSession(session.id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: sport.label }} />
      {check && session.status === 'planned' && !session.activityId ? <CheckCard session={session} /> : null}
      <Card style={{ borderTopWidth: 4, borderTopColor: sport.color }}>
        <Title>{session.title || sport.label}</Title>
        <Muted>
          {formatLong(session.date)}
          {session.startTime ? ` · ${session.startTime}` : ''}
          {session.durationMin ? ` · ${formatDuration(session.durationMin)}` : ''}
        </Muted>
        <Muted style={{ marginTop: 4 }}>
          {SOURCE_LABEL[session.source]}
          {session.intensity ? ` · intensité ${INTENSITY_FR[session.intensity]}` : ''}
        </Muted>
        {session.source === 'club' ? (
          <Muted style={{ marginTop: 4, fontSize: 12 }}>Séance du club : le coach IA ne la modifie jamais, il planifie autour.</Muted>
        ) : null}
        {session.description ? (
          <Text style={{ marginTop: 12, fontSize: 15, lineHeight: 22, color: COLORS.textSoft }}>{session.description}</Text>
        ) : null}
        {session.renfo && session.status === 'planned' ? (
          <Button label="Lancer la séance guidée" onPress={() => router.push(`/renfo/${session.id}`)} style={{ marginTop: 14, marginBottom: 0 }} />
        ) : null}
      </Card>

      {session.manualDistance ? (
        <Card>
          <Title>Faite sans montre</Title>
          <Muted>{session.manualDistance}</Muted>
        </Card>
      ) : null}

      {activity ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.success }}>
          <Title>Données de la montre</Title>
          <Text style={{ color: COLORS.text, fontWeight: '600', marginBottom: 2 }}>{activity.name}</Text>
          <Muted style={{ lineHeight: 19 }}>{activityLine(activity)}</Muted>
          {session.autoDone ? <Muted style={{ fontSize: 12, marginTop: 6 }}>Séance validée automatiquement grâce à ta montre.</Muted> : null}
        </Card>
      ) : null}

      {session.sport === 'bike' && session.status !== 'done' ? <BikeWorkout session={session} ftp={data.profile.ftpW} /> : null}
      {session.renfo ? <RenfoCard session={session} /> : null}
      {session.sport === 'strength' ? <StrengthPanel session={session} /> : null}

      <Card>
        <Title>Comment ça s'est passé ?</Title>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Chip label="Faite" selected={session.status === 'done'} color={COLORS.success} onPress={() => updateSession(session.id, { status: 'done' })} />
          <Chip label="Manquée" selected={session.status === 'missed'} color={COLORS.danger} onPress={() => updateSession(session.id, { status: 'missed' })} />
          <Chip label="À faire" selected={session.status === 'planned'} color={COLORS.muted} onPress={() => updateSession(session.id, { status: 'planned' })} />
        </View>
        {/* Renfo sans montre : le ressenti se donne avec la durée et les zones, plus haut */}
        {session.status === 'done' && (session.sport !== 'strength' || (session.activityId && !session.renfoResult)) ? (
          <>
            <Muted style={{ marginTop: 8, marginBottom: 6 }}>Ressenti de l'effort (1 = très facile, 10 = à bloc) :</Muted>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <Chip
                  key={n}
                  label={String(n)}
                  selected={session.rpe === n}
                  color={n <= 3 ? COLORS.success : n <= 6 ? COLORS.warning : COLORS.danger}
                  onPress={() => updateSession(session.id, { rpe: n })}
                />
              ))}
            </View>

          </>
        ) : null}
        <View style={{ marginTop: 12 }}>
          <Field
            label="Commentaire (sensations, watts, allures, FC…)"
            value={notes}
            onChangeText={setNotes}
            onBlur={() => updateSession(session.id, { notes })}
            multiline
            placeholder="Ex : jambes lourdes, FC haute pour 250 W"
          />
        </View>
      </Card>

      <Button label="Modifier" variant="secondary" onPress={() => router.push({ pathname: '/session/edit', params: { id: session.id } })} />
      <Button label="Supprimer" variant="ghost" onPress={confirmDelete} />
    </ScrollView>
  );
}

/** « Faite ? » : réponse à la notification envoyée quand aucune activité n'est arrivée */
function CheckCard({ session }: { session: Session }) {
  const { updateSession } = useStore();
  const sync = useSync();
  const [distance, setDistance] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.accent }}>
      <Title>Faite ?</Title>
      <Muted style={{ marginBottom: 10 }}>
        Aucune activité de ta montre pour cette séance. Si c'est juste la synchro, relance-la. Sinon, dis-moi si tu l'as faite.
      </Muted>
      {sync.connected ? (
        <Button
          label={sync.syncing ? 'Synchronisation…' : 'Faire la synchro'}
          variant="secondary"
          disabled={sync.syncing}
          onPress={async () => {
            const next = await sync.syncNow();
            const s = next?.sessions.find((x) => x.id === session.id);
            setMsg(s?.activityId ? null : 'Toujours rien reçu de la montre.');
          }}
        />
      ) : null}
      {msg ? <Muted style={{ marginBottom: 8 }}>{msg}</Muted> : null}
      <Field label="Distance ou durée (facultatif)" value={distance} onChangeText={setDistance} placeholder="Ex : 4000 m" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label="Oui, faite"
          style={{ flex: 1 }}
          onPress={() => updateSession(session.id, { status: 'done', ...(distance.trim() ? { manualDistance: distance.trim() } : {}) })}
        />
        <Button label="Non" variant="secondary" style={{ flex: 1 }} onPress={() => updateSession(session.id, { status: 'missed' })} />
      </View>
    </Card>
  );
}
