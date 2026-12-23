import type { Profile } from '../../types';
import { FORMATS } from '../besoins';
import type { Quality } from '../regles';
import { clamp as cap, Content, Recipe } from '../recette';

// ---------- Course ----------

const HARD_RUN: Quality[] = ['vma', 'seuil'];

export function run({ quality, min, week, specific, event, racePct, soft, longHills }: Recipe, p: Profile): Content {
  // VMA inconnue : cible au ressenti, pas d'allure inventée
  const at = (pct: string, feel: number) => (p.vmaKmh ? `à {allure:${pct}}` : `à ${feel}/10 de ressenti`);
  const km = (avgPct: number) => (p.vmaKmh ? Math.round(((p.vmaKmh * avgPct) / 100) * (min / 60) * 2) / 2 : undefined);
  const easy = at('65-72', 3);
  const race = racePct ?? (event && FORMATS[event].runPct) ?? 82;
  if (quality === 'test')
    return {
      sport: 'run',
      title: 'Test VMA, 6 minutes',
      description: `Échauffement : ${min - 25} min ${easy}, 4 accélérations de 15 s, 3 min de marche.\nTest : 6 min à fond, le plus régulier possible, sur piste ou terrain plat. Note la distance : 1 500 m = 15 km/h de VMA.\nRetour au calme : 10 min très facile. Donne-moi ta distance après.`,
      durationMin: min,
      distanceKm: km(72),
      intensity: 'hard',
    };
  if (quality === 'cotes' && longHills) {
    // Montée de 2 min et retour en trottinant : environ 4 min 30 la répétition
    const reps = cap(Math.floor((min - 24) / 4.5), 4, 8);
    const warm = min - 10 - Math.round(reps * 4.5);
    return {
      sport: 'run',
      title: `Côtes ${reps} × 2 min`,
      description: `Échauffement : ${warm} min ${easy}, puis 3 lignes droites.\nCorps : ${reps} × 2 min en montée (pente de 4 à 6 %) à 7/10 de ressenti, le même effort que ton seuil : tu dois pouvoir dire quelques mots en haut. Récup : redescends en trottinant.\nBosse trop courte ? Fais ${reps * 2} × 1 min, même effort.\nRetour au calme : 10 min très facile. L'allure affichée sera plus lente, c'est normal : règle-toi à l'effort.`,
      durationMin: min,
      distanceKm: km(68),
      intensity: 'hard',
    };
  }
  if (quality === 'cotes') {
    const reps = cap(Math.floor((min - 27) / 2.5), 4, 8 + 2 * Math.min(week, 2));
    const warm = min - 12 - Math.round(reps * 2.5);
    return {
      sport: 'run',
      title: `Côtes ${reps} × 45 s`,
      description: `Échauffement : ${warm} min ${easy}, puis 3 lignes droites.\nCorps : ${reps} × 45 s en montée (pente de 5 à 8 %) à 8/10 de ressenti, buste droit, appuis courts. Récup : redescends en trottinant.\nRetour au calme : 10 min très facile.`,
      durationMin: min,
      distanceKm: km(70),
      intensity: 'hard',
    };
  }
  if (quality === 'tempo' || (soft && HARD_RUN.includes(quality))) {
    const reps = cap(Math.floor((min - 20) / 7), 2, 4);
    const effort = 5;
    const warm = min - 8 - reps * effort - (reps - 1) * 2;
    return {
      sport: 'run',
      title: `Tempo ${reps} × ${effort} min`,
      description: `Échauffement : ${warm} min ${easy}.\nCorps : ${reps} × ${effort} min ${at('80-85', 6)}, récup 2 min en trottinant. Tu dois finir en te disant que tu pouvais en faire une de plus.\nRetour au calme : 8 min très facile.`,
      durationMin: min,
      distanceKm: km(72),
      intensity: 'moderate',
    };
  }
  // Course proche : la sortie longue apprend l'allure du jour J, sur la fin
  if (quality === 'long' && specific && min >= 70 && event && event !== 'classtri' && event !== 'XL' && race < 86) {
    const [reps, effort] = event === 'marathon' ? [2, min >= 110 ? 20 : 12] : [3, 8];
    const warm = min - 10 - reps * effort - (reps - 1) * 3;
    return {
      sport: 'run',
      title: 'Sortie longue, allure de course',
      description: `${warm} min ${easy}, en pouvant parler.\nPuis ${reps} × ${effort} min à ton allure de course (${p.vmaKmh ? `{allure:${race}}` : '6/10 de ressenti'}), récup 3 min facile.\nFinis par 10 min très facile. Entraîne-toi à boire et à manger comme le jour J.`,
      durationMin: min,
      distanceKm: km(71),
      intensity: 'moderate',
    };
  }
  if (quality === 'vma' || quality === 'seuil') {
    const track = quality === 'vma' && specific && event === 'classtri';
    const [rest, target, most] = quality === 'seuil' ? [2, at('86', 7), 3 + (week > 1 ? 1 : 0)] : track ? [2, at('94', 8), 4 + Math.min(week, 2)] : [1, at('100', 9), 10 + 2 * Math.min(week, 3)];
    const fit = (e: number) => Math.floor((min - 27 + rest) / (e + rest));
    const effort = quality !== 'seuil' ? (track ? 3 : 1) : specific && fit(10) >= 3 ? 10 : 8;
    const reps = cap(fit(effort), 2, most);
    const used = reps * effort + (reps - 1) * rest;
    const warm = Math.max(10, min - 12 - used);
    return {
      sport: 'run',
      title: `${quality === 'seuil' ? 'Seuil' : track ? 'Allure 3000 m' : 'VMA'} ${reps} × ${effort} min`,
      description: `Échauffement : ${warm} min ${easy}, puis 3 lignes droites.\nCorps : ${reps} × ${effort} min ${target}, récup ${rest} min en trottinant. La dernière doit être aussi rapide que la première.\nRetour au calme : 10 min très facile.`,
      durationMin: warm + 12 + used,
      distanceKm: km(quality === 'seuil' ? 76 : 74),
      intensity: 'hard',
    };
  }
  const strides = quality === 'endurance' && min >= 35;
  return {
    sport: 'run',
    title: quality === 'long' && min >= 60 ? 'Sortie longue' : 'Footing',
    description: `${min} min ${easy}, en pouvant parler.${strides ? ' Finis par 4 lignes droites, sans forcer.' : ''}`,
    durationMin: min,
    distanceKm: km(68),
    intensity: 'easy',
  };
}
