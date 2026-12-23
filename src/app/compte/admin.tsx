import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, Text, View } from 'react-native';
import { Button, Card, COLORS, Field, Group, GroupLabel, Muted, Row, Segmented, SwitchRow, Title } from '../../components/ui';
import { coachModel, modelLabel, saveApiKey } from '../../lib/coachAccess';
import { useStore } from '../../lib/store';
import { api, Jour, quand, Role, ROLE_FR, usd, useCompte } from '../../lib/compte';

interface Personne {
  id: string;
  nom: string;
  role: Role;
  plafond: number;
  /** Plafond réel de ce mois (doublé le premier mois) */
  budget?: number;
  depense: number;
  actif: boolean;
  cree: string;
  vu: string | null;
  etat: { version: string; plateforme: string; intervals: boolean; epeak: boolean; erreur: string } | null;
  /** Dernier refus de Claude */
  erreur: { date: string; texte: string } | null;
  accord: string | null;
  enregistre: { version: number; date: string } | null;
  mail?: string | null;
  /** Le code du club n'a pas encore servi : l'admin peut le relire */
  codeLisible?: boolean;
}

const ROLES = (['athlete', 'club', 'admin'] as Role[]).map((key) => ({ key, label: key === 'club' ? 'Coach, dirigeant' : ROLE_FR[key] }));
const nombre = (s: string) => parseFloat(s.replace(',', '.'));
const plafondBon = (s: string) => nombre(s) >= 0 && nombre(s) <= 100;

/** Ce qui demande un coup d'œil : plafond atteint, compte bloqué, erreur de synchro */
function souci(p: Personne): string | null {
  if (!p.actif) return 'Bloqué';
  if (p.depense >= (p.budget ?? p.plafond)) return 'Plafond atteint';
  if (p.etat?.erreur) return 'Synchro en erreur';
  return null;
}

/**
 * Espace admin : aider à distance sans voir les données d'entraînement de personne.
 * Sans paramètre : la liste. Avec ?id= : la fiche d'une personne (même écran, pour garder le bouton retour).
 */
export default function Admin() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { moi } = useCompte();
  const [liste, setListe] = useState<Personne[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [code, setCode] = useState<{ nom: string; code: string } | null>(null);

  const charger = useCallback(async () => {
    try {
      setListe(await api<Personne[]>('GET', 'personnes'));
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      charger();
    }, [charger]),
  );

  /** Une action, puis la liste relue ; l'erreur s'affiche en haut */
  const faire = async (f: () => Promise<unknown>) => {
    try {
      await f();
      await charger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  };

  const p = id ? liste?.find((x) => x.id === id) : undefined;

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {erreur ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
          <Text style={{ color: COLORS.warning }}>{erreur}</Text>
          <Button label="Réessayer" variant="secondary" style={{ marginTop: 10 }} onPress={charger} />
        </Card>
      ) : null}
      {code ? <CodeCard {...code} /> : null}
      {!liste && !erreur ? <ActivityIndicator color={COLORS.accent} style={{ margin: 24 }} /> : null}
      {liste && !id ? <Liste liste={liste} faire={faire} onCode={setCode} /> : null}
      {p ? <Fiche key={p.id} p={p} moiMeme={p.id === moi?.id} faire={faire} onCode={setCode} /> : null}
      {liste && id && !p ? <Muted>Ce compte n&apos;existe plus.</Muted> : null}
    </ScrollView>
  );
}

function CodeCard({ nom, code }: { nom: string; code: string }) {
  const { parMail } = useCompte();
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.success }}>
      <Title>Code du club de {nom}</Title>
      <Text selectable style={{ color: COLORS.text, fontSize: 22, fontWeight: '700', letterSpacing: 1, marginBottom: 6 }}>
        {code}
      </Text>
      <Muted>Envoie-le-lui. Tu peux le relire sur sa fiche tant qu&apos;il n&apos;a pas servi. {parMail ? 'Il ne sert qu’une fois.' : ''}</Muted>
      <Button
        label="Partager"
        variant="secondary"
        style={{ marginTop: 10 }}
        onPress={() =>
          Share.share({
            message: `Ton code du club pour AT coach : ${code}\n${
              parMail ? "Ouvre l'app, entre ton e-mail, puis ce code. Il ne sert qu'une fois, pour créer ton compte." : "À entrer dans l'app, Réglages puis « Mon compte »."
            } Il est à toi, ne le donne à personne.`,
          }).catch(() => {})
        }
      />
    </Card>
  );
}

