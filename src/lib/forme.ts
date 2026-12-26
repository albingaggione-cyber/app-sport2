import { Acts, sessionKm, sessionMin } from './calendarStats';
import { addDays, daysBetween, startOfWeek, todayISO, weekNumber } from './dates';
import type { HistoryInfo } from './formeState';
import { renfoLoad } from './renfo/plan';
import { Activity, AppData, Session, Wellness } from './types';

// Lecture simple de la forme à partir des chiffres d'Intervals.icu :
// condition (CTL, charge des ~6 dernières semaines), fatigue (ATL, ~7 derniers jours),
// fraîcheur = condition − fatigue (TSB).

/** Sommeil sous ce seuil : la montre a sûrement mal détecté la nuit, la VFC de la nuit est douteuse */
export const DOUBTFUL_SLEEP_H = 4;

export interface Night extends Wellness {
  /** Contestée à la main par l'athlète */
  ignored: boolean;
  /** Sommeil détecté trop court : VFC calculée sur un bout de nuit seulement */
  doubtful: boolean;
}

/** Nuits avec leur statut (contestée, douteuse), de la plus ancienne à la plus récente */
export function nights(data: Pick<AppData, 'wellness' | 'ignoredNights'> & { sync?: Pick<AppData['sync'], 'doubtfulSleepH'> }): Night[] {
  const ignored = new Set(data.ignoredNights);
  const threshold = data.sync?.doubtfulSleepH ?? DOUBTFUL_SLEEP_H;
  return data.wellness.map((w) => ({
    ...w,
    ignored: ignored.has(w.date),
    doubtful: w.sleepH !== undefined && w.sleepH < threshold,
  }));
}

/**
 * Données de forme « propres » : sans les nuits contestées (VFC, FC repos, sommeil),
 * sans la VFC des nuits douteuses, et sans la durée de sommeil si la montre la mesure mal.
 */
export function cleanWellness(data: Pick<AppData, 'wellness' | 'ignoredNights' | 'sync'>): Wellness[] {
  return nights(data).map(({ ignored, doubtful, ...w }) => ({
    ...w,
    hrv: ignored || doubtful ? undefined : w.hrv,
    restingHr: ignored ? undefined : w.restingHr,
    sleepH: ignored || !data.sync.useWatchSleep ? undefined : w.sleepH,
  }));
}

export interface Forme {
  ctl: number;
  atl: number;
  tsb: number;
  ctlDelta28?: number;
  rampRate?: number;
  /** Pourquoi on ne juge pas encore ces chiffres ; absent = verdicts possibles */
  pending?: string;
  /** Fatigue / charge habituelle (absent sans verdict) */
  fatigueRatio?: number;
  /** Charge habituelle − fatigue : la fraîcheur telle qu'on la juge (absent sans verdict) */
  freshness?: number;
  fatigueLabel: string;
  freshLabel: string;
  latest: Wellness;
  /** Dernière nuit avec une VFC ou une FC de repos exploitable */
  lastHrv?: Wellness;
  /** VFC moyenne des 7 derniers jours comparée aux 28 précédents (en %) */
  hrvTrend?: number;
  restingHrTrend?: number;
  alerts: string[];
}

