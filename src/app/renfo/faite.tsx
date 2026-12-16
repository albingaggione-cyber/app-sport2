import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { RenfoDeclare } from '../../components/RenfoDeclare';
import { Button, Card, COLORS, Muted, Title } from '../../components/ui';

// Une séance de renfo faite ailleurs (vidéo, salle, club) qui n'était pas prévue dans le calendrier.
export default function RenfoFaite() {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Title>Séance faite ailleurs</Title>
        {msg ? (
          <>
            <Text style={{ color: COLORS.success, fontSize: 15, lineHeight: 21, marginTop: 4 }}>Séance ajoutée à ton calendrier. {msg.replace("Séance enregistrée dans l'app. ", '')}</Text>
            <Button label="Fermer" onPress={() => router.back()} style={{ marginTop: 14 }} />
          </>
        ) : (
          <>
            <Muted style={{ marginBottom: 12, lineHeight: 19 }}>
              Une vidéo YouTube, la salle, la PPG du club… Elle s'ajoute à ton calendrier comme séance faite, compte dans ta charge, part sur Intervals.icu et le coach en tient compte. Si elle était prévue, ouvre plutôt la séance dans le calendrier.
            </Muted>
            <RenfoDeclare onSaved={(m) => setMsg(m)} />
          </>
        )}
      </Card>
    </ScrollView>
  );
}
