import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Chip, COLORS, Field, FONT_TITLE, Group, Icon, Muted, Row } from '../../components/ui';
import { daysBetween, formatShort, parseDateFr, toDateFr, todayISO } from '../../lib/dates';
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
  const swimSec = parseClock(p.swim400 || '');
  const tiles = [
    { k: 'FTP', v: p.ftpW ? `${p.ftpW} W` : '', sub: p.weightKg && p.ftpW ? `${dec(p.ftpW / p.weightKg)} W/kg` : '' },
    { k: 'VMA', v: p.vmaKmh ? dec(p.vmaKmh) : '', sub: p.vmaKmh ? paceFromKmh(p.vmaKmh) : '' },
    { k: '400 m nage', v: p.swim400, sub: swimSec ? `${clock(swimSec / 4)}/100` : '' },
  ];
  const facts = [p.category.split(/[,(]/)[0].trim(), p.weightKg ? `${dec(p.weightKg, 1)} kg` : '', p.weeklyHoursMax ? `${dec(p.weeklyHoursMax, 1)} h max / sem.` : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <View style={styles.avatar}>
            <Text style={{ color: COLORS.onAccent, fontSize: 28, ...FONT_TITLE }}>{(p.name || '?').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {p.name || 'Moi'}
            </Text>
            <Muted numberOfLines={1} style={{ fontSize: 12 }}>
              {facts}
            </Muted>
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push('/reglages')} accessibilityLabel="Réglages" hitSlop={6} style={styles.gear}>
            <Icon name="gear" color={COLORS.textSoft} size={22} />
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {tiles.map((t) => (
            <Pressable accessibilityRole="button" key={t.k} onPress={() => router.push('/moi/infos')} accessibilityLabel={`${t.k} ${t.v || 'à tester'}, modifier`} style={styles.tile}>
              <Muted style={{ fontSize: 11 }}>{t.k}</Muted>
              <Text style={[styles.tileValue, !t.v && { fontSize: 20, color: COLORS.muted }]}>{t.v || 'À tester'}</Text>
              {t.sub ? <Muted style={{ fontSize: 11 }}>{t.sub}</Muted> : null}
            </Pressable>
          ))}
        </View>

        <GoalsCard goals={data.goals} onChange={setGoals} />

        <Group>
          <Row title="Mes zones" value="Puissance · allures" onPress={() => router.push('/moi/zones')} />
          <Row title="Plan de saison" value={data.season ? seasonSummary(data.season) : 'À faire'} onPress={() => router.push('/saison')} />
          <Row title="Mes infos" value="Dispos, notes" onPress={() => router.push('/moi/infos')} />
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
}

function GoalsCard({ goals, onChange }: { goals: Goal[]; onChange: (g: Goal[]) => void }) {
  const { data } = useStore();
  const [editing, setEditing] = useState<Goal | null>(null);
  const today = todayISO();
  const sorted = [...goals].sort((a, b) => a.date.localeCompare(b.date));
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
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Text style={styles.cardTitle}>Objectifs</Text>
        {!editing ? (
          <Pressable accessibilityRole="button"
            onPress={() => setEditing({ id: newId('goal'), name: '', date: '', priority: 'B', targets: '' })}
            accessibilityLabel="Ajouter un objectif"
            hitSlop={6}
            style={styles.addBtn}
          >
            <Icon name="plus" color={COLORS.accentText} size={20} />
          </Pressable>
        ) : null}
      </View>

      {!sorted.length && !editing ? <Muted>Ajoute ton échéance principale : le coach construit tout à partir d'elle.</Muted> : null}

      {sorted.map((g, i) =>
        editing?.id === g.id ? null : (
          <Pressable
            key={g.id}
            onPress={() => setEditing({ ...g, date: toDateFr(g.date) })}
            accessibilityRole="button"
            accessibilityLabel={`${g.name}, modifier`}
            style={[styles.goal, i > 0 && styles.goalSep, { opacity: g.date < today ? 0.5 : 1 }]}
          >
            <View style={[styles.prio, g.priority !== 'A' && { backgroundColor: COLORS.cardAlt }]}>
              <Text style={{ color: g.priority === 'A' ? COLORS.onAccent : COLORS.text, fontWeight: '800', fontSize: 12 }}>{g.priority}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15 }}>{g.name}</Text>
              <Muted style={{ fontSize: 12 }}>
                {formatShort(g.date)}
                {g.date >= today ? ` · J-${daysBetween(today, g.date)}` : ' · passé'}
              </Muted>
              {g.targets ? <Text style={{ color: COLORS.textSoft, fontSize: 13, marginTop: 2 }}>{g.targets}</Text> : null}
              {g.date >= today
                ? goalGapBadges(g, data.profile).map((b) => (
                    <Text key={b.text} style={{ color: b.ok ? COLORS.success : COLORS.warning, fontSize: 12, fontWeight: '700', marginTop: 3 }}>
                      {b.text}
                    </Text>
                  ))
                : null}
            </View>
          </Pressable>
        ),
      )}

      {editing ? (
        <View style={[sorted.length > (isNew ? 0 : 1) && styles.goalSep, { paddingTop: 12 }]}>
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
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  avatar: { width: 52, height: 52, borderRadius: 16, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  name: { color: COLORS.text, fontSize: 30, lineHeight: 32, ...FONT_TITLE },
  gear: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
  tile: { flex: 1, backgroundColor: COLORS.card, borderRadius: 14, padding: 12 },
  tileValue: { color: COLORS.text, fontSize: 28, lineHeight: 30, marginTop: 2, ...FONT_TITLE },
  cardTitle: { flex: 1, color: COLORS.text, fontSize: 21, lineHeight: 24, ...FONT_TITLE },
  addBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  goal: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
  goalSep: { borderTopWidth: 1, borderTopColor: COLORS.line },
  prio: { width: 22, height: 22, borderRadius: 6, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
});
