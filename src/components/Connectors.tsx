import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Card, COLORS, Muted, Title } from './ui';

// Les connexions arrivent à l'étape 2. Pour l'instant on affiche ce qui est prévu et pourquoi.
const CONNECTORS = [
  {
    name: 'Garmin Connect',
    sub: 'Activités, FC, watts, sommeil',
    state: 'Étape 2',
    color: COLORS.accent,
    info: "Garmin donne une clé API personnelle gratuite pour récupérer tes propres données. C'est ce qui permettra de valider tes séances automatiquement et de calculer ta forme.",
  },
  {
    name: 'Intervals.icu',
    sub: 'Alternative, utile pour le vélo Bryton',
    state: 'Étape 2',
    color: COLORS.accent,
    info: "Intervals.icu récupère les activités Garmin et d'autres appareils et a une API simple. On s'en servira si ton compteur Bryton ne peut pas envoyer ses sorties vers Garmin Connect.",
  },
  {
    name: 'Strava',
    sub: "Ses règles interdisent l'usage par une IA",
    state: 'Non',
    color: COLORS.muted,
    info: "Depuis fin 2024, les conditions de l'API Strava interdisent d'utiliser leurs données dans une IA. On passe donc par Garmin directement.",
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
      <Title>Connecteurs</Title>
      {CONNECTORS.map((c, i) => (
        <Pressable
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
