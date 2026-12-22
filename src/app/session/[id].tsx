import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BikeSteps, BikeUnstructured, MyWhooshHelp, MyWhooshPill, ZwoPlanB } from '../../components/BikeWorkout';
import { ClubChip, KeyBadge, toValidate } from '../../components/calendar/bits';
import { RenfoCard } from '../../components/RenfoCard';
import { StrengthPanel } from '../../components/RenfoDeclare';
import { Button, Card, COLORS, Field, FONT_TITLE, Icon, Muted, SportBadge } from '../../components/ui';
import { durText, kmText } from '../../lib/calendarStats';
import { formatShort, shortDayName, todayISO } from '../../lib/dates';
import { activityLine } from '../../lib/forme';
import { INTENSITY_FR, sportInfo, trainerName } from '../../lib/sports';
import { liveText } from '../../lib/liveText';
import { useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';
import { Session } from '../../lib/types';

// Fiche d'une séance : ce qu'il faut faire en premier, les explications derrière une ligne à ouvrir.
export default function SessionDetail() {
  const { id, check } = useLocalSearchParams<{ id: string; check?: string }>();
  const { data, updateSession, deleteSession } = useStore();
  const session = data.sessions.find((s) => s.id === id);
  const [notes, setNotes] = useState(session?.notes ?? '');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => setNotes(session?.notes ?? ''), [session?.id]);

  if (!session) {
    return (
      <View style={{ padding: 24 }}>
        <Muted>Cette séance n'existe plus.</Muted>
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
    session.durationMin ? durText(session.durationMin) : '',
    session.distanceKm ? kmText(session.distanceKm) : '',
    session.intensity ? INTENSITY_FR[session.intensity] : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const confirmDelete = () =>
    Alert.alert('Supprimer la séance ?', session.title, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: () => {
          deleteSession(session.id);
          router.back();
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
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title: 'Séance',
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={edit} hitSlop={10} accessibilityLabel="Modifier la séance" style={{ padding: 6 }}>
              <Icon name="pencil" size={20} color={COLORS.textSoft} />
            </Pressable>
          ),
        }}
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <SportBadge sport={session.sport} size={34} />
        <Text style={{ color: COLORS.muted, fontSize: 13, flex: 1 }}>{meta}</Text>
      </View>
      <Text style={[styles.title, session.status === 'missed' && { textDecorationLine: 'line-through', color: COLORS.muted }]}>{session.title || sport.label}</Text>
      {session.whyNotClub ? <Muted>Hors club : {session.whyNotClub}</Muted> : null}
      <View style={styles.badges}>
        {session.key ? <KeyBadge /> : null}
        {session.source === 'club' ? <ClubChip /> : null}
        {session.status === 'done' ? (
          <View style={styles.state}>
            <Icon name="check" size={13} color={COLORS.success} stroke={3} />
            <Text style={{ color: COLORS.success, fontWeight: '700', fontSize: 12 }}>Faite</Text>
          </View>
        ) : session.status === 'missed' ? (
          <View style={styles.state}>
            <Text style={{ color: COLORS.muted, fontWeight: '700', fontSize: 12 }}>Manquée</Text>
          </View>
        ) : pending ? (
          <View style={[styles.state, { backgroundColor: '#3B2C40', borderColor: '#3B2C40' }]}>
            <Text style={{ color: COLORS.warning, fontWeight: '700', fontSize: 12 }}>À valider</Text>
          </View>
        ) : null}
        {bikeSteps ? <MyWhooshPill session={session} /> : null}
      </View>

      {check && planned && !session.activityId ? <CheckCard session={session} /> : null}

      {bikeSteps ? <BikeSteps steps={bikeSteps} ftp={data.profile.ftpW} /> : null}
      {session.sport === 'bike' && !bikeSteps && planned && session.source !== 'club' ? <BikeUnstructured session={session} /> : null}
      {session.renfo ? <RenfoCard session={session} /> : null}
      {session.renfo && planned ? <Button label="Lancer la séance guidée" onPress={() => router.push(`/renfo/${session.id}`)} /> : null}
      {!bikeSteps && !session.renfo && session.description ? (
        <Card>
          <SessionText text={liveText(session.description, data)} />
        </Card>
      ) : null}

      {activity || session.manualDistance ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name={activity ? 'watch' : 'check'} color={COLORS.success} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: COLORS.text, fontWeight: '700', marginBottom: 2 }}>{activity ? `Montre · ${activity.name}` : 'Faite sans montre'}</Text>
            <Muted style={{ lineHeight: 19 }}>{activity ? activityLine(activity) : session.manualDistance}</Muted>
          </View>
        </Card>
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
                <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 15, flex: 1 }}>{r.title}</Text>
                <View style={{ transform: [{ rotate: open === r.key ? '90deg' : '0deg' }] }}>
                  <Icon name="chevronRight" size={18} color={COLORS.muted} />
                </View>
              </Pressable>
              {open === r.key ? r.body : null}
            </View>
          ))}
        </View>
      ) : null}

      {session.sport === 'strength' ? <StrengthPanel session={session} /> : null}

      {session.status === 'done' && (session.sport !== 'strength' || (session.activityId && !session.renfoResult)) ? (
        <Card>
          <Text style={styles.cardTitle}>Ressenti</Text>
          <RpeScale value={session.rpe} onChange={(rpe) => updateSession(session.id, { rpe })} />
        </Card>
      ) : null}

      {session.status !== 'planned' ? (
        <Card>
          {!session.activityId ? (
            <Button
              label={session.status === 'missed' ? 'Annuler « manquée »' : 'Annuler « faite »'}
              variant="secondary"
              style={{ marginBottom: 12 }}
              onPress={() => updateSession(session.id, undoStatus(session))}
            />
          ) : null}
          <Field
            label={session.status === 'missed' ? 'Pourquoi (facultatif)' : 'Commentaire (sensations, watts, allures, FC…)'}
            value={notes}
            onChangeText={setNotes}
            onBlur={() => updateSession(session.id, { notes })}
            multiline
            placeholder={session.status === 'missed' ? 'Ex : malade, travail, fatigue' : 'Ex : jambes lourdes, FC haute pour 250 W'}
          />
        </Card>
      ) : session.sport !== 'strength' ? (
        <View style={{ marginTop: 4 }}>
          {!check ? <DoneForm session={session} /> : null}
          {session.date <= today ? <Button label="Manquée" variant="ghost" onPress={() => updateSession(session.id, { status: 'missed' })} /> : null}
        </View>
      ) : session.date <= today ? (
        <Button label="Manquée" variant="ghost" onPress={() => updateSession(session.id, { status: 'missed' })} />
      ) : null}

      <Pressable onPress={confirmDelete} accessibilityRole="button" style={styles.remove}>
        <Icon name="trash" size={16} color={COLORS.muted} />
        <Text style={{ color: COLORS.muted, fontWeight: '600', fontSize: 13 }}>Supprimer la séance</Text>
      </Pressable>
    </ScrollView>
  );
}

