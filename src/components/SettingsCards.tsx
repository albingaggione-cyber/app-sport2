import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { CLUB_SPORTS, clubCoaching } from '../lib/clubCoaching';
import { deleteApiKey, getApiKey, saveApiKey } from '../lib/coach';
import { sportInfo } from '../lib/sports';
import { useStore } from '../lib/store';
import { ClubCoaching } from '../lib/types';
import { Button, Card, Chip, COLORS, Field, Muted, Title } from './ui';

// Les réglages du coach, chacun sur sa page (Réglages → ligne → page).

/** Ce que l'athlète accepte en donnant son accord au coach IA (accueil, écran du coach) */
export function AiConsentText() {
  return (
    <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
      Pour te répondre, le coach (Claude, d'Anthropic, aux États-Unis) reçoit ton profil, tes objectifs, tes séances, les données de ta montre (FC, VFC,
      sommeil) et ce que tu lui écris, dont tes douleurs ou blessures. Elles ne servent pas à entraîner l'IA. Le relais du club ne garde que le coût de
      tes demandes et les remarques que tu envoies. Le reste ne quitte pas ton téléphone.
    </Muted>
  );
}

/** Accès au coach : code du relais du club, ou clé Claude personnelle (sk-ant-), chiffré sur le téléphone */
export function ApiKeyCard({ onSaved, title }: { onSaved?: () => void; title?: string } = {}) {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    getApiKey().then((k) => setHasKey(!!k));
  }, []);

  return (
    <Card>
      {title ? <Title>{title}</Title> : null}
      <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
        Entre le code d'accès qu'on t'a donné. Tu as ta propre clé Claude ? Colle-la à la place (elle commence par sk-ant-).
      </Muted>
      {hasKey ? (
        <>
          <Text style={{ color: COLORS.success, fontWeight: '700', marginBottom: 6 }}>Accès enregistré</Text>
          <Button
            label="Changer de code"
            variant="ghost"
            onPress={async () => {
              await deleteApiKey();
              setHasKey(false);
            }}
          />
        </>
      ) : (
        <>
          <Field label="Code d'accès ou clé" value={value} onChangeText={setValue} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <Button
            label="Enregistrer"
            disabled={!value.trim()}
            onPress={async () => {
              await saveApiKey(value);
              setValue('');
              setHasKey(true);
              onSaved?.();
            }}
          />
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

/** Les coachs du club : le coach IA est leur adjoint et ne programme, dans les sports qu'ils gèrent, que des séances de remplacement */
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
        Le coach de l'appli est ton coach adjoint. Dans les sports cochés, les séances du club passent d'abord. Tu ne peux pas venir à un
        créneau ? Dis-le-lui : il te crée une séance à la place, quand tu es libre.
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
