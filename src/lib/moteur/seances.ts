import { parseClock } from '../goalGaps';
import { RENFO_TEMPLATES } from '../renfo/templates';
import { Intensity, Profile, Session, Sport, WorkoutStep } from '../types';
import { stepsMinutes } from '../zwo';
import { Format, FORMATS } from './besoins';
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
  /** La course préparée */
  event?: Format;
  /** Allure de course visée, en % de VMA (chrono visé) ; sinon celle d'usage pour ce format */
  racePct?: number;
  /** Version plus douce : moins d'allure, moins de répétitions */
  soft?: boolean;
  /** Éducatifs vus dans les séances du club (natation) */
  drills?: string[];
  /** Deuxième séance du même type dans la semaine : contenu différent */
  second?: boolean;
  /** Il nage : le renfo du nageur sert (par défaut) */
  swims?: boolean;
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

const HARD_RUN: Quality[] = ['vma', 'seuil'];

function run({ quality, min, week, specific, event, racePct, soft }: Recipe, p: Profile): Content {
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
    const reps = min >= 50 ? 3 : 2;
    const effort = min >= 40 ? 6 : 5;
    const warm = min - 10 - reps * effort - (reps - 1) * 2;
    return {
      sport: 'run',
      title: `Tempo ${reps} × ${effort} min`,
      description: `Échauffement : ${warm} min ${easy}.\nCorps : ${reps} × ${effort} min ${at('80', 6)}, récup 2 min en trottinant. Tu dois finir en te disant que tu pouvais en faire une de plus.\nRetour au calme : 10 min très facile.`,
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

// ---------- Vélo (blocs en % de FTP, lus par la montre et le home trainer) ----------

function bike({ quality, min, week, specific, event, soft }: Recipe, p: Profile): Content {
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

// ---------- Renfo : séances types de l'app, sans matériel ----------

function strength({ min, week, swims = true, second }: Recipe): Content {
  const id = min < 20 ? 'gainage-express' : !!(week % 2) === !!second ? 'prevention-course' : swims ? 'haut-nageur' : 'jambes-gainage';
  const t = RENFO_TEMPLATES.find((x) => x.id === id)!;
  return { sport: 'strength', title: t.title, description: t.summary, durationMin: t.durationMin, intensity: id === 'gainage-express' ? 'easy' : 'moderate', renfo: t.plan };
}

// ---------- Reprendre une séance existante sans la réécrire ----------

/** Raccourcit ou allonge une séance vélo structurée en retirant ou en ajoutant des répétitions, puis en ajustant le facile */
export function resizeSteps(steps: WorkoutStep[], min: number): WorkoutStep[] | null {
  const top = Math.max(...steps.map((x) => x.pct));
  let out = steps.map((x) => ({ ...x }));
  const works = () => out.map((x, i) => (x.pct === top && top > 78 ? i : -1)).filter((i) => i >= 0);
  // Une répétition = l'effort et la récup qui le précède
  while (stepsMinutes(out) > min && works().length > 2) {
    const w = works();
    const i = w[w.length - 1];
    out.splice(i - 1, 2);
  }
  while (works().length >= 2 && stepsMinutes(out) + out[works()[1]].min + out[works()[1] - 1].min <= min) {
    const w = works();
    out.splice(w[w.length - 1] + 1, 0, { ...out[w[1] - 1] }, { ...out[w[1]] });
  }
  // Le reste se prend sur les parties faciles, en gardant 8 min d'échauffement et 5 de retour au calme
  let left = min - stepsMinutes(out);
  const easy = out.map((x, i) => i).filter((i) => out[i].pct < 78).sort((a, b) => out[b].min - out[a].min);
  for (const i of easy) {
    if (!left) break;
    const least = i === 0 ? 8 : 4;
    const next = Math.max(least, out[i].min + left);
    left -= next - out[i].min;
    out[i].min = next;
  }
  if (left) return null;
  const count = works().length;
  let k = 0;
  out = out.map((x) => (x.pct === top && top > 78 && x.label ? { ...x, label: x.label.replace(/\s*\d+\s*\/\s*\d+/, '') + ` ${++k}/${count}` } : x));
  return out;
}
