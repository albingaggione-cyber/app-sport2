import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BikeSteps, BikeUnstructured, MyWhooshHelp, MyWhooshPill, ZwoPlanB } from '../../components/BikeWorkout';
import { ClubChip, EFFORT, KeyBadge, toValidate } from '../../components/calendar/bits';
import { FondSeance, FONDS, fondDuSport, RoundIcon, TopBar, VoileHeure } from '../../components/Decor';
import { Appear, lessMotion, Moment } from '../../components/motion';
import { Relief } from '../../components/Relief';
import { RenfoCard } from '../../components/RenfoCard';
import { StrengthPanel } from '../../components/RenfoDeclare';
import { Big, Button, Card, COLORS, Field, fitTitle, glue, GroupLabel, Icon, Muted, Row, RpeGrid, Stats, Title } from '../../components/ui';
import { durText, kmText } from '../../lib/calendarStats';
import { addDays, formatShort, shortDayName, todayISO } from '../../lib/dates';
import { goBack } from '../../lib/nav';
import { effort, partLine } from '../../lib/relief';
import { parseKm, parseMin } from '../../lib/saisie';
import { sportInfo, trainerName } from '../../lib/sports';
import { liveText } from '../../lib/liveText';
import { sortSessions, useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';
import { Activity, Session } from '../../lib/types';

// Fiche d'une séance : ce qu'il faut faire en premier, les explications derrière une ligne à ouvrir.
export default function SessionDetail() {
  const { id, check } = useLocalSearchParams<{ id: string; check?: string }>();
  const { data, updateSession, deleteSession } = useStore();
  const session = data.sessions.find((s) => s.id === id);
  const [notes, setNotes] = useState(session?.notes ?? '');
  const [open, setOpen] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  useEffect(() => setNotes(session?.notes ?? ''), [session?.id]);
  // Séance validée à l'instant, sous les yeux de l'athlète : on remonte au titre et on marque le coup
  const page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const before = useRef(session?.status);
  const [just, setJust] = useState(false);
  useEffect(() => {
    const now = before.current === 'planned' && session?.status === 'done';
    before.current = session?.status;
    setJust(now);
    if (now) page.current?.scrollTo({ y: 0, animated: !lessMotion() });
  }, [session?.status]);

  if (!session) {
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 80 }}>
        <Muted>Cette séance n'existe plus.</Muted>
        <TopBar />
      </View>
    );
  }
  const today = todayISO();
  const sport = sportInfo(session.sport);
  const activity = session.activityId ? data.activities.find((a) => a.id === session.activityId) : undefined;
  const bikeSteps = session.sport === 'bike' && session.steps?.length ? session.steps : undefined;
  const planned = session.status === 'planned';
  const pending = toValidate(session, today);
  const edit = () => router.push({ pathname: '/session/edit', params: { id: session.id } });
  const meta = [
    sport.label,
    `${shortDayName(session.date)}. ${formatShort(session.date)}`,
    session.startTime,
  ]
    .filter(Boolean)
    .join(' · ');

  const done = session.status === 'done';
  const name = glue(session.title || sport.label);
  const segs = done ? null : effort(session);
  const k = Math.min(width / 390, 1.25);
  const room = (width - 40) * (session.sport === 'run' || session.sport === 'bike' ? 0.6 : 0.95);
  const top = insets.top + 60;
  const photo = session.sport === 'run' && !done ? FONDS.piste : fondDuSport(session.sport);
  const tomorrow = sortSessions(data.sessions).find((s) => s.date === addDays(today, 1) && s.status === 'planned');

  const confirmDelete = () =>
    Alert.alert('Supprimer la séance ?', session.title, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: () => {
          deleteSession(session.id);
          goBack();
        },
      },
    ]);

  // Lignes à ouvrir : explications et plans B, seulement quand elles servent
  const rows: { key: string; title: string; body: React.ReactNode }[] = [];
  if (bikeSteps && session.description)
    rows.push({ key: 'why', title: 'Pourquoi cette séance', body: <Text style={styles.body}>{liveText(session.description, data)}</Text> });
  if (bikeSteps && planned) {
    if (trainerName(data.profile) === 'MyWhoosh') rows.push({ key: 'mw', title: 'MyWhoosh ne la montre pas ?', body: <MyWhooshHelp /> });
    rows.push({ key: 'zwo', title: 'Plan B : fichier .zwo', body: <ZwoPlanB session={session} /> });
  }

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView ref={page} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: top, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <FondSeance source={photo} top={top} />

        <View style={{ minHeight: Math.round((segs ? 400 : done ? 290 : 250) * k) }}>
          <View style={{ width: room }}>
            <Text style={styles.meta}>{meta}</Text>
            {done ? (
              <>
                <Moment play={just} strong={session.key}>
                  <Big size={76} style={{ marginTop: 6 }}>
                    C'est fait.
                  </Big>
                </Moment>
                <Text style={[styles.meta, { marginTop: 10 }]}>{name}</Text>
                {session.date === today ? (
                  <Text style={[styles.meta, { color: COLORS.accentText }]}>Demain, {tomorrow ? tomorrow.title || sportInfo(tomorrow.sport).label.toLowerCase() : 'repos'}.</Text>
                ) : null}
              </>
            ) : (
              <Big size={fitTitle(name, room, Math.round(50 * k), 4)} style={{ marginTop: 6 }}>
                {name}
              </Big>
            )}
            <View style={styles.badges}>
              {session.key ? <KeyBadge /> : null}
              {session.source === 'club' ? <ClubChip /> : null}
              {session.source === 'club' && !done ? <Text style={styles.meta}>fait par les coachs</Text> : null}
            </View>
            {done ? null : (
              <>
                <Text style={styles.facts}>{[session.durationMin ? durText(session.durationMin) : '', session.distanceKm ? kmText(session.distanceKm) : ''].filter(Boolean).join(' · ')}</Text>
                {session.status === 'missed' ? (
                  <Text style={[styles.facts, { color: COLORS.muted }]}>Manquée</Text>
                ) : pending ? (
                  <Text style={[styles.facts, { color: COLORS.accentText }]}>À valider</Text>
                ) : session.intensity ? (
                  <Text style={[styles.facts, session.intensity === 'hard' && { color: COLORS.accentText }]}>{EFFORT[session.intensity]}</Text>
                ) : null}
              </>
            )}
          </View>
          {segs ? (
            <View style={styles.relief}>
              <Relief segs={segs} height={Math.round(150 * k)} grow />
            </View>
          ) : null}
        </View>
        <View style={{ height: 14 }} />
        {session.whyNotClub ? <Muted style={{ marginBottom: 12 }}>Hors club : {session.whyNotClub}</Muted> : null}
        {bikeSteps ? (
          <View style={{ marginBottom: 12 }}>
            <MyWhooshPill session={session} />
          </View>
        ) : null}

      {/* Juste après la séance, c'est la seule chose à faire */}
      {session.status === 'done' && (session.sport !== 'strength' || (session.activityId && !session.renfoResult)) ? (
        <>
          <GroupLabel>Ton ressenti</GroupLabel>
          <RpeGrid value={session.rpe} onChange={(rpe) => updateSession(session.id, { rpe })} />
        </>
      ) : null}
      {check && planned && !session.activityId ? <CheckCard session={session} /> : null}

      {bikeSteps ? <BikeSteps steps={bikeSteps} ftp={data.profile.ftpW} /> : null}
      {session.sport === 'bike' && !bikeSteps && planned && session.source !== 'club' ? <BikeUnstructured session={session} /> : null}
      {session.renfo ? <RenfoCard session={session} /> : null}
      {session.renfo && planned ? <Button label="Lancer la séance guidée" onPress={() => router.push(`/renfo/${session.id}`)} /> : null}
      {!bikeSteps && !session.renfo && session.description ? (
        <SessionText text={liveText(session.description, data)} />
      ) : null}

      {activity ? (
        <View style={{ marginTop: 6, marginBottom: 14 }}>
          <Muted style={{ marginBottom: 10 }}>Montre · {activity.name}</Muted>
          <Stats items={watchStats(activity)} />
        </View>
      ) : session.manualDistance ? (
        <Stats items={[{ value: session.manualDistance, label: 'faite sans montre' }, { value: durText(session.durationMin), label: 'durée' }]} style={{ marginTop: 6, marginBottom: 14 }} />
      ) : null}

      {rows.length ? (
        <View style={styles.group}>
          {rows.map((r, i) => (
            <View key={r.key} style={i ? styles.sep : undefined}>
              <Pressable
                onPress={() => setOpen(open === r.key ? null : r.key)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open === r.key }}
                style={styles.row}
              >
                <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16, flex: 1 }}>{r.title}</Text>
                <View style={{ transform: [{ rotate: open === r.key ? '90deg' : '0deg' }] }}>
                  <Icon name="chevronRight" size={18} color={COLORS.muted} />
                </View>
              </Pressable>
              {open === r.key ? <Appear from={-8}>{r.body}</Appear> : null}
            </View>
          ))}
        </View>
      ) : null}

      {planned ? (
        <View style={styles.sep}>
          <Row
            title="Demander au coach"
            onPress={() =>
              router.push({ pathname: '/coach', params: { prefill: `Ma séance « ${name} » du ${formatShort(session.date)} : `, t: String(Date.now()) } })
            }
          />
        </View>
      ) : null}

      {session.sport === 'strength' ? <StrengthPanel session={session} /> : null}

      {!planned ? (
        <>
          <GroupLabel>{session.status === 'missed' ? 'Pourquoi' : 'Ta note'}</GroupLabel>
          <Field
            label={session.status === 'missed' ? 'Facultatif' : 'Sensations, watts, allures…'}
            value={notes}
            onChangeText={setNotes}
            onBlur={() => updateSession(session.id, { notes })}
            multiline
            placeholder={session.status === 'missed' ? 'Ex : malade, travail, fatigue' : 'Ex : jambes lourdes, FC haute pour 250 W'}
          />
          {!session.activityId ? (
            <Button
              label={session.status === 'missed' ? 'Annuler « manquée »' : 'Annuler « faite »'}
              variant="secondary"
              onPress={() => updateSession(session.id, undoStatus(session))}
            />
          ) : null}
        </>
      ) : session.sport !== 'strength' && !check ? (
        <DoneForm session={session} onOpen={() => page.current?.scrollToEnd({ animated: !lessMotion() })} />
      ) : null}
      {planned ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          {session.date <= today ? <Button label="Manquée" variant="secondary" style={{ flex: 1 }} onPress={() => updateSession(session.id, { status: 'missed' })} /> : null}
          <Button label="Déplacer" variant="secondary" style={{ flex: 1 }} onPress={edit} />
        </View>
      ) : null}

      <Pressable onPress={confirmDelete} accessibilityRole="button" style={styles.remove}>
        <Icon name="trash" size={18} color={COLORS.muted} />
        <Text style={{ color: COLORS.muted, fontWeight: '600', fontSize: 15 }}>Supprimer la séance</Text>
      </Pressable>
      </ScrollView>
      <VoileHeure />
      <TopBar right={<RoundIcon name="pencil" label="Modifier la séance" onPress={edit} />} />
    </View>
  );
}

