// Minuteur du lecteur de renfo, sans affichage : testable à part.
// Le temps est calculé à partir de l'heure (et non en comptant les secondes) : si le téléphone
// met l'app en pause quelques instants, la séance reprend au bon endroit.
import { Step } from './plan';

export interface PlayerState {
  i: number;
  running: boolean;
  done: boolean;
  /** Étape chronométrée en cours : heure de fin (ms) */
  endsAt?: number;
  /** Secondes restantes (étape chronométrée), mises à jour à chaque tic */
  left: number;
  /** Étape en répétitions : heure de début (ms), et temps écoulé gardé pendant une pause */
  repsStart?: number;
  repsElapsedMs: number;
  /** Temps passé dans la séance, pauses exclues */
  activeMs: number;
  lastTick?: number;
  /** Première mise en route (ms) */
  startedAt?: number;
  /** Étapes d'effort faites (index) */
  doneWork: number[];
}

export type PlayerEvent = 'count' | 'step' | 'finish';

export function initPlayer(steps: Step[]): PlayerState {
  return { i: 0, running: false, done: false, left: steps[0]?.sec ?? 0, repsElapsedMs: 0, activeMs: 0, doneWork: [] };
}

function enter(st: PlayerState, steps: Step[], i: number, at: number): PlayerState {
  const s = steps[i];
  const timed = !!s.sec;
  return {
    ...st,
    i,
    left: s.sec ?? 0,
    endsAt: st.running && timed ? at + (s.sec ?? 0) * 1000 : undefined,
    repsStart: st.running && !timed ? at : undefined,
    repsElapsedMs: 0,
  };
}

/** Temps passé dans l'étape en cours, en secondes */
export function elapsedInStep(st: PlayerState, steps: Step[], now: number): number {
  const s = steps[st.i];
  if (!s) return 0;
  if (s.sec) return s.sec - st.left;
  if (st.running && st.repsStart !== undefined) return (now - st.repsStart) / 1000;
  return st.repsElapsedMs / 1000;
}

function markWork(st: PlayerState, steps: Step[], now: number, force: boolean): PlayerState {
  const s = steps[st.i];
  if (!s || s.kind !== 'work' || st.doneWork.includes(st.i)) return st;
  // Un effort chronométré compte s'il est fait au moins à moitié ; en répétitions, « Fait » suffit
  const ok = force || !s.sec || elapsedInStep(st, steps, now) >= s.sec / 2;
  return ok ? { ...st, doneWork: [...st.doneWork, st.i] } : st;
}

export function play(st: PlayerState, steps: Step[], now: number): PlayerState {
  if (st.running || st.done || !steps.length) return st;
  const s = steps[st.i];
  return {
    ...st,
    running: true,
    lastTick: now,
    startedAt: st.startedAt ?? now,
    endsAt: s.sec ? now + st.left * 1000 : undefined,
    repsStart: s.sec ? undefined : now - st.repsElapsedMs,
  };
}

export function pause(st: PlayerState, steps: Step[], now: number): PlayerState {
  if (!st.running) return st;
  const t = tick(st, steps, now).state;
  if (t.done) return t;
  const s = steps[t.i];
  return {
    ...t,
    running: false,
    lastTick: undefined,
    left: s.sec && t.endsAt ? Math.max(0, (t.endsAt - now) / 1000) : t.left,
    endsAt: undefined,
    repsElapsedMs: !s.sec && t.repsStart !== undefined ? now - t.repsStart : t.repsElapsedMs,
    repsStart: undefined,
  };
}

/** Fait avancer le temps ; renvoie aussi les signaux à jouer (bip de décompte, changement d'étape, fin) */
export function tick(st: PlayerState, steps: Step[], now: number): { state: PlayerState; events: PlayerEvent[] } {
  if (!st.running || st.done) return { state: st, events: [] };
  const events: PlayerEvent[] = [];
  let s: PlayerState = { ...st, activeMs: st.activeMs + Math.max(0, now - (st.lastTick ?? now)), lastTick: now };
  for (let guard = 0; guard < 1000; guard++) {
    const step = steps[s.i];
    if (!step.sec || s.endsAt === undefined) break;
    const remaining = (s.endsAt - now) / 1000;
    if (remaining > 0) {
      if ([3, 2, 1].some((b) => s.left > b && remaining <= b)) events.push('count');
      s = { ...s, left: remaining };
      break;
    }
    // Étape finie : la suivante démarre à l'heure exacte où celle-ci s'est terminée
    const endedAt = s.endsAt;
    s = markWork({ ...s, left: 0 }, steps, now, true);
    if (s.i >= steps.length - 1) {
      events.push('finish');
      return { state: { ...s, running: false, done: true, endsAt: undefined }, events };
    }
    s = enter(s, steps, s.i + 1, endedAt);
    events.push('step');
  }
  return { state: s, events };
}

/** Étape suivante (« Fait » pour un effort en répétitions, ou passer un repos) */
export function next(st: PlayerState, steps: Step[], now: number): PlayerState {
  if (st.done) return st;
  const t = st.running ? tick(st, steps, now).state : st;
  if (t.done) return t;
  const marked = markWork(t, steps, now, false);
  if (marked.i >= steps.length - 1) return finish(marked, steps, now);
  return enter(marked, steps, marked.i + 1, now);
}

/** Retour à l'effort précédent (on saute les repos) */
export function prev(st: PlayerState, steps: Step[], now: number): PlayerState {
  if (st.done) return st;
  let j = st.i - 1;
  while (j > 0 && steps[j].kind !== 'work') j--;
  return enter(st.running ? tick(st, steps, now).state : st, steps, Math.max(0, j), now);
}

export function finish(st: PlayerState, steps: Step[], now: number): PlayerState {
  if (st.done) return st;
  const t = st.running ? tick(st, steps, now).state : st;
  if (t.done) return t;
  return { ...markWork(t, steps, now, false), running: false, done: true, endsAt: undefined, repsStart: undefined };
}

/** Temps restant estimé de la séance, en secondes */
export function remainingSec(st: PlayerState, steps: Step[], now: number, estimate: (s: Step) => number): number {
  let sec = 0;
  const cur = steps[st.i];
  if (cur) sec += cur.sec ? st.left : Math.max(0, estimate(cur) - elapsedInStep(st, steps, now));
  for (let j = st.i + 1; j < steps.length; j++) sec += steps[j].sec ?? estimate(steps[j]);
  return Math.max(0, Math.round(sec));
}

/**
 * Les changements d'étape à venir, à l'heure près, tant que les étapes sont chronométrées.
 * On s'arrête à un effort en répétitions (sa fin dépend de « Fait ») ou à la fin de la séance.
 */
export function upcomingCues(st: PlayerState, steps: Step[], now: number): { at: number; step?: Step; finish?: boolean }[] {
  const out: { at: number; step?: Step; finish?: boolean }[] = [];
  const cur = steps[st.i];
  if (!st.running || !cur?.sec || st.endsAt === undefined) return out;
  let t = st.endsAt;
  for (let i = st.i + 1; i <= steps.length; i++) {
    const s = steps[i];
    if (!s) {
      out.push({ at: t, finish: true });
      break;
    }
    out.push({ at: t, step: s });
    if (!s.sec) break;
    t += s.sec * 1000;
    if (t - now > 60 * 60 * 1000) break;
  }
  return out;
}
