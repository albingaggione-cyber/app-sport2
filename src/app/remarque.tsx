import React, { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, Share, Text, View } from 'react-native';
import { Button, Card, COLORS, Field, Muted } from '../components/ui';
import { getApiKey, isRelayCode, RELAY_URL } from '../lib/coachAccess';
import { useCompte } from '../lib/compte';

// Retours des testeurs : enregistrés par le relais du club (prénom, version, date) pour qu'Albin les lise tous au même
// endroit. Sans code d'accès (clé Claude perso) ou sans réseau, le texte part par le partage du téléphone.
const BUILD = process.env.EXPO_PUBLIC_BUILD ?? 'dev';

type Remark = { nom: string; date: string; texte: string; version: string };

async function relay(code: string, init?: RequestInit): Promise<Response> {
  return fetch(`${RELAY_URL}/v1/remarques`, { ...init, headers: { 'x-api-key': code, 'content-type': 'application/json' } });
}

export default function Remarque() {
  const { moi } = useCompte();
  const [text, setText] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [list, setList] = useState<Remark[] | null>(null);
  useEffect(() => {
    getApiKey().then((k) => {
      if (k && isRelayCode(k)) setCode(k);
    });
  }, []);

  const send = async () => {
    const texte = text.trim();
    if (code) {
      const res = await relay(code, { method: 'POST', body: JSON.stringify({ texte, version: `${BUILD} ${Platform.OS}` }) }).catch(() => null);
      if (res?.ok) {
        setText('');
        setMsg('Merci, Albin la recevra.');
        return;
      }
    }
    const message = `AT coach, remarque (version ${BUILD}, ${Platform.OS})\n\n${texte}`;
    try {
      await Share.share({ message });
    } catch {
      Linking.openURL(`mailto:?subject=${encodeURIComponent('AT coach : une remarque')}&body=${encodeURIComponent(message)}`);
    }
  };

  const load = async () => {
    const res = await relay(code).catch(() => null);
    if (!res) return setMsg('Pas de connexion au relais.');
    const body = await res.json().catch(() => null);
    if (!res.ok) return setMsg(body?.error?.message ?? `Erreur ${res.status}`);
    setList(body);
    setMsg(null);
  };

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Muted style={{ marginBottom: 10 }}>Un bug, un truc pas clair, une idée : dis-le comme tu le dirais à voix haute. Précise l'écran si tu peux.</Muted>
        <Field label="Ta remarque" value={text} onChangeText={setText} multiline placeholder="ex : dans Forme, je ne comprends pas la carte Fatigue" />
        <Button label="Envoyer" disabled={!text.trim()} onPress={send} />
        {msg ? <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 8 }}>{msg}</Text> : null}
        <Muted style={{ marginTop: 8, fontSize: 12 }}>Version {BUILD}</Muted>
      </Card>

      {moi?.role === 'admin' ? (
        <Card>
          <Muted style={{ marginBottom: 8 }}>Toutes les remarques reçues.</Muted>
          <Button label={list ? 'Actualiser' : 'Voir toutes les remarques'} variant="secondary" onPress={load} />
          {list?.length === 0 ? <Muted style={{ marginTop: 8 }}>Aucune remarque pour l'instant.</Muted> : null}
          {list?.map((r) => (
            <View key={r.date + r.nom} style={{ borderTopWidth: 1, borderTopColor: COLORS.line, paddingVertical: 10, marginTop: 6 }}>
              <Text style={{ color: COLORS.muted, fontSize: 12 }}>
                {r.nom} · {new Date(r.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · v{r.version}
              </Text>
              <Text selectable style={{ color: COLORS.text, fontSize: 14, lineHeight: 20, marginTop: 2 }}>
                {r.texte}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}
