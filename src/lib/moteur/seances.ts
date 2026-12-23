import { parseClock } from '../goalGaps';
import { estimateMin } from '../renfo/plan';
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
  /** Côtes longues, au même effort qu'un seuil */
  longHills?: boolean;
  /** Il a accès à une salle de sport */
  gym?: boolean;
  /** Aucun renfo depuis des semaines : deux tours au lieu de trois */
  newToStrength?: boolean;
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

function run({ quality, min, week, specific, event, racePct, soft, longHills }: Recipe, p: Profile): Content {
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

/** Charges de salle, trois répétitions en réserve : assez pour progresser, peu de courbatures le lendemain */
const heavy = (ex: string, reps: string, restSec: number, load = 'charge qui te laisse 3 répétitions en réserve') => ({ ex, reps, restSec, rpe: 6, load });
const GYM: Record<'jambes' | 'haut', { title: string; items: ReturnType<typeof heavy>[] }> = {
  jambes: { title: 'Muscu salle, jambes et dos', items: [heavy('presse', '10', 60), heavy('tirage_vertical', '10', 60), heavy('hip_thrust', '12', 45), heavy('mollets', '12', 0, 'un haltère si 15 répétitions sont faciles')] },
  haut: { title: 'Muscu salle, corps entier', items: [heavy('squat_goblet', '10', 60, 'un haltère qui te laisse 3 répétitions en réserve'), heavy('rowing_haltere', '10', 60), heavy('sdt_roumain', '10', 60), heavy('developpe_epaules', '10', 0)] },
};

function strength({ min, week, swims = true, second, gym, newToStrength }: Recipe): Content {
  if (gym && min >= 20) {
    const { title, items } = GYM[second ? 'haut' : 'jambes'];
    const rounds = newToStrength ? 2 : 3;
    const warm = { name: 'Échauffement', rounds: 1, restRoundSec: 60, items: [{ ex: 'balances_jambe', reps: '10', restSec: 10, rpe: 3 }, { ex: 'moulinets_bras', sec: 30, restSec: 10, rpe: 3 }, { ex: 'squat', reps: '12', restSec: 0, rpe: 3 }] };
    const core = { name: 'Gainage', rounds: 2, restRoundSec: 45, items: second ? [{ ex: 'dead_bug', reps: '10', restSec: 15, rpe: 5 }, { ex: 'bird_dog', reps: '10', restSec: 0, rpe: 5 }] : [{ ex: 'planche', sec: 30, restSec: 20, rpe: 6 }, { ex: 'planche_laterale', sec: 20, restSec: 0, rpe: 6 }] };
    const plan = { place: 'salle' as const, blocks: [warm, { name: 'Force', rounds, restRoundSec: 90, items }, core] };
    return { sport: 'strength', title, description: `Technique d'abord : à la fin de chaque série, tu dois sentir qu'il te restait 3 répétitions propres.${newToStrength ? ' Deux tours cette semaine, trois la prochaine : ça évite de marcher en crabe deux jours.' : ''}`, durationMin: round(estimateMin(plan), 5) + 5, intensity: 'moderate', renfo: plan };
  }
  const id = min < 20 ? 'gainage-express' : !!(week % 2) === !!second ? 'prevention-course' : swims ? 'haut-nageur' : 'jambes-gainage';
  const t = RENFO_TEMPLATES.find((x) => x.id === id)!;
  return { sport: 'strength', title: t.title, description: t.summary, durationMin: t.durationMin, intensity: id === 'gainage-express' ? 'easy' : 'moderate', renfo: t.plan };
}

// ---------- Reprendre une séance existante sans la réécrire ----------

/**
 * Raccourcit ou allonge une séance vélo structurée. Pour raccourcir, dans l'ordre : échauffement, récups et retour au calme,
 * puis des efforts un peu plus courts, puis une répétition de moins ; on garde ce qui laisse le plus de travail.
 */
export function resizeSteps(steps: WorkoutStep[], min: number): WorkoutStep[] | null {
  const top = Math.max(...steps.map((x) => x.pct));
  const effort = (x: WorkoutStep) => x.pct === top && top > 78;
  const worksOf = (ss: WorkoutStep[]) => ss.flatMap((x, i) => (effort(x) ? [i] : []));
  const n = worksOf(steps).length;
  const least = (ss: WorkoutStep[], i: number) => {
    const x = ss[i];
    if (i === 0) return Math.min(x.min, 9);
    if (i === ss.length - 1) return Math.min(x.min, 5);
    if (x.pct >= 78) return x.min;
    return n > 1 && i > worksOf(ss)[0] && i < worksOf(ss)[worksOf(ss).length - 1] ? Math.ceil(x.min * 0.6) : 5;
  };
  let out = steps.map((x) => ({ ...x }));
  if (stepsMinutes(out) > min) {
    let best: { work: number; out: WorkoutStep[]; full: number[] } | undefined;
    for (let reps = Math.max(n, 1); reps >= Math.min(2, Math.max(n, 1)); reps--)
      for (const f of n ? [1, 0.88, 0.75] : [1]) {
        const last = worksOf(steps)[reps - 1];
        // Une répétition retirée part avec la récup qui la précède
        const kept = n ? steps.filter((x, i) => i <= last || i > worksOf(steps)[n - 1]) : steps;
        const next = kept.map((x) => (effort(x) ? { ...x, min: Math.max(1, Math.round(x.min * f)) } : { ...x }));
        const floor = next.map((_, i) => least(next, i));
        const work = next.filter(effort).reduce((t, x) => t + x.min, 0);
        if (floor.reduce((t, x) => t + x, 0) <= min && (!best || work > best.work)) best = { work, out: next.map((x, i) => ({ ...x, min: floor[i] })), full: next.map((x) => x.min) };
      }
    if (!best) return null;
    out = best.out;
    const full = best.full;
    // Le temps qui reste revient d'abord aux récups, puis à l'échauffement, puis au reste du facile
    let left = min - stepsMinutes(out);
    const inner = out.flatMap((x, i) => (i > 0 && i < out.length - 1 && !effort(x) ? [i] : []));
    for (const i of [...inner, 0, out.length - 1]) {
      const more = Math.min(left, full[i] - out[i].min);
      out[i].min += more;
      left -= more;
    }
    if (left) out[inner.sort((a, b) => out[b].min - out[a].min).find((i) => !n || i > worksOf(out).at(-1)!) ?? 0].min += left;
  } else {
    const works = () => worksOf(out);
    while (works().length >= 2 && stepsMinutes(out) + out[works()[1]].min + out[works()[1] - 1].min <= min) {
      const w = works();
      out.splice(w[w.length - 1] + 1, 0, { ...out[w[1] - 1] }, { ...out[w[1]] });
    }
    const longest = out.map((_, i) => i).filter((i) => out[i].pct < 78).sort((a, b) => out[b].min - out[a].min)[0];
    if (longest === undefined) return null;
    out[longest].min += min - stepsMinutes(out);
  }
  const count = worksOf(out).length;
  let k = 0;
  return out.map((x) => (effort(x) && x.label ? { ...x, label: x.label.replace(/\s*\d+\s*\/\s*\d+/, '') + ` ${++k}/${count}` } : x));
}
