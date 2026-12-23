import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EpeakCard } from '../components/EpeakCard';
import { IntervalsCard } from '../components/IntervalsCard';
import { connexionEnCours } from '../components/ConnexionMail';
import { AccesCard, AGE_MIN, AiConsentText, ClubCoachesCard, EnregistrementText, tropJeune } from '../components/SettingsCards';
import { Button, Card, Chip, COLORS, Field, FONT_TITLE, LinkRow, Muted, Title, ToggleRow } from '../components/ui';
import { useCompte } from '../lib/compte';
import { parseDateFr, todayISO } from '../lib/dates';
import { parseClock, vmaNeeded } from '../lib/goalGaps';
import { TRAINERS } from '../lib/sports';
import { newId, useStore } from '../lib/store';
import { Goal, Trainer } from '../lib/types';

// Accueil d'une installation neuve : 5 étapes courtes qui remplissent le profil, puis le coach fait le point.
// Tout accepte « je ne sais pas » : une valeur laissée vide devient un test pendant le calibrage.

const LEVELS = ['Je découvre le triathlon', 'Moins de 3 ans de pratique', 'Plus de 3 ans de pratique', 'Compétiteur régulier', 'Vise le haut niveau'];
const FORMATS = ['XS', 'S', 'M', 'L / 70.3', 'XL / Ironman', 'Duathlon', 'Autre'];
const HOURS = [4, 6, 8, 10, 12, 15];
const STEPS = ['Bienvenue', 'Toi', 'Ton objectif', 'Tes repères', 'Ta semaine', 'Connexions'];

const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;