type Faire = (f: () => Promise<unknown>) => Promise<void>;
type OnCode = (c: { nom: string; code: string }) => void;

function Liste({ liste, faire, onCode }: { liste: Personne[]; faire: Faire; onCode: OnCode }) {
  const { data } = useStore();
  const [nom, setNom] = useState('');
  const [role, setRole] = useState<Role>('athlete');
  // Coach unique : 1 $ suffit ; sinon chacun peut encore choisir Opus
  const { moi } = useCompte();
  const [plafond, setPlafond] = useState(moi?.coachUnique ? '1' : '3');
  const [ajout, setAjout] = useState(false);
  const aRegarder = liste.filter(souci).length;
  return (
    <>
      <Group>
        <Row title="Comptes" value={String(liste.length)} />
        <Row title="À regarder" value={String(aRegarder)} valueColor={aRegarder ? COLORS.warning : COLORS.success} />
        <Row title="Coach IA ce mois-ci" value={usd(liste.reduce((t, x) => t + x.depense, 0))} />
        <Row title="Mode du coach, pour mes essais" value={modelLabel(coachModel(data))} onPress={() => router.push('/reglages/modele')} />
        <Row title="Remarques envoyées" onPress={() => router.push('/remarque')} />
      </Group>

      <GroupLabel>Comptes</GroupLabel>
      <Group>
        {[...liste]
          .sort((a, b) => Number(!!souci(b)) - Number(!!souci(a)))
          .map((x) => (
            <Row
              key={x.id}
              title={x.nom}
              sub={[x.role !== 'athlete' && ROLE_FR[x.role], x.vu ? `vu le ${quand(x.vu)}` : 'jamais ouvert'].filter(Boolean).join(' · ')}
              value={souci(x) ?? usd(x.depense)}
              valueColor={souci(x) ? COLORS.warning : undefined}
              onPress={() => router.push({ pathname: '/compte/admin', params: { id: x.id } })}
            />
          ))}
      </Group>

      {ajout ? (
        <Card>
          <Title>Nouvelle personne</Title>
          <Field label="Prénom et initiale" value={nom} onChangeText={setNom} placeholder="ex : Léa M." autoCorrect={false} />
          <View style={{ marginBottom: 12 }}>
            <Segmented options={ROLES} value={role} onChange={setRole} />
          </View>
          <Field label="Plafond du coach IA par mois ($)" value={plafond} onChangeText={setPlafond} keyboardType="decimal-pad" />
          <Button
            label="Créer son code du club"
            disabled={!nom.trim() || !plafondBon(plafond)}
            onPress={() =>
              faire(async () => {
                const r = await api<{ code: string }>('POST', 'personnes', { nom, role, plafond: nombre(plafond) });
                onCode({ nom: nom.trim(), code: r.code });
                setNom('');
                setAjout(false);
              })
            }
          />
        </Card>
      ) : (
        <Button label="Ajouter une personne" onPress={() => setAjout(true)} />
      )}
    </>
  );
}

