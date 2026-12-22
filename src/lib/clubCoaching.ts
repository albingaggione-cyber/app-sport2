import { sportInfo } from './sports';
import { AppData, ClubCoaching, Sport } from './types';

// Les coachs du club : le coach IA est leur adjoint. Dans un sport qu'ils gèrent,
// il ne programme une séance que pour remplacer un créneau où l'athlète ne peut pas aller.

export const DEFAULT_CLUB_COACHING: ClubCoaching = { sports: ['swim'], coaches: '' };

/** Sports qu'on peut confier au club */
export const CLUB_SPORTS: Sport[] = ['swim', 'bike', 'run', 'strength'];

export function clubCoaching(data: Pick<AppData, 'clubCoaching'>): ClubCoaching {
  return { ...DEFAULT_CLUB_COACHING, ...(data.clubCoaching ?? {}) };
}

export function clubManages(data: Pick<AppData, 'clubCoaching'>, sport: Sport): boolean {
  return clubCoaching(data).sports.includes(sport);
}

/** Le coach IA peut-il programmer ça ? Dans un sport du club, seulement en remplacement d'un créneau impossible */
export function coachMayPlan(data: Pick<AppData, 'clubCoaching'>, x: { sport: Sport; replacesClub?: string }): boolean {
  return !clubManages(data, x.sport) || !!x.replacesClub?.trim();
}

/** « natation et course » */
export function clubSportsText(c: ClubCoaching): string {
  const names = CLUB_SPORTS.filter((s) => c.sports.includes(s)).map((s) => sportInfo(s).label.toLowerCase());
  if (!names.length) return '';
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
}
