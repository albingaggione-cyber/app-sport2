import { useKeepAwake } from 'expo-keep-awake';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Platform, Pressable, ScrollView, Text, useWindowDimensions, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { TopBar } from '../../components/Decor';
import { FOND_MANNEQUIN, Mannequin } from '../../components/Mannequin';
import { Pop, Tap } from '../../components/motion';
import { RenfoEnd } from '../../components/RenfoEnd';
import { COLORS, FONT_TITLE, Icon, Muted } from '../../components/ui';
import { goBack } from '../../lib/nav';
import { GROUP_LABEL } from '../../lib/renfo/exercises';
import { buildSteps, effortLabel, estimateMin, PLACE_LABEL, Step, workSec } from '../../lib/renfo/plan';
import { elapsedInStep, finish, initPlayer, next, pause, play, PlayerEvent, PlayerState, prev, remainingSec, tick, upcomingCues } from '../../lib/renfo/player';
import { cancelRenfoCues, RenfoCue, scheduleRenfoCues } from '../../lib/notifications';
import { RENFO_TEMPLATES } from '../../lib/renfo/templates';
import { todayISO } from '../../lib/dates';
import { newId, useStore } from '../../lib/store';
import { Session } from '../../lib/types';

export default function RenfoScreen() {
  const { id, for: forId } = useLocalSearchParams<{ id: string; for?: string }>();
  const { data } = useStore();
  // Séance type : elle n'entre dans le calendrier qu'une fois validée. Lancée à la place d'une
  // séance prévue (for), elle reprend cette séance : pas de doublon dans le calendrier.
  const [draft] = useState<Session | undefined>(() => templateSession(id, data.sessions.find((s) => s.id === forId)));
  const session = draft ?? data.sessions.find((s) => s.id === id);
  if (!session?.renfo || !buildSteps(session.renfo).length) {
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: 110, backgroundColor: COLORS.bg }}>
        <Muted>Cette séance n'a pas de contenu guidé.</Muted>
        <TopBar />
      </View>
    );
  }
  return <Player session={session} />;
}

function templateSession(id?: string, planned?: Session): Session | undefined {
  const t = id?.startsWith('tpl-') ? RENFO_TEMPLATES.find((x) => `tpl-${x.id}` === id) : undefined;
  if (!t) return undefined;
  if (planned) return { ...planned, title: planned.title || t.title, durationMin: t.durationMin, renfo: t.plan };
  const now = new Date();
  return {
    id: newId('renfo'),
    date: todayISO(),
    startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    sport: 'strength',
    title: t.title,
    description: t.summary,
    durationMin: t.durationMin,
    source: 'perso',
    status: 'planned',
    renfo: t.plan,
  };
}