export default function Accueil() {
  const { update } = useStore();
  const { acces, moi, parMail, entrees, accepter, relier } = useCompte();
  const [step, setStep] = useState(0);
  // Compte tout neuf : la première question suit la connexion
  const suite = useRef(false);
  useEffect(() => {
    if (suite.current || !entrees || !parMail || !moi || moi.enregistre) return;
    suite.current = true;
    setStep((s) => s || 1);
  }, [entrees, parMail, moi]);
  // L'app s'est rechargée pendant qu'on lisait le mail
  useEffect(() => {
    if (parMail && acces === 'rien') connexionEnCours().then((e) => e && router.push(`/connexion?mode=${e.mode}`));
  }, [parMail, acces]);
  const [f, setF] = useState({
    name: '',
    birthYear: '',
    sex: '' as '' | 'F' | 'M',
    weightKg: '',
    level: '',
    goalName: '',
    goalDate: '',
    goalFormat: '',
    goalTarget: '',
    ftpW: '',
    vmaKmh: '',
    raceKm: 5,
    raceTime: '',
    swim400: '',
    hrMax: '',
    hrRest: '',
    hours: 0,
    availability: '',
    trainer: 'aucun' as Trainer,
    consent: false,
    garder: false,
  });
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  // VMA tirée d'un chrono récent sur 5 ou 10 km quand elle n'est pas connue
  const raceSec = parseClock(f.raceTime);
  const vmaFromRace = !num(f.vmaKmh) && raceSec ? Math.round(vmaNeeded(f.raceKm * 1000, raceSec) * 10) / 10 : 0;
  const goalDate = parseDateFr(f.goalDate);
  const goalDateBad = (!!f.goalDate.trim() || !!f.goalName.trim()) && (!goalDate || goalDate < todayISO());

  // Son compte est ouvert, il peut y enregistrer ses données (et n'en a pas déjà : sinon elles l'attendent dans Mon compte)
  const peutGarder = !!moi && !moi.enregistre && !tropJeune(num(f.birthYear));

  const finish = async () => {
    const goals: Goal[] = f.goalName.trim()
      ? [{ id: newId('goal'), name: f.goalFormat ? `${f.goalName.trim()} (${f.goalFormat})` : f.goalName.trim(), date: goalDate ?? '', priority: 'A', targets: f.goalTarget.trim() }]
      : [];
    update((d) => ({
      ...d,
      onboarded: true,
      aiConsent: f.consent,
      goals,
      profile: {
        ...d.profile,
        name: f.name.trim(),
        birthYear: num(f.birthYear) || undefined,
        sex: f.sex || undefined,
        weightKg: num(f.weightKg),
        category: f.level,
        ftpW: num(f.ftpW),
        vmaKmh: num(f.vmaKmh) || vmaFromRace,
        swim400: parseClock(f.swim400) ? f.swim400.trim().replace(/['’]/, ':') : '',
        hrMax: num(f.hrMax) || undefined,
        hrRest: num(f.hrRest) || undefined,
        weeklyHoursMax: f.hours,
        availability: f.availability.trim(),
        trainer: f.trainer,
        notes: [d.profile.notes, f.raceTime && raceSec ? `Chrono récent : ${f.raceKm} km en ${f.raceTime.trim()}.` : ''].filter(Boolean).join(' '),
      },
    }));
    if (f.garder && peutGarder) {
      try {
        await relier(await accepter(), 'envoyer');
      } catch {
        Alert.alert('Tes données ne sont pas encore sur ton compte', 'Elles sont bien sur cet appareil. Réessaie dans Réglages, « Mon compte ».');
      }
    }
    router.replace({
      pathname: '/coach',
      params: {
        prefill: f.consent
          ? "Je viens de remplir mon profil. Dis-moi ce que tu as compris de moi et de mon objectif, ce qui te manque, puis propose-moi un plan de saison qui commence par 2 semaines de calibrage."
          : '',
        t: String(Date.now()),
      },
    });
  };

  const aConnecter = !!parMail && acces !== 'code' && acces !== 'cle';
  const canNext = step === 0 ? parMail !== null : step !== 1 || !!f.name.trim();
  const last = step === STEPS.length - 1;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 12 }} accessibilityLabel={`Étape ${step + 1} sur ${STEPS.length}`}>
        {STEPS.map((s, i) => (
          <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? COLORS.accent : COLORS.line }} />
        ))}
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {step ? <Text style={{ color: COLORS.text, fontSize: 34, marginBottom: 4, ...FONT_TITLE }}>{STEPS[step]}</Text> : null}

        {step === 0 ? (
          <>
            <Image source={require('../../assets/icon.png')} style={{ width: 84, height: 84, borderRadius: 20, marginTop: 28, marginBottom: 20 }} accessibilityIgnoresInvertColors />
            <Text style={{ color: COLORS.text, fontSize: 38, lineHeight: 42, ...FONT_TITLE }}>
              Ton plan de saison vers ta course, calé sur tes disponibilités et les séances du club.
            </Text>
            <Muted style={{ fontSize: 15, lineHeight: 22, marginTop: 12, marginBottom: 32 }}>
              5 étapes, 5 minutes. Tu ne sais pas une valeur ? Laisse vide : le coach te fera faire un test.
            </Muted>
            {!parMail ? <CompteCard /> : acces === 'code' ? <BonjourCard /> : null}
          </>
        ) : null}

        {step === 1 ? (
          <Card>
            <Field label="Prénom" value={f.name} onChangeText={set('name')} autoComplete="given-name" />
            <Row>
              <Field label="Année de naissance" value={f.birthYear} onChangeText={set('birthYear')} keyboardType="number-pad" placeholder="ex : 1990" />
              <Field label="Poids (kg)" value={f.weightKg} onChangeText={set('weightKg')} keyboardType="decimal-pad" />
            </Row>
            <Label>Tu es</Label>
            <Chips options={[['F', 'Une femme'], ['M', 'Un homme']]} value={f.sex} onChange={(v) => set('sex')(v === f.sex ? '' : (v as 'F' | 'M'))} />
            <Label>Ton niveau</Label>
            <Chips options={LEVELS.map((l) => [l, l])} value={f.level} onChange={set('level')} />
          </Card>
        ) : null}

        {step === 2 ? (
          <Card>
            <Field label="Ta course principale" value={f.goalName} onChangeText={set('goalName')} placeholder="ex : Triathlon d'Angers" />
            <Field label="Date" value={f.goalDate} onChangeText={set('goalDate')} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
            {goalDateBad ? <Text style={{ color: COLORS.danger, marginTop: -6, marginBottom: 8, fontSize: 13 }}>Date de la course, à écrire comme 14/06/2027.</Text> : null}
            <Label>Format</Label>
            <Chips options={FORMATS.map((x) => [x, x])} value={f.goalFormat} onChange={set('goalFormat')} />
            <Field label="Ce que tu vises (facultatif)" value={f.goalTarget} onChangeText={set('goalTarget')} placeholder="ex : finir sous 2 h 30, ou juste finir" />
            <Muted>Pas encore de course en vue ? Laisse vide, tu l'ajouteras dans Moi.</Muted>
          </Card>
        ) : null}

        {step === 3 ? (
          <Card>
            <Muted style={{ marginBottom: 12 }}>Laisse vide ce que tu ne connais pas.</Muted>
            <Row>
              <Field label="FTP vélo (W)" value={f.ftpW} onChangeText={set('ftpW')} keyboardType="number-pad" placeholder="capteur de puissance" />
              <Field label="VMA (km/h)" value={f.vmaKmh} onChangeText={set('vmaKmh')} keyboardType="decimal-pad" placeholder="test VMA" />
            </Row>
            {!num(f.vmaKmh) ? (
              <>
                <Label>Pas de VMA ? Un chrono récent</Label>
                <Chips options={[['5', '5 km'], ['10', '10 km']]} value={String(f.raceKm)} onChange={(v) => set('raceKm')(+v)} />
                <Field label={`Temps sur ${f.raceKm} km`} value={f.raceTime} onChangeText={set('raceTime')} placeholder={f.raceKm === 5 ? 'ex : 22:30' : 'ex : 47:00'} />
                {vmaFromRace ? <Muted style={{ marginTop: -6, marginBottom: 10 }}>VMA estimée : {String(vmaFromRace).replace('.', ',')} km/h</Muted> : null}
              </>
            ) : null}
            <Field label="400 m nage (m:ss)" value={f.swim400} onChangeText={set('swim400')} placeholder="ex : 7:30" />
            <Row>
              <Field label="FC max (bpm)" value={f.hrMax} onChangeText={set('hrMax')} keyboardType="number-pad" placeholder="vue en course" />
              <Field label="FC repos (bpm)" value={f.hrRest} onChangeText={set('hrRest')} keyboardType="number-pad" placeholder="sinon la montre" />
            </Row>
          </Card>
        ) : null}

        {step === 4 ? (
          <>
            <Card>
              <Label>Heures d'entraînement max par semaine, club compris</Label>
              <Chips options={HOURS.map((h) => [String(h), `${h} h${h === 15 ? ' et +' : ''}`])} value={String(f.hours)} onChange={(v) => set('hours')(+v)} />
              <Field label="Tes disponibilités hors club" value={f.availability} onChangeText={set('availability')} multiline placeholder="ex : lundi 18h-20h, mercredi midi, samedi matin 3h" />
              <Label>Home trainer</Label>
              <Chips options={TRAINERS.map((t) => [t.key, t.label])} value={f.trainer} onChange={(v) => set('trainer')(v as Trainer)} />
            </Card>
            <ClubCoachesCard />
          </>
        ) : null}

        {step === 5 ? (
          <>
            <AccesCard title="Coach IA" />
            <IntervalsCard />
            {/* Version web : la connexion Epeak quitte la page, l'accueil en cours serait perdu */}
            {Platform.OS === 'web' ? (
              <Card>
                <Muted>Séances du club (Epeak) : tu les brancheras ensuite dans Réglages.</Muted>
              </Card>
            ) : (
              <EpeakCard showGroupHint={false} />
            )}
            <Card>
              <Title>Ton accord</Title>
              <AiConsentText />
              <ToggleRow title="J'accepte" value={f.consent} onChange={set('consent')} />
              {!f.consent ? <Muted>Sans accord, l'app marche sans le coach. Tu pourras accepter plus tard (Réglages).</Muted> : null}
            </Card>
            {peutGarder ? (
              <Card>
                <Title>Retrouver mes données partout</Title>
                <EnregistrementText />
                <ToggleRow title={`J'accepte, et j'ai ${AGE_MIN} ans ou plus`} sub="Moins de 18 ans : tes parents peuvent aussi demander l'effacement." value={f.garder} onChange={set('garder')} />
              </Card>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      {step === 0 && aConnecter ? (
        <View style={{ gap: 10, padding: 16 }}>
          <Button label="Créer mon compte" onPress={() => router.push('/connexion?mode=creer')} />
          <Button label="Me connecter" variant="secondary" onPress={() => router.push('/connexion?mode=entrer')} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.line }}>
          {step > 0 ? <Button label="Retour" variant="secondary" style={{ flex: 1 }} onPress={() => setStep(step - 1)} /> : null}
          <Button
            label={last ? "C'est parti" : step === 0 ? 'Commencer' : 'Suivant'}
            style={{ flex: 2 }}
            disabled={!canNext || (step === 2 && goalDateBad)}
            onPress={() => (last ? finish() : setStep(step + 1))}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

/** Connecté, mais les données du compte n'ont pas pu venir, ou le compte n'a pas encore été lu */
function BonjourCard() {
  const { moi, erreur, relier } = useCompte();
  const [msg, setMsg] = useState<string | null>(null);
  const ramener = () =>
    relier(moi!, 'compte').then(
      () => router.replace('/'),
      (e) => setMsg(e instanceof Error ? e.message : String(e)),
    );
  return (
    <Card>
      <Title>{moi ? `Bonjour ${moi.nom}` : 'Bonjour'}</Title>
      <Muted style={{ lineHeight: 19 }}>{msg ?? erreur ?? (moi?.enregistre ? 'Ton compte a déjà des données.' : 'Tu es connecté. Touche « Commencer ».')}</Muted>
      {moi?.enregistre ? <Button label="Retrouver mes données" variant="secondary" style={{ marginTop: 10 }} onPress={ramener} /> : null}
    </Card>
  );
}

/** Appareil neuf d'une personne déjà inscrite, tant que l'e-mail n'est pas ouvert : son code ramène ses données, et saute l'accueil */
function CompteCard() {
  const { connecter, relier } = useCompte();
  const [ouvert, setOuvert] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const retrouver = async () => {
    setOccupe(true);
    setMsg(null);
    try {
      const m = await connecter(code.trim());
      if (!m) setMsg("C'est une clé Claude, pas un code du club : elle est enregistrée pour le coach. Touche « Commencer ».");
      else if (m.enregistre) {
        await relier(m, 'compte');
        return router.replace('/');
      }
      else setMsg(`Bonjour ${m.nom}. Ton code est bon, mais ton compte n'a pas encore de données : touche « Commencer ».`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };
  return (
    <Card>
      {ouvert ? (
        <>
          <Title>Mon compte</Title>
          <Field label="Code du club" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
          <Button label={occupe ? 'Un instant…' : 'Retrouver mes données'} variant="secondary" disabled={occupe || !code.trim()} onPress={retrouver} />
          {msg ? <Text style={{ color: COLORS.textSoft, marginTop: 8, lineHeight: 20 }}>{msg}</Text> : null}
        </>
      ) : (
        <LinkRow title="J'ai déjà un compte" sub="Retrouve tes données avec ton code" onPress={() => setOuvert(true)} />
      )}
    </Card>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {React.Children.map(children, (c) => (
        <View style={{ flex: 1 }}>{c}</View>
      ))}
    </View>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: COLORS.textSoft, fontSize: 13, fontWeight: '600', marginBottom: 6 }}>{children}</Text>;
}

function Chips({ options, value, onChange }: { options: string[][]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      {options.map(([k, label]) => (
        <Chip key={k} label={label} selected={value === k} onPress={() => onChange(k)} />
      ))}
    </View>
  );
}