/** Nuits qu'il faut, sur les 7 dernières et sur les 4 semaines d'avant, pour parler de tendance */
export const TREND_NIGHTS = { recent: 4, before: 14 };

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export function computeForme(wellness: Wellness[], history: Pick<HistoryInfo, 'since' | 'reliable'>, today = todayISO(), manual: Activity[] = []): Forme | null {
  const list = wellness.filter((w) => w.date <= today && w.ctl !== undefined && w.atl !== undefined);
  if (!list.length) return null;
  const latest = list[list.length - 1];
  // Séances validées à la main : Intervals.icu ne les connaît pas, on ajoute leur charge avec sa décroissance (42 j, 7 j)
  const add = (tc: number, day = today) =>
    manual.reduce((t, a) => (a.date <= day && a.load ? t + a.load * (1 - Math.exp(-1 / tc)) * Math.exp(-daysBetween(a.date, day) / tc) : t), 0);
  const ctl = (latest.ctl ?? 0) + add(42);
  const atl = (latest.atl ?? 0) + add(7);
  const tsb = Math.round(ctl - atl);

  // Trop peu de recul, ou montre pas synchronisée depuis 3 jours : on montre les chiffres, on ne les juge pas
  const pending = !history.reliable ? 'recul < 6 sem.' : latest.date < addDays(today, -3) ? 'pas à jour' : undefined;
  // La condition part de zéro à la première activité et met 6 mois à rejoindre la charge réelle : jugée telle quelle,
  // une charge constante passe pour « très élevée » pendant 6 semaines. On juge donc sur la charge habituelle, corrigée de ce départ.
  const known = (day: string) => (history.since ? 1 - Math.exp(-Math.max(1, daysBetween(history.since, day)) / 42) : 1);
  const usual = ctl / known(today);
  const freshness = pending ? undefined : Math.round(usual - atl);
  const fatigueRatio = pending ? undefined : usual ? atl / usual : 1;

  // Il faut 6 semaines de recul aux deux bouts
  const before = list.filter((w) => w.date <= addDays(today, -28) && w.date >= addDays(today, -35) && (!history.since || w.date >= addDays(history.since, 42))).pop();
  const ctlDelta28 = !pending && before ? Math.round(usual - ((before.ctl ?? 0) + add(42, before.date)) / known(before.date)) : undefined;
  // Progression sur 7 jours d'Intervals.icu, plus celle des séances sans montre
  const ramp = latest.rampRate !== undefined ? latest.rampRate + add(42) - add(42, addDays(today, -7)) : undefined;
  const rampRate = !pending && ramp !== undefined ? Math.round((usual - (ctl - ramp) / known(addDays(today, -7))) * 10) / 10 : undefined;

  const fatigueLabel = fatigueRatio === undefined ? pending! : fatigueRatio > 1.5 ? 'très élevée' : fatigueRatio > 1.2 ? 'élevée' : fatigueRatio > 0.8 ? 'normale' : 'basse';
  const freshLabel = freshness === undefined ? pending! : freshness > 15 ? 'très frais' : freshness > 5 ? 'frais' : freshness >= -10 ? 'équilibré' : freshness >= -30 ? 'charge utile' : 'surcharge';

  const last7 = wellness.filter((w) => w.date > addDays(today, -7) && w.date <= today);
  const prev28 = wellness.filter((w) => w.date <= addDays(today, -7) && w.date > addDays(today, -35));
  const trend = (pick: (w: Wellness) => number | undefined) => {
    const recent = last7.map(pick).filter((v): v is number => v !== undefined);
    const usually = prev28.map(pick).filter((v): v is number => v !== undefined);
    // Une nuit isolée n'est pas une tendance
    if (recent.length < TREND_NIGHTS.recent || usually.length < TREND_NIGHTS.before) return undefined;
    const b = avg(usually)!;
    return b ? Math.round(((avg(recent)! - b) / b) * 100) : undefined;
  };
  const hrvTrend = trend((w) => w.hrv);
  const restingHrTrend = trend((w) => w.restingHr);

  const alerts: string[] = [];
  if (freshness !== undefined && freshness < -30) alerts.push('Fraîcheur très basse : risque de surmenage. Prévois 2 à 3 jours plus légers.');
  if (rampRate !== undefined && rampRate > 8)
    alerts.push(`Charge qui monte vite (+${rampRate} par semaine) : au-delà de 8, le risque de blessure augmente.`);
  if (hrvTrend !== undefined && hrvTrend <= -10)
    alerts.push(`VFC en baisse de ${-hrvTrend} % sur 7 jours : signe de fatigue, dors bien et allège si ça continue.`);
  if (restingHrTrend !== undefined && restingHrTrend >= 7)
    alerts.push(`FC de repos en hausse de ${restingHrTrend} % : fatigue, stress ou début de maladie.`);

  return {
    ctl: Math.round(ctl),
    atl: Math.round(atl),
    tsb,
    ctlDelta28,
    rampRate,
    pending,
    fatigueRatio,
    freshness,
    fatigueLabel,
    freshLabel,
    latest,
    lastHrv: [...wellness].reverse().find((w) => w.date <= today && w.date > addDays(today, -7) && (w.hrv !== undefined || w.restingHr !== undefined)),
    hrvTrend,
    restingHrTrend,
    alerts,
  };
}

