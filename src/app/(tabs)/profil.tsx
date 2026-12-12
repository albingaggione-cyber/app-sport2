import React, { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Chip, COLORS, Field, Icon, LinkRow, Muted, Title, FONT_TITLE } from '../../components/ui';
import { EXERCISES } from '../../lib/renfo/exercises';
import { CLUB_SPORTS, clubCoaching } from '../../lib/clubCoaching';
import { sportInfo } from '../../lib/sports';
import { Connectors } from '../../components/Connectors';
import { router } from 'expo-router';
import { IntervalsCard } from '../../components/IntervalsCard';
import { deleteApiKey, getApiKey, saveApiKey } from '../../lib/coach';
import { daysBetween, formatLong, isValidISO, todayISO } from '../../lib/dates';
import { newId, useStore } from '../../lib/store';
import { ClubCoaching, Goal, GoalPriority, Profile } from '../../lib/types';

const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;

function paceFromKmh(kmh: number): string {
  if (!kmh) return '-';
  const secPerKm = 3600 / kmh;
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}'${String(s).padStart(2, '0')}/km`;
}

export default function ProfilScreen() {
  const { data, setProfile, setGoals, resetAll } = useStore();
  const p = data.profile;

  const [form, setForm] = useState({
    name: p.name,
    weightKg: String(p.weightKg),
    ftpW: String(p.ftpW),
    vmaKmh: String(p.vmaKmh),
    swim400: p.swim400,
    category: p.category,
    weeklyHoursMax: String(p.weeklyHoursMax),
    availability: p.availability,
    notes: p.notes,
  });
  // Le coach peut modifier le profil : on remet le formulaire à jour quand le profil change.
  useEffect(() => {
    setForm({
      name: p.name,
      weightKg: String(p.weightKg),
      ftpW: String(p.ftpW),
      vmaKmh: String(p.vmaKmh),
      swim400: p.swim400,
      category: p.category,
      weeklyHoursMax: String(p.weeklyHoursMax),
      availability: p.availability,
      notes: p.notes,
    });
  }, [p]);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const saveProfile = () => {
    const profile: Profile = {
      name: form.name.trim(),
      weightKg: num(form.weightKg),
      ftpW: num(form.ftpW),
      vmaKmh: num(form.vmaKmh),
      swim400: form.swim400.trim(),
      category: form.category.trim(),
      weeklyHoursMax: num(form.weeklyHoursMax),
      availability: form.availability.trim(),
      notes: form.notes.trim(),
    };
    setProfile(profile);
    Alert.alert('Profil enregistré');
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: COLORS.onAccent, fontWeight: '800', fontSize: 22 }}>{(p.name || '?').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: COLORS.text, fontSize: 30, lineHeight: 32, ...FONT_TITLE }}>{p.name}</Text>
          <Muted numberOfLines={1}>{p.category}</Muted>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        {[
          ['FTP', `${p.ftpW} W`],
          ['VMA', `${String(p.vmaKmh).replace('.', ',')}`],
          ['400 m nage', p.swim400],
        ].map(([k, v]) => (
          <View key={k} style={{ flex: 1, backgroundColor: COLORS.card, borderRadius: 14, padding: 12 }}>
            <Muted style={{ fontSize: 11 }}>{k}</Muted>
            <Text style={{ color: COLORS.text, fontSize: 18, fontWeight: '800', marginTop: 2 }}>{v}</Text>
          </View>
        ))}
      </View>

      <GoalsCard goals={data.goals} onChange={setGoals} />
      <ClubCoachesCard />
      <IntervalsCard />
      <Card>
        <Title>Renfo</Title>
        <LinkRow title="Séances types et exercices" sub={`Lancer une séance guidée, voir les ${EXERCISES.length} exercices`} onPress={() => router.push('/renfo/exercices')} />
        <LinkRow title="J'ai fait une séance ailleurs" sub="Vidéo, salle, club : elle compte dans ta charge" onPress={() => router.push('/renfo/faite')} />
        <LinkRow title="Réglages renfo" sub="Salle du club, matériel à la maison" onPress={() => router.push('/renfo/reglages')} />
      </Card>
      <Pressable onPress={() => router.push('/parametres')} accessibilityRole="button">
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Title style={{ marginBottom: 2 }}>Paramètres</Title>
            <Muted style={{ fontSize: 12 }}>Modèle du coach, sommeil de la montre, envoi des séances, notifications et heures de silence</Muted>
          </View>
          <Icon name="chevronRight" color={COLORS.muted} size={20} />
        </Card>
      </Pressable>
      <ApiKeyCard />
      <CoachMemoryCard />
      <Connectors />

      <Card>
        <Title>Mon profil</Title>
        <Field label="Prénom" value={form.name} onChangeText={set('name')} />
        <Field label="Catégorie / niveau" value={form.category} onChangeText={set('category')} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="Poids (kg)" value={form.weightKg} onChangeText={set('weightKg')} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="FTP (W)" value={form.ftpW} onChangeText={set('ftpW')} keyboardType="number-pad" />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="VMA (km/h)" value={form.vmaKmh} onChangeText={set('vmaKmh')} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="400 m nage (m:ss)" value={form.swim400} onChangeText={set('swim400')} />
          </View>
        </View>
        <Field label="Heures max par semaine (club compris)" value={form.weeklyHoursMax} onChangeText={set('weeklyHoursMax')} keyboardType="decimal-pad" />
        <Field
          label="Mes disponibilités hors club"
          value={form.availability}
          onChangeText={set('availability')}
          multiline
          placeholder="Ex : lundi 17h-19h, mercredi après-midi, samedi matin 3h, home trainer dispo"
        />
        <Field label="Notes pour le coach (matériel, blessures…)" value={form.notes} onChangeText={set('notes')} multiline />
        <Button label="Enregistrer le profil" onPress={saveProfile} />
      </Card>

      <ZonesCard profile={p} />

      <Button
        label="Effacer toutes mes données"
        variant="ghost"
        onPress={() =>
          Alert.alert('Tout effacer ?', 'Séances, objectifs et profil reviennent à zéro.', [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Effacer', style: 'destructive', onPress: resetAll },
          ])
        }
      />
    </ScrollView>
    </SafeAreaView>
  );
}

