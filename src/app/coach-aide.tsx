import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, COLORS, Icon, Title } from '../components/ui';
import { useCompte } from '../lib/compte';

// « Bien se servir du coach » : ouverte en touchant la tête du coach en haut du chat.
// Court et concret : ce qu'il voit, quoi lui demander, comment il planifie, ce que ça coûte.

const EXAMPLES = [
  'Planifie ma semaine prochaine',
  'Fais le bilan de mes 2 dernières semaines',
  "J'ai mal au tibia droit depuis 3 jours, on adapte comment ?",
  'Déplace ma séance de jeudi à vendredi',
  'Où j’en suis pour mon 3000 m ?',
];

type Section = { title: string; points: string[] };

/** Coach unique : ce que fait l'app elle-même, ce que fait l'IA, sans nom de modèle */
const COMMENT: Section = {
  title: 'Comment il marche',
  points: [
    'Tes semaines et ton plan de saison sont calculés par l’app, avec des règles d’entraînement écrites à l’avance.',
    'Une petite IA lit ta demande, choisit avec toi la version qui te va et t’explique le pourquoi.',
    'Une douleur, une maladie ou un cas à part : une IA plus poussée prend le relais toute seule.',
    'Chacun a un petit budget de discussion par mois. S’il est atteint, tes semaines, ton plan et les messages de santé continuent.',
    'Après une pause, il repart d’une conversation neuve avec un résumé : inutile de tout réexpliquer.',
  ],
};

const SECTIONS: Section[] = [
  {
    title: 'Ce qu’il voit',
    points: [
      'Ton calendrier, ton profil, tes objectifs et l’écart chiffré avec chacun.',
      'Ta forme (montre), ton plan de saison, tes réglages renfo et ses notes sur toi.',
      'Ce qu’il ne voit pas, dis-le-lui : une douleur, un examen, un changement au club.',
    ],
  },
  {
    title: 'Un plan en deux temps',
    points: [
      'Il montre d’abord un diagnostic : écarts, priorités, nombre de séances par sport, séances clés.',
      '« Créer les séances » s’il te va, « Corriger » sinon. C’est le bon moment pour discuter.',
      'Rien ne change dans ton calendrier tant que tu n’as pas appuyé sur « Appliquer ».',
    ],
  },
  {
    title: 'Ce que ça coûte',
    points: [
      'Le coût estimé s’affiche sous chaque réponse, le total du mois en haut du chat.',
      'Il réfléchit à fond seul pour un plan, un bilan ou tes objectifs. Le bouton « Réfléchir à fond » le force.',
      'Une demande à la fois, une semaine à la fois : c’est moins cher et plus juste.',
      'Après une pause, il repart d’une conversation neuve avec un résumé : inutile de tout réexpliquer.',
    ],
  },
  {
    title: 'Ses coéquipiers',
    points: [
      'Tes coachs du club décident dans leurs sports (Réglages → Mes coachs du club) : il complète autour.',
      'Sa mémoire est dans Réglages → Ce que le coach retient. Supprime ce qui n’est plus vrai.',
      'Modèle : Réglages → Modèle. Change pour une période, pas à chaque question.',
    ],
  },
  {
    title: 'Ses limites',
    points: [
      'Ses écarts sont des estimations à partir de ton profil : un test récent fait foi, mets-le à jour.',
      'Il peut se tromper : s’il te semble à côté, dis-le, il doit te répondre avec des faits.',
      'Une douleur qui dure : on réduit et on voit un médecin ou un kiné.',
    ],
  },
];

export default function CoachAide() {
  const { choixModele } = useCompte();
  const sections = choixModele ? SECTIONS : SECTIONS.map((s) => (s.title === 'Ce que ça coûte' ? COMMENT : { ...s, points: s.points.filter((p) => !p.startsWith('Modèle')) }));
  const ask = (text: string) => router.navigate({ pathname: '/coach', params: { prefill: text, t: String(Date.now()) } });
  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Card>
        <Title>Quoi lui demander</Title>
        <View style={{ gap: 8 }}>
          {EXAMPLES.map((e) => (
            <Pressable
              key={e}
              onPress={() => ask(e)}
              accessibilityRole="button"
              accessibilityLabel={`Écrire au coach : ${e}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 }}
            >
              <Text style={{ color: COLORS.text, fontSize: 14, flex: 1 }}>« {e} »</Text>
              <Icon name="chevronRight" color={COLORS.muted} size={18} />
            </Pressable>
          ))}
        </View>
      </Card>
      {sections.map((s) => (
        <Card key={s.title}>
          <Title>{s.title}</Title>
          {s.points.map((p) => (
            <View key={p} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
              <Text style={{ color: COLORS.accentText, fontSize: 14, lineHeight: 20 }}>•</Text>
              <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 20, flex: 1 }}>{p}</Text>
            </View>
          ))}
        </Card>
      ))}
    </ScrollView>
  );
}
