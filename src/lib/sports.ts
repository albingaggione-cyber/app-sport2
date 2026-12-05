import { SessionSource, Sport } from './types';

export const SPORTS: { key: Sport; label: string; emoji: string; color: string }[] = [
  { key: 'swim', label: 'Natation', emoji: '🏊', color: '#1E88E5' },
  { key: 'bike', label: 'Vélo', emoji: '🚴', color: '#F4511E' },
  { key: 'run', label: 'Course', emoji: '🏃', color: '#43A047' },
  { key: 'strength', label: 'Renfo', emoji: '💪', color: '#8E24AA' },
  { key: 'other', label: 'Autre', emoji: '⚡', color: '#757575' },
];

export function sportInfo(sport: Sport) {
  return SPORTS.find((s) => s.key === sport) ?? SPORTS[SPORTS.length - 1];
}

export const SOURCE_LABEL: Record<SessionSource, string> = {
  club: '🔒 Club',
  ai: '🤖 Coach IA',
  perso: '✍️ Perso',
};
