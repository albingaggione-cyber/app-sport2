import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, Platform, Text, View } from 'react-native';
import { addDays, daysBetween, formatDuration, formatShort, todayISO } from '../lib/dates';
import { downloadOnWeb, FolderCancelled, forgetSaveFolder, hasSaveFolder, saveTextFile, shareTextFile } from '../lib/saveFile';
import { trainerName } from '../lib/sports';
import { useStore } from '../lib/store';
import { useLive } from '../lib/useLive';
import { useSync } from '../lib/sync';
import { Session, WorkoutStep } from '../lib/types';
import { stepsMinutes, toZwo, zwoFileName } from '../lib/zwo';
import { HARD_PCT } from '../lib/relief';
import { Big, Button, Card, COLORS, Icon, Muted, Title } from './ui';

const BUILDER_URL = 'https://workout.mywhoosh.com';
const CONNECTIONS_URL = 'https://event.mywhoosh.com/user/profile';
/** Intervals.icu transmet à MyWhoosh les séances des 7 prochains jours */
const MYWHOOSH_DAYS = 7;

/** Où en est l'envoi automatique de la séance vers le calendrier du home trainer : un état court, pas une phrase */
export function MyWhooshPill({ session }: { session: Session }) {
  const { data } = useStore();
  const sync = useSync();
  const name = trainerName(data.profile);
  if (!name || session.status !== 'planned' || !session.steps?.length) return null;
  const auto = sync.connected && data.sync.pushPlanned;
  const pushed = data.sync.pushed.includes(session.id);
  const unread = !!data.sync.pushIssues?.includes(session.id);
  const ahead = daysBetween(todayISO(), session.date);
  const ready = auto && !unread && pushed && ahead <= MYWHOOSH_DAYS;
  const from = formatShort(addDays(session.date, -MYWHOOSH_DAYS));
  const [label, color, hint] = !auto
    ? [`Pas envoyée à ${name}`, COLORS.muted, sync.connected ? 'Envoi des séances coupé dans Réglages' : 'Montre pas connectée (Réglages)']
    : unread
      ? [`${name} n'a pas lu les blocs`, COLORS.danger, 'Passe par le fichier .zwo']
      : ready
        ? [`Sur ${name}`, COLORS.success, 'Déjà ouvert ? Relance-le.']
        : pushed
          ? [`En route vers ${name}`, COLORS.info, `Dans ton calendrier dès le ${from}`]
          : ['Part à la prochaine synchro', COLORS.info, ''];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', maxWidth: '100%' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: ready ? COLORS.success : 'transparent', borderWidth: ready ? 0 : 1, borderColor: color }}>
        {ready ? <Icon name="check" size={13} color={COLORS.onAccent} stroke={3} /> : null}
        <Text style={{ color: ready ? COLORS.onAccent : color, fontWeight: '700', fontSize: 14 }}>{label}</Text>
      </View>
      {hint ? <Text style={{ color: COLORS.textSoft, fontSize: 14, flexShrink: 1 }}>{hint}</Text> : null}
    </View>
  );
}

