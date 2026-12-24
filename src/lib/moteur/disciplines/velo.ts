import type { Intensity, Profile, WorkoutStep } from '../../types';
import { stepsMinutes } from '../../zwo';
import { type Format, FORMATS } from '../besoins';
import { clamp, Content, Level, Recipe, round } from '../recette';
import type { Quality } from '../regles';

// ---------- Vélo : blocs en % de FTP, lus par la montre et le home trainer ----------
// Un catalogue de formes (FORMS), un choix (rank), une dose (fit), puis des blocs et un texte tirés des mêmes chiffres.
// Preuves : 30/15 au-dessus de 4 × 5 min chez 16 compétiteurs (Rønnestad) ; affûtage : volume −41 à −60 %, intensité gardée
// (méta-analyse 2023) ; force à basse cadence : aucune supériorité solide (revue 2017) ; 30/30 : fédération (FFC).
// Test 2 × 8 min : test de terrain CTS. Doses, cadences, récups, bornes par âge et par niveau : usage d'entraîneur.

/** [répétitions ou séries, minutes ou répétitions par série] */
type Dose = [number, number];
/** F foncier (calibrage et transition aussi), D développement, S spécifique, A affûtage et compétition */
type Period = 'F' | 'D' | 'S' | 'A';
interface Ctx {
  level: Level;
  age: number;
  period: Period;
  event: Recipe['event'];
  indoor: boolean;
  /** Semaine de charge dans la phase */
  week: number;
  racePct?: number;
}
interface Form {
  for: Quality[];
  name: string;
  /** Fin du titre, après la dose */
  tail?: string;
  phases: string;
  levels?: Level[];
  when?: (c: Ctx) => boolean;
  pct: number;
  /** Ressenti /10 */
  rpe: string;
  cadence?: number;
  intensity: Intensity;
  /** Du plus court au plus gros : même rang, même effort à peu près d'une forme à l'autre */
  doses: Dose[];
  /** Quand le temps manque, du plus gros au plus court */
  short: Dose[];
  /** Récup entre deux blocs (ou deux séries) */
  off: (size: number) => number;
  label: string;
  /** Contenu d'un bloc quand ce n'est pas un simple palier */
  unit?: (size: number, i: number) => WorkoutStep[];
  /** Phrase du corps, sans la récup, quand « N × M min » ne suffit pas */
  body?: (d: Dose, at: At) => string;
  tip: string;
}
/** Cible en watts si la FTP est connue, ressenti sinon */
type At = (pct: number | string, rpe: string) => string;

const HARD_BIKE: Quality[] = ['vma', 'pma', 'seuil', 'cotes', 'allure400'];
const LONG_RACES: Format[] = ['M', 'L', 'XL', 'velo'];
const isLong = (c: { event: Recipe['event'] }) => !!c.event && LONG_RACES.includes(c.event);
const ERG = 'Sur home trainer, coupe le mode ERG : il réagit trop lentement.';

/** Séries d'efforts courts : la dernière récup de la série se fond dans celle d'après */
const repeats = (on: number, off: number, pct: number, easy: number) => (reps: number, serie: number): WorkoutStep[] =>
  Array.from({ length: reps }).flatMap((_, i) => [
    { min: on, pct, cadence: 95, label: `Série ${serie}, vite ${i + 1}/${reps}` },
    ...(i < reps - 1 ? [{ min: off, pct: easy, label: 'Souple' }] : []),
  ]);
const series = (on: string, off: string, pct: number, rpe: string) => ([n, size]: Dose, at: At) =>
  `${n > 1 ? `${n} séries de ` : ''}${size} × (${on} ${at(pct, rpe)}, ${off} souple)`;

