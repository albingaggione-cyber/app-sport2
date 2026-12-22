import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { AiConsentText } from '../../components/SettingsCards';
import { Button, Card, COLORS, Field, Group, GroupLabel, Muted, Row, Title } from '../../components/ui';
import { api, useCompte } from '../../lib/compte';
import { toDateFr, parseDateFr, todayISO } from '../../lib/dates';
import { useStore } from '../../lib/store';
import { Cap } from '../../lib/types';

interface Club {
  directives: Cap[];
  totaux: { comptes: number; actifs: number; enregistrent: number; depense: number };
}

const TEXTE_MAX = 400;

/** Cap du club : un coach dit la direction de la période à l'IA, relit la directive, la publie. */
export default function CapDuClub() {
  const { data, update } = useStore();
  const { relire } = useCompte();
  const [club, setClub] = useState<Club | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [fil, setFil] = useState<{ moi: boolean; texte: string }[]>([]);
  const [historique, setHistorique] = useState<BetaMessageParam[]>([]);
  const [occupe, setOccupe] = useState(false);
  // Le brouillon est en JJ/MM/AAAA, comme partout où l'on tape une date
  const [brouillon, setBrouillon] = useState<{ texte: string; debut: string; fin: string } | null>(null);

  const charger = useCallback(async () => {
    try {
      setClub(await api<Club>('GET', 'club'));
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

  const faire = async (f: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await f();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };

  const jour = todayISO();
  const enCours = club?.directives.filter((d) => d.fin >= jour) ?? [];
  const finies = club?.directives.filter((d) => d.fin < jour) ?? [];

  const envoyer = () =>
    faire(async () => {
      const texte = message.trim();
      // Par l'onglet Coach, qui a déjà la bibliothèque de Claude : importée aussi d'ici, elle partirait à chaque ouverture de l'app web
      const { parlerDuCap } = await import('../(tabs)/coach').catch(() => Promise.reject(new Error('Pas de connexion internet.')));
      const r = await parlerDuCap(historique, texte, enCours);
      setHistorique(r.historique);
      setFil((x) => [...x, { moi: true, texte }, { moi: false, texte: r.reponse }]);
      setMessage('');
      if (r.directive) setBrouillon({ texte: r.directive.texte, debut: toDateFr(r.directive.debut), fin: toDateFr(r.directive.fin) });
    });

  const debut = brouillon && parseDateFr(brouillon.debut);
  const fin = brouillon && parseDateFr(brouillon.fin);
  const publier = () =>
    faire(async () => {
      await api('POST', 'directives', { texte: brouillon!.texte, debut, fin });
      setBrouillon(null);
      setFil([]);
      setHistorique([]);
      await charger();
      await relire();
    });

  const retirer = (d: Cap) =>
    Alert.alert('Retirer cette directive ?', "L'IA des athlètes n'en tiendra plus compte.", [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Retirer',
        style: 'destructive',
        onPress: () =>
          faire(async () => {
            await api('DELETE', `directives/${d.id}`);
            await charger();
            await relire();
          }),
      },
    ]);

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <GroupLabel>En cours et à venir</GroupLabel>
      {!club && !erreur ? <ActivityIndicator color={COLORS.accent} style={{ margin: 24 }} /> : null}
      {club && !enCours.length ? (
        <Card>
          <Muted style={{ lineHeight: 19 }}>Aucun cap pour l&apos;instant. Dis-le plus bas : l&apos;IA de chaque athlète ira dans ce sens, sans prendre la place de tes séances.</Muted>
        </Card>
      ) : null}
      {enCours.map((d) => (
        <Card key={d.id}>
          <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>{d.texte}</Text>
          <Muted style={{ marginTop: 6 }}>
            Du {toDateFr(d.debut)} au {toDateFr(d.fin)} · {d.auteur}
          </Muted>
          <Button label="Retirer" variant="ghost" disabled={occupe} onPress={() => retirer(d)} />
        </Card>
      ))}

      <GroupLabel>Donner un cap</GroupLabel>
      {data.aiConsent === false ? (
        <Card>
          <AiConsentText />
          <Button label="J'accepte" onPress={() => update((d) => ({ ...d, aiConsent: true }))} />
        </Card>
      ) : (
        <Card>
          {fil.map((m, i) => (
            <View
              key={i}
              style={{ alignSelf: m.moi ? 'flex-end' : 'flex-start', maxWidth: '88%', backgroundColor: m.moi ? COLORS.cardAlt : COLORS.bg, borderRadius: 12, padding: 10, marginBottom: 8 }}
            >
              <Text selectable style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 21 }}>
                {m.texte}
              </Text>
            </View>
          ))}
          <Field
            label={fil.length ? 'Ta réponse' : 'Ce que tu veux travailler, et jusqu’à quand'}
            value={message}
            onChangeText={setMessage}
            multiline
            placeholder={fil.length ? undefined : "ex : jusqu'en janvier, plutôt de la technique en natation et du foncier à vélo"}
          />
          <Button label={occupe ? 'Un instant…' : 'Envoyer'} variant={brouillon ? 'secondary' : 'primary'} disabled={occupe || !message.trim()} onPress={envoyer} />
        </Card>
      )}
      {!brouillon && !fil.length ? <Button label="L'écrire moi-même" variant="ghost" onPress={() => setBrouillon({ texte: '', debut: toDateFr(jour), fin: '' })} /> : null}

      {brouillon ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.accent }}>
          <Title>À relire avant de publier</Title>
          <Field label="Directive" value={brouillon.texte} onChangeText={(texte) => setBrouillon({ ...brouillon, texte })} multiline maxLength={TEXTE_MAX} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label="Du" value={brouillon.debut} onChangeText={(v) => setBrouillon({ ...brouillon, debut: v })} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Au" value={brouillon.fin} onChangeText={(v) => setBrouillon({ ...brouillon, fin: v })} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
            </View>
          </View>
          <Muted style={{ marginBottom: 8 }}>Tous les athlètes la verront, avec ton nom.</Muted>
          <Button label="Publier" disabled={occupe || !brouillon.texte.trim() || !debut || !fin || fin < debut} onPress={publier} />
          <Button label="Abandonner" variant="ghost" onPress={() => setBrouillon(null)} />
        </Card>
      ) : null}

      {erreur ? <Text style={{ color: COLORS.warning, marginBottom: 12, marginLeft: 4 }}>{erreur}</Text> : null}

      {club ? (
        <>
          <GroupLabel>Dans le club</GroupLabel>
          <Group>
            <Row title="Comptes" value={String(club.totaux.comptes)} />
            <Row title="Ouverts cette semaine" value={String(club.totaux.actifs)} />
          </Group>
        </>
      ) : null}

      {finies.length ? (
        <>
          <GroupLabel>Terminées</GroupLabel>
          <Group>
            {finies.map((d) => (
              <Row key={d.id} title={d.texte} sub={`Jusqu'au ${toDateFr(d.fin)} · ${d.auteur}`} />
            ))}
          </Group>
        </>
      ) : null}
    </ScrollView>
  );
}