function GoalsCard({ goals, onChange }: { goals: Goal[]; onChange: (g: Goal[]) => void }) {
  const [editing, setEditing] = useState<Goal | null>(null);
  const today = todayISO();
  const sorted = [...goals].sort((a, b) => a.date.localeCompare(b.date));

  const save = () => {
    if (!editing) return;
    if (!editing.name.trim()) return Alert.alert('Donne un nom à ton objectif');
    if (!isValidISO(editing.date)) return Alert.alert('Date invalide', 'Format AAAA-MM-JJ, ex : 2027-02-06');
    const exists = goals.some((g) => g.id === editing.id);
    onChange(exists ? goals.map((g) => (g.id === editing.id ? editing : g)) : [...goals, editing]);
    setEditing(null);
  };

  return (
    <Card>
      <Title>Mes objectifs</Title>
      {sorted.map((g) => (
        <View key={g.id} style={{ marginBottom: 12, opacity: g.date < today ? 0.5 : 1 }}>
          <Text style={{ fontWeight: '700', color: COLORS.text }}>
            [{g.priority}] {g.name}
          </Text>
          <Muted>
            {formatLong(g.date)}
            {g.date >= today ? ` · J-${daysBetween(today, g.date)}` : ' · passé'}
          </Muted>
          {g.targets ? <Text style={{ color: COLORS.text, marginTop: 2 }}>{g.targets}</Text> : null}
          <View style={{ flexDirection: 'row' }}>
            <Button label="Modifier" variant="ghost" onPress={() => setEditing(g)} style={{ paddingHorizontal: 0, marginRight: 16 }} />
            <Button
              label="Supprimer"
              variant="ghost"
              onPress={() => onChange(goals.filter((x) => x.id !== g.id))}
              style={{ paddingHorizontal: 0 }}
            />
          </View>
        </View>
      ))}

      {editing ? (
        <View style={{ borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 12 }}>
          <Field label="Nom de l'échéance" value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} />
          <Field label="Date (AAAA-MM-JJ)" value={editing.date} onChangeText={(date) => setEditing({ ...editing, date })} autoCapitalize="none" />
          <Muted style={{ marginBottom: 6 }}>Priorité (A = la plus importante)</Muted>
          <View style={{ flexDirection: 'row', marginBottom: 6 }}>
            {(['A', 'B', 'C'] as GoalPriority[]).map((pr) => (
              <Chip key={pr} label={pr} selected={editing.priority === pr} onPress={() => setEditing({ ...editing, priority: pr })} />
            ))}
          </View>
          <Field
            label="Objectifs chiffrés"
            value={editing.targets}
            onChangeText={(targets) => setEditing({ ...editing, targets })}
            multiline
            placeholder="Ex : 400 m nage < 5'20, 3000 m < 10'00"
          />
          <Button label="Enregistrer l'objectif" onPress={save} />
          <Button label="Annuler" variant="ghost" onPress={() => setEditing(null)} />
        </View>
      ) : (
        <Button
          label="+ Ajouter un objectif"
          variant="secondary"
          onPress={() => setEditing({ id: newId('goal'), name: '', date: '', priority: 'B', targets: '' })}
        />
      )}
    </Card>
  );
}

