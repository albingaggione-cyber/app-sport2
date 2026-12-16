import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, COLORS, Field, LinkRow, Muted, Title, ToggleRow } from '../../components/ui';
import { EQUIP_LABEL, EQUIPS, EXERCISES } from '../../lib/renfo/exercises';
import { missingFor, renfoSettings } from '../../lib/renfo/plan';
import { useStore } from '../../lib/store';
import { RenfoSettings } from '../../lib/types';

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const isTime = (t: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);

// À quoi l'athlète a accès pour le renfo. Le coach compose ses séances avec ça.
export default function RenfoReglages() {
  const { data, update } = useStore();
  const s = renfoSettings(data);
  const set = (patch: Partial<RenfoSettings>) => update((d) => ({ ...d, renfoSettings: { ...renfoSettings(d), ...patch } }));
  const [from, setFrom] = useState(s.clubGymFrom);
  const [to, setTo] = useState(s.clubGymTo);
  const home = EXERCISES.filter((e) => !missingFor(e, 'maison', s)).length;

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Muted style={{ marginBottom: 12, lineHeight: 19 }}>
        Le coach compose tes séances de renfo selon le lieu et le matériel du jour. Par défaut : à la maison, sans matériel.
      </Muted>

      <Card>
        <Title>Salle de muscu du club</Title>
        <ToggleRow title="J'y ai accès" sub="Non encadrée : le coach choisit des exos simples et sûrs à faire seul." value={s.clubGym} onChange={(v) => set({ clubGym: v })} />
        <View style={{ opacity: s.clubGym ? 1 : 0.4 }} pointerEvents={s.clubGym ? 'auto' : 'none'}>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, marginBottom: 6 }}>Jour du créneau</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {DAYS.map((d, i) => (
              <Chip key={d} label={d} selected={s.clubGymDay === i + 1} onPress={() => set({ clubGymDay: i + 1 })} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="De" value={from} onChangeText={setFrom} onBlur={() => (isTime(from) ? set({ clubGymFrom: from.padStart(5, '0') }) : setFrom(s.clubGymFrom))} placeholder="17:30" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="À" value={to} onChangeText={setTo} onBlur={() => (isTime(to) ? set({ clubGymTo: to.padStart(5, '0') }) : setTo(s.clubGymTo))} placeholder="18:30" />
            </View>
          </View>
        </View>
      </Card>

      <Card>
        <Title>Salle de muscu hors club</Title>
        <ToggleRow title="J'y ai accès" value={s.outsideGym} onChange={(v) => set({ outsideGym: v })} />
        <View style={{ opacity: s.outsideGym ? 1 : 0.4 }} pointerEvents={s.outsideGym ? 'auto' : 'none'}>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, marginBottom: 6 }}>Jours possibles</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {DAYS.map((d, i) => {
              const on = s.outsideGymDays.includes(i + 1);
              return (
                <Chip
                  key={d}
                  label={d}
                  selected={on}
                  onPress={() => set({ outsideGymDays: on ? s.outsideGymDays.filter((x) => x !== i + 1) : [...s.outsideGymDays, i + 1].sort() })}
                />
              );
            })}
          </View>
        </View>
      </Card>

      <Card>
        <Title>Matériel à la maison</Title>
        <Muted style={{ marginBottom: 10 }}>Une chaise, un mur et une marche d'escalier sont toujours comptés.</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {EQUIPS.map((e) => {
            const on = s.homeEquip.includes(e);
            return <Chip key={e} label={EQUIP_LABEL[e]} selected={on} onPress={() => set({ homeEquip: on ? s.homeEquip.filter((x) => x !== e) : [...s.homeEquip, e] })} />;
          })}
        </View>
        <Muted style={{ marginTop: 4 }}>
          {home} exos sur {EXERCISES.length} possibles à la maison.
        </Muted>
      </Card>

      <Card>
        <Title>CrossFit du club</Title>
        <ToggleRow
          title="Une fois par mois"
          sub="Encadré, contenu inconnu à l'avance : le coach le compte comme une séance intense pour tout le corps, sans en écrire le contenu."
          value={s.clubCrossfit}
          onChange={(v) => set({ clubCrossfit: v })}
        />
      </Card>

      <Card>
        <LinkRow title="Voir les exercices" sub="Le mannequin, les consignes et des séances types à lancer tout de suite" onPress={() => router.push('/renfo/exercices')} />
      </Card>
      <Button label="Retour" variant="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}
