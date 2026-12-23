import { parseClock } from '../../goalGaps';
import type { Intensity, Profile } from '../../types';
import { clamp as cap, Content, Recipe, round } from '../recette';

// ---------- Natation (le volume part du 400 m de la personne, pas de la séance des meilleures lignes) ----------

export function swim({ quality, min, week, drills, second }: Recipe, p: Profile): Content {
  const t400 = parseClock(p.swim400 || '');
  const pace = t400 ? t400 / 4 : 130;
  const at = (delta: number, feel: string) => (t400 ? `à {nage${delta ? `:+${delta}` : ''}}` : feel);
  // Récup comprises, on nage environ 30 % moins vite que l'allure du 400 m
  const total = cap(round((min * 6000) / (pace * 1.3), 100), 800, 4000);
  const warm = pace > 105 ? 200 : 300;
  const drill = drills?.length ? drills.slice(0, 2).join(', ') : 'rattrapé';
  const drillReps = total >= 1800 ? 6 : 4;
  const head = `Échauffement : ${warm} m au choix, puis ${drillReps} × 50 m éducatifs (${drill}), récup 15 s.`;
  const left = total - warm - drillReps * 50 - 100;
  if (quality === 'test')
    return {
      sport: 'swim',
      title: 'Test 400 m nage',
      description: `Échauffement : 300 m au choix, puis 4 × 50 m en accélérant, récup 20 s.\nTest : 400 m chronométré, départ dans l'eau, régulier : les 100 derniers mètres aussi vite que les premiers.\nPuis 200 à 400 m souples avec pull-buoy. Donne-moi ton temps après.`,
      durationMin: min,
      distanceKm: 1.1,
      intensity: 'hard',
    };
  let body: string;
  let title: string;
  let intensity: Intensity;
  let main: number;
  if (quality === 'allure400') {
    const reps = cap(Math.floor(left / 100) - 2, 4, 8 + 2 * Math.min(week, 2));
    const pull = Math.max(0, left - reps * 100);
    main = reps * 100 + pull;
    body = `Corps : ${reps} × 100 m ${at(0, 'à l’allure de ton 400 m')}, récup 20 s.${pull ? ` Puis ${pull} m pull-buoy souple.` : ''}`;
    title = `Allure 400 m, ${reps} × 100 m`;
    intensity = 'hard';
  } else if (second) {
    const reps = Math.max(4, Math.floor((left - 200) / 100));
    const pull = Math.max(0, left - reps * 100);
    main = reps * 100 + pull;
    body = `Corps : ${reps} × 100 m ${at(8, 'en aisance')}, récup 20 s, en comptant tes mouvements de bras : un de moins par longueur, sans ralentir.${pull ? ` Puis ${pull} m pull-buoy souple.` : ''}`;
    title = 'Technique et glisse';
    intensity = 'easy';
  } else {
    const len = left >= 1200 ? 300 : 200;
    const reps = Math.max(1, Math.floor(left / len));
    const more = left - reps * len;
    main = reps * len + more;
    body = `Corps : ${reps} × ${len} m ${at(8, 'en aisance')}, récup 20 s : une avec pull-buoy en cherchant l'amplitude, une en nage complète.${more ? ` Puis ${more} m souple.` : ''}`;
    title = 'Technique et endurance';
    intensity = 'easy';
  }
  const meters = warm + drillReps * 50 + main + 100;
  return { sport: 'swim', title, description: `${head}\n${body}\nRetour au calme : 100 m souple.`, durationMin: min, distanceKm: meters / 1000, intensity };
}