function ZonesCard({ profile }: { profile: Profile }) {
  const ftp = profile.ftpW;
  const bike = [
    ['Z1 Récup', 0, 0.55],
    ['Z2 Endurance', 0.56, 0.75],
    ['Z3 Tempo', 0.76, 0.9],
    ['Z4 Seuil', 0.91, 1.05],
    ['Z5 PMA', 1.06, 1.2],
  ] as const;
  const run = [
    ['Endurance (65-75 % VMA)', 0.65, 0.75],
    ['Seuil (85-90 % VMA)', 0.85, 0.9],
    ['VMA (95-100 %)', 0.95, 1],
  ] as const;
  return (
    <Card>
      <Title>Mes zones (calculées)</Title>
      <Text style={{ fontWeight: '700', color: COLORS.text, marginBottom: 4 }}>Vélo (FTP {ftp} W)</Text>
      {bike.map(([label, lo, hi]) => (
        <Muted key={label}>
          {label} : {Math.round(ftp * lo)}–{Math.round(ftp * hi)} W
        </Muted>
      ))}
      <Text style={{ fontWeight: '700', color: COLORS.text, marginTop: 10, marginBottom: 4 }}>Course (VMA {profile.vmaKmh} km/h)</Text>
      {run.map(([label, lo, hi]) => (
        <Muted key={label}>
          {label} : {paceFromKmh(profile.vmaKmh * lo)} → {paceFromKmh(profile.vmaKmh * hi)}
        </Muted>
      ))}
      <Muted style={{ marginTop: 8, fontSize: 12 }}>
        3000 m en 10'00 = 18 km/h, soit {Math.round((18 / (profile.vmaKmh || 18)) * 100)} % de ta VMA.
      </Muted>
    </Card>
  );
}

function ApiKeyCard() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    getApiKey().then((k) => setHasKey(!!k));
  }, []);

  return (
    <Card>
      <Title>Coach IA : clé API</Title>
      <Muted style={{ marginBottom: 8 }}>
        Le coach utilise Claude. Il faut une clé API personnelle, payante à l'usage : le coût estimé de chaque réponse s'affiche
        dans le chat, et le total du mois en haut du coach. La clé est enregistrée de façon chiffrée sur ce téléphone uniquement.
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
function CoachMemoryCard() {
  const { data, update } = useStore();
  const notes = data.coachMemory ?? [];
  return (
    <Card>
      <Title>Ce que le coach retient</Title>
      <Muted style={{ marginBottom: 8, lineHeight: 19 }}>
        Pour coûter moins cher, le coach repart d'une conversation neuve après une pause. Il garde ton calendrier, ton profil,
        tes objectifs et ces notes, qu'il tient à jour lui-même. Supprime celles qui ne sont plus vraies.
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
function ClubCoachesCard() {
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
      <Title>Mes coachs du club</Title>
      <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
        Le coach de l'appli est ton coach adjoint. Dans les sports cochés, il ne crée ni séance ni test : il analyse ce que tu fais au
        club et te dit ce que tu peux demander à ton coach.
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
