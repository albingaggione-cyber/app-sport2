import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, COLORS, Field, Muted } from '../../components/ui';
import { addDays, formatLong, isValidISO, todayISO } from '../../lib/dates';
import { SPORTS } from '../../lib/sports';
import { newId, useStore } from '../../lib/store';
import { Session, SessionSource, Sport } from '../../lib/types';

export default function EditSession() {
  const params = useLocalSearchParams<{ id?: string; date?: string }>();
  const { data, addSessions, updateSession } = useStore();
  const existing = params.id ? data.sessions.find((s) => s.id === params.id) : undefined;

  const [date, setDate] = useState(existing?.date ?? params.date ?? todayISO());
  const [startTime, setStartTime] = useState(existing?.startTime ?? '');
  const [sport, setSport] = useState<Sport>(existing?.sport ?? 'swim');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [duration, setDuration] = useState(existing?.durationMin ? String(existing.durationMin) : '60');
  const [source, setSource] = useState<SessionSource>(existing?.source ?? 'club');
  const [repeatWeeks, setRepeatWeeks] = useState('1');

  const save = () => {
    if (!isValidISO(date)) return Alert.alert('Date invalide', 'Utilise le format AAAA-MM-JJ, ex : 2026-12-08');
    if (startTime && !/^\d{1,2}:\d{2}$/.test(startTime)) return Alert.alert('Heure invalide', 'Utilise le format HH:MM, ex : 18:30');
    const time = startTime ? startTime.padStart(5, '0') : '';
    const fields = {
      date,
      startTime: time,
      sport,
      title: title.trim(),
      description: description.trim(),
      durationMin: parseInt(duration, 10) || 0,
      source,
    };
    if (existing) {
      updateSession(existing.id, fields);
    } else {
      const n = Math.min(Math.max(parseInt(repeatWeeks, 10) || 1, 1), 52);
      const list: Session[] = Array.from({ length: n }, (_, i) => ({
        ...fields,
        id: newId('s'),
        date: addDays(date, 7 * i),
        status: 'planned',
      }));
      addSessions(list);
    }
    router.back();
  };

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={{ fontWeight: '600', color: COLORS.muted, marginBottom: 6 }}>Type de séance</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Chip label="🔒 Club (imposée)" selected={source === 'club'} onPress={() => setSource('club')} />
          <Chip label="✍️ Perso" selected={source === 'perso'} onPress={() => setSource('perso')} />
          {existing?.source === 'ai' || source === 'ai' ? (
            <Chip label="🤖 Coach IA" selected={source === 'ai'} onPress={() => setSource('ai')} />
          ) : null}
        </View>

        <Text style={{ fontWeight: '600', color: COLORS.muted, marginVertical: 6 }}>Sport</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {SPORTS.map((s) => (
            <Chip key={s.key} label={`${s.emoji} ${s.label}`} selected={sport === s.key} color={s.color} onPress={() => setSport(s.key)} />
          ))}
        </View>
      </Card>

      <Card>
        <Field label="Date (AAAA-MM-JJ)" value={date} onChangeText={setDate} autoCapitalize="none" />
        {isValidISO(date) ? <Muted style={{ marginTop: -8, marginBottom: 10 }}>{formatLong(date)}</Muted> : null}
        <Field label="Heure de début (HH:MM, facultatif)" value={startTime} onChangeText={setStartTime} placeholder="18:30" keyboardType="numbers-and-punctuation" />
        <Field label="Titre" value={title} onChangeText={setTitle} placeholder="Ex : Natation technique + vitesse" />
        <Field
          label="Thème / contenu"
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="Ex : 10x100 m allure 400 m, récup 20 s"
        />
        <Field label="Durée (minutes)" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
        {!existing ? (
          <Field
            label="Répéter chaque semaine pendant combien de semaines ?"
            value={repeatWeeks}
            onChangeText={setRepeatWeeks}
            keyboardType="number-pad"
          />
        ) : null}
        {!existing ? (
          <Muted style={{ fontSize: 12, marginTop: -6 }}>
            Pratique pour recopier le planning du club : saisis une fois la séance du mardi, mets 10 semaines, c'est fait.
          </Muted>
        ) : null}
      </Card>

      <Button label="Enregistrer" onPress={save} />
    </ScrollView>
  );
}