const PART = /^\s*(ech(?:auf(?:fement)?)?|échauffement|échauf|corps(?: de (?:la )?séance)?|rac|retour au calme|récup(?:ération)?|pré-?série|série|éducatifs?|technique|plaques|palmes)(?=[\s:.]|$)\s*[:.]?/i;

/** Contenu d'une séance : chaque partie (échauffement, corps, retour au calme) ressort, pour la lire au bord du bassin */
function SessionText({ text }: { text: string }) {
  return (
    <View style={{ gap: 3 }}>
      {text.split('\n').map((line, i) => {
        const head = line.match(PART)?.[0];
        return (
          <Text key={i} selectable style={[styles.body, { paddingBottom: 0 }, head && i > 0 ? { marginTop: 10 } : null]}>
            {head ? <Text style={{ color: COLORS.text, fontWeight: '800' }}>{head}</Text> : null}
            {head ? line.slice(head.length) : line}
          </Text>
        );
      })}
    </View>
  );
}

/** Ressenti de 1 (facile) à 10 (à bloc), couleur du vert au rouge */
function RpeScale({ value, onChange }: { value?: number; onChange: (n: number) => void }) {
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const c = n <= 3 ? COLORS.success : n <= 6 ? '#FDE047' : COLORS.danger;
          const sel = value === n;
          return (
            <Pressable
              key={n}
              onPress={() => onChange(n)}
              accessibilityRole="button"
              accessibilityLabel={`Ressenti ${n} sur 10`}
              accessibilityState={{ selected: sel }}
              style={[styles.rpe, { borderColor: c + (sel ? '' : '80') }, sel && { backgroundColor: c }]}
            >
              <Text style={{ color: sel ? COLORS.onAccent : c, fontWeight: '800', fontSize: 14 }}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Muted style={{ fontSize: 12 }}>facile</Muted>
        <Muted style={{ fontSize: 12 }}>à bloc</Muted>
      </View>
    </>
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

/** « 5,2 » → 5,2 km ; en natation, « 2500 » → 2,5 km (un nombre au-delà de 20 se lit en mètres) */
export function parseKm(text: string, sport: Session['sport']): number | null {
  const m = text.trim().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(km|m)?$/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!v) return null;
  if (m[2]?.toLowerCase() === 'm' || (!m[2] && sport === 'swim' && v > 20)) return v / 1000;
  return v;
}

/** « 45 », « 1h30 », « 1:30 » → minutes */
export function parseMin(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const hm = t.match(/^(\d{1,2})\s*[h:]\s*(\d{1,2})?$/);
  if (hm) return +hm[1] * 60 + (hm[2] ? +hm[2] : 0);
  const n = t.match(/^(\d{1,3})\s*(min)?$/);
  return n ? +n[1] : null;
}

/**
 * « Je l'ai faite » à tout moment, même avant l'heure prévue ou sans notification.
 * Kilomètres facultatifs ; sans durée, on garde la durée prévue du créneau.
 */
function DoneForm({ session, open: startOpen = false }: { session: Session; open?: boolean }) {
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
    <Card>
      <Text style={styles.cardTitle}>Je l'ai faite</Text>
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
  );
}

/** « Faite ? » : réponse à la notification envoyée quand aucune activité n'est arrivée */
function CheckCard({ session }: { session: Session }) {
  const sync = useSync();
  const { updateSession } = useStore();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.accent }}>
      <Text style={styles.cardTitle}>Faite ?</Text>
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
  title: { color: COLORS.text, fontSize: 36, lineHeight: 40, marginTop: 4, textTransform: 'uppercase', ...FONT_TITLE },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4, marginBottom: 14 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  body: { color: COLORS.textSoft, fontSize: 15, lineHeight: 22, paddingBottom: 12 },
  group: { backgroundColor: COLORS.card, borderRadius: 16, paddingHorizontal: 14, marginBottom: 12 },
  sep: { borderTopWidth: 1, borderTopColor: COLORS.line },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  cardTitle: { color: COLORS.text, fontSize: 21, lineHeight: 24, marginBottom: 10, ...FONT_TITLE },
  rpe: { flex: 1, aspectRatio: 0.8, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  remove: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, marginTop: 8 },
});
