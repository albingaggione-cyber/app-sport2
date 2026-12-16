import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Card, COLORS, Muted, Title } from './ui';

// Les autres connexions : ce qui marche, ce qui ne marche pas, et pourquoi.
const CONNECTORS = [
  {
    name: 'Bryton',
    sub: 'Pas compatible Intervals.icu',
    state: 'Manuel',
    color: COLORS.warning,
    info: "Bryton ne se connecte pas à Intervals.icu. Pour tes sorties dehors, lance aussi ta Forerunner en mode vélo, ou exporte le fichier .fit depuis Bryton Active et importe-le sur intervals.icu.",
  },
  {
    name: 'Strava',
    sub: "Ses règles interdisent l'usage par une IA",
    state: 'Non',
    color: COLORS.muted,
    info: "Les conditions de l'API Strava interdisent d'utiliser leurs données dans une IA, et Intervals.icu ne transmet pas les activités venues de Strava. Connecte Garmin directement sur Intervals.icu.",
  },
  {
    name: 'Whoop',
    sub: 'Récupération, sommeil, HRV',
    state: 'Plus tard',
    color: COLORS.muted,
    info: "Pour adapter tes zones de fréquence cardiaque à ta récupération. Prévu après Garmin.",
  },
  {
    name: 'Health Connect',
    sub: 'Données santé Android',
    state: 'Plus tard',
    color: COLORS.muted,
    info: "Le carnet santé d'Android. Utile si une donnée n'est pas disponible via Garmin.",
  },
];

export function Connectors() {
  return (
    <Card>
      <Title>Autres connecteurs</Title>
      {CONNECTORS.map((c, i) => (
        <Pressable accessibilityRole="button"
          key={c.name}
          onPress={() => Alert.alert(c.name, c.info)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 10,
            borderTopWidth: i ? 1 : 0,
            borderTopColor: COLORS.line,
            minHeight: 44,
          }}
        >
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: COLORS.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: COLORS.text, fontWeight: '800' }}>{c.name.charAt(0)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 14 }}>{c.name}</Text>
            <Muted style={{ fontSize: 12 }}>{c.sub}</Muted>
          </View>
          <Text style={{ color: c.color, borderColor: c.color, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, fontSize: 11, fontWeight: '700' }}>
            {c.state}
          </Text>
        </Pressable>
      ))}
    </Card>
  );
}
