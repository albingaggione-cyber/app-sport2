import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, formatShort, todayISO } from '../lib/dates';
import { FATIGUE_LABEL, FatigueZone } from '../lib/renfo/exercises';
import { buildSteps, describeResult, estimateMin, fatigueOf, renfoLoad } from '../lib/renfo/plan';
import { RENFO_TEMPLATES } from '../lib/renfo/templates';
import { newId, useStore } from '../lib/store';
import { RENFO_FREE, RenfoResult, Session } from '../lib/types';
import { useSendRenfo } from './RenfoEnd';
import { Button, Card, Chip, COLORS, Field, Muted, Title } from './ui';

const ZONES: FatigueZone[] = ['jambes', 'haut', 'gainage', 'impacts'];

export const ICU_TEXT = {
  sent: 'Envoyée sur Intervals.icu.',
  watch: 'Déjà sur Intervals.icu grâce à ta montre : pas d’envoi en double.',
  failed: "Pas encore sur Intervals.icu : l'envoi a échoué.",
};

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * « Je l'ai faite autrement » : une séance de renfo faite hors de l'app (vidéo, salle, club),
 * déclarée après coup. Elle compte comme une séance faite pour le coach et part sur Intervals.icu.
 * Sans séance, elle crée une séance faite qui n'était pas prévue.
 */
export function RenfoDeclare({ session, onSaved }: { session?: Session; onSaved: (msg: string, saved: Session) => void }) {
  const { updateSession, addSessions } = useStore();
  const send = useSendRenfo();
  const today = todayISO();
  const yesterday = addDays(today, -1);
  const planned = session && session.date < today && session.date !== yesterday ? session.date : null;
  const [day, setDay] = useState(session && session.date <= today ? session.date : today);
  const [minutes, setMinutes] = useState(String(session?.durationMin || 30));
  const [rpe, setRpe] = useState<number | null>(session?.rpe ?? null);
  const [zones, setZones] = useState<FatigueZone[]>(() => (session?.renfo ? fatigueOf(buildSteps(session.renfo)) : []));
  const [what, setWhat] = useState('');
  const [busy, setBusy] = useState(false);

  const min = Math.round(Number(minutes.replace(',', '.')));
  const okMin = Number.isFinite(min) && min >= 5 && min <= 240;
  const load = okMin && rpe ? renfoLoad(min, rpe) : 0;
  const toggle = (z: FatigueZone) => setZones((zs) => (zs.includes(z) ? zs.filter((x) => x !== z) : [...zs, z]));

  const save = async () => {
    if (!okMin || !rpe || busy) return;
    setBusy(true);
    // Heure de début : celle prévue si elle est connue, sinon on la déduit (aujourd'hui : il y a « durée » minutes)
    let start: Date;
    if (session?.startTime && day === session.date) start = new Date(`${day}T${session.startTime}:00`);
    else if (day === today) start = new Date(Date.now() - min * 60000);
    else start = new Date(`${day}T${session?.startTime || '18:00'}:00`);
    const done = new Date(start.getTime() + min * 60000);
    const result: RenfoResult = {
      doneAt: done.toISOString(),
      startedAt: start.toISOString(),
      activeMin: min,
      workDone: 0,
      workTotal: 0,
      fatigue: zones,
      load,
      declared: true,
      ...(what.trim() ? { what: what.trim() } : {}),
    };
    const patch = { status: 'done' as const, rpe, durationMin: min, renfoResult: result, date: day, startTime: hhmm(start) };
    let saved: Session;
    if (session) {
      saved = { ...session, ...patch };
      updateSession(session.id, patch);
    } else {
      const title = what.trim() ? (what.trim().length > 40 ? what.trim().slice(0, 38) + '…' : what.trim()) : 'Renfo';
      saved = { id: newId('renfo'), sport: 'strength', source: 'perso', title, description: what.trim(), ...patch };
      addSessions([saved]);
    }
    const msg = await send(saved, result, rpe);
    setBusy(false);
    onSaved(msg, saved);
  };

  const days = [today, yesterday, ...(planned ? [planned] : [])];
  return (
    <View>
      <Muted style={{ marginBottom: 6 }}>Quand ?</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {days.map((d) => (
          <Chip key={d} label={d === today ? "Aujourd'hui" : d === yesterday ? 'Hier' : formatShort(d)} selected={day === d} onPress={() => setDay(d)} />
        ))}
      </View>
      <View style={{ marginTop: 10 }}>
        <Field label="Durée de la séance (min, pauses comprises)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
      </View>
      <Field label="Ce que tu as fait (facultatif)" value={what} onChangeText={setWhat} placeholder="Ex : vidéo YouTube gainage, PPG du club" />
      <Muted style={{ marginBottom: 6 }}>Ce que tu as travaillé (touche d'abord le principal) :</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {ZONES.map((z) => (
          <Chip key={z} label={FATIGUE_LABEL[z].replace(/^./, (c) => c.toUpperCase())} selected={zones.includes(z)} color={COLORS.muscle} onPress={() => toggle(z)} />
        ))}
      </View>
      <Muted style={{ marginTop: 10, marginBottom: 6 }}>Ressenti sur toute la séance (1 = très facile, 10 = à bloc) :</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <Chip key={n} label={String(n)} selected={rpe === n} color={n <= 3 ? COLORS.success : n <= 6 ? COLORS.warning : COLORS.danger} onPress={() => setRpe(n)} />
        ))}
      </View>
      {load ? (
        <Muted style={{ marginTop: 8, lineHeight: 19 }}>
          Charge estimée : <Text style={{ color: COLORS.accentText, fontWeight: '800' }}>{load}</Text> ({min} min à {rpe}/10).
        </Muted>
      ) : null}
      <Button
        label={busy ? 'Enregistrement…' : 'Enregistrer la séance'}
        disabled={!okMin || !rpe || busy}
        onPress={save}
        style={{ marginTop: 12 }}
      />
      {!okMin ? <Muted style={{ textAlign: 'center' }}>Indique une durée entre 5 et 240 min.</Muted> : !rpe ? <Muted style={{ textAlign: 'center' }}>Choisis ton ressenti pour enregistrer.</Muted> : null}
    </View>
  );
}

