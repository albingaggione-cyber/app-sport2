import { Intensity, SessionSource, Sport } from './types';

export const SPORTS: { key: Sport; label: string; short: string; color: string }[] = [
  { key: 'swim', label: 'Natation', short: 'Nat.', color: '#38BDF8' },
  { key: 'bike', label: 'Vélo', short: 'Vélo', color: '#FB923C' },
  { key: 'run', label: 'Course', short: 'CAP', color: '#4ADE80' },
  { key: 'strength', label: 'Renfo', short: 'Renfo', color: '#C084FC' },
  { key: 'other', label: 'Autre', short: 'Autre', color: '#9AA3B2' },
];

export function sportInfo(sport: Sport) {
  return SPORTS.find((s) => s.key === sport) ?? SPORTS[SPORTS.length - 1];
}

export const SOURCE_LABEL: Record<SessionSource, string> = {
  club: 'Club',
  ai: 'Coach IA',
  perso: 'Perso',
};

/** Intensité d'une séance, en toutes lettres */
export const INTENSITY_FR: Record<Intensity, string> = { easy: 'facile', moderate: 'modérée', hard: 'dure' };