const FORMS: Form[] = [
  // PMA. Endurance entre les efforts courts, puis efforts plus longs quand la course approche
  {
    for: ['pma'], name: 'PMA', tail: ' × 30/30', phases: 'FD', pct: 118, rpe: '8', cadence: 95, intensity: 'hard',
    doses: [[2, 8], [2, 9], [2, 10], [3, 7], [2, 12], [3, 8]], short: [[2, 6], [1, 12], [1, 8]], off: () => 6, label: 'PMA',
    unit: repeats(0.5, 0.5, 118, 50), body: series('30 s', '30 s', 118, '8'),
    tip: 'Pars prudent : la dernière série doit être aussi rapide que la première.',
  },
  {
    for: ['pma'], name: 'PMA courte', phases: 'FS', pct: 114, rpe: '9', cadence: 95, intensity: 'hard',
    doses: [[5, 2], [6, 2], [7, 2], [8, 2], [9, 2], [9, 2]], short: [[4, 2], [3, 2]], off: () => 2, label: 'PMA',
    tip: 'Tu respires fort dès la première minute, sans sprinter au départ.',
  },
  {
    for: ['pma'], name: 'PMA', phases: 'DS', pct: 110, rpe: '9', cadence: 92, intensity: 'hard',
    doses: [[4, 3], [5, 3], [4, 4], [6, 3], [5, 4], [4, 5]], short: [[3, 3], [2, 3]], off: (m) => Math.min(m, 4), label: 'PMA',
    tip: 'Reste régulier du début à la fin. Si tu ne tiens plus la cible, passe en souple jusqu’au prochain bloc.',
  },
  {
    for: ['pma'], name: 'PMA', tail: ' × 30/15', phases: 'DS', levels: [2], when: (c) => c.age >= 18 && c.week >= 2, pct: 116, rpe: '9', cadence: 95, intensity: 'hard',
    doses: [[2, 9], [2, 11], [3, 9], [3, 10], [3, 11], [3, 13]], short: [[2, 7], [1, 12], [1, 9]], off: () => 3, label: 'PMA',
    unit: repeats(0.5, 0.25, 116, 50), body: series('30 s', '15 s', 116, '9'),
    tip: `La puissance la plus haute que tu tiens régulière jusqu’à la dernière. ${ERG}`,
  },
  {
    for: ['pma'], name: 'PMA relances', phases: 'S', levels: [2], when: (c) => c.age >= 18 && c.age < 55 && (c.event === 'velo' || c.event === 'duathlon'), pct: 132, rpe: '9 à 10', cadence: 100, intensity: 'hard',
    doses: [[4, 1], [4, 1], [5, 1], [5, 1], [6, 1], [6, 1]], short: [[3, 1]], off: () => 4, label: 'Relance',
    tip: `Comme pour suivre une attaque : pars fort et tiens. Récupère vraiment entre deux. ${ERG}`,
  },
  {
    for: ['pma'], name: 'PMA rappel', phases: 'A', pct: 112, rpe: '8 à 9', cadence: 95, intensity: 'hard',
    doses: [[3, 2], [3, 2], [4, 2], [4, 2]], short: [[2, 2]], off: () => 3, label: 'PMA',
    tip: 'Peu d’efforts, à la bonne intensité : tu gardes le rythme et tu arrives frais.',
  },
  {
    for: ['pma'], name: 'PMA rappel', tail: ' × 30/30', phases: 'A', pct: 118, rpe: '8', cadence: 95, intensity: 'hard',
    doses: [[1, 10], [1, 10], [1, 12], [1, 12]], short: [[1, 8]], off: () => 0, label: 'PMA',
    unit: repeats(0.5, 0.5, 118, 50), body: series('30 s', '30 s', 118, '8'),
    tip: 'Une seule série, pour garder du rythme. Finis avec de l’envie.',
  },
  // Seuil
  {
    for: ['seuil'], name: 'Seuil', phases: 'DS', pct: 96, rpe: '7 à 8', cadence: 90, intensity: 'hard',
    doses: [[3, 8], [3, 9], [3, 10], [4, 8], [3, 12], [4, 9]], short: [[2, 10], [2, 8], [2, 6]], off: () => 4, label: 'Seuil',
    tip: 'Dur mais régulier : quelques mots possibles, pas une phrase.',
  },
  {
    for: ['seuil'], name: 'Seuil bas', phases: 'FDS', when: (c) => c.period !== 'S' || !c.event || isLong(c), pct: 90, rpe: '6 à 7', cadence: 88, intensity: 'hard',
    doses: [[3, 9], [3, 10], [3, 12], [2, 20], [3, 14], [3, 15]], short: [[2, 12], [2, 10], [2, 8], [2, 6]], off: (m) => (m < 10 ? 4 : 5), label: 'Seuil bas',
    tip: 'Juste sous ton seuil (sweet spot) : soutenu, tu dois finir en pouvant en faire un peu plus.',
  },
  {
    for: ['seuil'], name: 'Seuil progressif', phases: 'FDS', when: (c) => c.period !== 'S' || !isLong(c), pct: 97, rpe: '8', cadence: 90, intensity: 'hard',
    doses: [[3, 9], [3, 9], [2, 15], [3, 12], [3, 12], [3, 12]], short: [[2, 12], [2, 9], [2, 6], [1, 12]], off: () => 4, label: 'Seuil',
    unit: (m, i) => [85, 91, 97].map((pct, k) => ({ min: m / 3, pct, cadence: 90, label: `Bloc ${i}, palier ${k + 1}/3` })),
    body: ([n, m], at) => `${n > 1 ? `${n} × ` : ''}${m} min en trois paliers de ${m / 3} min : ${at(85, '6')}, ${at(91, '7')}, puis ${at(97, '8')}`,
    tip: 'Tu apprends à doser : le dernier palier est le plus dur, jamais le premier.',
  },
  {
    for: ['seuil'], name: 'Seuil en vagues', phases: 'DS', levels: [2], pct: 105, rpe: '8', cadence: 92, intensity: 'hard',
    doses: [[2, 9], [2, 12], [3, 9], [2, 15], [3, 12], [3, 12]], short: [[2, 6], [1, 12]], off: () => 5, label: 'Seuil',
    unit: (m, i) => Array.from({ length: m / 3 }).flatMap((_, k) => [{ min: 2, pct: 90, cadence: 90, label: `Bloc ${i}, dessous ${k + 1}/${m / 3}` }, { min: 1, pct: 105, cadence: 95, label: `Bloc ${i}, dessus ${k + 1}/${m / 3}` }]),
    body: ([n, m], at) => `${n > 1 ? `${n} × ` : ''}${m} min en alternant 2 min ${at(90, '7')} et 1 min ${at(105, '8 à 9')}`,
    tip: 'Autour de ton seuil (over-under) : tu récupères en continuant d’appuyer, comme dans un vent ou un relief changeant.',
  },
  {
    for: ['seuil', 'cotes'], name: 'Seuil rappel', phases: 'A', when: (c) => !isLong(c), pct: 95, rpe: '7', cadence: 90, intensity: 'hard',
    doses: [[2, 6], [2, 6], [2, 8], [2, 8]], short: [], off: () => 4, label: 'Seuil',
    tip: 'La moitié d’une séance normale, à la même intensité. Finis avec de l’envie.',
  },
  {
    for: ['seuil', 'cotes'], name: 'Seuil bas rappel', phases: 'A', when: (c) => !isLong(c), pct: 90, rpe: '6 à 7', cadence: 90, intensity: 'hard',
    doses: [[2, 8], [2, 8], [2, 10], [2, 10]], short: [[2, 6]], off: () => 4, label: 'Seuil bas',
    tip: 'Du rythme, sans fatigue. Tu t’arrêtes en ayant envie d’en faire plus.',
  },
  // Longue distance : le rappel d'avant-course se fait à l'allure du jour J, comme le dit le plan
  ...LONG_RACES.map((event): Form => ({
    for: ['seuil', 'cotes'], name: 'Rappel, allure de course', phases: 'A', when: (c) => c.event === event, pct: FORMATS[event].bikePct!, rpe: '5 à 7', cadence: 88, intensity: 'hard',
    doses: [[2, 10], [2, 10], [2, 12], [2, 12]], short: [[2, 8], [2, 6]], off: () => 4, label: 'Allure course',
    tip: 'En position de course. Tu t’arrêtes en ayant envie d’en faire plus.',
  })),
  // Côtes : de vraies montées dehors. La force à basse cadence reste une option, jamais avant 18 ans ni après 60
  ...(['Seuil en côte', 'Seuil en côte assis-debout'] as const).map((name, i): Form => ({
    for: ['cotes'], name, phases: 'FDS', when: (c) => !c.indoor, pct: 93, rpe: '7 à 8', intensity: 'hard',
    doses: [[4, 5], [5, 5], [4, 6], [5, 6], [4, 8], [5, 7]], short: [[3, 5], [2, 6], [2, 5]], off: (m) => Math.ceil(m * 0.6), label: 'Montée',
    tip: `${i ? 'Assis, puis 15 à 20 s debout à la fin de chaque minute, sans accélérer.' : 'Assis, en souplesse : change de vitesse avant de forcer.'} Pente de 4 à 7 %, au-dessus de 70 rpm. Descends prudemment, c’est ta récup. Côte plus courte : fais demi-tour et repars.`,
  })),
  {
    for: ['cotes'], name: 'Force', phases: 'FD', when: (c) => c.age >= 18 && c.age < 60, pct: 80, rpe: '6 à 7', cadence: 58, intensity: 'moderate',
    doses: [[3, 5], [4, 5], [4, 5], [5, 5], [5, 5], [5, 6]], short: [[2, 5]], off: () => 4, label: 'Force',
    tip: 'Gros braquet, 55 à 65 rpm, assis, dos relâché. Genoux qui tirent : arrête et repasse en souple.',
  },
  // En intérieur, une côte n'existe pas : même effort sur le plat
  {
    for: ['cotes'], name: 'Seuil bas', phases: 'FDS', when: (c) => c.indoor, pct: 90, rpe: '6 à 7', cadence: 75, intensity: 'hard',
    doses: [[3, 9], [3, 10], [3, 12], [2, 20], [3, 14], [3, 15]], short: [[2, 12], [2, 10], [2, 8], [2, 6]], off: (m) => (m < 10 ? 4 : 5), label: 'Seuil bas',
    tip: 'Autour de 75 rpm, comme dans une longue montée, juste sous ton seuil.',
  },
  // Tempo
  {
    for: ['tempo'], name: 'Tempo', phases: 'FDSA', levels: [1, 2], pct: 82, rpe: '6', cadence: 88, intensity: 'moderate',
    doses: [[2, 10], [2, 12], [3, 10], [3, 12], [3, 13], [3, 15]], short: [[2, 8], [2, 6]], off: () => 4, label: 'Tempo',
    tip: 'Soutenu mais jamais à fond : des phrases courtes restent possibles.',
  },
  {
    for: ['tempo'], name: 'Tempo continu', phases: 'FDS', levels: [1, 2], pct: 80, rpe: '5 à 6', cadence: 88, intensity: 'moderate',
    doses: [[1, 20], [1, 25], [1, 30], [1, 35], [1, 40], [1, 45]], short: [[1, 15], [1, 10]], off: () => 0, label: 'Tempo',
    tip: 'D’une traite, sans à-coups. Si ça devient dur, tu es parti trop vite.',
  },
  {
    for: ['tempo'], name: 'Tempo en cadence', phases: 'FDSA', levels: [1, 2], pct: 81, rpe: '6', cadence: 98, intensity: 'moderate',
    doses: [[4, 5], [5, 5], [5, 6], [6, 6], [5, 8], [5, 9]], short: [[3, 5], [2, 5]], off: () => 2, label: 'Tempo',
    tip: '95 à 100 rpm : bassin stable, épaules relâchées. Baisse la cadence si tu rebondis sur la selle.',
  },
  {
    for: ['tempo'], name: 'Tempo doux', phases: 'FDSA', levels: [0], pct: 80, rpe: '5', cadence: 85, intensity: 'moderate',
    doses: [[2, 6], [3, 5], [3, 6], [2, 10], [3, 8]], short: [[2, 5], [1, 8]], off: () => 3, label: 'Tempo doux',
    tip: 'Un peu plus appuyé que d’habitude, jamais essoufflé : tu dois pouvoir parler par phrases courtes.',
  },
  {
    for: ['tempo'], name: 'Tempo doux en cadence', phases: 'FDSA', levels: [0], pct: 80, rpe: '5', cadence: 92, intensity: 'moderate',
    doses: [[3, 4], [4, 4], [4, 5], [5, 4], [6, 4]], short: [[2, 4]], off: () => 3, label: 'Tempo doux',
    tip: 'Mets plus petit et tourne un peu plus vite que d’habitude. Reviens en souple si tu t’essouffles.',
  },
];