const mmss = (s: number) => {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

/** Consignes toujours visibles : remarque du coach, charge, version, rythme du jour, placement, à éviter */
const ESSENTIAL_CUES = new Set(['n', 'l', 'v', 't', 'p', 'e']);

function signal(events: PlayerEvent[]) {
  if (events.includes('finish')) Vibration.vibrate([0, 400, 200, 400]);
  else if (events.includes('step')) Vibration.vibrate(350);
  else if (events.includes('count')) Vibration.vibrate(60);
}

function confirmQuit(onQuit: () => void) {
  const msg = 'La séance en cours ne sera pas enregistrée.';
  if (Platform.OS === 'web') {
    if (window.confirm(`Quitter la séance ? ${msg}`)) onQuit();
    return;
  }
  Alert.alert('Quitter la séance ?', msg, [
    { text: 'Continuer', style: 'cancel' },
    { text: 'Quitter', style: 'destructive', onPress: onQuit },
  ]);
}

const REST_LABEL: Record<NonNullable<Step['rest']>, string> = {
  item: 'REPOS',
  side: 'CHANGE DE CÔTÉ',
  round: 'RÉCUP ENTRE LES TOURS',
  block: 'AVANT LE BLOC SUIVANT',
};

function Player({ session }: { session: Session }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const plan = session.renfo!;
  const steps = useMemo(() => buildSteps(plan), [plan]);
  const [st, setSt] = useState<PlayerState>(() => initPlayer(steps));
  const [now, setNow] = useState(Date.now());
  // Consignes secondaires (ressenti, rythme habituel, intensité) repliées : on lit l'essentiel pendant l'effort
  const [moreCues, setMoreCues] = useState(false);
  const stRef = useRef(st);
  const apply = useCallback((s: PlayerState) => {
    stRef.current = s;
    setSt(s);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    if (!st.running) return;
    const h = setInterval(() => {
      const t = Date.now();
      const r = tick(stRef.current, steps, t);
      if (r.events.length) signal(r.events);
      stRef.current = r.state;
      setSt(r.state);
      setNow(t);
    }, 200);
    return () => clearInterval(h);
  }, [st.running, steps]);

  // Écran verrouillé ou app en arrière-plan : le minuteur JS s'arrête, des notifications prennent le relais
  // (son et vibration à chaque changement d'étape). Elles sont retirées au retour dans l'app.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        cancelRenfoCues().catch(() => {});
        return;
      }
      const cues: RenfoCue[] = upcomingCues(stRef.current, steps, Date.now()).map((c) =>
        c.finish
          ? { at: c.at, title: 'Séance terminée', body: 'Reviens dans AT coach pour le bilan.' }
          : c.step!.kind === 'work'
            ? { at: c.at, title: `C'est parti : ${c.step!.ex.name}`, body: `${effortLabel(c.step!.item, c.step!.ex)}${c.step!.sec ? '' : ", puis « Fait » dans l'app"}` }
            : { at: c.at, title: `Repos ${c.step!.sec ?? ''} s`.trim(), body: 'Respire et mets-toi en place.' },
      );
      scheduleRenfoCues(cues).catch(() => {});
    });
    return () => {
      sub.remove();
      cancelRenfoCues().catch(() => {});
    };
  }, [steps]);

  const started = st.startedAt !== undefined;
  const quit = useCallback(() => {
    if (!started || stRef.current.done) return goBack();
    confirmQuit(goBack);
  }, [started]);

  // « Terminer » arrête la séance : une question avant, sauf si presque tout est fait
  const end = () => {
    const stop = () => apply(finish(stRef.current, steps, Date.now()));
    if (stRef.current.i >= steps.length - 2) return stop();
    Alert.alert('Terminer maintenant ?', 'Ce que tu as déjà fait est compté.', [
      { text: 'Continuer', style: 'cancel' },
      { text: 'Terminer', onPress: stop },
    ]);
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!started || stRef.current.done) return false;
      quit();
      return true;
    });
    return () => sub.remove();
  }, [started, quit]);

  if (st.done) return <RenfoEnd session={session} steps={steps} state={st} topInset={insets.top} />;

  const step = steps[st.i];
  const work = step.kind === 'work';
  // Pendant un repos, on montre l'exo qui arrive
  const shown = work ? step : steps.slice(st.i + 1).find((s) => s.kind === 'work') ?? step;
  const ex = shown.ex;
  const item = shown.item;
  const phaseColor = work ? COLORS.accent : COLORS.info;
  const reps = work && !step.sec;
  const elapsed = elapsedInStep(st, steps, now);
  const timer = reps ? mmss(elapsed) : mmss(st.left);
  const pct = step.sec ? Math.min(100, Math.max(0, 100 * (1 - st.left / step.sec))) : 0;
  const left = remainingSec(st, steps, now, workSec);
  const figW = Math.min(width - 32, 420);
  const block = plan.blocks[shown.block];

  const nextWork = steps.slice(st.i + 1).find((s) => s.kind === 'work');
  let nextLine = 'Dernier exo de la séance';
  if (work && st.i < steps.length - 1) {
    const nx = steps[st.i + 1];
    const after = nextWork ? (nextWork.ex.id === step.ex.id && nextWork.side === 2 ? 'l’autre côté' : nextWork.ex.name) : '';
    nextLine =
      nx.kind === 'rest'
        ? `Ensuite : ${nx.rest === 'round' ? `récup ${nx.sec} s avant le tour ${nx.round + 1}` : nx.rest === 'block' ? `${nx.sec} s avant le bloc suivant` : nx.rest === 'side' ? 'change de côté' : `repos ${nx.sec} s`}${after ? `, puis ${after}` : ''}`
        : `Ensuite : ${after}`;
  } else if (!work) nextLine = step.rest === 'side' ? 'Change de côté et remets-toi en place.' : 'Respire, secoue les jambes et mets-toi en place.';

  const cues: { key: string; label: string; text: string; color: string; icon: string }[] = [
    { key: 'p', label: 'Placement', text: ex.placement, color: COLORS.accentText, icon: '+' },
    { key: 'r', label: 'Ressenti', text: ex.ressenti, color: COLORS.muscle, icon: '~' },
    { key: 'd', label: item.tempo ? 'Mouvement' : 'Rythme', text: ex.dynamique, color: COLORS.info, icon: '»' },
  ];
  // Rythme demandé par le coach pour cette séance : il passe avant le rythme habituel de la bibliothèque
  if (item.tempo) cues.splice(2, 0, { key: 't', label: 'Rythme du jour', text: item.tempo, color: COLORS.info, icon: '»' });
  if (item.rpe) cues.push({ key: 'i', label: 'Intensité', text: intensityText(item.rpe, ex.hold), color: COLORS.warning, icon: '%' });
  cues.push({ key: 'e', label: 'À éviter', text: ex.eviter, color: COLORS.danger, icon: '!' });
  if (item.variant) cues.unshift({ key: 'v', label: item.variant === 'facile' ? 'Version plus facile' : 'Version plus dure', text: item.variant === 'facile' ? ex.easier : ex.harder, color: COLORS.text, icon: '↕' });
  if (item.load) cues.unshift({ key: 'l', label: 'Charge', text: item.load, color: COLORS.text, icon: 'kg' });
  if (item.note) cues.unshift({ key: 'n', label: 'Coach', text: item.note, color: COLORS.accentText, icon: '★' });

  const mainLabel = !started ? 'Démarrer' : reps && st.running ? 'Fait' : st.running ? 'Pause' : 'Reprendre';
  const onMain = () => {
    const t = Date.now();
    if (!st.running) return apply(play(stRef.current, steps, t));
    if (reps) {
      const n = next(stRef.current, steps, t);
      signal(n.done ? ['finish'] : ['step']);
      return apply(n);
    }
    apply(pause(stRef.current, steps, t));
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12, paddingHorizontal: 16 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
        <RoundButton label="Quitter" onPress={quit}>
          <Icon name="x" size={20} />
        </RoundButton>
        <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
          <Text numberOfLines={1} style={{ color: COLORS.text, fontSize: 23, lineHeight: 25, paddingRight: 2, ...FONT_TITLE }}>
            {session.title || 'Renfo'}
          </Text>
          <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 1 }}>
            {PLACE_LABEL[plan.place]} · environ {estimateMin(plan)} min
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={end}
          style={{ height: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, justifyContent: 'center' }}
        >
          <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 14 }}>Terminer</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
        {block.items.map((_, j) => {
          let c: string = COLORS.cardAlt;
          if (j < shown.pos) c = COLORS.faint;
          if (j === shown.pos) c = phaseColor;
          return <View key={j} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: c }} />;
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <Text style={{ color: COLORS.muted, fontSize: 14, flex: 1 }} numberOfLines={1}>
          {plan.blocks.length > 1 ? `${shown.blockName} · ` : ''}Tour {shown.round}/{shown.rounds} · Exo {shown.pos + 1}/{shown.count}
          {GROUP_LABEL[ex.group] !== shown.blockName ? ` · ${GROUP_LABEL[ex.group]}` : ''}
        </Text>
        <Text style={{ color: COLORS.muted, fontSize: 14 }}>Reste {mmss(left)}</Text>
      </View>

      <View
        style={{
          marginTop: 12,
          height: 240,
          borderRadius: 22,
          backgroundColor: FOND_MANNEQUIN,
          borderWidth: 1,
          borderColor: COLORS.line,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <View style={{ position: 'absolute', top: 12, left: 12, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: phaseColor, zIndex: 1 }}>
          <Text style={{ color: COLORS.onAccent, fontSize: 14, fontWeight: '800' }}>{work ? 'Effort' : REST_LABEL[step.rest ?? 'item']}</Text>
        </View>
        {shown.side ? (
          <View style={{ position: 'absolute', top: 12, right: 12, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: COLORS.card, zIndex: 1 }}>
            <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: '700' }}>{shown.side === 1 ? 'Côté 1' : 'Côté 2'}</Text>
          </View>
        ) : null}
        <View style={{ opacity: work ? 1 : 0.55 }}>
          <Mannequin id={ex.id} width={figW} height={238} mode={work ? 'anim' : 'depart'} />
        </View>
      </View>

      <ScrollView style={{ flex: 1, marginTop: 12 }} contentContainerStyle={{ paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: work ? COLORS.accentText : phaseColor, fontSize: 14, fontWeight: '700' }}>{work ? (started ? 'C’est parti' : 'Premier exo') : 'Prochain exo'}</Text>
            <Text style={{ color: COLORS.text, fontSize: 30, lineHeight: 31, paddingRight: 3, marginTop: 2, ...FONT_TITLE }}>{ex.name}</Text>
            <Text style={{ color: COLORS.muted, fontSize: 14, marginTop: 2 }}>
              {effortLabel(item, ex)}
              {item.rpe ? ` · ${item.rpe}/10` : ''}
              {ex.setup && plan.place === 'maison' ? ` · ${ex.setup}` : ''}
            </Text>
          </View>
          {/* Le chrono rebondit au changement d'étape et sur les 3 dernières secondes, avec les vibrations */}
          <Pop on={`${st.i} ${!reps && st.running && st.left > 0 && st.left <= 3 ? Math.ceil(st.left) : ''}`} size={1.25} style={{ transformOrigin: 'right' }}>
            <Text style={{ color: reps ? COLORS.muted : work ? COLORS.text : COLORS.info, fontSize: 50, lineHeight: 56, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{timer}</Text>
          </Pop>
        </View>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: COLORS.cardAlt, marginTop: 10, overflow: 'hidden' }}>
          <View style={{ height: 6, width: `${pct}%`, backgroundColor: phaseColor }} />
        </View>
        {reps ? <Muted style={{ marginTop: 6 }}>À ton rythme, puis « Fait ».</Muted> : null}
        <View style={{ gap: 8, marginTop: 14 }}>
          {cues
            .filter((c) => moreCues || ESSENTIAL_CUES.has(c.key))
            .map((c) => (
              <View key={c.key} style={{ flexDirection: 'row', gap: 10, alignItems: 'stretch' }}>
                <View style={{ width: 3, borderRadius: 2, backgroundColor: c.color }} />
                <Text style={{ flex: 1, color: COLORS.textSoft, fontSize: 15, lineHeight: 21 }}>
                  <Text style={{ fontWeight: '700', color: COLORS.text }}>{c.label} · </Text>
                  {c.text}
                </Text>
              </View>
            ))}
          {cues.some((c) => !ESSENTIAL_CUES.has(c.key)) ? (
            <Pressable
              onPress={() => setMoreCues((m) => !m)}
              accessibilityRole="button"
              accessibilityState={{ expanded: moreCues }}
              hitSlop={8}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 15 }}>
                {moreCues ? 'Moins de consignes' : `Ressenti, rythme, intensité`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <Text style={{ color: COLORS.muted, fontSize: 14, textAlign: 'center', marginVertical: 10 }} numberOfLines={2}>
        {nextLine}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <RoundButton label="Exo précédent" size={64} onPress={() => apply(prev(stRef.current, steps, Date.now()))}>
          <Svg width={22} height={22} viewBox="0 0 24 24">
            <Path d="M19 20L9 12l10-8v16z" stroke={COLORS.text} strokeWidth={2} fill="none" strokeLinejoin="round" />
            <Path d="M5 19V5" stroke={COLORS.text} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </RoundButton>
        <Tap
          wide
          accessibilityRole="button"
          accessibilityLabel={mainLabel}
          onPress={onMain}
          style={{
            flex: 1,
            maxWidth: 260,
            height: 68,
            borderRadius: 34,
            backgroundColor: COLORS.accent,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Svg width={22} height={22} viewBox="0 0 24 24">
            {mainLabel === 'Pause' ? (
              <>
                <Rect x={6} y={4} width={4} height={16} rx={1} fill={COLORS.onAccent} />
                <Rect x={14} y={4} width={4} height={16} rx={1} fill={COLORS.onAccent} />
              </>
            ) : mainLabel === 'Fait' ? (
              <Path d="M4 12.5l5 5L20 6.5" stroke={COLORS.onAccent} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <Path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" fill={COLORS.onAccent} />
            )}
          </Svg>
          <Text style={{ color: COLORS.onAccent, fontSize: 25, lineHeight: 28, paddingRight: 2, ...FONT_TITLE }}>{mainLabel}</Text>
        </Tap>
        <RoundButton
          label="Étape suivante"
          size={64}
          onPress={() => {
            const n = next(stRef.current, steps, Date.now());
            if (n.done) signal(['finish']);
            apply(n);
          }}
        >
          <Svg width={22} height={22} viewBox="0 0 24 24">
            <Path d="M5 4l10 8-10 8V4z" stroke={COLORS.text} strokeWidth={2} fill="none" strokeLinejoin="round" />
            <Path d="M19 5v14" stroke={COLORS.text} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </RoundButton>
      </View>
    </View>
  );
}

function intensityText(rpe: number, hold?: boolean): string {
  if (rpe <= 4) return `${rpe}/10 : facile, tu pourrais tenir une conversation.`;
  if (rpe <= 6) return `${rpe}/10 : ça travaille, mais tu restes propre du début à la fin.`;
  if (rpe <= 8) return hold ? `${rpe}/10 : la fin est dure, la position reste parfaite.` : `${rpe}/10 : arrête-toi 2 répétitions avant de ne plus pouvoir.`;
  return `${rpe}/10 : presque à fond, sans jamais sacrifier la technique.`;
}

function RoundButton({ children, onPress, label, size = 44 }: { children: React.ReactNode; onPress: () => void; label: string; size?: number }) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: COLORS.border,
        backgroundColor: COLORS.card,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </Tap>
  );
}

