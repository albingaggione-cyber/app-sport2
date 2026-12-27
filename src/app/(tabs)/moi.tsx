import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Affiche, Cibles, jMoins, jourDe } from '../../components/Affiche';
import { FONDS, RoundIcon, VoileHeure } from '../../components/Decor';
import { Big, Button, Chip, COLORS, Field, fitTitle, Group, GroupLabel, Icon, Muted, Row, Stats, Title } from '../../components/ui';
import { parseDateFr, toDateFr, todayISO } from '../../lib/dates';
import { clock, goalGapBadges, parseClock } from '../../lib/goalGaps';
import { seasonSummary } from '../../lib/season';
import { newId, useStore } from '../../lib/store';
import { Goal, GoalPriority } from '../../lib/types';

const dec = (n: number, d = 2) => String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');

function paceFromKmh(kmh: number): string {
  const sec = 3600 / kmh;
  return `${Math.floor(sec / 60)}'${String(Math.round(sec % 60)).padStart(2, '0')}/km`;
}

// L'onglet Moi : mes repères, mes objectifs et leurs écarts. Les réglages sont derrière la roue dentée.
export default function MoiScreen() {
  const { data, setGoals } = useStore();
  const p = data.profile;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const swimSec = parseClock(p.swim400 || '');
  const tiles = [
    { value: p.ftpW ? `${p.ftpW} W` : '–', label: ['FTP', p.weightKg && p.ftpW ? `${dec(p.ftpW / p.weightKg)} W/kg` : p.ftpW ? '' : 'à tester'].filter(Boolean).join(' · ') },
    { value: p.vmaKmh ? dec(p.vmaKmh) : '–', label: `VMA · ${p.vmaKmh ? paceFromKmh(p.vmaKmh) : 'à tester'}` },
    { value: p.swim400 || '–', label: `400 m · ${swimSec ? `${clock(swimSec / 4)}/100` : p.swim400 ? 'nage' : 'à tester'}` },
  ];
  const facts = [p.category.split(/[,(]/)[0].trim(), p.weightKg ? `${dec(p.weightKg, 1)} kg` : '', p.weeklyHoursMax ? `${dec(p.weeklyHoursMax, 1)} h/sem.` : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Image source={FONDS.moi} style={{ position: 'absolute', left: 0, top: 0, width, height: (330 * width) / 390 }} accessibilityIgnoresInvertColors />
        <View style={{ height: Math.round(width * 0.5) + insets.top * 0.6, paddingHorizontal: 20, justifyContent: 'flex-end' }}>
          <Big size={fitTitle(p.name || 'Moi', width - 40, 72, 1, 34)} numberOfLines={1}>
            {p.name || 'Moi'}
          </Big>
          <Text numberOfLines={2} style={{ color: COLORS.text, fontSize: 16, marginTop: 2 }}>
            {facts}
          </Text>
        </View>

        <View style={{ paddingHorizontal: 20, marginTop: 18 }}>
          <Goals goals={data.goals} onChange={setGoals} />

          <GroupLabel>Tes repères</GroupLabel>
          <Pressable accessibilityRole="button" onPress={() => router.push('/moi/infos')} accessibilityLabel="Tes repères, modifier" style={{ marginTop: 8, marginBottom: 14 }}>
            <Stats size={40} items={tiles} />
          </Pressable>

          <View style={{ borderTopWidth: 1, borderTopColor: COLORS.line }}>
            <Group>
              <Row title="Mes zones" value="Puissance · allures · cœur" onPress={() => router.push('/moi/zones')} />
              <Row title="Plan de saison" value={data.season ? seasonSummary(data.season) : 'À faire'} onPress={() => router.push('/saison')} />
              <Row title="Mes infos" value="Dispos · notes" onPress={() => router.push('/moi/infos')} />
            </Group>
          </View>
        </View>
      </ScrollView>
      <VoileHeure />
      <View style={{ position: 'absolute', right: 10, top: insets.top + 6 }}>
        <RoundIcon name="gear" label="Réglages" onPress={() => router.push('/reglages')} />
      </View>
    </View>
  );
}

function Goals({ goals, onChange }: { goals: Goal[]; onChange: (g: Goal[]) => void }) {
  const { data } = useStore();
  const [editing, setEditing] = useState<Goal | null>(null);
  const today = todayISO();
  const sorted = [...goals].sort((a, b) => a.date.localeCompare(b.date));
  // L'affiche : la prochaine priorité A, sinon la prochaine échéance
  const next = sorted.filter((g) => g.date >= today);
  const main = next.find((g) => g.priority === 'A') ?? next[0];
  const edit = (g: Goal) => setEditing({ ...g, date: toDateFr(g.date) });
  // Depuis l'affiche, le crayon revient ici avec l'objectif à modifier
  const { modifier, t } = useLocalSearchParams<{ modifier?: string; t?: string }>();
  useEffect(() => {
    const g = goals.find((x) => x.id === modifier);
    if (g) edit(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modifier, t]);
  const isNew = editing && !goals.some((g) => g.id === editing.id);

  const save = () => {
    if (!editing) return;
    if (!editing.name.trim()) return Alert.alert('Donne un nom à ton objectif');
    const date = parseDateFr(editing.date);
    if (!date) return Alert.alert('Date invalide', 'À écrire comme 06/02/2027.');
    const goal = { ...editing, date };
    onChange(isNew ? [...goals, goal] : goals.map((g) => (g.id === goal.id ? goal : g)));
    setEditing(null);
  };

  return (
    <View style={{ marginBottom: 10 }}>
      {main && editing?.id !== main.id ? (
        <>
          <Affiche goal={main} onPress={() => router.push(`/objectif/${main.id}`)} />
          <Cibles goal={main} profile={data.profile} />
        </>
      ) : null}

      {!main && !editing ? (
        <>
          <Big size={44}>Ta prochaine course ?</Big>
          <Muted style={{ fontSize: 16, lineHeight: 23, marginTop: 6, marginBottom: 14 }}>Le coach construit tout à partir d'elle.</Muted>
        </>
      ) : null}

      {sorted.map((g) =>
        editing?.id === g.id || g === main ? null : (
          <Pressable key={g.id} onPress={() => edit(g)} accessibilityRole="button" accessibilityLabel={`${g.name}, modifier`} style={[styles.goal, { opacity: g.date < today ? 0.6 : 1 }]}>
            <Big size={26} style={{ width: 74 }} numberOfLines={1}>
              {jMoins(g, today)}
            </Big>
            <View style={{ flex: 1 }}>
              <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16 }}>{g.name}</Text>
              <Muted>
                {jourDe(g)} · priorité {g.priority}
              </Muted>
              {g.targets ? <Text style={{ color: COLORS.textSoft, fontSize: 14, marginTop: 2 }}>{g.targets}</Text> : null}
              {g.date >= today
                ? goalGapBadges(g, data.profile).map((b) => (
                    <Text key={b.text} style={{ color: b.ok ? COLORS.success : COLORS.accentText, fontSize: 14, fontWeight: '700', marginTop: 3 }}>
                      {b.text}
                    </Text>
                  ))
                : null}
            </View>
            <Icon name="pencil" size={18} color={COLORS.muted} />
          </Pressable>
        ),
      )}

      {!editing ? (
        <Pressable accessibilityRole="button" onPress={() => setEditing({ id: newId('goal'), name: '', date: '', priority: main ? 'B' : 'A', targets: '' })} style={styles.goal}>
          <Icon name="plus" color={COLORS.accentText} size={22} />
          <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16 }}>Ajouter un objectif</Text>
        </Pressable>
      ) : null}

      {editing ? (
        <View style={{ paddingTop: 12 }}>
          <Title>{isNew ? 'Nouvel objectif' : 'Modifier'}</Title>
          <Field label="Nom de l'échéance" value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} />
          <Field label="Date" value={editing.date} onChangeText={(date) => setEditing({ ...editing, date })} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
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
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Button label="Annuler" variant="ghost" onPress={() => setEditing(null)} />
            {!isNew ? (
              <Button
                label="Supprimer"
                variant="ghost"
                onPress={() =>
                  Alert.alert('Supprimer cet objectif ?', editing.name, [
                    { text: 'Annuler', style: 'cancel' },
                    {
                      text: 'Supprimer',
                      style: 'destructive',
                      onPress: () => {
                        onChange(goals.filter((x) => x.id !== editing.id));
                        setEditing(null);
                      },
                    },
                  ])
                }
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  goal: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 10, borderTopWidth: 1, borderTopColor: COLORS.line },
});
