import React, { useState } from 'react';
import { Linking, Platform, ScrollView, Share } from 'react-native';
import { Button, Card, COLORS, Field, Muted } from '../components/ui';

// Retours des testeurs : le texte part par WhatsApp, SMS ou e-mail (partage du téléphone), avec la version de l'app.
const BUILD = process.env.EXPO_PUBLIC_BUILD ?? 'dev';

export default function Remarque() {
  const [text, setText] = useState('');
  const send = async () => {
    const message = `AT coach, remarque (version ${BUILD}, ${Platform.OS})\n\n${text.trim()}`;
    try {
      await Share.share({ message });
    } catch {
      // Navigateur sans partage : on ouvre la messagerie
      Linking.openURL(`mailto:?subject=${encodeURIComponent('AT coach : une remarque')}&body=${encodeURIComponent(message)}`);
    }
  };
  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Muted style={{ marginBottom: 10 }}>Un bug, un truc pas clair, une idée : dis-le comme tu le dirais à voix haute. Précise l'écran si tu peux.</Muted>
        <Field label="Ta remarque" value={text} onChangeText={setText} multiline placeholder="ex : dans Forme, je ne comprends pas la carte Fatigue" />
        <Button label="Envoyer" disabled={!text.trim()} onPress={send} />
        <Muted style={{ marginTop: 8, fontSize: 12 }}>Version {BUILD}</Muted>
      </Card>
    </ScrollView>
  );
}