function Fiche({ p, moiMeme, faire, onCode }: { p: Personne; moiMeme: boolean; faire: Faire; onCode: OnCode }) {
  const [plafond, setPlafond] = useState(String(p.plafond).replace('.', ','));
  const [jours, setJours] = useState<Jour[] | null>(null);
  const modifier = (corps: object) => faire(() => api('POST', `personnes/${p.id}`, corps));
  const confirmer = (titre: string, texte: string, action: string, f: () => Promise<unknown>) =>
    Alert.alert(titre, texte, [
      { text: 'Annuler', style: 'cancel' },
      { text: action, style: 'destructive', onPress: () => faire(f) },
    ]);
  const e = p.etat;
  return (
    <>
      <Text style={{ color: COLORS.text, fontSize: 20, fontWeight: '700', marginBottom: 10, marginLeft: 4 }}>{p.nom}</Text>
      <Group>
        <Row title="E-mail" value={p.mail ?? 'Pas encore'} />
        <Row title="Dernière ouverture" value={p.vu ? quand(p.vu) : 'jamais'} />
        {e ? <Row title="Version" value={`${e.version.replace('web-', '')} · ${e.plateforme === 'web' ? 'version web' : e.plateforme}`} /> : null}
        {e ? <Row title="Intervals.icu" value={e.intervals ? 'Connecté' : 'Non'} valueColor={e.intervals ? COLORS.success : undefined} /> : null}
        {e ? <Row title="Epeak" value={e.epeak ? 'Connecté' : 'Non'} valueColor={e.epeak ? COLORS.success : undefined} /> : null}
        <Row title="Données enregistrées" value={p.enregistre ? quand(p.enregistre.date) : p.accord ? 'Accepté, rien reçu' : 'Non'} />
        {e?.erreur ? <Row title="Synchro en erreur" titleColor={COLORS.warning} sub={e.erreur} /> : null}
        {p.erreur ? <Row title="Dernier refus du coach IA" sub={`${quand(p.erreur.date)} : ${p.erreur.texte}`} /> : null}
      </Group>

      <Card>
        <Title>Coach IA</Title>
        <Muted style={{ marginBottom: 8 }}>
          {usd(p.depense)} ce mois-ci{p.budget && p.budget > p.plafond ? `, budget de ${usd(p.budget)} pour son premier mois` : ''}.
        </Muted>
        <Field label="Plafond par mois ($)" value={plafond} onChangeText={setPlafond} keyboardType="decimal-pad" />
        <Button
          label="Enregistrer le plafond"
          variant="secondary"
          disabled={!plafondBon(plafond) || nombre(plafond) === p.plafond}
          onPress={() => modifier({ plafond: nombre(plafond) })}
        />
      </Card>

      {!moiMeme ? (
        <Card>
          <Title>Droits</Title>
          <Segmented options={ROLES} value={p.role} onChange={(role) => confirmer('Changer ses droits ?', `${p.nom} devient « ${ROLE_FR[role]} ».`, 'Changer', () => api('POST', `personnes/${p.id}`, { role }))} />
          <SwitchRow title="Accès ouvert" sub="Coupé : plus de coach IA, ses données lui restent" value={p.actif} onChange={(actif) => modifier({ actif })} />
        </Card>
      ) : null}

      <Group>
        {p.codeLisible ? (
          <Row
            title="Revoir son code du club"
            sub="Il n'a pas encore servi"
            onPress={() => faire(async () => onCode({ nom: p.nom, code: (await api<{ code: string }>('GET', `personnes/${p.id}/code`)).code }))}
          />
        ) : null}
        <Row
          title="Faire un nouveau code"
          sub="Téléphone volé, e-mail perdu, code partagé : tous ses appareils se déconnectent"
          onPress={() =>
            confirmer('Faire un nouveau code ?', `L'ancien code de ${p.nom} ne marche plus et ses appareils se déconnectent. Ses données restent sur son compte.`, 'Faire un code', async () => {
              const r = await api<{ code: string }>('POST', `personnes/${p.id}`, { nouveauCode: true });
              // Son propre code : ce téléphone passe tout de suite au nouveau
              if (moiMeme) await saveApiKey(r.code);
              onCode({ nom: p.nom, code: r.code });
            })
          }
        />
        {p.enregistre && !jours ? (
          <Row
            title="Remettre un jour d'avant"
            sub="Seulement si la personne te le demande"
            onPress={() => faire(async () => setJours(await api<Jour[]>('GET', `personnes/${p.id}/jours`)))}
          />
        ) : null}
        {jours?.length === 1 ? <Row title="Un seul jour enregistré : rien à remettre" /> : null}
        {jours?.slice(1).map((j) => (
          <Row
            key={j.version}
            title={quand(j.date)}
            sub={`${Math.round(j.taille / 1000)} ko`}
            value="Remettre"
            onPress={() =>
              confirmer('Remettre ce jour ?', `Les données de ${p.nom} reviennent au ${quand(j.date)}. L'état actuel reste gardé.`, 'Remettre', async () => {
                await api('POST', `personnes/${p.id}/revenir`, { version: j.version });
                setJours(null);
              })
            }
          />
        ))}
        {!moiMeme ? (
          <Row
            title="Supprimer ce compte"
            titleColor={COLORS.danger}
            sub="E-mail, données et remarques effacés du serveur"
            onPress={() =>
              confirmer(`Supprimer ${p.nom} ?`, "Son e-mail, ses données et ses remarques sont effacés du serveur, sans retour possible. Ce qui est sur son téléphone reste.", 'Supprimer', async () => {
                await api('DELETE', `personnes/${p.id}`);
                router.back();
              })
            }
          />
        ) : null}
      </Group>
    </>
  );
}