/** Charge estimée d'une séance faite sans montre : charge par minute de tes dernières séances du même sport (même jour de la semaine d'abord) × durée */
export function estimateLoad(s: Session, min: number, activities: Activity[]): number {
  if (s.renfoResult) return s.renfoResult.load;
  if (s.sport === 'strength' && s.rpe) return renfoLoad(min, s.rpe);
  const past = activities
    .filter((a) => a.sport === s.sport && a.load && a.durationMin && a.date < s.date && a.date >= addDays(s.date, -56))
    .sort((x, y) => y.date.localeCompare(x.date));
  const sameDay = past.filter((a) => daysBetween(a.date, s.date) % 7 === 0).slice(0, 4);
  const ref = sameDay.length ? sameDay : past.slice(0, 6);
  // shortcut: sans historique du sport, ressenti 6/10 par défaut ; à remplacer par un choix facile/normal/dur
  if (!ref.length) return renfoLoad(min, s.rpe ?? 6);
  return Math.round((ref.reduce((t, a) => t + (a.load ?? 0), 0) / ref.reduce((t, a) => t + a.durationMin, 0)) * min);
}

/** Séances validées à la main (sans activité de la montre), vues comme des activités pour la charge et le volume */
export function manualActivities(data: Pick<AppData, 'sessions' | 'activities'>): Activity[] {
  const none: Acts = new Map();
  return data.sessions
    .filter((s) => s.status === 'done' && !s.activityId)
    .map((s) => {
      const durationMin = sessionMin(s, none);
      return {
        id: 'manual-' + s.id,
        date: s.date,
        startTime: s.startTime,
        sport: s.sport,
        name: s.title,
        durationMin,
        distanceKm: sessionKm(s, none) || undefined,
        load: estimateLoad(s, durationMin, data.activities),
      };
    });
}

export interface WeekLoad {
  start: string;
  label: string;
  load: number;
  hours: number;
  current: boolean;
}

/** Charge réalisée par semaine (6 dernières semaines) */
export function weeklyLoads(activities: Activity[], today = todayISO(), weeks = 6): WeekLoad[] {
  const cur = startOfWeek(today);
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(cur, -7 * (weeks - 1 - i));
    const end = addDays(start, 6);
    const acts = activities.filter((a) => a.date >= start && a.date <= end);
    return {
      start,
      label: `S${weekNumber(start)}`,
      load: Math.round(acts.reduce((t, a) => t + (a.load ?? 0), 0)),
      hours: Math.round((acts.reduce((t, a) => t + a.durationMin, 0) / 60) * 10) / 10,
      current: start === cur,
    };
  });
}

/** Séances validées par la montre cette semaine, avec leur activité */
export function autoValidated(data: AppData, today = todayISO()): { s: Session; a?: Activity }[] {
  const start = startOfWeek(today);
  const acts = new Map(data.activities.map((a) => [a.id, a]));
  return data.sessions
    .filter((s) => s.autoDone && s.date >= start && s.date <= today)
    .sort((x, y) => (y.date + y.startTime).localeCompare(x.date + x.startTime))
    .map((s) => ({ s, a: s.activityId ? acts.get(s.activityId) : undefined }));
}

/** Régularité sur les 14 derniers jours (séances prévues passées) */
export function regularity(sessions: Session[], today = todayISO()) {
  const from = addDays(today, -13);
  const past = sessions.filter((s) => s.date >= from && s.date < today);
  return { done: past.filter((s) => s.status === 'done').length, total: past.length };
}

export function paceText(a: Activity): string {
  if (!a.paceSec) return '';
  const m = Math.floor(a.paceSec / 60);
  const s = String(a.paceSec % 60).padStart(2, '0');
  return a.sport === 'swim' ? `${m}'${s}/100 m` : `${m}'${s}/km`;
}

/** Résumé d'une activité en une ligne : « 1h12 · 10,2 km · 4'35/km · FC 158 » */
export function activityLine(a: Activity): string {
  const h = Math.floor(a.durationMin / 60);
  const m = a.durationMin % 60;
  const dur = h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
  return [
    dur,
    a.distanceKm ? `${String(a.distanceKm).replace('.', ',')} km` : '',
    a.sport === 'bike' && a.avgW ? `${a.avgW} W${a.np ? ` (NP ${a.np})` : ''}` : '',
    paceText(a),
    a.avgHr ? `FC ${a.avgHr}` : '',
    a.load ? `charge ${a.load}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
