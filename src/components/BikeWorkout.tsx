import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useState } from 'react';
import { Alert, Linking, Platform, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { addDays, daysBetween, formatDuration, formatLong, todayISO } from '../lib/dates';
import { FolderCancelled, forgetSaveFolder, hasSaveFolder, saveTextFile } from '../lib/saveFile';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { Session, WorkoutStep } from '../lib/types';
import { stepsMinutes, toZwo, zwoFileName } from '../lib/zwo';
import { Button, Card, COLORS, Muted, Title } from './ui';

const BUILDER_URL = 'https://workout.mywhoosh.com';
const CONNECTIONS_URL = 'https://event.mywhoosh.com/user/profile';
/** Intervals.icu transmet à MyWhoosh les séances des 7 prochains jours */
const MYWHOOSH_DAYS = 7;

/** Où en est l'envoi automatique de la séance vers le calendrier MyWhoosh */
function MyWhooshStatus({ session }: { session: Session }) {
  const { data } = useStore();
  const [howTo, setHowTo] = useState(false);
  const pushed = data.sync.pushed.includes(session.id);
  const unread = !!data.sync.pushIssues?.includes(session.id);
  const ahead = daysBetween(todayISO(), session.date);
  const ready = pushed && ahead <= MYWHOOSH_DAYS;
  if (unread) {
    return (
      <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: COLORS.cardAlt, borderLeftWidth: 3, borderLeftColor: COLORS.danger }}>
        <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15 }}>Intervals.icu n'a pas lu les blocs</Text>
        <Muted style={{ marginTop: 4, lineHeight: 18 }}>
          La séance risque d'arriver vide dans MyWhoosh (0 TSS), impossible à lancer. Pour cette fois, passe par le plan B ci-dessous.
        </Muted>
      </View>
    );
  }
  const from = formatLong(addDays(session.date, -MYWHOOSH_DAYS)).replace(/ \d{4}$/, '');
  return (
    <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: COLORS.cardAlt, borderLeftWidth: 3, borderLeftColor: ready ? COLORS.success : COLORS.info }}>
      <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15 }}>
        {ready ? 'Dans ton calendrier MyWhoosh' : 'En route vers MyWhoosh'}
      </Text>
      <Muted style={{ marginTop: 4, lineHeight: 18 }}>
        {ready
          ? "AT coach l'a envoyée à Intervals.icu, qui la passe à ton calendrier MyWhoosh. Lance-la depuis ce calendrier. Si MyWhoosh était déjà ouvert, ferme-le complètement puis rouvre-le pour qu'il la récupère."
          : pushed
            ? `Elle est sur Intervals.icu. Elle arrivera dans ton calendrier MyWhoosh 7 jours avant, à partir du ${from}.`
            : 'Elle partira vers Intervals.icu à la prochaine synchro, puis dans ton calendrier MyWhoosh (7 jours avant).'}
      </Muted>
      <Text onPress={() => setHowTo((v) => !v)} style={{ color: COLORS.accentText, fontWeight: '600', fontSize: 13, marginTop: 8 }}>
        {howTo ? 'Masquer' : 'Pas encore relié à MyWhoosh ?'}
      </Text>
      {howTo ? (
        <View style={{ marginTop: 6, gap: 4 }}>
          <Muted>À faire une seule fois :</Muted>
          <Muted>1. Sur le site de MyWhoosh, connecte-toi, ouvre ton profil puis « Connections ».</Muted>
          <Muted>2. Sous le logo d'Intervals.icu, touche « Connect » et autorise l'accès.</Muted>
          <Muted>3. Le bouton affiche « Disconnect » : c'est relié.</Muted>
          <Muted>Si la tuile Training Plans de MyWhoosh a un cadenas, le calendrier est bloqué (compte de moins de 18 ans) : vérifie ta date de naissance ou écris au support MyWhoosh.</Muted>
          <Button label="Ouvrir le site de MyWhoosh" variant="secondary" onPress={() => Linking.openURL(CONNECTIONS_URL)} />
        </View>
      ) : null}
    </View>
  );
}

// Couleur par zone de puissance (% FTP), du plus facile au plus dur
function zoneColor(pct: number): string {
  if (pct < 56) return '#7C86AD';
  if (pct < 76) return '#38BDF8';
  if (pct < 91) return '#4ADE80';
  if (pct < 106) return '#FACC15';
  if (pct < 121) return '#FB923C';
  return '#FF5A5F';
}