/** Ce que la montre a mesuré, le plus parlant d'abord */
function watchStats(a: Activity) {
  const pace = a.paceSec ? `${Math.floor(a.paceSec / 60)}'${String(a.paceSec % 60).padStart(2, '0')}` : '';
  return [
    a.distanceKm ? { value: String(a.distanceKm).replace('.', ','), label: 'km' } : null,
    { value: durText(a.durationMin), label: 'durée' },
    pace ? { value: pace, label: a.sport === 'swim' ? 'aux 100 m' : 'au km' } : null,
    a.sport === 'bike' && a.avgW ? { value: `${a.avgW} W`, label: 'en moyenne' } : null,
    a.sport === 'bike' && a.avgW && a.np ? { value: `${a.np} W`, label: 'normalisés (NP)' } : null,
    a.avgHr ? { value: String(a.avgHr), label: 'cœur moyen' } : null,
    a.load ? { value: String(a.load), label: 'charge' } : null,
  ].filter((x) => x !== null);
}

/** Contenu d'une séance, une ligne par partie : le nombre en grand à gauche, l'orange pour le cœur de la séance */
function SessionText({ text }: { text: string }) {
  const parts = text.split('\n').filter((l) => l.trim()).map(partLine);
  return (
    <View style={{ marginBottom: 12 }}>
      {parts.map((p, i) => {
        const main = p.big?.includes('×');
        // La suite d'une ligne sans nombre ni partie reste du texte simple
        if (!p.big)
          return (
            <Text key={i} selectable style={[styles.body, (p.head || !i) && styles.sepTop]}>
              {p.head ? <Text style={{ color: COLORS.text, fontWeight: '700' }}>{p.head}  </Text> : null}
              {p.text}
            </Text>
          );
        const cut = p.head ? 0 : p.text.search(/[,(.]/);
        const first = p.head ?? (cut < 0 ? p.text : p.text.slice(0, cut));
        const rest = p.head ? p.text : cut < 0 ? '' : p.text.slice(cut).replace(/^[,.\s]+/, '');
        return (
          <View key={i} style={[styles.part, styles.sepTop]}>
            <Big size={(p.big.length > 9 ? 24 : 30)} style={[{ width: 118 }, main && { color: COLORS.accentText }]}>
              {p.big}
            </Big>
            <View style={{ flex: 1 }}>
              {first ? (
                <Text selectable style={{ color: COLORS.text, fontSize: 16, lineHeight: 21, fontWeight: '700' }}>
                  {first}
                </Text>
              ) : null}
              {rest ? (
                <Text selectable style={{ color: COLORS.muted, fontSize: 15, lineHeight: 21 }}>
                  {rest}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Remet une séance validée ou manquée par erreur comme avant : à faire, durée et distance d'origine */
export function undoStatus(s: Session): Partial<Session> {
  return {
    status: 'planned',
    durationMin: s.before?.durationMin ?? s.durationMin,
    manualDistance: s.before ? s.before.manualDistance : s.manualDistance,
    rpe: undefined,
    before: undefined,
  };
}

/**
 * « Je l'ai faite » à tout moment, même avant l'heure prévue ou sans notification.
 * Kilomètres facultatifs ; sans durée, on garde la durée prévue du créneau.
 */
function DoneForm({ session, open: startOpen = false, onOpen }: { session: Session; open?: boolean; onOpen?: () => void }) {
  const { updateSession } = useStore();
  const [open, setOpen] = useState(startOpen);
  const [km, setKm] = useState('');
  const [min, setMin] = useState('');
  const kmVal = parseKm(km, session.sport);
  const minVal = parseMin(min);
  const bad = (km.trim() && kmVal === null) || (min.trim() && minVal === null);
  if (!open) return <Button label="Je l'ai faite" variant={session.date > todayISO() ? 'secondary' : 'primary'} onPress={() => setOpen(true)} />;
  const save = () =>
    updateSession(session.id, {
      status: 'done',
      before: { durationMin: session.durationMin, manualDistance: session.manualDistance },
      durationMin: minVal ?? session.durationMin,
      ...(kmVal !== null ? { manualDistance: kmText(kmVal) } : {}),
    });
  return (
    // Ouvert sous le bas de l'écran, il passerait inaperçu : l'appelant l'amène à la vue
    <View onLayout={onOpen}>
      <Card>
        <Title>Je l'ai faite</Title>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field
              label={session.sport === 'swim' ? 'Distance (km ou m)' : 'Kilomètres'}
              value={km}
              onChangeText={setKm}
              keyboardType="decimal-pad"
              placeholder={session.distanceKm ? kmText(session.distanceKm) : 'facultatif'}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Durée"
              value={min}
              onChangeText={setMin}
              keyboardType="numbers-and-punctuation"
              placeholder={session.durationMin ? `${durText(session.durationMin)} (prévue)` : 'en min'}
            />
          </View>
        </View>
        {bad ? <Muted style={{ color: COLORS.danger, marginTop: -4, marginBottom: 8 }}>Ex : 8,5 pour les km, 45 ou 1h30 pour la durée.</Muted> : null}
        <Button label="Valider" disabled={!!bad} onPress={save} />
      </Card>
    </View>
  );
}

/** « Faite ? » : réponse à la notification envoyée quand aucune activité n'est arrivée */
function CheckCard({ session }: { session: Session }) {
  const sync = useSync();
  const { updateSession } = useStore();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.accent }}>
      <Title>Faite ?</Title>
      <Muted style={{ marginBottom: 10 }}>Rien reçu de ta montre pour cette séance.</Muted>
      {sync.connected ? (
        <Button
          label={sync.syncing ? 'Synchronisation…' : 'Faire la synchro'}
          variant="secondary"
          disabled={sync.syncing}
          onPress={async () => {
            const next = await sync.syncNow();
            const s = next?.sessions.find((x) => x.id === session.id);
            setMsg(s?.activityId ? null : 'Toujours rien reçu de la montre.');
          }}
        />
      ) : null}
      {msg ? <Muted style={{ marginBottom: 8 }}>{msg}</Muted> : null}
      <DoneForm session={session} open />
      <Button label="Non, pas faite" variant="ghost" onPress={() => updateSession(session.id, { status: 'missed' })} />
    </Card>
  );
}

const styles = StyleSheet.create({
  meta: { color: COLORS.text, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 12, marginBottom: 8, marginLeft: 3 },
  facts: { color: COLORS.text, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  relief: { position: 'absolute', left: -20, right: -20, bottom: 0 },
  body: { color: COLORS.textSoft, fontSize: 16, lineHeight: 23, paddingBottom: 10 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 10 },
  sepTop: { borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10 },
  group: { marginBottom: 12 },
  sep: { borderTopWidth: 1, borderTopColor: COLORS.line },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  remove: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, marginTop: 14 },
});
