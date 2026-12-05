import { addDays, startOfWeek, todayISO } from './dates';
import { Session } from './types';

// Règles simples :
// - séance faite : +10 points
// - ressenti noté après la séance : +2 points (ça aide le coach IA à adapter)
// - semaine parfaite (toutes les séances passées faites, au moins 3) : +20 points bonus
export const POINTS_DONE = 10;
export const POINTS_FEEDBACK = 2;
export const POINTS_PERFECT_WEEK = 20;

export interface WeekStat {
  weekStart: string;
  planned: number;
  done: number;
  missed: number;
  perfect: boolean;
}

export function weekStats(sessions: Session[], weekStart: string, today = todayISO()): WeekStat {
  const end = addDays(weekStart, 6);
  const inWeek = sessions.filter((s) => s.date >= weekStart && s.date <= end);
  const past = inWeek.filter((s) => s.date <= today);
  const done = past.filter((s) => s.status === 'done').length;
  const missed = past.filter((s) => s.status === 'missed').length;
  const weekFinished = end < today;
  return {
    weekStart,
    planned: inWeek.length,
    done,
    missed,
    perfect: weekFinished && past.length >= 3 && done === past.length,
  };
}

export function computePoints(sessions: Session[], today = todayISO()) {
  let total = 0;
  for (const s of sessions) {
    if (s.status === 'done') {
      total += POINTS_DONE;
      if (s.rpe) total += POINTS_FEEDBACK;
    }
  }

  // Semaines parfaites et série de semaines parfaites (les 52 dernières semaines)
  let perfectWeeks = 0;
  let streak = 0;
  let streakOpen = true;
  let week = addDays(startOfWeek(today), -7);
  for (let i = 0; i < 52; i++) {
    const st = weekStats(sessions, week, today);
    if (st.perfect) {
      perfectWeeks++;
      if (streakOpen) streak++;
    } else if (st.planned > 0) {
      streakOpen = false;
    }
    week = addDays(week, -7);
  }
  total += perfectWeeks * POINTS_PERFECT_WEEK;

  const past = sessions.filter((s) => s.date <= today && s.status !== 'planned');
  const doneCount = sessions.filter((s) => s.status === 'done').length;
  const attendance = past.length ? Math.round((doneCount / past.length) * 100) : 0;

  return { total, perfectWeeks, streak, attendance, doneCount, level: levelFor(total) };
}

const LEVELS = [
  { min: 0, name: 'Débutant motivé' },
  { min: 100, name: 'Régulier' },
  { min: 300, name: 'Assidu' },
  { min: 600, name: 'Machine' },
  { min: 1000, name: 'Élite' },
];

export function levelFor(points: number) {
  let current = LEVELS[0];
  let next: (typeof LEVELS)[number] | undefined;
  for (let i = 0; i < LEVELS.length; i++) {
    if (points >= LEVELS[i].min) {
      current = LEVELS[i];
      next = LEVELS[i + 1];
    }
  }
  return { name: current.name, next: next ? { name: next.name, missing: next.min - points } : undefined };
}

/** Séances passées pas encore cochées (ni faite ni manquée) */
export function pendingCheck(sessions: Session[], today = todayISO()): Session[] {
  return sessions.filter((s) => s.status === 'planned' && s.date < today);
}