/** Profil de puissance de la séance, bloc par bloc */
export function PowerChart({ steps, height = 90 }: { steps: WorkoutStep[]; height?: number }) {
  const [w, setW] = useState(0);
  const H = height;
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

/** Enregistre le .zwo dans le dossier choisi (Téléchargements/MyWhoosh), ou le télécharge sur le web */
async function saveZwo(session: Session): Promise<string | null> {
  const xml = toZwo(session);
  const name = zwoFileName(session);
  if (Platform.OS === 'web') {
    downloadOnWeb(name, xml);
    return `Fichier téléchargé : ${name}`;
  }
  if (!(await hasSaveFolder())) {
    const ok = await new Promise<boolean>((resolve) =>
      Alert.alert(
        'Choisis un dossier, une seule fois',
        "Android ne laisse pas une app écrire directement dans Téléchargements. Dans la fenêtre qui s'ouvre : crée un dossier « MyWhoosh » dans Téléchargements (menu ⋮ ou « Nouveau dossier »), ouvre-le, puis « Utiliser ce dossier » et « Autoriser ». Les prochains fichiers iront tout seuls dedans.",
        [
          { text: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Choisir le dossier', onPress: () => resolve(true) },
        ],
      ),
    );
    if (!ok) return null;
  }
  try {
    const { folder } = await saveTextFile(name, xml);
    return `Enregistré dans le dossier « ${folder} » : ${name}`;
  } catch (e) {
    if (e instanceof FolderCancelled) return null;
    Alert.alert('Enregistrement impossible', "Le fichier n'a pas pu être enregistré. Essaie « Partager le fichier » à la place.");
    return null;
  }
}

function downloadOnWeb(name: string, xml: string) {
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Partage Android (Drive, e-mail, Fichiers…) */
async function shareZwo(session: Session) {
  const xml = toZwo(session);
  const name = zwoFileName(session);
  if (Platform.OS === 'web') {
    downloadOnWeb(name, xml);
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
  const [saved, setSaved] = useState<string | null>(null);
  const sync = useSync();
  const { data } = useStore();
  const auto = sync.connected && data.sync.pushPlanned;

  if (!steps.length) {
    return (
      <Card>
        <Title>MyWhoosh</Title>
        <Muted style={{ lineHeight: 18 }}>
          {auto
            ? "Cette séance n'est pas découpée en blocs : MyWhoosh la reçoit vide (0 TSS) et tu ne peux pas la lancer. Demande au coach de la structurer, elle repartira toute seule."
            : 'Pour l\'envoyer sur MyWhoosh, la séance doit être découpée en blocs (durée et puissance). Le coach peut le faire pour toi.'}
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
        <MyWhooshStatus session={session} />
      ) : (
        <Muted style={{ marginTop: 12, lineHeight: 18 }}>
          Relie Intervals.icu dans Réglages, « Montre et données » : tes séances vélo arriveront toutes seules dans ton calendrier MyWhoosh, sans fichier.
        </Muted>
      )}
      <Button
        label={auto ? 'Plan B : enregistrer le fichier .zwo' : 'Enregistrer le fichier pour MyWhoosh'}
        variant={auto ? 'ghost' : 'primary'}
        style={{ marginTop: auto ? 4 : 14 }}
        onPress={async () => {
          const msg = await saveZwo(session);
          if (msg) {
            setSaved(msg);
            setHelp(true);
          }
        }}
      />
      {help ? (
        <View style={{ marginTop: 4, gap: 4 }}>
          {saved ? <Text style={{ color: COLORS.success, fontWeight: '700', fontSize: 13 }}>{saved}</Text> : null}
          <Muted>Il reste une étape sur le site de MyWhoosh :</Muted>
          <Muted>1. Ouvre le Workout Builder, connecte-toi, puis My Workouts, Create New, Import Workout.</Muted>
          <Muted>2. Choisis le fichier .zwo dans Téléchargements, dossier MyWhoosh. FTP 150 et poids 65 sont des valeurs d'aperçu : MyWhoosh utilise ta FTP.</Muted>
          <Muted>3. Appuie sur « Export to MyWhoosh ». Dans l'appli : Workout, puis Favorite Workouts. Chaque import utilise un slot, que tu récupères en supprimant la séance une fois faite.</Muted>
          <Button label="Ouvrir le Workout Builder" variant="secondary" onPress={() => Linking.openURL(BUILDER_URL)} />
          {Platform.OS !== 'web' ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18, marginTop: 2 }}>
              <Text onPress={() => shareZwo(session)} style={{ color: COLORS.accentText, fontWeight: '600', fontSize: 13 }}>
                Partager le fichier
              </Text>
              <Text
                onPress={async () => {
                  await forgetSaveFolder();
                  setSaved('Dossier oublié : le prochain enregistrement te demandera où le mettre.');
                }}
                style={{ color: COLORS.muted, fontWeight: '600', fontSize: 13 }}
              >
                Changer de dossier
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
