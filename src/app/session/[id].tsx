import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { BikeWorkout } from '../../components/BikeWorkout';
import { Button, Card, Chip, COLORS, Field, Muted, Title } from '../../components/ui';
import { formatDuration, formatLong } from '../../lib/dates';
import { POINTS_DONE, POINTS_FEEDBACK } from '../../lib/points';
import { SOURCE_LABEL, sportInfo } from '../../lib/sports';
import { useStore } from '../../lib/store';

export default function SessionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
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
      <Card style={{ borderTopWidth: 4, borderTopColor: sport.color }}>
        <Title>{session.title || sport.label}</Title>
        <Muted>
          {formatLong(session.date)}
          {session.startTime ? ` · ${session.startTime}` : ''}
          {session.durationMin ? ` · ${formatDuration(session.durationMin)}` : ''}
        </Muted>
        <Muted style={{ marginTop: 4 }}>{SOURCE_LABEL[session.source]}</Muted>
        {session.source === 'club' ? (
          <Muted style={{ marginTop: 4, fontSize: 12 }}>Séance du club : le coach IA ne la modifie jamais, il planifie autour.</Muted>
        ) : null}
        {session.description ? (
          <Text style={{ marginTop: 12, fontSize: 15, lineHeight: 22, color: COLORS.textSoft }}>{session.description}</Text>
        ) : null}
      </Card>

      {session.sport === 'bike' ? <BikeWorkout session={session} ftp={data.profile.ftpW} /> : null}

      <Card>
        <Title>Comment ça s'est passé ?</Title>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Chip label="Faite" selected={session.status === 'done'} color={COLORS.success} onPress={() => updateSession(session.id, { status: 'done' })} />
          <Chip label="Manquée" selected={session.status === 'missed'} color={COLORS.danger} onPress={() => updateSession(session.id, { status: 'missed' })} />
          <Chip label="À faire" selected={session.status === 'planned'} color={COLORS.muted} onPress={() => updateSession(session.id, { status: 'planned' })} />
        </View>
        {session.status === 'done' ? (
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
            <Muted style={{ fontSize: 12 }}>
              +{POINTS_DONE} pts pour la séance, +{POINTS_FEEDBACK} pts si tu notes ton ressenti.
            </Muted>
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