/** Bilan d'une séance de renfo faite (avec le lecteur ou déclarée), avec l'état de l'envoi à Intervals.icu */
export function RenfoResultBox({ session, msg: savedMsg }: { session: Session; msg?: string | null }) {
  const r = session.renfoResult!;
  const send = useSendRenfo();
  const [retryMsg, setMsg] = useState<string | null>(null);
  const msg = retryMsg ?? savedMsg;
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ marginTop: 14, backgroundColor: COLORS.cardAlt, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: COLORS.success, fontWeight: '700' }}>{r.declared ? "Faite hors de l'app" : 'Faite avec le lecteur'}</Text>
      <Muted style={{ marginTop: 2, lineHeight: 18 }}>
        {describeResult(r)}
        {session.rpe ? `, ressenti ${session.rpe}/10` : ''}
      </Muted>
      {r.icu ? <Muted style={{ marginTop: 4, color: r.icu === 'failed' ? COLORS.warning : COLORS.muted }}>{ICU_TEXT[r.icu]}</Muted> : null}
      {r.icu === 'failed' ? (
        <Button
          label={busy ? 'Envoi…' : 'Renvoyer à Intervals.icu'}
          variant="secondary"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            setMsg(await send(session, r, session.rpe ?? 5));
            setBusy(false);
          }}
        />
      ) : null}
      {msg ? <Muted style={{ marginTop: 4 }}>{msg}</Muted> : null}
    </View>
  );
}

/**
 * Dans le détail d'une séance de renfo : la remplacer par une séance type (elle reste la même séance
 * du calendrier, pas de doublon), dire qu'on l'a faite autrement, et le bilan d'une séance déclarée.
 */
export function StrengthPanel({ session }: { session: Session }) {
  const [declare, setDeclare] = useState(false);
  const [pick, setPick] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const r = session.renfoResult;
  if (r) return session.renfo ? null : <Card><Title>Renfo</Title><RenfoResultBox session={session} msg={msg} /></Card>;
  // Faite avec la montre : les données sont déjà là
  if (session.activityId) return null;
  const doneNoData = session.status === 'done';
  const open = declare || doneNoData;
  // Séance guidée encore à faire : le lecteur est l'option principale, « faite autrement » reste discret
  if (session.renfo && !open)
    return <Button label="Je l'ai faite autrement (vidéo, salle…)" variant="ghost" onPress={() => setDeclare(true)} />;
  return (
    <Card style={{ borderWidth: 1, borderColor: COLORS.muscle }}>
      {!session.renfo && !doneNoData ? (
        <>
          <Title>{session.libre ? 'Séance libre' : "Pas d'exercices guidés"}</Title>
          <Muted style={{ lineHeight: 19 }}>
            {session.libre
              ? `Tu choisis tes exercices : ${RENFO_FREE[session.libre]}. Une séance type est là si tu manques d'idées.`
              : session.source === 'club'
              ? "Séance du club : son contenu n'est pas connu."
              : 'Cette séance a été prévue sans la liste des exercices. Demande au coach de la préparer, ou fais une séance type à la place.'}
          </Muted>
          {pick ? (
            <View style={{ marginTop: 10 }}>
              {RENFO_TEMPLATES.map((t) => (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/renfo/[id]', params: { id: `tpl-${t.id}`, for: session.id } })}
                  style={({ pressed }) => ({ backgroundColor: COLORS.cardAlt, borderRadius: 12, padding: 12, marginBottom: 8, opacity: pressed ? 0.8 : 1 })}
                >
                  <Text style={{ color: COLORS.text, fontWeight: '700' }}>{t.title}</Text>
                  <Muted style={{ fontSize: 12 }}>
                    {t.summary} · environ {estimateMin(t.plan)} min
                  </Muted>
                </Pressable>
              ))}
            </View>
          ) : (
            <Button label="Faire une séance type à la place" onPress={() => setPick(true)} style={{ marginTop: 10 }} />
          )}
        </>
      ) : null}
      {open ? (
        <View style={{ marginTop: doneNoData ? 0 : 14 }}>
          <Title>{doneNoData ? 'Comment était cette séance ?' : "Je l'ai faite autrement"}</Title>
          <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
            Vidéo, salle, club… Indique la durée, le ressenti et ce que tu as travaillé : la séance compte dans ta charge, part sur Intervals.icu et le coach en tient compte.
          </Muted>
          <RenfoDeclare session={session} onSaved={(m) => setMsg(m)} />
        </View>
      ) : (
        <Button label="Je l'ai faite autrement" variant="secondary" onPress={() => setDeclare(true)} style={{ marginTop: 8 }} />
      )}
      {msg ? <Muted style={{ marginTop: 8 }}>{msg}</Muted> : null}
    </Card>
  );
}

