import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { BackupCard } from '../../components/BackupCard';
import { Connectors } from '../../components/Connectors';
import { EpeakCard } from '../../components/EpeakCard';
import { IntervalsCard } from '../../components/IntervalsCard';
import { PhoneCalendarCard } from '../../components/PhoneCalendarCard';
import { ClubCoachesCard, CoachMemoryCard, CoachRulesCard } from '../../components/SettingsCards';
import { Card, Chip, COLORS, Muted, ToggleRow } from '../../components/ui';
import { COACH_MODELS, coachModel, ECO_IMAGES, modelLabel } from '../../lib/coachAccess';
import { notifPrefs } from '../../lib/notifications';
import { trainerName } from '../../lib/sports';
import { useStore } from '../../lib/store';
import { CoachMode, Sync } from '../../lib/types';

const TITLES: Record<string, string> = {
  montre: 'Montre et données',
  sommeil: 'Sommeil',
  envoi: 'Envoi des séances',
  modele: 'Modèle du coach',
  club: 'Mes coachs du club',
  memoire: 'Ce que le coach retient',
  notifs: 'Notifications',
  connecteurs: 'Autres connecteurs',
  agenda: 'Google Agenda',
  epeak: 'Séances du club',
  sauvegarde: 'Sauvegarde',
};

// Une page par ligne de Réglages qui demande plus qu'un interrupteur.
export default function ReglageSection() {
  const { section = '' } = useLocalSearchParams<{ section: string }>();
  const { data, update } = useStore();
  const set = (patch: Partial<Sync>) => update((d) => ({ ...d, sync: { ...d.sync, ...patch } }));
  const prefs = notifPrefs(data.sync);
  const doubtful = data.sync.doubtfulSleepH ?? 4;

  let body: React.ReactNode = null;
  switch (section) {
    case 'montre':
      body = (
        <>
          <IntervalsCard />
          <Connectors />
        </>
      );
      break;
    case 'agenda':
      body = <PhoneCalendarCard />;
      break;
    case 'epeak':
      body = <EpeakCard />;
      break;
    case 'connecteurs':
      body = <Connectors />;
      break;
    case 'sommeil':
      body = (
        <Card>
          <ToggleRow
            title="Utiliser la durée de sommeil de la montre"
            sub="Désactivé : la durée est ignorée (souvent fausse). La VFC reste utilisée, sauf les nuits douteuses."
            value={data.sync.useWatchSleep}
            onChange={(v) => set({ useWatchSleep: v })}
          />
          <Text style={{ color: COLORS.text, fontWeight: '600' }}>Nuit douteuse si la montre détecte moins de</Text>
          <Muted style={{ fontSize: 12, marginBottom: 8 }}>La VFC de ces nuits-là est calculée sur un bout de nuit seulement : elle n'est pas prise en compte.</Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {[3, 4, 5].map((h) => (
              <Chip key={h} label={`${h} h${h === 4 ? ' (conseillé)' : ''}`} selected={doubtful === h} onPress={() => set({ doubtfulSleepH: h })} />
            ))}
          </View>
        </Card>
      );
      break;
    case 'envoi':
      body = (
        <Card>
          <ToggleRow
            title="Envoyer mes séances prévues"
            sub={`Les 14 prochains jours partent vers ta montre${trainerName(data.profile) ? ` et ${trainerName(data.profile)}` : ''}, via Intervals.icu.`}
            value={data.sync.pushPlanned}
            onChange={(v) => set({ pushPlanned: v })}
          />
        </Card>
      );
      break;
    case 'modele':
      body = (
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {(['eco', 'auto', ...Object.keys(COACH_MODELS)] as CoachMode[]).map((k) => (
              <Chip key={k} label={modelLabel(k)} selected={coachModel(data) === k} onPress={() => update((d) => ({ ...d, coachEco: k === 'eco', ...(k === 'eco' ? {} : { coachModel: k }) }))} />
            ))}
          </View>
          <Muted style={{ lineHeight: 19 }}>
            Éco (à l'essai) : l'app calcule elle-même tes semaines et ton plan, l'IA lit ta demande et oriente. Presque gratuit,{' '}
            {ECO_IMAGES} captures par mois. Pour un plan de saison, il cherche le parcours de ta course sur Internet (son nom et sa date, rien sur toi). Santé et cas délicats : comme Automatique.{'\n\n'}
            Automatique : Opus 5.5 pour planifier, faire un bilan ou lire une capture, Sonnet 5.5 pour le reste (questions, ressenti,
            adapter ou déplacer des séances), 3 à 4 fois moins cher. Haiku 5.5 coûte presque rien mais adapte moins finement.
            Changer de réglage fait repartir le coach sur une conversation neuve.{'\n\n'}
            Ce choix n'est visible que pour l'admin et pour ceux qui paient avec leur propre clé Claude, une fois le coach unique mis en service.
          </Muted>
        </Card>
      );
      break;
    case 'club':
      body = <ClubCoachesCard />;
      break;
    case 'memoire':
      body = (
        <View style={{ gap: 12 }}>
          <CoachRulesCard />
          <CoachMemoryCard />
        </View>
      );
      break;
    case 'sauvegarde':
      body = <BackupCard />;
      break;
    case 'notifs':
      body = (
        <Card>
          <Text style={{ color: COLORS.text, fontWeight: '600', marginBottom: 6 }}>« Séance faite ? » combien de temps après la fin</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
            {[1, 2, 3].map((h) => (
              <Chip key={h} label={`${h} h`} selected={prefs.delayH === h} onPress={() => set({ checkDelayH: h })} />
            ))}
          </View>
          <Text style={{ color: COLORS.text, fontWeight: '600' }}>Heures de silence</Text>
          <Muted style={{ fontSize: 12, marginBottom: 8 }}>
            Une question « faite ? » qui tomberait dedans part au début du silence, ou à la fin si la séance finit pendant le silence.
          </Muted>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, marginBottom: 6 }}>À partir de</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {[22, 23].map((h) => (
              <Chip key={h} label={`${h} h`} selected={prefs.quietFrom === h} onPress={() => set({ quietFrom: h })} />
            ))}
          </View>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, marginBottom: 6 }}>Jusqu'à</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {[6, 7, 8].map((h) => (
              <Chip key={h} label={`${h} h`} selected={prefs.quietTo === h} onPress={() => set({ quietTo: h })} />
            ))}
          </View>
        </Card>
      );
      break;
    default:
      body = <Muted>Page introuvable.</Muted>;
  }

  return (
    <>
      <Stack.Screen options={{ title: TITLES[section] ?? 'Réglages' }} />
      <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </>
  );
}
