import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, COLORS, Field, Group, GroupLabel, Muted, Row, Title } from '../../components/ui';
import { api, useCompte } from '../../lib/compte';
import { CLUB_SPORTS } from '../../lib/clubCoaching';
import { parseDateFr, parseTime, toDateFr, todayISO } from '../../lib/dates';
import { nomCreneau, nomJour, SEMAINE_CLUB, VACANCES } from '../../lib/semaineClub';
import { sportInfo } from '../../lib/sports';
import { SemaineClub, Sport } from '../../lib/types';

const JOURS = [1, 2, 3, 4, 5, 6, 7];
const majuscule = (s: string) => s[0].toUpperCase() + s.slice(1);
const nomSport = (s: Sport) => (s === 'strength' ? 'PPG' : sportInfo(s).label);

/** Un créneau ou une fermeture en cours de saisie ; i = sa place dans la liste, absent = nouveau */
type Saisie = { i?: number; debut: string; fin: string } & ({ quoi: 'creneau'; jour: number; sport: Sport; lieu: string } | { quoi: 'fermeture'; sport?: Sport });

/** Semaine type du club : les créneaux que le coach propose à ceux qui n'ont pas Epeak. Réservé à l'admin. */
export default function SemaineDuClub() {
  const { moi, relire } = useCompte();
  const [saisie, setSaisie] = useState<Saisie | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Sans la réponse du serveur, on n'édite pas : la semaine de l'app écraserait celle déjà changée
  if (moi?.role !== 'admin') return <Muted style={{ padding: 16 }}>{moi ? "Réservé à l'admin." : 'Pas de connexion au serveur du club.'}</Muted>;
  const semaine = moi.semaine ?? SEMAINE_CLUB;

  const enregistrer = async (s: SemaineClub) => {
    setOccupe(true);
    setErreur(null);
    try {
      await api('PUT', 'semaine', s);
      await relire();
      setSaisie(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };

  const lire = saisie?.quoi === 'fermeture' ? parseDateFr : parseTime;
  const debut = saisie && lire(saisie.debut);
  const fin = saisie && lire(saisie.fin);
  const bon = !!debut && !!fin && (saisie.quoi === 'fermeture' ? debut <= fin : debut < fin);

  /** La semaine avec cette saisie en plus, ou sans l'élément d'origine */
  const avec = (garder: boolean): SemaineClub => {
    const x = saisie!;
    const autres = <T,>(xs: T[]) => xs.filter((_, i) => i !== x.i);
    if (x.quoi === 'fermeture') return { ...semaine, fermetures: [...autres(semaine.fermetures), ...(garder ? [{ debut: debut!, fin: fin!, ...(x.sport ? { sport: x.sport } : {}) }] : [])].sort((a, b) => a.debut.localeCompare(b.debut)) };
    const { jour, sport, lieu } = x;
    return { ...semaine, creneaux: [...autres(semaine.creneaux), ...(garder ? [{ jour, sport, lieu: lieu.trim(), debut: debut!, fin: fin! }] : [])].sort((a, b) => a.jour - b.jour || a.debut.localeCompare(b.debut)) };
  };

  const formulaire = saisie ? (
    <Card style={{ borderWidth: 1, borderColor: COLORS.accent }}>
      <Title>{saisie.quoi === 'creneau' ? (saisie.i === undefined ? 'Nouveau créneau' : 'Modifier le créneau') : saisie.i === undefined ? 'Nouvelle fermeture' : 'Modifier la fermeture'}</Title>
      {saisie.quoi === 'creneau' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {JOURS.map((j) => (
            <Chip key={j} label={majuscule(nomJour(j))} selected={saisie.jour === j} onPress={() => setSaisie({ ...saisie, jour: j })} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {saisie.quoi === 'fermeture' ? <Chip label="Tout le club" selected={!saisie.sport} onPress={() => setSaisie({ ...saisie, sport: undefined })} /> : null}
        {CLUB_SPORTS.map((s) => (
          <Chip key={s} label={nomSport(s)} selected={saisie.sport === s} onPress={() => setSaisie({ ...saisie, sport: s })} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['debut', 'fin'] as const).map((k) => (
          <View key={k} style={{ flex: 1 }}>
            <Field
              label={saisie.quoi === 'fermeture' ? (k === 'debut' ? 'Du' : 'Au') : k === 'debut' ? 'Début' : 'Fin'}
              value={saisie[k]}
              onChangeText={(v) => setSaisie({ ...saisie, [k]: v })}
              placeholder={saisie.quoi === 'fermeture' ? 'JJ/MM/AAAA' : '18h30'}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        ))}
      </View>
      {saisie.quoi === 'creneau' ? <Field label="Lieu" value={saisie.lieu} onChangeText={(lieu) => setSaisie({ ...saisie, lieu })} placeholder="ex : piscine Jean Bouin" maxLength={60} /> : null}
      <Button label={occupe ? 'Un instant…' : 'Enregistrer'} disabled={occupe || !bon} onPress={() => enregistrer(avec(true))} />
      {saisie.i !== undefined ? <Button label="Retirer" variant="ghost" disabled={occupe} onPress={() => enregistrer(avec(false))} /> : null}
      <Button label="Annuler" variant="ghost" onPress={() => setSaisie(null)} />
    </Card>
  ) : null;
  const erreurLigne = erreur ? <Text style={{ color: COLORS.warning, marginBottom: 12, marginLeft: 4 }}>{erreur}</Text> : null;

  // La saisie remplace la liste : elle reste visible, où que soit la ligne touchée
  if (saisie)
    return (
      <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {formulaire}
        {erreurLigne}
      </ScrollView>
    );
  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      {JOURS.map((j) => {
        const lignes = semaine.creneaux.map((c, i) => ({ c, i })).filter((x) => x.c.jour === j);
        return lignes.length ? (
          <View key={j}>
            <GroupLabel>{majuscule(nomJour(j))}</GroupLabel>
            <Group>
              {lignes.map(({ c, i }) => (
                <Row key={i} title={nomCreneau(c)} value={`${c.debut} à ${c.fin}`} onPress={() => setSaisie({ quoi: 'creneau', i, ...c })} />
              ))}
            </Group>
          </View>
        ) : null;
      })}
      <Button label="Ajouter un créneau" onPress={() => setSaisie({ quoi: 'creneau', jour: 1, sport: 'swim', debut: '', fin: '', lieu: '' })} />

      <GroupLabel>Vacances et fermetures</GroupLabel>
      <Group>
        {VACANCES.filter((v) => v.fin >= todayISO()).map((v) => (
          <Row key={v.debut} title="Vacances scolaires" sub={`${toDateFr(v.debut)} au ${toDateFr(v.fin)}`} />
        ))}
        {semaine.fermetures.map((f, i) => (
          <Row
            key={i}
            title={f.sport ? nomSport(f.sport) : 'Tout le club'}
            sub={`${toDateFr(f.debut)} au ${toDateFr(f.fin)}`}
            value={f.fin < todayISO() ? 'Terminée' : undefined}
            onPress={() => setSaisie({ quoi: 'fermeture', i, sport: f.sport, debut: toDateFr(f.debut), fin: toDateFr(f.fin) })}
          />
        ))}
      </Group>
      <Button label="Ajouter une fermeture" variant="secondary" onPress={() => setSaisie({ quoi: 'fermeture', debut: toDateFr(todayISO()), fin: '' })} />
      {erreurLigne}
    </ScrollView>
  );
}
