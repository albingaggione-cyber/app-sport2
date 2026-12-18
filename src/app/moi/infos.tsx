import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Card, COLORS, Field } from '../../components/ui';
import { useStore } from '../../lib/store';
import { Profile } from '../../lib/types';

const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;

// Mes infos : repères chiffrés, disponibilités et notes, lus par le coach.
export default function MesInfos() {
  const { data, setProfile } = useStore();
  const p = data.profile;
  const fromProfile = () => ({
    name: p.name,
    weightKg: String(p.weightKg),
    ftpW: String(p.ftpW),
    vmaKmh: String(p.vmaKmh),
    swim400: p.swim400,
    hrMax: p.hrMax ? String(p.hrMax) : '',
    hrRest: p.hrRest ? String(p.hrRest) : '',
    category: p.category,
    weeklyHoursMax: String(p.weeklyHoursMax),
    availability: p.availability,
    notes: p.notes,
  });
  const [form, setForm] = useState(fromProfile);
  // Le coach peut modifier le profil : on remet le formulaire à jour quand le profil change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(fromProfile()), [p]);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = () => {
    const profile: Profile = {
      name: form.name.trim(),
      weightKg: num(form.weightKg),
      ftpW: num(form.ftpW),
      vmaKmh: num(form.vmaKmh),
      swim400: form.swim400.trim(),
      hrMax: num(form.hrMax) || undefined,
      hrRest: num(form.hrRest) || undefined,
      category: form.category.trim(),
      weeklyHoursMax: num(form.weeklyHoursMax),
      availability: form.availability.trim(),
      notes: form.notes.trim(),
    };
    setProfile(profile);
    router.back();
  };

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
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
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="FC max (bpm)" value={form.hrMax} onChangeText={set('hrMax')} keyboardType="number-pad" placeholder="ex : 200" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="FC repos (bpm)" value={form.hrRest} onChangeText={set('hrRest')} keyboardType="number-pad" placeholder="montre" />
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
        <Button label="Enregistrer" onPress={save} />
      </Card>
    </ScrollView>
  );
}
