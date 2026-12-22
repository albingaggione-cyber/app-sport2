import { addDays, daysBetween, startOfWeek, todayISO, weekNumber } from './dates';
import { Activity, AppData, Session, Sport } from './types';

// États des encadrés de l'onglet Forme (bon → mauvais, en dégradé de couleur),
// fiabilité selon la durée de l'historique, et volume par sport et par semaine.

/** Couleur en dégradé : 0 = mauvais (rouge), 1 = bon (vert) */
const STOPS: [number, [number, number, number]][] = [
  [0, [0xff, 0x5a, 0x5f]],
  [0.35, [0xfb, 0x92, 0x3c]],
  [0.65, [0xfa, 0xcc, 0x15]],
  [1, [0x4a, 0xde, 0x80]],
];

export function stateColor(score: number): string {
  const s = Math.min(1, Math.max(0, score));
  for (let i = 1; i < STOPS.length; i++) {
    const [x1, c1] = STOPS[i];
    const [x0, c0] = STOPS[i - 1];
    if (s <= x1) {
      const t = (s - x0) / (x1 - x0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * t));
      return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
    }
  }
  return '#4ade80';
}

/** Interpolation linéaire par morceaux : points (x, score) triés par x */
function piecewise(x: number, pts: [number, number][]): number {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x0, y0] = pts[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

/** Condition : on regarde la tendance sur 4 semaines */
export const conditionScore = (delta28?: number) =>
  delta28 === undefined ? undefined : piecewise(delta28, [[-8, 0.15], [-4, 0.4], [0, 0.7], [4, 1]]);

/** Fatigue : rapport fatigue / condition */
export const fatigueScore = (atl: number, ctl: number) => piecewise(ctl ? atl / ctl : 1, [[1, 1], [1.2, 0.6], [1.5, 0.2], [1.7, 0]]);

/** Fraîcheur (condition − fatigue) */
export const freshScore = (tsb: number) =>
  piecewise(tsb, [[-40, 0], [-30, 0.25], [-20, 0.55], [-10, 0.85], [-5, 1], [20, 1], [30, 0.6], [40, 0.45]]);

/** Récupération : VFC qui baisse ou FC de repos qui monte (tendance en %) */
export function recoveryScore(hrvTrend?: number, restingHrTrend?: number): number | undefined {
  const s: number[] = [];
  if (hrvTrend !== undefined) s.push(piecewise(hrvTrend, [[-15, 0], [-10, 0.25], [-5, 0.6], [0, 1]]));
  if (restingHrTrend !== undefined) s.push(piecewise(restingHrTrend, [[2, 1], [5, 0.6], [7, 0.3], [10, 0]]));
  return s.length ? Math.min(...s) : undefined;
}

/** Charge : vitesse de progression de la condition (points par semaine) */
export const rampScore = (rampRate?: number) => (rampRate === undefined ? undefined : piecewise(rampRate, [[5, 1], [8, 0.45], [12, 0]]));

/** Régularité : séances faites / prévues. Jamais orange ni rouge : manquer une séance n'est pas une faute */
export const regularityScore = (done: number, total: number) =>
  total ? piecewise(done / total, [[0.5, 0.65], [0.75, 1]]) : undefined;

/** Pas d'état (données insuffisantes) : gris visible, distinct du bord des cartes */
export const SCORE_NEUTRAL = '#7C86AD';
export const colorOf = (score?: number) => (score === undefined ? SCORE_NEUTRAL : stateColor(score));

// ---------- Fiabilité selon l'historique ----------

export const RELIABLE_WEEKS = 6;

export interface HistoryInfo {
  /** Première activité connue */
  since?: string;
  weeks: number;
  reliable: boolean;
  /** Date à partir de laquelle condition et fraîcheur seront fiables */
  reliableFrom?: string;
  /** Tendance VFC fiable : au moins 5 semaines de nuits (7 nuits + 4 semaines de comparaison) */
  hrvReliable: boolean;
  hrvReliableFrom?: string;
}

export function historyInfo(data: Pick<AppData, 'activities' | 'wellness'>, today = todayISO()): HistoryInfo {
  const since = data.activities.reduce<string | undefined>((min, a) => (!min || a.date < min ? a.date : min), undefined);
  const weeks = since ? Math.floor(daysBetween(since, today) / 7) : 0;
  const firstHrv = data.wellness.find((w) => w.hrv !== undefined)?.date;
  const hrvFrom = firstHrv ? addDays(firstHrv, 35) : undefined;
  return {
    since,
    weeks,
    reliable: weeks >= RELIABLE_WEEKS,
    reliableFrom: since ? addDays(since, RELIABLE_WEEKS * 7) : undefined,
    hrvReliable: !!hrvFrom && hrvFrom <= today,
    hrvReliableFrom: hrvFrom,
  };
}

// ---------- Volume par sport et par semaine ----------

export type VolumeSport = 'swim' | 'bike' | 'run' | 'strength';
export const VOLUME_SPORTS: VolumeSport[] = ['swim', 'bike', 'run', 'strength'];
export const KM_SPORTS: VolumeSport[] = ['swim', 'bike', 'run'];

const volumeSport = (s: Sport): VolumeSport => (s === 'swim' || s === 'bike' || s === 'run' ? s : 'strength');

export interface WeekVolume {
  start: string;
  label: string;
  current: boolean;
  hours: Record<VolumeSport, number>;
  km: Record<VolumeSport, number>;
  totalH: number;
  /** Semaine en cours : fait + séances encore prévues (heures) */
  plannedH?: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function weeklyVolume(activities: Activity[], sessions: Session[], today = todayISO(), weeks = 8): WeekVolume[] {
  const cur = startOfWeek(today);
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(cur, -7 * (weeks - 1 - i));
    const end = addDays(start, 6);
    const hours = { swim: 0, bike: 0, run: 0, strength: 0 };
    const km = { swim: 0, bike: 0, run: 0, strength: 0 };
    for (const a of activities) {
      if (a.date < start || a.date > end) continue;
      const k = volumeSport(a.sport);
      hours[k] += a.durationMin / 60;
      km[k] += a.distanceKm ?? 0;
    }
    for (const k of VOLUME_SPORTS) {
      hours[k] = r1(hours[k]);
      km[k] = r1(km[k]);
    }
    const totalH = r1(VOLUME_SPORTS.reduce((t, k) => t + hours[k], 0));
    const current = start === cur;
    let plannedH: number | undefined;
    if (current) {
      const left = sessions.filter((s) => s.status === 'planned' && s.date >= today && s.date <= end).reduce((t, s) => t + (s.durationMin || 0), 0);
      plannedH = left ? r1(totalH + left / 60) : undefined;
    }
    return { start, label: `S${weekNumber(start)}`, current, hours, km, totalH, plannedH };
  });
}
