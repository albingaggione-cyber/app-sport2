import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { CLUB_SPORTS, clubCoaching } from '../lib/clubCoaching';
import { Role, useCompte } from '../lib/compte';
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
      sommeil) et ce que tu lui écris, dont tes douleurs ou blessures. Elles ne servent pas à entraîner l'IA. Le serveur du club garde le coût de tes demandes,
      l'état de l'app (version, connexions, erreurs, dernière ouverture) et les remarques que tu envoies. Si tu connectes ta montre ou ton agenda, tes séances prévues y partent
      aussi. Le reste ne quitte ton téléphone que si tu enregistres tes données sur ton compte, et tu peux tout effacer. Moins de 18 ans ? Parles-en à tes
      parents avant d'accepter.
    </Muted>
  );
}

/** Ce que chaque rôle ouvre dans l'app */
const OUVRE: Record<Role, string> = {
  athlete: 'le coach IA et ton compte',
  club: 'le coach IA, ton compte et le cap du club',
  admin: "le coach IA, ton compte, le cap du club et l'espace admin",
};

/** Accès : code du club, ou clé Claude personnelle (sk-ant-). Vérifié avant d'être gardé, chiffré sur le téléphone. */
export function AccesCard({ title }: { title: string }) {
  const { acces, moi, erreur, relire, connecter } = useCompte();
  const [value, setValue] = useState('');
  const [saisie, setSaisie] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  useEffect(() => {
    if (acces === null) relire();
  }, [acces, relire]);
  if (acces === null) return null;

  const enregistrer = async () => {
    setOccupe(true);
    setRefus(null);
    try {
      await connecter(value.trim());
      setValue('');
      setSaisie(false);
      // Le compte est peut-être déjà relié à cet appareil : ses données se remettent à jour
      relire();
    } catch (e) {
      setRefus(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };
  const reessayer = async () => {
    setOccupe(true);
    // Une demi-seconde au moins : sans réseau la réponse est immédiate, et le bouton semblerait mort
    await Promise.all([relire(), new Promise((r) => setTimeout(r, 500))]);
    setOccupe(false);
  };

  if (saisie || acces === 'rien')
    return (
      <Card>
        <Title>{title}</Title>
        <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
          Le code d&apos;accès du club ouvre le coach IA et ton compte. Tu as plutôt ta propre clé Claude (elle commence par sk-ant-) ? Elle marche aussi, mais
          pour le coach seulement.
        </Muted>
        {/* Un code se relit en le tapant ; une clé Claude reste cachée */}
        <Field
          label="Code d'accès ou clé"
          value={value}
          onChangeText={setValue}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="xxxx-xxxx-xxxx"
          secureTextEntry={value.trim().startsWith('sk-')}
        />
        {refus ? (
          <Text accessibilityLiveRegion="polite" style={{ color: COLORS.danger, marginTop: -4, marginBottom: 10, lineHeight: 20 }}>
            {refus}
          </Text>
        ) : null}
        <Button label={occupe ? 'Vérification…' : 'Vérifier et enregistrer'} disabled={occupe || !value.trim()} onPress={enregistrer} />
        {saisie ? (
          <Button
            label="Annuler"
            variant="ghost"
            disabled={occupe}
            onPress={() => {
              setSaisie(false);
              setRefus(null);
              setValue('');
            }}
          />
        ) : null}
      </Card>
    );

  const [etat, couleur, detail] =
    acces === 'cle'
      ? ['Clé Claude personnelle', COLORS.text, "Le coach marche avec ta clé, et c'est toi qui paies Claude. Elle n'ouvre pas de compte : pour ça, entre le code d'accès du club, il la remplace."]
      : moi
        ? [`Code accepté : ${moi.nom}`, COLORS.success, erreur ?? `Il ouvre ${OUVRE[moi.role]}.`]
        : erreur
          ? ['Code non vérifié', COLORS.warning, erreur]
          : ['Vérification du code…', COLORS.muted, ''];
  return (
    <Card>
      <Title>{title}</Title>
      <Text accessibilityLiveRegion="polite" style={{ color: couleur, fontWeight: '700', fontSize: 15, marginBottom: 4 }}>
        {etat}
      </Text>
      {detail ? <Text style={{ color: COLORS.textSoft, lineHeight: 20, marginBottom: 6 }}>{detail}</Text> : null}
      {acces === 'code' && erreur ? <Button label={occupe ? 'Vérification…' : 'Réessayer'} variant="secondary" disabled={occupe} style={{ marginTop: 6 }} onPress={reessayer} /> : null}
      <Button label={acces === 'cle' ? "Entrer mon code d'accès" : 'Changer de code'} variant={acces === 'cle' ? 'primary' : 'ghost'} style={{ marginTop: 6 }} onPress={() => setSaisie(true)} />
    </Card>
  );
}

/** Une ligne de note avec sa croix pour la supprimer */
function NoteRow({ text, first, onDelete }: { text: string; first: boolean; onDelete: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6, borderTopWidth: first ? 0 : 1, borderTopColor: COLORS.border }}>
      <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 20, flex: 1 }}>{text}</Text>
      <Text accessibilityRole="button" accessibilityLabel="Supprimer" onPress={onDelete} style={{ color: COLORS.muted, fontSize: 18, paddingHorizontal: 6 }}>
        ×
      </Text>
    </View>
  );
}

/** Consignes permanentes (médecin, kiné) : relues à chaque message, seul l'athlète les retire */
export function CoachRulesCard() {
  const { data, update } = useStore();
  const rules = data.coachRules ?? [];
  const [value, setValue] = useState('');
  const add = () => {
    const rule = `${new Date().toISOString().slice(0, 10)} : ${value.trim()}`;
    update((d) => ({ ...d, coachRules: [...(d.coachRules ?? []), rule] }));
    setValue('');
  };
  return (
    <Card>
      <Title>Consignes permanentes</Title>
      <Muted style={{ marginBottom: 8, lineHeight: 19 }}>
        Ce que ton médecin ou ton kiné t'a dit. Le coach les relit à chaque message et ne peut pas les effacer.
      </Muted>
      {rules.map((n, i) => (
        <NoteRow key={i} text={n} first={!i} onDelete={() => update((d) => ({ ...d, coachRules: (d.coachRules ?? []).filter((_, j) => j !== i) }))} />
      ))}
      <Field label="Nouvelle consigne" value={value} onChangeText={setValue} maxLength={180} placeholder="Ex : médecin du sport, pas de course en côte avant fin janvier" />
      <Button label="Ajouter" disabled={!value.trim()} onPress={add} />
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
          <NoteRow key={i} text={n} first={!i} onDelete={() => update((d) => ({ ...d, coachMemory: (d.coachMemory ?? []).filter((_, j) => j !== i) }))} />
        ))
      ) : (
        <Muted>Rien pour l'instant.</Muted>
      )}
    </Card>
  );
}

/** Les coachs du club : le coach IA est leur adjoint et ne programme, dans les sports qu'ils gèrent, que ce que le club ne couvre pas */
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
        Le coach de l'appli est ton coach adjoint. Dans les sports cochés, les séances du club passent d'abord. Un créneau impossible, ou
        besoin d'une séance de plus ? Il t'en crée une quand tu es libre.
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
