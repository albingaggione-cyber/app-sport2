import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Appear } from '../../components/motion';
import { Button, Card, Chip, COLORS, Field, Icon, LinkRow, Muted, ToggleRow } from '../../components/ui';
import { durText } from '../../lib/calendarStats';
import { addDays, formatLong, parseDateFr, parseTime, toDateFr, todayISO } from '../../lib/dates';
import { goBack } from '../../lib/nav';
import { parseKm, parseMin } from '../../lib/saisie';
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

  const [dateText, setDateText] = useState(toDateFr(existing?.date ?? params.date ?? todayISO()));
  const date = parseDateFr(dateText);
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
  // Nouvelle séance : l'essentiel d'abord, le reste derrière une ligne
  const [more, setMore] = useState(!!existing);
  const min = duration.trim() ? parseMin(duration) : 0;
  const km = distance.trim() ? parseKm(distance, sport) : undefined;

  const save = () => {
    if (!date) return Alert.alert('Date invalide', 'À écrire comme 08/12/2026.');
    const time = startTime.trim() ? parseTime(startTime) : '';
    if (time === null) return Alert.alert('Heure invalide', 'À écrire comme 18:30 ou 18h30.');
    if (min === null) return Alert.alert('Durée invalide', 'À écrire comme 45 ou 1h30.');
    if (km === null && sport !== 'strength') return Alert.alert('Distance invalide', 'À écrire comme 8,5 ou 2500 m.');
    const fields = {
      date,
      startTime: time,
      sport,
      title: title.trim(),
      description: description.trim(),
      durationMin: min,
      source,
      intensity,
      distanceKm: km ?? undefined,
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
      goBack();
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
          <Chip label="Club" selected={source === 'club'} onPress={() => setSource('club')} />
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
        {Platform.OS === 'web' ? null : <Muted style={{ fontSize: 12 }}>Une séance dure déclenche le rappel « Demain, grosse séance » la veille au soir.</Muted>}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <DayStep dir={-1} date={date} onChange={setDateText} />
          <View style={{ flex: 1 }}>
            <Field label="Date" value={dateText} onChangeText={setDateText} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
          </View>
          <DayStep dir={1} date={date} onChange={setDateText} />
        </View>
        <Text style={{ color: date ? COLORS.textSoft : COLORS.danger, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: -4, marginBottom: 12 }}>
          {date ? formatLong(date) : 'Date à écrire comme 08/12/2026'}
        </Text>
        <Field label="Heure de début (facultatif)" value={startTime} onChangeText={setStartTime} placeholder="18:30" keyboardType="numbers-and-punctuation" />
        <Field label="Titre" value={title} onChangeText={setTitle} placeholder="Ex : Natation technique + vitesse" />
        <Field label={min && min >= 60 ? `Durée : ${durText(min)}` : 'Durée'} value={duration} onChangeText={setDuration} placeholder="45 ou 1h30" keyboardType="numbers-and-punctuation" />
        {more ? (
          <Appear from={-8}>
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
        {sport !== 'strength' ? (
          <Field label="Distance (km, facultatif)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" placeholder={sport === 'swim' ? '2,5' : '10'} />
        ) : null}
        <ToggleRow title="Séance clé" sub="Celle qui compte le plus dans la semaine : badge « Clé » dans le calendrier" value={isKey} onChange={setIsKey} />
        {!existing ? (
          <Field
            label="Répéter sur combien de semaines ?"
            value={repeatWeeks}
            onChangeText={setRepeatWeeks}
            keyboardType="number-pad"
          />
        ) : null}
        {!existing ? (
          <Muted style={{ fontSize: 12, marginTop: -6 }}>
            Ex : la séance du mardi, pour 10 semaines.
          </Muted>
        ) : null}
          </Appear>
        ) : (
          <LinkRow title="Contenu, distance, séance clé, répétition" onPress={() => setMore(true)} />
        )}
      </Card>

      <Button label="Enregistrer" onPress={save} />
    </ScrollView>
  );
}

/** Jour précédent ou suivant, sans rien taper */
function DayStep({ dir, date, onChange }: { dir: 1 | -1; date: string | null; onChange: (fr: string) => void }) {
  return (
    <Pressable
      onPress={() => date && onChange(toDateFr(addDays(date, dir)))}
      accessibilityRole="button"
      accessibilityLabel={dir < 0 ? 'Jour précédent' : 'Jour suivant'}
      style={({ pressed }) => ({ width: 46, height: 46, marginBottom: 12, borderRadius: 12, backgroundColor: COLORS.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={dir < 0 ? 'chevronLeft' : 'chevronRight'} color={COLORS.textSoft} size={20} />
    </Pressable>
  );
}