// ---------- Choix et dose ----------

const titleOf = (f: Pick<Form, 'name' | 'tail'>, [n, size]: Dose) => `${f.name} ${n > 1 ? `${n} × ` : ''}${size}${f.tail ?? ' min'}`;
const isForm = (f: Pick<Form, 'name' | 'tail'>, title: string) => title.startsWith(`${f.name} `) && title.endsWith(f.tail ?? ' min') && /^[\d ×]+$/.test(title.slice(f.name.length, title.length - (f.tail ?? ' min').length));

/** À tour de rôle ; une forme vue récemment passe après les autres, la plus ancienne d'abord. Deuxième séance de la semaine : la suivante. */
function rank<T>(all: T[], seen: (x: T, title: string) => boolean, r: Recipe, week: number): T[] {
  if (!all.length) return all;
  const from = (Math.max(0, Math.floor(r.turn ?? week))) % all.length;
  const age = (x: T) => ((i) => (i === undefined || i < 0 ? Infinity : i))(r.recent?.findIndex((t) => seen(x, t)));
  const order = [...all.slice(from), ...all.slice(0, from)].map((x) => ({ x, age: age(x) })).sort((a, b) => (a.age === b.age ? 0 : b.age - a.age)).map(({ x }) => x);
  return r.second ? [...order.slice(1), order[0]] : order;
}

