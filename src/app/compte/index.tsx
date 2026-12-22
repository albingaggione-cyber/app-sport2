import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text } from 'react-native';
import { ApiKeyCard } from '../../components/SettingsCards';
import { Button, Card, COLORS, Group, GroupLabel, Muted, Row, Title, ToggleRow } from '../../components/ui';
import { getApiKey, isRelayCode } from '../../lib/coachAccess';
import { api, Jour, quand, ROLE_FR, useCompte, usd } from '../../lib/compte';
import { aDesDonnees } from '../../lib/fusion';
import { useStore } from '../../lib/store';

/** Âge minimum pour accepter seul l'enregistrement de ses données (loi française, article 45) */
const AGE_MIN = 15;

/** Mon compte : retrouver ses données d'un appareil à l'autre, si on le choisit. Coupé au départ. */
export default function MonCompte() {
  const { data } = useStore();
  const c = useCompte();
  const { moi, relire } = c;
  const [aCode, setACode] = useState<boolean | null>(null);
  const [age, setAge] = useState(false);
  const [jours, setJours] = useState<Jour[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const verifier = useCallback(() => {
    getApiKey().then((k) => setACode(!!k && isRelayCode(k)));
    relire();
  }, [relire]);
  useFocusEffect(verifier);

  /** Une action à la fois, son erreur affichée en bas de la carte */
  const faire = (f: () => Promise<unknown>) => async () => {
    setOccupe(true);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };
  const confirmer = (titre: string, texte: string, action: string, f: () => Promise<unknown>) =>
    Alert.alert(titre, texte, [
      { text: 'Annuler', style: 'cancel' },
      { text: action, style: 'destructive', onPress: faire(f) },
    ]);

  const activer = (mode: 'envoyer' | 'reunir' | 'compte') =>
    faire(async () => {
      await c.relier(moi!.accord ? moi! : await c.accepter(), mode);
      if (mode !== 'envoyer') setMsg('Tes données sont là.');
    });

  const voirJours = async () => setJours(await api<Jour[]>('GET', 'jours'));

  const lie = !!data.compte;
  const tropJeune = !!data.profile.birthYear && new Date().getFullYear() - data.profile.birthYear < AGE_MIN;
  const surCompte = moi?.enregistre;
  const reste = lie ? 'Tes données restent sur cet appareil' : "Cet appareil n'en a pas de copie";

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {aCode === false ? <ApiKeyCard title="Ton code d'accès" onSaved={verifier} /> : null}

      {moi ? (
        <Group>
          <Row title={moi.nom} value={ROLE_FR[moi.role]} />
          <Row title="Coach IA ce mois-ci" value={`${usd(moi.depense)} sur ${usd(moi.plafond)}`} />
        </Group>
      ) : aCode && !c.erreur ? (
        <ActivityIndicator color={COLORS.accent} style={{ margin: 24 }} />
      ) : null}

      {c.erreur ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
          <Text style={{ color: COLORS.warning, lineHeight: 20 }}>{c.erreur}</Text>
          <Button label="Réessayer" variant="secondary" style={{ marginTop: 10 }} onPress={() => relire()} />
          {!moi ? <Button label="Changer de code" variant="ghost" onPress={() => router.push('/reglages/cle')} /> : null}
        </Card>
      ) : null}

      {c.avis ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
          <Text style={{ color: COLORS.textSoft, lineHeight: 20 }}>{c.avis}</Text>
        </Card>
      ) : null}

      {moi && lie ? (
        <Card>
          <Title>Données enregistrées</Title>
          <Text style={{ color: c.erreur ? COLORS.warning : COLORS.success, fontWeight: '700', marginBottom: 6 }}>
            {surCompte ? `À jour, ${quand(surCompte.date)}` : 'Premier envoi en cours…'}
          </Text>
          <Muted style={{ lineHeight: 19 }}>Sur un autre appareil : entre le même code, puis touche «&nbsp;J&apos;ai déjà un compte&nbsp;».</Muted>
        </Card>
      ) : null}

      {moi && !lie ? (
        <Card>
          <Title>Retrouver mes données partout</Title>
          <Muted style={{ lineHeight: 19, marginBottom: 8 }}>
            Nouveau téléphone, tablette, ordinateur : tes données te suivent. Tu peux tout effacer d&apos;ici quand tu veux.
          </Muted>
          <Muted style={{ lineHeight: 19, marginBottom: 8 }}>
            Enregistré : séances, objectifs, plan, profil, et ce que tu notes sur ta santé (poids, ressenti, blessures, consignes). Pas tes discussions avec le
            coach, ni tes accès Garmin et Epeak.
          </Muted>
          <Muted style={{ lineHeight: 19, marginBottom: 12 }}>
            Où : un serveur Cloudflare en Europe. Ni les coachs ni Albin ne les voient dans l&apos;app ; Albin gère les codes et le serveur, et pourrait
            techniquement y accéder. Effacées après un an sans ouvrir l&apos;app, et des copies de secours 30 jours plus tard.
          </Muted>
          {tropJeune ? (
            <Text style={{ color: COLORS.warning }}>Il faut avoir {AGE_MIN} ans pour enregistrer ses données. L&apos;app marche très bien sans.</Text>
          ) : (
            <>
              <ToggleRow title={`J'accepte, et j'ai ${AGE_MIN} ans ou plus`} sub="Moins de 18 ans : tes parents peuvent aussi demander l'effacement." value={age} onChange={setAge} />
              {surCompte && aDesDonnees(data) ? (
                <>
                  <Text style={{ color: COLORS.text, fontWeight: '600', marginBottom: 6 }}>Ton compte a déjà des données ({quand(surCompte.date)}), cet appareil aussi.</Text>
                  <Button label="Réunir les deux" disabled={!age || occupe} onPress={activer('reunir')} />
                  <Button label="Prendre celles du compte" variant="secondary" disabled={!age || occupe} onPress={activer('compte')} />
                  <Muted style={{ marginTop: 4 }}>
                    Réunir garde tout. Si une même information diffère, celle du compte l&apos;emporte. Une copie de cet appareil est gardée 30 jours.
                  </Muted>
                </>
              ) : (
                <Button
                  label={surCompte ? 'Retrouver mes données' : 'Enregistrer mes données'}
                  disabled={!age || occupe}
                  onPress={activer(surCompte ? 'compte' : 'envoyer')}
                />
              )}
            </>
          )}
        </Card>
      ) : null}

      {msg ? <Text style={{ color: COLORS.textSoft, marginBottom: 12, marginLeft: 4 }}>{msg}</Text> : null}

      {moi && lie ? (
        <>
          <GroupLabel>Revenir en arrière</GroupLabel>
          <Group>
            {jours ? (
              jours.slice(1).map((j) => (
                <Row
                  key={j.version}
                  title={quand(j.date)}
                  value="Remettre"
                  onPress={() =>
                    confirmer('Revenir à ce jour ?', `Tes données reviennent à l'état du ${quand(j.date)}. L'état actuel reste dans la liste.`, 'Revenir', async () => {
                      await relire();
                      await api('POST', 'revenir', { version: j.version });
                      await relire();
                      await voirJours();
                      setMsg(`Données du ${quand(j.date)} remises.`);
                    })
                  }
                />
              ))
            ) : (
              <Row title="Voir les jours enregistrés" sub="Un par jour, sur 14 jours" onPress={faire(voirJours)} />
            )}
            {jours && jours.length < 2 ? <Row title="Pas encore d'autre jour" /> : null}
          </Group>
        </>
      ) : null}

      {c.copieAvant || (moi && (lie || surCompte)) ? (
        <Group>
          {c.copieAvant ? (
            <Row
              title="Reprendre les données d'avant"
              sub={`Celles de cet appareil le ${quand(c.copieAvant)}`}
              onPress={() =>
                confirmer('Reprendre les données d’avant ?', `Elles remplacent celles d'aujourd'hui${lie ? ', sur ton compte aussi' : ''}.`, 'Reprendre', c.reprendreAvant)
              }
            />
          ) : null}
          {moi && (lie || surCompte) ? (
            <Row
              title="Arrêter et effacer du serveur"
              titleColor={COLORS.danger}
              sub={reste}
              onPress={() =>
                confirmer('Effacer du serveur ?', `Tout ce qui est enregistré sur ton compte est supprimé, les jours d'avant aussi. ${reste}.`, 'Effacer', async () => {
                  await c.arreter();
                  setJours(null);
                  setAge(false);
                  setMsg('Tes données ne sont plus sur le serveur.');
                })
              }
            />
          ) : null}
        </Group>
      ) : null}
    </ScrollView>
  );
}
