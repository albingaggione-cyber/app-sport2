import { sportInfo } from './sports';
import { Sport } from './types';

// Diagnostic du coach avant un plan : l'écart, les priorités et la répartition par sport,
// validés par l'athlète avant que le coach écrive les séances (en réflexion normale).

export interface DiagnosisSplit {
  sport: Sport;
  /** Séances du club dans la semaine type */
  club: number;
  /** Séances du coach dans la semaine type */
  coach: number;
  why: string;
}

export interface Diagnosis {
  period: string;
  gaps: string;
  priorities: string;
  split: DiagnosisSplit[];
  keySessions: string;
  watchouts?: string;
}

/** Début du message envoyé par le bouton « Créer les séances » */
export const DIAGNOSIS_OK = 'Diagnostic validé';

export function splitLine(s: DiagnosisSplit): string {
  const who = s.club && s.coach ? ` (${s.club} club + ${s.coach} coach)` : s.club ? ' (club)' : '';
  return `${sportInfo(s.sport).label} : ${s.club + s.coach}${who}${s.why ? ` · ${s.why}` : ''}`;
}

/** Version texte, pour le résumé de conversation et le message de validation */
export function diagnosisText(d: Diagnosis): string {
  return [
    `Période : ${d.period}`,
    `Écarts : ${d.gaps}`,
    `Priorités : ${d.priorities}`,
    `Répartition par semaine : ${d.split.map(splitLine).join(' ; ')}`,
    `Séances clés : ${d.keySessions}`,
    d.watchouts ? `Vigilance : ${d.watchouts}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function validationMessage(d: Diagnosis): string {
  return `${DIAGNOSIS_OK} : crée les séances qui suivent ce diagnostic.\n${diagnosisText(d)}`;
}
