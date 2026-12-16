import React, { useEffect, useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { CLUB_SPORTS, clubCoaching } from '../lib/clubCoaching';
import { deleteApiKey, getApiKey, saveApiKey } from '../lib/coach';
import { sportInfo } from '../lib/sports';
import { useStore } from '../lib/store';
import { ClubCoaching } from '../lib/types';
import { Button, Card, Chip, COLORS, Field, Muted } from './ui';

// Les réglages du coach, chacun sur sa page (Réglages → ligne → page).

/** La clé API du coach (Claude), chiffrée sur le téléphone */
export function ApiKeyCard() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    getApiKey().then((k) => setHasKey(!!k));
  }, []);

  return (
    <Card>
      <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
        Le coach utilise Claude, avec ta clé API personnelle, payante à l'usage. Le coût estimé de chaque réponse s'affiche dans le chat.
        La clé est chiffrée sur ce téléphone uniquement.
      </Muted>
      {hasKey ? (
        <>
          <Text style={{ color: COLORS.success, fontWeight: '700', marginBottom: 6 }}>Clé enregistrée</Text>
          <Button
            label="Supprimer la clé"
            variant="ghost"
            onPress={async () => {
              await deleteApiKey();
              setHasKey(false);
            }}
          />
        </>
      ) : (
        <>
          <Field label="Colle ta clé ici (commence par sk-ant-)" value={value} onChangeText={setValue} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <Button
            label="Enregistrer la clé"
            disabled={!value.trim()}
            onPress={async () => {
              if (!value.trim().startsWith('sk-ant-')) {
                Alert.alert('Clé inhabituelle', 'Une clé Claude commence normalement par « sk-ant- ». Vérifie le copier-coller.');
                return;
              }
              await saveApiKey(value);
              setValue('');
              setHasKey(true);
            }}
          />
          <Button label="Créer une clé sur platform.claude.com" variant="ghost" onPress={() => Linking.openURL('https://platform.claude.com/settings/keys')} />
        </>
      )}
    </Card>
  );
}

/** Ce que le coach retient d'une conversation à l'autre : visible et modifiable par l'athlète */
export function CoachMemoryCard() {
  const { data, update } = useStore();
  const notes = data.coachMemory ?? [];
  return (
    <Card>
      <Muted style={{ marginBottom: 8, lineHeight: 19 }}>
        Le coach repart d'une conversation neuve après une pause. Il garde ton calendrier, ton profil, tes objectifs et ces notes, qu'il
        tient à jour lui-même. Supprime celles qui ne sont plus vraies.
      </Muted>
      {notes.length ? (
        notes.map((n, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.border }}>
            <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 20, flex: 1 }}>{n}</Text>
            <Text
              accessibilityRole="button"
              accessibilityLabel="Supprimer cette note"
              onPress={() => update((d) => ({ ...d, coachMemory: (d.coachMemory ?? []).filter((_, j) => j !== i) }))}
              style={{ color: COLORS.muted, fontSize: 18, paddingHorizontal: 6 }}
            >
              ×
            </Text>
          </View>
        ))
      ) : (
        <Muted>Rien pour l'instant.</Muted>
      )}
    </Card>
  );
}

/** Les coachs du club : le coach IA est leur adjoint et ne programme rien dans les sports qu'ils gèrent */
export function ClubCoachesCard() {
  const { data, update } = useStore();
  const c = clubCoaching(data);
  const [coaches, setCoaches] = useState(c.coaches);
  useEffect(() => setCoaches(c.coaches), [c.coaches]);
  const patch = (changes: Partial<ClubCoaching>) => update((d) => ({ ...d, clubCoaching: { ...clubCoaching(d), ...changes } }));
  const toggle = (sport: ClubCoaching['sports'][number]) =>
    patch({ sports: c.sports.includes(sport) ? c.sports.filter((s) => s !== sport) : [...c.sports, sport] });
  const saveCoaches = () => coaches.trim() !== c.coaches && patch({ coaches: coaches.trim() });
  return (
    <Card>
      <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
        Le coach de l'appli est ton coach adjoint. Dans les sports cochés, il ne crée ni séance ni test : il analyse ce que tu fais au club
        et te dit ce que tu peux demander à ton coach.
      </Muted>
      <Text style={{ color: COLORS.textSoft, fontSize: 13, fontWeight: '600', marginBottom: 6 }}>Sports gérés par le club</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {CLUB_SPORTS.map((s) => (
          <Chip key={s} label={sportInfo(s).label} color={sportInfo(s).color} selected={c.sports.includes(s)} onPress={() => toggle(s)} />
        ))}
      </View>
      <Field
        label="Tes coachs (facultatif)"
        placeholder="Ex : Julie en natation, Marc en course"
        value={coaches}
        onChangeText={setCoaches}
        onBlur={saveCoaches}
        onSubmitEditing={saveCoaches}
      />
    </Card>
  );
}
