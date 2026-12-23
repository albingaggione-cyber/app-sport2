import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, Share, Text } from 'react-native';
import { Button, Card, COLORS, Field, Muted } from '../components/ui';
import { getApiKey, isRelayCode } from '../lib/coachAccess';
import { useCompte } from '../lib/compte';
import { remarques } from '../lib/remarques';

// Retours des testeurs : enregistrés par le relais du club (prénom, version, date) pour qu'Albin les lise tous au même
// endroit. Sans compte (clé Claude perso) ou sans réseau, le texte part par le partage du téléphone.
const BUILD = process.env.EXPO_PUBLIC_BUILD ?? 'dev';

export default function Remarque() {
  const { moi } = useCompte();
  const [text, setText] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    getApiKey().then((k) => {
      if (k && isRelayCode(k)) setCode(k);
    });
  }, []);

  const send = async () => {
    const texte = text.trim();
    if (code) {
      const parti = await remarques({ method: 'POST', body: JSON.stringify({ texte, version: `${BUILD} ${Platform.OS}` }) }).then(() => true, () => false);
      if (parti) {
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

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Muted style={{ marginBottom: 10 }}>Un bug, un truc pas clair, une idée : dis-le comme tu le dirais à voix haute. Précise l'écran si tu peux.</Muted>
        <Field label="Ta remarque" value={text} onChangeText={setText} multiline placeholder="ex : dans Forme, je ne comprends pas la carte Fatigue" />
        <Button label="Envoyer" disabled={!text.trim()} onPress={send} />
        {msg ? <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 8 }}>{msg}</Text> : null}
        <Muted style={{ marginTop: 8, fontSize: 12 }}>Version {BUILD}</Muted>
      </Card>

      {moi?.role === 'admin' ? <Button label="Lire les remarques reçues" variant="secondary" onPress={() => router.push('/compte/admin?vue=remarques')} /> : null}
    </ScrollView>
  );
}
