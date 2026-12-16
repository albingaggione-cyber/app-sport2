import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, COLORS, Field, Muted, ToggleRow } from '../../components/ui';
import { addDays, formatLong, isValidISO, todayISO } from '../../lib/dates';
import { SPORTS } from '../../lib/sports';
import { overlapping, placeSessions } from '../../lib/overlap';
import { sportInfo } from '../../lib/sports';
import { newId, useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';
import { useLive } from '../../lib/useLive';
import { Intensity, Session, SessionSource, Sport } from '../../lib/types';

const INTENSITY_CHOICES: { key: Intensity | undefined; label: string; color?: string }[] = [
  { key: 'easy', label: 'Facile', color: COLORS.success },
  { key: 'moderate', label: 'Modérée', color: COLORS.warning },
  { key: 'hard', label: 'Dure', color: COLORS.danger },
  { key: undefined, label: 'Je ne sais pas' },
];

export default function EditSession() {
  const params = useLocalSearchParams<{ id?: string; date?: string }>();
  const { data, update } = useStore();
  const sync = useSync();
  const live = useLive();
  const existing = params.id ? data.sessions.find((s) => s.id === params.id) : undefined;

  const [date, setDate] = useState(existing?.date ?? params.date ?? todayISO());
  const [startTime, setStartTime] = useState(existing?.startTime ?? '');
  const [sport, setSport] = useState<Sport>(existing?.sport ?? 'swim');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [duration, setDuration] = useState(existing?.durationMin ? String(existing.durationMin) : '60');
  const [source, setSource] = useState<SessionSource>(existing?.source ?? 'club');
  const [intensity, setIntensity] = useState<Intensity | undefined>(existing?.intensity);
  const [repeatWeeks, setRepeatWeeks] = useState('1');
  const [distance, setDistance] = useState(existing?.distanceKm ? String(existing.distanceKm).replace('.', ',') : '');
  const [isKey, setIsKey] = useState(!!existing?.key);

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
      intensity,
      distanceKm: parseFloat(distance.replace(',', '.')) || undefined,
      key: isKey || undefined,
    };
    const n = existing ? 1 : Math.min(Math.max(parseInt(repeatWeeks, 10) || 1, 1), 52);
    const list: Session[] = existing
      ? [{ ...existing, ...fields }]
      : Array.from({ length: n }, (_, i) => ({ ...fields, id: newId('s'), date: addDays(date, 7 * i), status: 'planned' }));
    // Un créneau ne peut avoir qu'une séance : la nouvelle remplace celle qui est déjà là.
    const others = data.sessions.filter((s) => s.id !== existing?.id);
    const hits = list.flatMap((s) => overlapping(others, s));
    const commit = () => {
      update((d) => ({ ...d, sessions: placeSessions(d.sessions, list).sessions }));
      if (sync.connected && data.sync.pushPlanned) setTimeout(sync.syncNow, 500);
      router.back();
    };
    if (!hits.length) return commit();
    const names = hits
      .slice(0, 4)
      .map((h) => `• ${h.date.slice(8, 10)}/${h.date.slice(5, 7)} ${h.startTime} ${h.title || sportInfo(h.sport).label}`)
      .join('\n');
    const more = hits.length > 4 ? `\n… et ${hits.length - 4} autre(s)` : '';
    const msg = `Ce créneau est déjà pris. La nouvelle séance va remplacer :\n${names}${more}`;
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) commit();
      return;
    }
    Alert.alert('Remplacer la séance ?', msg, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Remplacer', style: 'destructive', onPress: commit },
    ]);
  };

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={{ fontWeight: '600', color: COLORS.muted, marginBottom: 6 }}>Type de séance</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Chip label="Club (imposée)" selected={source === 'club'} onPress={() => setSource('club')} />
          <Chip label="Perso" selected={source === 'perso'} onPress={() => setSource('perso')} />
          {existing?.source === 'ai' || source === 'ai' ? (
            <Chip label="Coach IA" selected={source === 'ai'} onPress={() => setSource('ai')} />
          ) : null}
        </View>

        <Text style={{ fontWeight: '600', color: COLORS.muted, marginVertical: 6 }}>Sport</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {SPORTS.map((s) => (
            <Chip key={s.key} label={s.label} selected={sport === s.key} color={s.color} onPress={() => setSport(s.key)} />
          ))}
        </View>

        <Text style={{ fontWeight: '600', color: COLORS.muted, marginVertical: 6 }}>Intensité</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {INTENSITY_CHOICES.map((c) => (
            <Chip key={c.label} label={c.label} selected={intensity === c.key} color={c.color} onPress={() => setIntensity(c.key)} />
          ))}
        </View>
        <Muted style={{ fontSize: 12 }}>Une séance dure déclenche le rappel « Demain, grosse séance » la veille au soir.</Muted>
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
        {description.includes('{') ? (
          <Muted style={{ marginTop: -8, marginBottom: 10, lineHeight: 18 }}>
            Les repères entre accolades suivent tes valeurs. Aujourd'hui : {live(description)}
          </Muted>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="Durée (minutes)" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
          </View>
          {sport !== 'strength' ? (
            <View style={{ flex: 1 }}>
              <Field label="Distance (km, facultatif)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" placeholder={sport === 'swim' ? '2,5' : '10'} />
            </View>
          ) : null}
        </View>
        <ToggleRow title="Séance clé" sub="Celle qui compte le plus dans la semaine : badge « Clé » dans le calendrier" value={isKey} onChange={setIsKey} />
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