/** Relier MyWhoosh à Intervals.icu : à faire une seule fois */
export function MyWhooshHelp() {
  return (
    <View style={{ gap: 4, paddingBottom: 12 }}>
      <Muted>1. Sur le site de MyWhoosh, connecte-toi, ouvre ton profil puis « Connections ».</Muted>
      <Muted>2. Sous le logo d'Intervals.icu, touche « Connect » et autorise l'accès.</Muted>
      <Muted>3. Le bouton affiche « Disconnect » : c'est relié. Les séances arrivent 7 jours avant.</Muted>
      <Muted>Si MyWhoosh était ouvert, ferme-le complètement puis rouvre-le. Si la tuile Training Plans a un cadenas, le calendrier est bloqué (compte de moins de 18 ans) : vérifie ta date de naissance ou écris au support MyWhoosh.</Muted>
      <Button label="Ouvrir le site de MyWhoosh" variant="secondary" onPress={() => Linking.openURL(CONNECTIONS_URL)} />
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
    downloadOnWeb(name, xml, 'application/xml');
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

/** Partage Android (Drive, e-mail, Fichiers…) */
async function shareZwo(session: Session) {
  if (!(await shareTextFile(zwoFileName(session), toZwo(session), 'application/xml', 'Enregistrer la séance pour ton home trainer')))
    Alert.alert('Partage indisponible', "Ce téléphone ne permet pas de partager le fichier.");
}

/** Séance vélo sans blocs : la montre et le home trainer la recevraient vide, le coach peut la structurer */
export function BikeUnstructured({ session }: { session: Session }) {
  const { data } = useStore();
  return (
    <Card>
      <Title>Pas de blocs</Title>
      <Muted style={{ lineHeight: 18 }}>Sans blocs, {trainerName(data.profile) ?? 'ta montre'} la reçoit vide (0 TSS) et tu ne peux pas la lancer.</Muted>
      <Button
        label="Demander au coach de la structurer"
        variant="secondary"
        style={{ marginTop: 10 }}
        onPress={() =>
          router.push({
            pathname: '/coach',
            params: {
              prefill: `Structure ma séance vélo « ${session.title} » du ${session.date} (id=${session.id}) en blocs.`,
              t: String(Date.now()),
            },
          })
        }
      />
    </Card>
  );
}

/** Les blocs de la séance : durée, watts, consigne */
export function BikeSteps({ steps, ftp }: { steps: WorkoutStep[]; ftp: number }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {steps.map((s, i) => {
        const w1 = Math.round((s.pct / 100) * ftp);
        const w2 = s.pctEnd !== undefined ? Math.round((s.pctEnd / 100) * ftp) : undefined;
        const hard = (s.pct + (s.pctEnd ?? s.pct)) / 2 >= HARD_PCT;
        const note = [s.label, s.cadence ? `${s.cadence} tr/min` : ''].filter(Boolean).join(' · ');
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.line }}>
            <Big size={24} style={[{ width: 82 }, hard && { color: COLORS.accentText }]}>
              {stepDuration(s.min)}
            </Big>
            <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16, width: note ? 96 : undefined }}>
              {w2 !== undefined && w2 !== w1 ? `${Math.min(w1, w2)}-${Math.max(w1, w2)} W` : `${w1} W`}
            </Text>
            {note ? (
              <Text style={{ color: COLORS.muted, fontSize: 14, flex: 1 }} numberOfLines={2}>
                {note}
              </Text>
            ) : null}
          </View>
        );
      })}
      <Muted style={{ marginTop: 6 }}>
        {formatDuration(stepsMinutes(steps))} · sur ta FTP de {ftp} W
      </Muted>
    </View>
  );
}

/** Plan B : le fichier .zwo à importer à la main sur le site de MyWhoosh */
export function ZwoPlanB({ session: raw }: { session: Session }) {
  const live = useLive();
  // Le fichier part avec le texte rendu (watts et allures du moment)
  const session = { ...raw, description: live(raw.description) };
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <View style={{ gap: 4, paddingBottom: 12 }}>
      <Muted>Si la séance n'arrive pas toute seule : enregistre le fichier, puis sur le site de MyWhoosh, Workout Builder, My Workouts, Create New, Import Workout, et « Export to MyWhoosh ». Dans l'appli : Workout, puis Favorite Workouts.</Muted>
      <Button
        label="Enregistrer le fichier .zwo"
        variant="secondary"
        onPress={async () => {
          const msg = await saveZwo(session);
          if (msg) setSaved(msg);
        }}
      />
      {saved ? <Text style={{ color: COLORS.success, fontWeight: '700', fontSize: 14 }}>{saved}</Text> : null}
      <Button label="Ouvrir le Workout Builder" variant="ghost" onPress={() => Linking.openURL(BUILDER_URL)} />
      {Platform.OS !== 'web' ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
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
  );
}