/** Rang dans les doses : une marche par semaine, départ et plafond selon niveau, âge et phase */
function rung(c: Ctx, second?: boolean): number {
  if (c.period === 'A') return c.level === 2 ? 2 : 0;
  if (c.level === 0) return Math.min(c.week, 4);
  const cap = (c.level === 2 ? 5 : 4) - (c.age < 18 || c.age >= 50 ? 1 : 0) - (c.age >= 60 ? 1 : 0);
  const start = (c.level === 2 ? 2 : 0) + (c.period === 'S' ? 1 : 0) - (c.age < 18 || c.age >= 50 ? 1 : 0);
  return clamp(start + c.week - (second ? 1 : 0), 0, cap);
}

const total = (steps: WorkoutStep[]) => steps.reduce((t, x) => t + x.min, 0);

function blocks(f: Form, [n, size]: Dose): WorkoutStep[] {
  return Array.from({ length: n }).flatMap((_, i) => [
    ...(i ? [{ min: f.off(size), pct: 52, label: 'Récup' }] : []),
    ...(f.unit?.(size, i + 1) ?? [{ min: size, pct: f.pct, ...(f.cadence ? { cadence: f.cadence } : {}), label: n > 1 ? `${f.label} ${i + 1}/${n}` : f.label }]),
  ]);
}

/** La plus grosse dose prévue qui laisse un vrai échauffement (8 min au moins) et un retour au calme de 5 min */
const fit = (f: Form, at: number, min: number) => [...f.doses.slice(0, at + 1).reverse(), ...f.short].find((d) => total(blocks(f, d)) <= min - 13);

// ---------- Blocs autour du corps et texte ----------

