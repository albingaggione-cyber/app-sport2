import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useState } from 'react';
import { Alert, Linking, Platform, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { formatDuration } from '../lib/dates';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { Session, WorkoutStep } from '../lib/types';
import { stepsMinutes, toZwo, zwoFileName } from '../lib/zwo';
import { Button, Card, COLORS, Muted, Title } from './ui';

const BUILDER_URL = 'https://workout.mywhoosh.com';

// Couleur par zone de puissance (% FTP), du plus facile au plus dur
function zoneColor(pct: number): string {
  if (pct < 56) return '#6B7380';
  if (pct < 76) return '#38BDF8';
  if (pct < 91) return '#4ADE80';
  if (pct < 106) return '#FACC15';
  if (pct < 121) return '#FB923C';
  return '#FF5A5F';
}

/** Profil de puissance de la séance, bloc par bloc */
function PowerChart({ steps }: { steps: WorkoutStep[] }) {
  const [w, setW] = useState(0);
  const H = 90;
  const total = steps.reduce((t, s) => t + s.min, 0) || 1;
  const maxPct = Math.max(130, ...steps.map((s) => Math.max(s.pct, s.pctEnd ?? 0)));
  const y = (pct: number) => H - (pct / maxPct) * H;
  let x = 0;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H, marginVertical: 10 }}>
      {w > 0 ? (
        <Svg width={w} height={H}>
          {steps.map((s, i) => {
            const x1 = (x / total) * w;
            x += s.min;
            const x2 = (x / total) * w;
            const end = s.pctEnd ?? s.pct;
            return (
              <Polygon
                key={i}
                points={`${x1},${H} ${x1},${y(s.pct)} ${x2},${y(end)} ${x2},${H}`}
                fill={zoneColor(Math.max(s.pct, end))}
                stroke={COLORS.bg}
                strokeWidth={1}
              />
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

function stepDuration(min: number): string {
  if (min < 1) return `${Math.round(min * 60)} s`;
  if (Number.isInteger(min)) return formatDuration(min);
  const sec = Math.round((min % 1) * 60);
  return `${Math.floor(min)}'${String(sec).padStart(2, '0')}`;
}

async function exportZwo(session: Session) {
  const xml = toZwo(session);
  const name = zwoFileName(session);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(xml);
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert('Partage indisponible', "Ce téléphone ne permet pas de partager le fichier.");
    return;
  }
  await Sharing.shareAsync(f.uri, { mimeType: 'application/xml', dialogTitle: 'Enregistrer la séance pour MyWhoosh' });
}

export function BikeWorkout({ session, ftp }: { session: Session; ftp: number }) {
  const steps = session.steps ?? [];
  const [help, setHelp] = useState(false);
  const sync = useSync();
  const { data } = useStore();
  const auto = sync.connected && data.sync.pushPlanned;

  if (!steps.length) {
    return (
      <Card>
        <Title>MyWhoosh</Title>
        <Muted>
          Pour l'envoyer sur MyWhoosh, la séance doit être découpée en blocs (durée et puissance). Le coach peut le faire pour toi.
        </Muted>
        <Button
          label="Demander au coach de la structurer"
          variant="secondary"
          style={{ marginTop: 10 }}
          onPress={() =>
            router.push({
              pathname: '/coach',
              params: {
                prefill: `Structure ma séance vélo « ${session.title} » du ${session.date} (id=${session.id}) en blocs pour MyWhoosh.`,
                t: String(Date.now()),
              },
            })
          }
        />
      </Card>
    );
  }

  return (
    <Card>
      <Title>Séance structurée</Title>
      <Muted>
        {formatDuration(stepsMinutes(steps))} · puissance calculée sur ta FTP de {ftp} W
      </Muted>
      <PowerChart steps={steps} />
      <View style={{ gap: 4 }}>
        {steps.map((s, i) => {
          const w1 = Math.round((s.pct / 100) * ftp);
          const w2 = s.pctEnd !== undefined ? Math.round((s.pctEnd / 100) * ftp) : undefined;
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: zoneColor(Math.max(s.pct, s.pctEnd ?? 0)) }} />
              <Text style={{ color: COLORS.muted, width: 52, fontSize: 13 }}>{stepDuration(s.min)}</Text>
              <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 13, width: 96 }}>
                {w2 !== undefined && w2 !== w1 ? `${w1} → ${w2} W` : `${w1} W`}
              </Text>
              <Text style={{ color: COLORS.textSoft, fontSize: 13, flex: 1 }} numberOfLines={1}>
                {[s.label, s.cadence ? `${s.cadence} rpm` : ''].filter(Boolean).join(' · ')}
              </Text>
            </View>
          );
        })}
      </View>
      {auto ? (
        <Muted style={{ marginTop: 12, lineHeight: 18 }}>
          Envoi automatique : la séance part sur Intervals.icu, puis arrive dans MyWhoosh (7 jours avant) et sur ta montre.
        </Muted>
      ) : null}
      <Button
        label={auto ? 'Exporter le fichier quand même' : 'Envoyer vers MyWhoosh'}
        variant={auto ? 'ghost' : 'primary'}
        style={{ marginTop: auto ? 4 : 14 }}
        onPress={() => exportZwo(session).then(() => setHelp(true))}
      />
      {help ? (
        <View style={{ marginTop: 4, gap: 4 }}>
          <Muted>Il reste une étape, MyWhoosh n'accepte pas l'envoi direct depuis une autre app :</Muted>
          <Muted>1. Ouvre le Workout Builder de MyWhoosh et connecte-toi.</Muted>
          <Muted>2. Importe le fichier .zwo que tu viens d'enregistrer.</Muted>
          <Muted>3. Appuie sur « Export to MyWhoosh » : la séance arrive dans « MyWorkout » dans l'app.</Muted>
          <Button label="Ouvrir le Workout Builder" variant="secondary" onPress={() => Linking.openURL(BUILDER_URL)} />
        </View>
      ) : null}
    </Card>
  );
}
