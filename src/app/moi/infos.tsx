import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Card, Chip, COLORS, Field, Muted, Title } from '../../components/ui';
import { parseClock } from '../../lib/goalGaps';
import { goBack } from '../../lib/nav';
import { TRAINERS } from '../../lib/sports';
import { useStore } from '../../lib/store';
import { Profile, Trainer } from '../../lib/types';

const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;

// Mes infos : repères chiffrés, disponibilités et notes, lus par le coach.
export default function MesInfos() {
  const { data, setProfile } = useStore();
  const p = data.profile;
  const fromProfile = () => ({
    name: p.name,
    birthYear: p.birthYear ? String(p.birthYear) : '',
    sex: p.sex ?? '',
    trainer: p.trainer ?? 'mywhoosh',
    weightKg: p.weightKg ? String(p.weightKg) : '',
    ftpW: p.ftpW ? String(p.ftpW) : '',
    vmaKmh: p.vmaKmh ? String(p.vmaKmh) : '',
    swim400: p.swim400,
    hrMax: p.hrMax ? String(p.hrMax) : '',
    hrRest: p.hrRest ? String(p.hrRest) : '',
    category: p.category,
    clubGroup: p.clubGroup ?? '',
    weeklyHoursMax: p.weeklyHoursMax ? String(p.weeklyHoursMax) : '',
    availability: p.availability,
    notes: p.notes,
  });
  const [form, setForm] = useState(fromProfile);
  // Le coach peut modifier le profil : on remet le formulaire à jour quand le profil change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(fromProfile()), [p]);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = () => {
    const swim = parseClock(form.swim400.replace(/[.,]/, ':'));
    const profile: Profile = {
      ...p,
      name: form.name.trim(),
      birthYear: num(form.birthYear) || undefined,
      sex: form.sex === 'F' || form.sex === 'M' ? form.sex : undefined,
      trainer: form.trainer as Trainer,
      weightKg: num(form.weightKg),
      ftpW: num(form.ftpW),
      vmaKmh: num(form.vmaKmh),
      // « 5'40 » ou « 5.40 » → 5:40 ; le reste est gardé tel quel
      swim400: swim ? `${Math.floor(swim / 60)}:${String(swim % 60).padStart(2, '0')}` : form.swim400.trim(),
      hrMax: num(form.hrMax) || undefined,
      hrRest: num(form.hrRest) || undefined,
      category: form.category.trim(),
      clubGroup: form.clubGroup.trim() || undefined,
      weeklyHoursMax: num(form.weeklyHoursMax),
      availability: form.availability.trim(),
      notes: form.notes.trim(),
    };
    setProfile(profile);
    goBack();
  };

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Title>Toi</Title>
        <Field label="Prénom" value={form.name} onChangeText={set('name')} />
        <Field label="Catégorie / niveau" value={form.category} onChangeText={set('category')} />
        <Field label="Groupe au club" value={form.clubGroup} onChangeText={set('clubGroup')} placeholder="ex : Rouge" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, alignItems: 'flex-end' }}>
          <View style={{ flexGrow: 1, flexBasis: 130 }}>
            <Field label="Année de naissance" value={form.birthYear} onChangeText={set('birthYear')} keyboardType="number-pad" />
          </View>
          <View style={{ flexDirection: 'row', marginRight: -8, marginBottom: 6 }}>
            {(['F', 'M'] as const).map((x) => (
              <Chip key={x} label={x === 'F' ? 'Femme' : 'Homme'} selected={form.sex === x} onPress={() => set('sex')(form.sex === x ? '' : x)} />
            ))}
          </View>
        </View>
      </Card>
      <Card>
        <Title>Tes repères</Title>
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
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="FC max (bpm)" value={form.hrMax} onChangeText={set('hrMax')} keyboardType="number-pad" placeholder="ex : 200" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="FC repos (bpm)" value={form.hrRest} onChangeText={set('hrRest')} keyboardType="number-pad" placeholder="montre" />
          </View>
        </View>
      </Card>
      <Card>
        <Title>Ta semaine</Title>
        <Field label="Heures max par semaine (club compris)" value={form.weeklyHoursMax} onChangeText={set('weeklyHoursMax')} keyboardType="decimal-pad" />
        <Field
          label="Mes disponibilités hors club"
          value={form.availability}
          onChangeText={set('availability')}
          multiline
          placeholder="Ex : lundi 17h-19h, mercredi après-midi, samedi matin 3h, home trainer dispo"
        />
        <Muted style={{ marginBottom: 6 }}>Home trainer</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {TRAINERS.map((t) => (
            <Chip key={t.key} label={t.label} selected={form.trainer === t.key} onPress={() => set('trainer')(t.key)} />
          ))}
        </View>
      </Card>
      <Card>
        <Title>Pour le coach</Title>
        <Field label="Notes pour le coach (matériel, blessures…)" value={form.notes} onChangeText={set('notes')} multiline />
      </Card>
      <Button label="Enregistrer" onPress={save} />
    </ScrollView>
  );
}
