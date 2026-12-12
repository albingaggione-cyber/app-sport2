import { router } from 'expo-router';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, COLORS, LinkRow, Muted, Title, ToggleRow as Toggle } from '../components/ui';
import { askPermission, notifPrefs } from '../lib/notifications';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { CoachModelKey, Sync } from '../lib/types';
import { COACH_MODELS, coachModel } from '../lib/coach';

// Réglages qui dépendent de la montre et des préférences. Volontairement limité :
// seulement ce qui a du sens à régler, le reste garde des valeurs par défaut réfléchies.

export default function ParametresScreen() {
  const { data, update } = useStore();
  const sync = useSync();
  const set = (patch: Partial<Sync>) => update((d) => ({ ...d, sync: { ...d.sync, ...patch } }));
  const prefs = notifPrefs(data.sync);
  const doubtful = data.sync.doubtfulSleepH ?? 4;
  const notifOn = data.sync.notifications;

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Card>
        <Title>Montre et données</Title>
        <Row
          title="Garmin, via Intervals.icu"
          sub={sync.connected ? 'Connectée : activités, VFC, FC de repos, sommeil' : 'Pas connectée : ajoute ta clé Intervals.icu dans Profil'}
          right={<Text style={{ color: sync.connected ? COLORS.success : COLORS.warning, fontWeight: '700', fontSize: 12 }}>{sync.connected ? 'Active' : 'À connecter'}</Text>}
        />
        <Row title="Whoop" sub="Plus tard, via Intervals.icu (sommeil et VFC souvent plus fiables)" right={<Muted style={{ fontSize: 12 }}>Bientôt</Muted>} />
        <Toggle
          title="Utiliser la durée de sommeil de la montre"
          sub="Désactivé : la durée est ignorée (souvent fausse). La VFC reste utilisée, sauf les nuits douteuses."
          value={data.sync.useWatchSleep}
          onChange={(v) => set({ useWatchSleep: v })}
        />
        <Text style={{ color: COLORS.text, fontWeight: '600' }}>Nuit douteuse si la montre détecte moins de</Text>
        <Muted style={{ fontSize: 12, marginBottom: 8 }}>
          La VFC de ces nuits-là est calculée sur un bout de nuit seulement : elle n'est pas prise en compte.
        </Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {[3, 4, 5].map((h) => (
            <Chip key={h} label={`${h} h${h === 4 ? ' (conseillé)' : ''}`} selected={doubtful === h} onPress={() => set({ doubtfulSleepH: h })} />
          ))}
        </View>
      </Card>

      <Card>
        <Title>Envoi des séances</Title>
        <Toggle
          title="Envoyer mes séances prévues"
          sub="Les 14 prochains jours partent vers ta montre Garmin et MyWhoosh, via Intervals.icu."
          value={data.sync.pushPlanned}
          onChange={(v) => set({ pushPlanned: v })}
        />
      </Card>

      <Card>
        <Title>Notifications</Title>
        <Toggle
          title="Me prévenir"
          sub="Coupe toutes les notifications de l'app."
          value={notifOn}
          onChange={async (v) => {
            if (v) await askPermission();
            set({ notifications: v });
          }}
        />
        <View style={{ opacity: notifOn ? 1 : 0.4 }} pointerEvents={notifOn ? 'auto' : 'none'}>
          <Toggle
            title="Séance sans activité : « faite ? »"
            sub="Si rien n'arrive de la montre après une séance prévue, avec les boutons Synchro, Oui, Non."
            value={prefs.check}
            onChange={(v) => set({ checkNotif: v })}
          />
          <Text style={{ color: COLORS.textSoft, fontSize: 13, marginBottom: 6 }}>Délai après la fin de la séance</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
            {[1, 2, 3].map((h) => (
              <Chip key={h} label={`${h} h`} selected={prefs.delayH === h} onPress={() => set({ checkDelayH: h })} />
            ))}
          </View>
          <Toggle
            title="Le soir vers 21 h"
            sub="Seulement avant une grosse journée ou une séance dure, ou si ta récup est moyenne. Au plus une par jour."
            value={prefs.evening}
            onChange={(v) => set({ eveningNotif: v })}
          />
          <Text style={{ color: COLORS.text, fontWeight: '600' }}>Heures de silence</Text>
          <Muted style={{ fontSize: 12, marginBottom: 8 }}>
            Aucune notification pendant ces heures. Une question « faite ? » qui tomberait dedans part au début du silence, ou à la fin si la
            séance finit elle-même pendant le silence.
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
        </View>
      </Card>

      <Card>
        <Title>Coach IA</Title>
        <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
          Opus 5.5 raisonne le mieux quand beaucoup de contraintes s'empilent. Sonnet 5.5 coûte 2 fois moins cher par mot, mais son
          raisonnement est moins fin sur un plan complexe. Changer de modèle fait repartir le coach sur une conversation neuve.
        </Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {(Object.keys(COACH_MODELS) as CoachModelKey[]).map((k) => (
            <Chip key={k} label={COACH_MODELS[k].label} selected={coachModel(data) === k} onPress={() => update((d) => ({ ...d, coachModel: k }))} />
          ))}
        </View>
        <Muted style={{ fontSize: 12, lineHeight: 18 }}>
          Le coach réfléchit à fond tout seul quand tu demandes un plan, un bilan ou parles de tes objectifs ; le bouton « Réfléchir à
          fond » du chat le force pour un message. Pour un plan, il montre d'abord un diagnostic à valider, puis crée les séances en
          réflexion normale. Le coût estimé reste affiché sous chaque réponse.
        </Muted>
      </Card>

      <Card>
        <Title>Renfo</Title>
        <LinkRow title="Réglages renfo" sub="Salle du club, salle hors club, matériel à la maison, CrossFit" onPress={() => router.push('/renfo/reglages')} />
        <LinkRow title="Exercices et séances types" sub="Les exos de la bibliothèque, avec le mannequin et les consignes" onPress={() => router.push('/renfo/exercices')} />
      </Card>

      <Button label="Revenir au profil" variant="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}

function Row({ title, sub, right }: { title: string; sub: string; right: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.text, fontWeight: '600' }}>{title}</Text>
        <Muted style={{ fontSize: 12 }}>{sub}</Muted>
      </View>
      {right}
    </View>
  );
}
