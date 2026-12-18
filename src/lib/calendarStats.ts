import { formatDuration } from './dates';
import { Activity, Session, Sport } from './types';

// Chiffres du calendrier : distance et durée d'une séance (celles de la montre si elle est faite),
// et volume d'une période (fait + prévu).

export type Acts = Map<string, Activity>;

/** Distance en km : celle de la montre si la séance est faite, sinon la distance prévue ou notée à la main */
export function sessionKm(s: Session, acts: Acts): number {
  const a = s.activityId ? acts.get(s.activityId) : undefined;
  if (s.status === 'done' && a?.distanceKm) return a.distanceKm;
  // Faite sans montre : la distance notée à la main compte avant la distance prévue
  const m = s.manualDistance?.match(/(\d+(?:[.,]\d+)?)\s*(km|m)\b/i);
  const manual = m ? parseFloat(m[1].replace(',', '.')) / (m[2].toLowerCase() === 'm' ? 1000 : 1) : 0;
  if (s.status === 'done' && manual) return manual;
  return s.distanceKm || manual;
}

/** Durée en minutes : celle de la montre si la séance est faite, sinon la durée prévue */
export function sessionMin(s: Session, acts: Acts): number {
  const a = s.activityId ? acts.get(s.activityId) : undefined;
  return s.status === 'done' && a?.durationMin ? a.durationMin : s.durationMin || 0;
}

/** « 12,7 km », « 800 m » pour la natation courte */
export function kmText(km: number): string {
  if (!km) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${String(Math.round(km * 10) / 10).replace('.', ',')} km`;
}

/** « 1 h 30 », « 45 min » */
export const durText = (min: number) => formatDuration(Math.round(min)).replace(/(\d)h(\d)/, '$1 h $2').replace(/(\d)h$/, '$1 h');

export const VOLUME_SPORTS: Sport[] = ['run', 'bike', 'swim'];

export interface Volume {
  km: Partial<Record<Sport, number>>;
  /** Minutes faites (séances faites) */
  doneMin: number;
  /** Minutes au total : faites + prévues (les manquées ne comptent pas) */
  totalMin: number;
}

/** Volume d'une liste de séances : km par sport, temps fait et temps total */
export function volumeOf(sessions: Session[], acts: Acts): Volume {
  const v: Volume = { km: {}, doneMin: 0, totalMin: 0 };
  for (const s of sessions) {
    if (s.status === 'missed') continue;
    const min = sessionMin(s, acts);
    v.totalMin += min;
    if (s.status === 'done') v.doneMin += min;
    const km = sessionKm(s, acts);
    if (km && VOLUME_SPORTS.includes(s.sport)) v.km[s.sport] = (v.km[s.sport] ?? 0) + km;
  }
  return v;
}
