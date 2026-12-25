import { sportInfo } from './sports';
import { dayName } from './dates';
import { epeakSlots, semaineClubText } from './semaineClub';
import { AppData, ClubCoaching, Sport } from './types';

// Les coachs du club : le coach IA est leur adjoint. Dans un sport qu'ils gèrent,
// le club passe d'abord : une séance du coach doit dire pourquoi un créneau du club ne convient pas.

export const DEFAULT_CLUB_COACHING: ClubCoaching = { sports: ['swim'], coaches: '' };

/** Sports qu'on peut confier au club */
export const CLUB_SPORTS: Sport[] = ['swim', 'bike', 'run', 'strength'];

export function clubCoaching(data: Pick<AppData, 'clubCoaching'>): ClubCoaching {
  return { ...DEFAULT_CLUB_COACHING, ...(data.clubCoaching ?? {}) };
}

export function clubManages(data: Pick<AppData, 'clubCoaching'>, sport: Sport): boolean {
  return clubCoaching(data).sports.includes(sport);
}

/** Le coach IA peut-il programmer ça ? Dans un sport du club, il doit dire pourquoi pas un créneau du club */
export function coachMayPlan(data: Pick<AppData, 'clubCoaching'>, x: { sport: Sport; whyNotClub?: string }): boolean {
  return !clubManages(data, x.sport) || !!x.whyNotClub?.trim();
}

/** « natation et course » */
export function clubSportsText(c: ClubCoaching): string {
  const names = CLUB_SPORTS.filter((s) => c.sports.includes(s)).map((s) => sportInfo(s).label.toLowerCase());
  if (!names.length) return '';
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
}

/** Le planning du club en texte pour le coach IA : créneaux à venir, puis contenu des séances récentes */
export function clubPlanningText(data: Pick<AppData, 'clubPlanning' | 'semaineClub'> & Partial<Pick<AppData, 'sync'>>, sport?: Sport): string {
  const ok = (x: { sport: Sport }) => !sport || x.sport === sport;
  const c = data.clubPlanning;
  const slots = epeakSlots(data)
    ?.filter(ok)
    .map((s) => `- ${s.date} (${dayName(s.date)}) ${s.startTime || 'heure libre'}, ${s.durationMin} min | ${sportInfo(s.sport).label} | ${s.title}${s.mine ? ' | DÉJÀ COCHÉE par l\'athlète' : ''}${s.declined ? ' | il a répondu non' : ''}${s.free ? ' | non encadrée, à faire quand il veut ce jour-là' : ''}${s.description ? ` | ${s.description.replace(/\n+/g, ' / ')}` : ''}`);
  const past = (c?.past ?? []).filter(ok).map((p) => `- ${p.date} (${dayName(p.date)}) | ${sportInfo(p.sport).label} | ${p.title} | ${p.description.replace(/\n+/g, ' / ')}`);
  return [
    !slots ? 'Créneaux habituels du club (planning Epeak non lu), ouverts à tous ses adhérents :' : 'Créneaux du club des 3 prochaines semaines (contenu lisible seulement s\'il a répondu à la séance sur Epeak, même « intéressé » ; une séance cochée est dans son calendrier avec son contenu) :',
    slots ? slots.join('\n') || '- aucun' : `${semaineClubText(data, sport)}\nLe contenu de ces séances est inconnu : ne l'invente pas. Pour un créneau qui lui va, propose d'ajouter la séance à son calendrier (source « club », sans contenu) et dis-lui de vérifier qu'elle a lieu. Rien à cocher sur Epeak.`,
    '',
    'Séances du club des 5 dernières semaines, avec leur contenu (le style des coachs) :',
    past.join('\n') || '- aucune lisible',
  ].join('\n');
}

/** Ancien champ replacesClub (« lundi 19 h ») → whyNotClub */
export function renamedWhy<T extends { whyNotClub?: string }>(o: T): T {
  const { replacesClub, ...rest } = o as T & { replacesClub?: string };
  return replacesClub ? ({ ...rest, whyNotClub: o.whyNotClub ?? `pas libre : ${replacesClub}` } as unknown as T) : o;
}