/** 12,5 → « 12 min 30 » */
const clock = (min: number) => ((s) => `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, '0')}` : ''}`)(Math.round(min * 60));

const WARM = 'Échauffement';
const EASY = 'Endurance';
const COOL = 'Retour au calme';

/** Échauffement, corps, endurance s'il reste du temps, retour au calme. Les secondes en trop vont au retour au calme. */
function around(min: number, body: WorkoutStep[], o: { warmTo?: number; easy?: number; first?: boolean; opener?: boolean } = {}): WorkoutStep[] {
  const left = min - total(body);
  let cool = left < 13 ? Math.max(1, Math.floor(left / 3)) : 5;
  let warm = Math.min(10, Math.floor(left - cool));
  let rest = left - cool - warm;
  const take = (most: number) => {
    const x = Math.min(most, Math.floor(rest));
    rest -= x;
    return x;
  };
  if (body.length) warm += take(5);
  const opener = o.opener && rest >= 5 ? [{ min: 2, pct: 95, label: 'Mise en route' }, { min: 3, pct: 52, label: 'Souple' }] : [];
  rest -= total(opener);
  if (body.length) cool += take(5);
  let easy = Math.floor(rest + 1e-6);
  if (easy < 5) [warm, easy] = [warm + easy, 0];
  cool = min - total(body) - total(opener) - warm - easy;
  const ride = easy ? [{ min: easy, pct: o.easy ?? 65, cadence: 88, label: EASY }] : [];
  return [{ min: warm, pct: 50, pctEnd: o.warmTo ?? 68, label: WARM }, ...opener, ...(o.first ? ride : []), ...body, ...(o.first ? [] : ride), { min: cool, pct: 55, pctEnd: 45, label: COOL }];
}

const minutesOf = (steps: WorkoutStep[], label: string) => total(steps.filter((x) => x.label === label));

/** Vitesse moyenne plausible : puissance des blocs sur le plat (air et pneus), moins 10 % pour le relief, le vent et les arrêts */
function km(steps: WorkoutStep[], p: Profile, level: Level): number {
  const kg = p.weightKg || 70;
  const ftp = p.ftpW || kg * [1.9, 2.5, 3.2][level];
  const watts = (ftp * steps.reduce((t, x) => t + (x.min * (x.pct + (x.pctEnd ?? x.pct))) / 200, 0)) / total(steps);
  let v = 8;
  for (let i = 0; i < 10; i++) v -= (0.6 * 0.38 * v ** 3 + 0.049 * (kg + 9) * v - watts * 0.97) / (1.8 * 0.38 * v ** 2 + 0.049 * (kg + 9));
  const d = v * 3.6 * 0.9 * (total(steps) / 60);
  return round(d, d > 40 ? 5 : 1);
}

// ---------- La séance ----------

export function bike(order: Recipe, p: Profile): Content {
  // Jambes à épargner : on tourne en souple ou on ne roule pas, jamais d'effort
  const r: Recipe = order.spare?.includes('jambes') ? { ...order, quality: 'endurance', soft: true } : order;
  const level = r.level ?? 1;
  const phase = r.phase ?? (r.specific ? 'specifique' : 'developpement');
  const c: Ctx = {
    level,
    age: r.age ?? 30,
    period: phase === 'affutage' || phase === 'competition' ? 'A' : phase === 'specifique' ? 'S' : phase === 'developpement' ? 'D' : 'F',
    event: r.event,
    indoor: !!r.indoor,
    // Transition : on reste au premier rang, rien à construire
    week: phase === 'transition' ? 0 : Math.max(0, Math.floor(r.week || 0)),
    racePct: r.event && FORMATS[r.event].bikePct,
  };
  const min = Math.max(5, Math.floor(r.min));
  const at: At = (pct, rpe) => (p.ftpW ? `à {w:${pct}} (${rpe}/10)` : `à ${rpe}/10 de ressenti`);
  const easyAt = (pct: number) => (pct < 56 ? `${p.ftpW ? 'à {w:45-55}' : 'à 2/10 de ressenti'}, sans appuyer` : `${p.ftpW ? `à {w:${pct - 4}-${pct + 4}}` : 'à 3/10 de ressenti'}, en pouvant parler`);
  const ramp = (to: number) => (p.ftpW ? `en montant de {w:50} à {w:${to}}` : `en montant de 2 à ${to > 72 ? 5 : 4}/10 de ressenti`);

  const done = (title: string, intensity: Intensity, steps: WorkoutStep[], body: string, extra = ''): Content => {
    const easy = minutesOf(steps, EASY);
    const first = steps.findIndex((x) => x.label === EASY) === 1 && !!body;
    const ride = easy ? [`${EASY} : ${clock(easy)} ${easyAt(steps.find((x) => x.label === EASY)!.pct)}${first ? '' : ', autour de 85 à 90 rpm'}.`] : [];
    const opener = steps.some((x) => x.label === 'Mise en route') ? `, puis 2 min ${at(95, '7')} et 3 min souple` : '';
    return {
      sport: 'bike',
      title,
      description: [
        `${WARM} : ${clock(minutesOf(steps, WARM))} ${ramp(steps[0].pctEnd!)}${opener}.`,
        ...(first ? ride : []),
        ...(body ? [`Corps : ${body}`] : []),
        ...(first ? [] : ride),
        `${COOL} : ${clock(minutesOf(steps, COOL))} très souple.${extra ? ` ${extra}` : ''}`,
      ].join('\n'),
      durationMin: stepsMinutes(steps),
      ...(c.indoor ? {} : { distanceKm: km(steps, p, level) }),
      intensity,
      steps,
    };
  };

  /** Une forme du catalogue, à la dose du moment ; rien si le créneau est trop court pour toutes */
  const fromCatalog = (q: Quality): Content | undefined => {
    // Toute première PMA : les 30/30, à la petite dose
    const start = r.first && q === 'pma' && c.period !== 'A' && FORMS.find((x) => x.tail === ' × 30/30');
    const all = start ? [{ ...start, doses: [[2, 6]] as Dose[], short: [[1, 10], [1, 8]] as Dose[] }] : FORMS.filter((f) => f.for.includes(q) && f.phases.includes(c.period) && (!f.levels || f.levels.includes(level)) && (!f.when || f.when(c)));
    const top = Math.max(0, rung(c, r.second) - (r.soft ? 1 : 0));
    const fits = all.flatMap((f) => ((dose) => (dose ? [{ ...f, dose }] : []))(fit(f, Math.min(top, f.doses.length - 1), min)));
    const f = rank(fits, isForm, r, c.week)[0];
    if (!f) return undefined;
    const [n, size] = f.dose;
    const body = blocks(f, f.dose);
    const rest = n > 1 ? `, récup ${f.off(size)} min souple${f.tail ? ' entre les séries' : ''}` : '';
    const steps = around(min, body, { warmTo: f.intensity === 'hard' ? 75 : 70, opener: f.for[0] === 'pma' && !f.unit });
    return done(titleOf(f, f.dose), f.intensity, steps, `${f.body?.(f.dose, at) ?? `${n > 1 ? `${n} × ` : ''}${size} min ${at(f.pct, f.rpe)}`}${rest}. ${f.tip}`);
  };

  const easyRide = (): Content => {
    const drink = min >= 90 ? 'Bois régulièrement et mange un peu toutes les 30 min.' : '';
    const soft = r.soft || phase === 'transition';
    if (r.soft && min <= 60) {
      const steps = around(Math.min(min, 45), [], { warmTo: 55, easy: 52 });
      return done('Récup vélo', 'easy', steps, '', 'Petit braquet : tu dois finir plus frais qu’au départ.');
    }
    // Les derniers jours : court, avec trois rappels à l'allure du jour J
    if (c.period === 'A' && (r.raceWeek || !r.event) && min >= 25 && min <= 50) {
      const pct = level ? clamp(c.racePct ?? 90, 80, 95) : 80;
      const body = Array.from({ length: 3 }).flatMap((_, i): WorkoutStep[] => [...(i ? [{ min: 3, pct: 55, label: 'Récup' }] : []), { min: 1, pct, cadence: 92, label: `Rappel ${i + 1}/3` }]);
      return done('Activation 3 × 1 min', 'easy', around(Math.min(min, 40), body, { easy: 60 }), `3 × 1 min ${at(pct, level ? '6' : '5')}, récup 3 min souple. Juste pour réveiller les jambes : tu dois finir avec l’envie d’en faire plus.`);
    }
    const level1 = clamp(rung(c), 0, 5);
    const spins = [[6, 7, 8, 9, 10, 10][level1], 5, 4].find((n) => n * 3 - 2 <= min - 15);
    // Accélérations maximales mais très courtes : jamais chez un débutant, ni après 60 ans, ni avant une course
    const kicks = level > 0 && c.age < 60 && c.period !== 'A' && !soft ? [[5, 5, 6, 6, 7, 8][level1], 4, 3].find((n) => n * 5 <= min - 15) : undefined;
    const kinds: { name: string; make: () => Content }[] = [
      { name: 'Endurance vélo', make: () => done('Endurance vélo', 'easy', around(min, [], { easy: soft ? 60 : level ? 65 : 62 }), '', drink) },
      ...(spins
        ? [{ name: 'Endurance et vélocité', make: () => {
            const body = Array.from({ length: spins }).flatMap((_, i): WorkoutStep[] => [...(i ? [{ min: 2, pct: 58, cadence: 85, label: 'Souple' }] : []), { min: 1, pct: 60, cadence: level ? 108 : 98, label: `Vélocité ${i + 1}/${spins}` }]);
            return done('Endurance et vélocité', 'easy', around(min, body), `${spins} × 1 min en petit braquet ${level ? 'entre 100 et 115 rpm' : 'entre 95 et 100 rpm'}, sans forcer (4/10), récup 2 min à ta cadence. Bassin stable : si tu rebondis sur la selle, ralentis un peu.`, drink);
          } }]
        : []),
      ...(kicks
        ? [{ name: 'Endurance et accélérations', make: () => {
            const body = Array.from({ length: kicks }).flatMap((_, i): WorkoutStep[] => [...(i ? [{ min: 5 - 1 / 6, pct: 62, cadence: 88, label: 'Souple' }] : []), { min: 1 / 6, pct: 160, cadence: 110, label: `Accélération ${i + 1}/${kicks}` }]);
            return done('Endurance et accélérations', 'easy', around(min, body), `toutes les 5 min, une accélération de 10 s très vive, ${kicks} en tout, en endurance entre deux. Route dégagée, départ lancé, monte vite en cadence. C’est trop court pour essouffler longtemps. ${ERG}`, drink);
          } }]
        : []),
    ];
    return rank(kinds, (k, t) => k.name === t, r, c.week)[0].make();
  };

  const longRide = (): Content => {
    const food = `${c.period === 'S' ? 'Teste ton ravitaillement du jour J : bois et mange' : 'Bois régulièrement et mange un peu'} toutes les 20 à 30 min.`;
    const easy = r.soft || phase === 'transition' ? 60 : level ? 65 : 62;
    const plain = { name: 'Sortie longue', make: () => done('Sortie longue', 'easy', around(min, [], { easy }), '', food) };
    const race = c.racePct && c.racePct < 90 ? Math.min(c.racePct, level ? 90 : 78) : undefined;
    const kinds: { name: string; make: () => Content }[] = [];
    /** Blocs dans la sortie : part du temps → N × M, au plus près sans dépasser */
    const split = (share: number, most: number, one = false): Dose => {
      const time = min * share;
      const sizes = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].filter((x) => x <= most);
      const all = (one ? [1] : [2, 3, 4]).flatMap((n) => sizes.map((s): Dose => [n, s])).filter(([n, s]) => n * s <= time);
      return all.sort((a, b) => b[0] * b[1] - a[0] * a[1] || b[1] - a[1])[0] ?? [1, 10];
    };
    const inside = (name: string, [n, size]: Dose, pct: number, rpe: string, label: string, tip: string) => () => {
      const body = Array.from({ length: n }).flatMap((_, i): WorkoutStep[] => [...(i ? [{ min: 5, pct: 60, label: 'Récup' }] : []), { min: size, pct, cadence: 88, label: `${label} ${i + 1}/${n}` }]);
      return done(`${name} ${n > 1 ? `${n} × ` : ''}${size} min`, 'moderate', around(min, body, { easy, first: true }), `${n > 1 ? `${n} × ` : ''}${size} min ${at(pct, rpe)}${n > 1 ? ', récup 5 min souple' : ', d’une traite'}. ${tip}`, food);
    };
    if (!r.soft && phase !== 'transition' && min >= 90) {
      const more = 0.04 * Math.min(c.week, 5);
      if (race && (c.period === 'S' || c.period === 'A')) {
        const share = c.period === 'A' ? 0.15 : level ? 0.25 + more : 0.15 + more / 2;
        const most = race < 77 ? 40 : level ? 30 : 15;
        const rpe = race > 82 ? '6 à 7' : race > 72 ? '5 à 6' : '4 à 5';
        kinds.push({ name: 'Sortie longue, allure de course', make: inside('Sortie longue, allure de course', split(share, race > 82 ? 20 : most), race, rpe, 'Allure course', `En position de course, puissance régulière : ${c.event === 'velo' ? 'sage au début, pour finir fort' : 'tu dois pouvoir courir derrière'}.`) });
        if (c.period === 'S') kinds.push({ name: 'Sortie longue, fin à allure de course', make: inside('Sortie longue, fin à allure de course', split(share * 0.75, race > 82 ? 45 : 60, true), race, rpe, 'Allure course', 'Sur des jambes déjà fatiguées, en position de course. Si la cible t’échappe, finis en endurance.') });
      } else if (c.period !== 'A' && c.period !== 'F' && level) {
        kinds.push(plain, { name: 'Sortie longue, fin tempo', make: inside('Sortie longue, fin tempo', split(0.12 + more / 2, 20), 80, '6', 'Tempo', 'Soutenu sans te vider, pour apprendre à appuyer en fin de sortie.') });
      } else if (c.period !== 'A') {
        const n = Math.floor((min - 30) / 20);
        kinds.push(plain, { name: 'Sortie longue et vélocité', make: () => {
          const body = Array.from({ length: n }).flatMap((_, i): WorkoutStep[] => [...(i ? [{ min: 15, pct: easy, cadence: 85, label: 'Ta cadence' }] : []), { min: 5, pct: easy + 1, cadence: level ? 98 : 92, label: `Vélocité ${i + 1}/${n}` }]);
          return done('Sortie longue et vélocité', 'easy', around(min, body, { easy }), `${n} × 5 min en petit braquet, ${level ? '95 à 100' : '90 à 95'} rpm, sans appuyer plus fort (3/10)${n > 1 ? ', et 15 min à ta cadence entre deux' : ''}.`, food);
        } });
      }
    }
    return kinds.length ? rank(kinds, (k, t) => t.replace(/[ \d×]+min$/, '') === k.name, r, c.week)[0].make() : plain.make();
  };

  const test = (): Content => {
    const after = 'Sur home trainer, coupe le mode ERG pendant le test : sinon c’est lui qui impose ta puissance. Donne-moi le résultat après.';
    const without = 'Sans capteur, note ta fréquence cardiaque moyenne et ton ressenti.';
    // 2 × 8 min : test de terrain CTS, moins long à doser. Créneau court, ou avant 18 ans (usage d'entraîneur)
    const two = min < 50 || c.age < 18;
    const length = Math.min(min, two ? 60 : 70);
    const body: WorkoutStep[] = two
      ? [{ min: 8, pct: 108, label: 'Test 1/2, sans ERG' }, { min: 10, pct: 50, label: 'Récup' }, { min: 8, pct: 108, label: 'Test 2/2, sans ERG' }]
      : [{ min: 5, pct: 95, label: 'Ouverture' }, { min: 5, pct: 50, label: 'Récup' }, { min: 20, pct: 105, label: 'Test 20 min, sans ERG' }];
    const free = length - total(body);
    const cool = clamp(Math.floor(free / 3), 4, 10);
    const steps = [{ min: free - cool, pct: 50, pctEnd: 78, label: WARM }, ...body, { min: cool, pct: 50, pctEnd: 45, label: COOL }];
    return done(
      two ? 'Test FTP, 2 × 8 minutes' : 'Test FTP, 20 minutes',
      'hard',
      steps,
      two
        ? `2 × 8 min le plus fort possible, récup 10 min très souple. Avant la première, 3 accélérations de 15 s dans l’échauffement. Pars régulier : tu dois pouvoir accélérer sur la dernière minute. Ta FTP vaut environ 90 % de la meilleure des deux puissances moyennes. ${without}`
        : `5 min ${at(95, '7 à 8')} pour t’ouvrir, 5 min très souple, puis 20 min le plus fort possible. Pars régulier : tu dois pouvoir accélérer sur les 3 dernières. Ta FTP vaut environ 95 % de la puissance moyenne des 20 min. ${without}`,
      after,
    );
  };

  /** Pas de test maximal pour un débutant : un repère à effort modéré, refait plus tard dans les mêmes conditions */
  const mark = (): Content => {
    const size = min >= 45 ? 15 : 10;
    const steps = around(Math.min(min, 60), [{ min: size, pct: 80, cadence: 85, label: 'Repère' }], { warmTo: 70 });
    return done(`Repère vélo ${size} min`, 'moderate', steps, `${size} min régulières à 5/10 de ressenti, en pouvant dire une phrase courte. Note la distance, la fréquence cardiaque et la puissance si tu les as : tu referas la même chose dans quelques semaines.`);
  };

  const q: Quality = r.quality === 'vma' || r.quality === 'allure400' ? 'pma' : r.quality;
  if (q === 'long' && min >= (level ? 90 : 60)) return longRide();
  if (q === 'test' && !r.soft) {
    if (!level && min >= 25) return mark();
    if (level && min >= 40) return test();
    return easyRide();
  }
  if (HARD_BIKE.includes(q) || q === 'tempo' || q === 'test') {
    // Débutant en foncier : deux semaines de vélocité et d'endurance avant le premier tempo
    if (!level && c.period === 'F' && c.week < 2 && q !== 'tempo') return easyRide();
    const wanted: Quality = !level || r.soft || q === 'test' ? 'tempo' : q;
    return fromCatalog(wanted) ?? fromCatalog('tempo') ?? easyRide();
  }
  return easyRide();
}

/**
 * Met le texte d'une séance d'accord avec ses blocs après `resizeSteps` : échauffement, endurance, retour au calme et récup.
 * Le « N × M min » du titre et du corps reste à l'appelant.
 */
export function followSteps(text: string, was: WorkoutStep[], now: WorkoutStep[]): string {
  let out = text;
  for (const label of [WARM, EASY, COOL]) {
    const m = minutesOf(now, label);
    out = out.replace(new RegExp(`^${label} : \\d+ min(?: \\d\\d\\b)?`, 'm'), `${label} : ${clock(m)}`);
    if (label === EASY && m && !minutesOf(was, EASY)) out = out.replace(new RegExp(`^${COOL} :`, 'm'), `${EASY} : ${clock(m)} en pouvant parler.\n${COOL} :`);
  }
  const rest = now.find((x) => x.label === 'Récup');
  return rest ? out.replace(/récup \d+ min/g, `récup ${clock(rest.min)}`) : out;
}
