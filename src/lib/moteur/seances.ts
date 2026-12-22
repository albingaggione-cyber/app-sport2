import { parseClock } from '../goalGaps';
import { RENFO_TEMPLATES } from '../renfo/templates';
import { Intensity, Profile, Session, Sport, WorkoutStep } from '../types';
import { stepsMinutes } from '../zwo';
import { Quality } from './regles';

// La bibliothèque de séances : chaque séance est calculée pour la personne (allures, volume) et le temps qu'elle a.
// Les cibles sont des repères vivants ({allure:94}) : elles suivent le profil comme les textes du coach.

export type Content = Pick<Session, 'sport' | 'title' | 'description' | 'durationMin' | 'distanceKm' | 'intensity' | 'steps' | 'renfo'>;

export interface Recipe {
  sport: Sport;
  quality: Quality;
  min: number;
  /** Semaine dans la phase, à partir de 0 : la séance grossit un peu à chaque fois */
  week: number;
  /** Course proche : efforts plus longs */
  specific?: boolean;
  /** Ce que la course demande : 3000 m du Class Tri, ou course à pied seule (pas de nage à renforcer) */
  event?: 'classtri' | 'course';
  /** Éducatifs vus dans les séances du club (natation) */
  drills?: string[];
  /** Deuxième séance du même type dans la semaine : contenu différent */
  second?: boolean;
}

const cap = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const round = (x: number, to: number) => Math.round(x / to) * to;

export function buildSession(r: Recipe, p: Profile): Content {
  if (r.sport === 'swim') return swim(r, p);
  if (r.sport === 'bike') return bike(r, p);
  if (r.sport === 'strength') return strength(r);
  return run(r, p);
}

// ---------- Course ----------

function run({ quality, min, week, specific, event }: Recipe, p: Profile): Content {
  // VMA inconnue : cible au ressenti, pas d'allure inventée
  const at = (pct: string, feel: number) => (p.vmaKmh ? `à {allure:${pct}}` : `à ${feel}/10 de ressenti`);
  const km = (avgPct: number) => (p.vmaKmh ? Math.round(((p.vmaKmh * avgPct) / 100) * (min / 60) * 2) / 2 : undefined);
  const easy = at('65-72', 3);
  if (quality === 'vma' || quality === 'seuil') {
    const race = quality === 'vma' && specific && event === 'classtri';
    const [rest, target, most] = quality === 'seuil' ? [2, at('86', 7), 3 + (week > 1 ? 1 : 0)] : race ? [2, at('94', 8), 4 + Math.min(week, 2)] : [1, at('100', 9), 10 + 2 * Math.min(week, 3)];
    const fit = (e: number) => Math.floor((min - 27 + rest) / (e + rest));
    const effort = quality !== 'seuil' ? (race ? 3 : 1) : specific && fit(10) >= 3 ? 10 : 8;
    const reps = cap(fit(effort), 2, most);
    const used = reps * effort + (reps - 1) * rest;
    const warm = Math.max(10, min - 12 - used);
    return {
      sport: 'run',
      title: `${quality === 'seuil' ? 'Seuil' : race ? 'Allure 3000 m' : 'VMA'} ${reps} × ${effort} min`,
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

// ---------- Vélo (blocs en % de FTP, lus par la montre et le home trainer) ----------

function bike({ quality, min, week }: Recipe, p: Profile): Content {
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

// ---------- Natation (le volume part du 400 m de la personne, pas de la séance des meilleures lignes) ----------

function swim({ quality, min, week, drills, second }: Recipe, p: Profile): Content {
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

// ---------- Renfo : séances types de l'app, sans matériel ----------

function strength({ min, week, event }: Recipe): Content {
  const id = min < 20 ? 'gainage-express' : week % 2 && event !== 'course' ? 'haut-nageur' : 'prevention-course';
  const t = RENFO_TEMPLATES.find((x) => x.id === id)!;
  return { sport: 'strength', title: t.title, description: t.summary, durationMin: t.durationMin, intensity: id === 'gainage-express' ? 'easy' : 'moderate', renfo: t.plan };
}
