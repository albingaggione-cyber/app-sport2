import type { Profile, WorkoutStep } from '../../types';
import { stepsMinutes } from '../../zwo';
import { FORMATS } from '../besoins';
import { clamp as cap, Content, Recipe, round } from '../recette';

// ---------- Vélo (blocs en % de FTP, lus par la montre et le home trainer) ----------

export function bike({ quality, min, week, specific, event, soft }: Recipe, p: Profile): Content {
  const w = (pct: number, feel: string) => (p.ftpW ? `à {w:${pct}}` : feel);
  const warm: WorkoutStep = { min: 10, pct: 50, pctEnd: 68, label: 'Échauffement' };
  const build = (reps: number, on: number, pct: number, off: number, label: string): WorkoutStep[] => {
    const steps = [warm];
    for (let i = 1; i <= reps; i++) {
      steps.push({ min: on, pct, label: `${label} ${i}/${reps}` });
      if (i < reps) steps.push({ min: off, pct: 55, label: 'Récup' });
    }
    const left = min - stepsMinutes(steps);
    return [...steps, ...(left > 10 ? [{ min: left - 5, pct: 65, label: 'Endurance' }] : []), { min: left > 10 ? 5 : Math.max(5, left), pct: 55, pctEnd: 45, label: 'Retour au calme' }];
  };
  if (quality === 'test') {
    const steps: WorkoutStep[] = [{ min: min - 40, pct: 50, pctEnd: 75, label: 'Échauffement' }, { min: 5, pct: 100, label: 'Ouverture' }, { min: 5, pct: 50, label: 'Récup' }, { min: 20, pct: 105, label: 'Test 20 min' }, { min: 10, pct: 50, label: 'Retour au calme' }];
    return {
      sport: 'bike',
      title: 'Test FTP, 20 minutes',
      description: 'Test : 20 min le plus fort possible, sans partir trop vite : tu dois pouvoir accélérer sur les 3 dernières. Ta FTP vaut 95 % de la puissance moyenne. Sans capteur, note ta fréquence cardiaque moyenne et ton ressenti. Donne-moi le résultat après.',
      durationMin: stepsMinutes(steps),
      intensity: 'hard',
      steps,
    };
  }
  const racePct = event && FORMATS[event].bikePct;
  // Course proche : la sortie longue contient des blocs à l'allure du jour J
  if (quality === 'long' && specific && min >= 90 && racePct && racePct < 90) {
    const on = racePct < 75 ? 40 : 20;
    const reps = cap(Math.floor((min * 0.45) / (on + 5)), 1, 4);
    const left = min - 20 - reps * on - (reps - 1) * 5;
    const steps: WorkoutStep[] = [warm, { min: left, pct: 65, cadence: 88, label: 'Endurance' }];
    for (let i = 1; i <= reps; i++) {
      steps.push({ min: on, pct: racePct, cadence: 88, label: `Allure course ${i}/${reps}` });
      if (i < reps) steps.push({ min: 5, pct: 60, label: 'Récup' });
    }
    steps.push({ min: 10, pct: 55, pctEnd: 45, label: 'Retour au calme' });
    return {
      sport: 'bike',
      title: 'Sortie longue, allure de course',
      description: `Endurance ${w(65, 'en pouvant parler')}, puis ${reps} × ${on} min à ton allure de course (${p.ftpW ? `{w:${racePct}}` : '6/10 de ressenti'}), récup 5 min souple. En position de course. Mange et bois toutes les 20 min, comme le jour J.`,
      durationMin: stepsMinutes(steps),
      distanceKm: round((min / 60) * 29, 5),
      intensity: 'moderate',
      steps,
    };
  }
  if (quality === 'tempo' || (soft && quality !== 'long' && quality !== 'endurance')) {
    const reps = min >= 60 ? 3 : 2;
    const steps = build(reps, 8, 83, 4, 'Tempo');
    return { sport: 'bike', title: `Tempo ${reps} × 8 min`, description: `${reps} × 8 min ${w(83, 'à 6/10 de ressenti')}, récup 4 min souple. Soutenu mais jamais à fond.`, durationMin: stepsMinutes(steps), distanceKm: round((stepsMinutes(steps) / 60) * 29, 5), intensity: 'moderate', steps };
  }
  if (quality === 'cotes') {
    const reps = cap(Math.floor((min - 11) / 10), 2, 4 + Math.min(week, 1));
    const steps = build(reps, 6, 85, 4, 'Force').map((x) => (x.pct === 85 ? { ...x, cadence: 55 } : x));
    return { sport: 'bike', title: `Force ${reps} × 6 min`, description: `${reps} × 6 min ${w(85, 'à 7/10 de ressenti')} en gros braquet, 50 à 60 rpm, assis, sans tirer sur le dos. Récup 4 min souple. Arrête si les genoux tirent.`, durationMin: stepsMinutes(steps), distanceKm: round((stepsMinutes(steps) / 60) * 27, 5), intensity: 'moderate', steps };
  }
  if (quality === 'pma' || quality === 'seuil') {
    const pma = quality === 'pma';
    const [on, off, pct] = pma ? [3, 3, 112] : [10, 4, 95];
    const reps = cap(Math.floor((min - 15 + off) / (on + off)), 2, pma ? 5 + Math.min(week, 2) : 3);
    const steps = build(reps, on, pct, off, pma ? 'PMA' : 'Seuil');
    return {
      sport: 'bike',
      title: `${pma ? 'PMA' : 'Seuil'} ${reps} × ${on} min`,
      description: `${reps} × ${on} min ${w(pct, pma ? 'à 9/10 de ressenti' : 'à 7/10 de ressenti')}, récup ${off} min souple. Cadence 90 à 95 rpm.`,
      durationMin: stepsMinutes(steps),
      distanceKm: round((stepsMinutes(steps) / 60) * 30, 5),
      intensity: 'hard',
      steps,
    };
  }
  const steps: WorkoutStep[] = [warm, { min: min - 15, pct: 65, cadence: 90, label: 'Endurance' }, { min: 5, pct: 55, pctEnd: 45, label: 'Retour au calme' }];
  return {
    sport: 'bike',
    title: quality === 'long' && min >= 90 ? 'Sortie longue' : 'Endurance vélo',
    description: `Endurance ${w(65, 'en pouvant parler')}, souple autour de 90 rpm.${min >= 90 ? ' Bois et mange régulièrement.' : ''}`,
    durationMin: min,
    distanceKm: round((min / 60) * 28, 5),
    intensity: 'easy',
    steps,
  };
}
