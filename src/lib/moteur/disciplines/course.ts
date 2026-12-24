import type { Phase, Profile } from '../../types';
import { FORMATS } from '../besoins';
import type { Quality } from '../regles';
import { clamp, Content, Level, Recipe, round } from '../recette';

// ---------- Course ----------
// Trois étages : le catalogue (FORMES), qui sert à quoi et quand (MENUS), combien (DOSES). run() choisit et remplit le créneau.
// Preuves : longs efforts (2 min et plus, 15 min en tout) = plus gros gains de VO2max, mais 30 s et 5 min en tout suffisent au début
// (méta-analyse HIIT 2019) ; marche-course inspirée de NHS Couch to 5K ; intensité gardée après 50 ans (Masters et VO2max, 2022).
// Tout le reste (% de VMA, répétitions, récups, doses, progression) : usage d'entraîneur.

interface Ctx {
  r: Recipe;
  level: Level;
  age: number;
  /** VMA en km/h, 0 si inconnue */
  vma: number;
  /** Allure de course, en % de VMA */
  race?: number;
}

/** Le cœur d'une séance, avec son compte exact */
interface Corps {
  title: string;
  text: string;
  /** Durée en minutes entières, récups comprises */
  min: number;
  /** Minutes d'effort, et part de la dose voulue qui tient (1 = tout) */
  effort: number;
  kept: number;
  /** Somme des secondes × % de VMA : donne la distance */
  load: number;
  tip: string;
}

interface Forme {
  /** Niveau minimal (1 si absent) */
  level?: Level;
  /** Âges servis, bornes comprises */
  ages?: [number, number];
  /** Impossible ou inutile sur un tapis, qui met plusieurs secondes à changer de vitesse (Decathlon) */
  outdoor?: boolean;
  fits?: (c: Ctx) => boolean;
  /** Le corps pour cette dose (minutes d'effort) dans la place libre ; null si ça ne rentre pas */
  make: (c: Ctx, dose: number, room: number) => Corps | null;
}

const EASY = 68;
const JOG = 60;
const mid = ([a, b]: [number, number]) => (a + b) / 2;
const EASY_PACE = '65-72';

const time = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60}` : ''}`);
/** Repère vivant si la VMA est connue, et toujours le ressenti : il commande par vent, chaleur ou relief */
/** En dessous de 7,5 km/h (8 min/km), l'allure écrite serait celle d'une marche rapide : le ressenti commande */
const tooSlow = (c: Ctx, pct: number) => (c.vma * pct) / 100 < 7.5;
const at = (c: Ctx, pct: [number, number], rpe: string) => (c.vma && !tooSlow(c, mid(pct)) ? `à {allure:${pct[0] === pct[1] ? pct[0] : pct.join('-')}} (${rpe}/10)` : `à ${rpe}/10 de ressenti`);

// ---------- Les moules ----------

interface Fractions {
  name: string;
  /** Effort en secondes, ou en mètres (il faut alors la VMA) */
  work?: number;
  meters?: number;
  rest: number;
  pct: [number, number] | ((c: Ctx) => [number, number]);
  rpe: string;
  reps: [number, number];
  /** Au-delà, on coupe en séries avec 3 min de trot */
  set?: number;
  /** Part de la dose : plus pour un effort long et moins rapide, moins pour du très vif */
  share?: number;
  /** Au ressenti seul, même si la VMA est connue */
  feel?: boolean;
  /** En côte : la pente, et un ressenti à la place de l'allure */
  slope?: string;
  tip: string;
}

const SET_REST = 180;

/** Durée d'un effort en mètres, arrondie à 5 s : assez pour s'organiser, l'allure exacte reste vivante */
const lap = (c: Ctx, meters: number, pct: [number, number]) => round(meters / ((c.vma * mid(pct)) / 360), 5);

function fractions(f: Fractions): Forme['make'] {
  return (c, dose, room) => {
    const pct = typeof f.pct === 'function' ? f.pct(c) : f.pct;
    if (f.meters && !c.vma) return null;
    const work = f.meters ? lap(c, f.meters, pct) : f.work!;
    const walk = f.slope ? (c.r.indoor ? 'en marchant, tapis à plat' : 'en redescendant tranquillement') : 'en trottinant';
    const label = f.meters ? `${f.meters} m` : work < 60 && !f.slope && f.rest <= work ? `${work}/${f.rest}` : time(work);
    const wanted = clamp(Math.round((dose * 60 * (f.share ?? 1)) / work), f.reps[0], f.reps[1]);
    for (let n = wanted; n >= f.reps[0]; n--) {
      const sets = Math.ceil(n / (f.set ?? n));
      const per = Math.floor(n / sets);
      const rest = sets * (per - 1) * f.rest;
      const pause = (sets - 1) * SET_REST;
      const min = Math.ceil((sets * per * work + rest + pause) / 60);
      if (min > room) continue;
      const effort = f.slope ? `en montée (${c.r.indoor ? `tapis à ${f.slope.split(' ')[0]} %` : `pente de ${f.slope} %`}) à ${f.rpe}/10 de ressenti` : at(f.feel ? { ...c, vma: 0 } : c, pct, f.rpe);
      const one = `${per} × ${f.meters ? `${f.meters} m (environ ${time(work)} chacun)` : time(work)} ${effort}, récup ${time(f.rest)} ${walk}`;
      return {
        title: `${f.name} ${sets > 1 ? `${sets} × ` : ''}${per} × ${label}`,
        text: `${sets > 1 ? `${sets} séries de ${one}. Entre les séries, ${SET_REST / 60} min en trottinant` : one} (${min} min en tout)`,
        min,
        effort: (sets * per * work) / 60,
        kept: (sets * per * work) / (dose * 60 * (f.share ?? 1)),
        load: sets * per * work * (f.slope ? 78 : mid(pct)) + rest * (f.slope ? 45 : JOG) + pause * JOG,
        tip: f.tip,
      };
    }
    return null;
  };
}

/** 1-2-3-2-1 min : la récup dure la moitié de l'effort qui la précède */
const PYRAMIDS = [[1, 2, 2, 1], [1, 2, 3, 2, 1], [1, 2, 3, 3, 2, 1], [1, 2, 3, 4, 3, 2, 1]];
const pyramid: Forme['make'] = (c, dose, room) => {
  const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0);
  const rest = (xs: number[]) => sum(xs.slice(0, -1)) / 2;
  const list = PYRAMIDS.filter((xs) => (c.level === 2 || !xs.includes(4)) && Math.ceil(sum(xs) + rest(xs)) <= room);
  const xs = list.sort((a, b) => Math.abs(sum(a) - dose) - Math.abs(sum(b) - dose))[0];
  if (!xs) return null;
  const min = Math.ceil(sum(xs) + rest(xs));
  return {
    title: `Pyramide VMA ${xs.join('-')} min`,
    text: `efforts de ${xs.join('-')} min ${at(c, [94, 100], '8 à 9')}, récup moitié de l'effort en trottinant (${min} min en tout)`,
    min,
    effort: sum(xs),
    kept: sum(xs) / dose,
    load: sum(xs) * 60 * 97 + rest(xs) * 60 * JOG,
    tip: 'Les plus courts un peu plus vite, les plus longs un peu plus calmes : garde la même foulée du début à la fin.',
  };
};

/** Un seul bloc, sans récup */
const steady: Forme['make'] = (c, dose, room) => {
  const n = clamp(round(dose, 1), 10, 40);
  const min = Math.min(n, Math.floor(room));
  if (min < 10) return null;
  return { title: `Tempo continu ${min} min`, text: `${min} min d'un bloc ${at(c, [78, 83], '6')}`, min, effort: min, kept: min / dose, load: min * 60 * 80.5, tip: 'Tu peux dire une phrase courte, pas tenir une conversation. Pars calmement : les 5 premières minutes doivent sembler faciles.' };
};

/** Trois tiers de plus en plus rapides */
const rising: Forme['make'] = (c, dose, room) => {
  const third = Math.floor(Math.min(dose * 1.25, room, 36) / 3);
  if (third < 3) return null;
  const min = third * 3;
  return {
    title: `Tempo progressif 3 × ${third} min`,
    text: `3 × ${third} min enchaînées sans récup : ${at(c, [72, 75], '4')}, puis ${at(c, [76, 79], '5')}, puis ${at(c, [80, 83], '6')} (${min} min en tout)`,
    min,
    effort: min,
    kept: min / (dose * 1.25),
    load: third * 60 * (73.5 + 77.5 + 81.5),
    tip: 'Tu dois finir plus vite que tu n’as commencé. Si tu ralentis à la fin, le départ était trop rapide.',
  };
};

/** Facile en continu, avec ou sans touche finale ; `end` = minutes un peu plus soutenues à la fin */
const flowing = (title: string, words: string, tip: string, end?: (c: Ctx, room: number) => number, pct: [number, number] = [65, 72]): Forme['make'] => (c, _dose, room) => {
  const last = end ? end(c, room) : 0;
  const first = room - last;
  const talk = pct[1] < 70 ? '2' : '3';
  return {
    title,
    text: last ? `${first} min ${at(c, pct, talk)}${words}, puis ${last} min ${at(c, [73, 77], '4')}, en pouvant encore parler (${room} min en tout)` : `${room} min ${at(c, pct, talk)}${words}, en pouvant parler`,
    min: room,
    effort: 0,
    kept: 1,
    load: first * 60 * mid(pct) + last * 60 * 75,
    tip,
  };
};

/** Footing puis lignes droites : 4, 6 puis 8 */
const strides: Forme['make'] = (c, _dose, room) => {
  const n = c.age >= 60 || c.level < 2 ? clamp(4 + c.r.week, 4, 6) : clamp(4 + c.r.week, 4, 8);
  const last = Math.ceil((n * 20 + n * 60) / 60);
  const first = room - last;
  return {
    title: `Footing et ${n} lignes droites`,
    text: `${first} min ${at(c, [65, 72], '3')}, en pouvant parler, puis ${n} lignes droites de 20 s, récup 1 min en marchant (${room} min en tout)`,
    min: room,
    effort: 0,
    kept: 1,
    load: first * 60 * EASY + n * (20 * 100 + 60 * 40),
    tip: 'Les lignes droites sont rapides mais relâchées, jamais en sprint : elles réveillent la foulée sans fatiguer.',
  };
};

const raceLong = (c: Ctx) => c.age >= 18 && c.r.min >= 60 && !!c.race && c.race >= 70 && c.race < 86;
/** Sortie longue avec l'allure du jour J sur jambes déjà fatiguées */
const longRace: Forme['make'] = (c, _dose, room) => {
  const far = c.r.event === 'marathon' || c.r.event === 'L';
  // Marathon : la moitié de la préparation se joue là, jusqu'à une heure à l'allure du jour J
  const [from, step, most] = c.r.event === 'marathon' ? (c.level === 2 ? [30, 6, 60] : [24, 5, 45]) : c.level === 2 ? (far ? [24, 4, 45] : [18, 3, 36]) : far ? [18, 3, 30] : [16, 2, 27];
  const dose = Math.min(from + step * c.r.week, most, room * 0.45) * byAge(c.age);
  const reps = dose >= (c.r.event === 'marathon' ? 40 : 27) ? 3 : 2;
  const work = Math.floor(dose / reps);
  const pace = c.race!;
  const body = reps * work + (reps - 1) * 3;
  const first = room - body;
  return {
    title: `Sortie longue, allure de course ${reps} × ${work} min`,
    text: `${first} min ${at(c, [65, 72], '3')}, en pouvant parler, puis ${reps} × ${work} min à ton allure de course${c.vma ? ` {allure:${pace}}` : ''} (5 à 6/10), récup 3 min en trottinant (${room} min en tout)`,
    min: room,
    effort: reps * work,
    kept: 1,
    load: (first * EASY + reps * work * pace + (reps - 1) * 3 * JOG) * 60,
    tip: 'Entraîne-toi à boire et à manger comme le jour J.',
  };
};

// ---------- Le catalogue ----------

const ADULT: [number, number] = [18, 99];
const same = 'La dernière doit être aussi rapide que la première.';
const talk = 'Tu dois pouvoir dire quelques mots. Si l’allure baisse sur deux efforts de suite, arrête la série et finis en facile.';
const uphill = 'Buste droit, appuis courts, regard devant. Compte à l’effort, pas à l’allure : elle sera plus lente, c’est normal.';

const FORMES = {
  // VMA
  '30/30': { outdoor: true, make: fractions({ name: 'VMA', work: 30, rest: 30, pct: [100, 105], rpe: '8', reps: [6, 30], set: 10, tip: 'Pars sur un rythme que tu tiens jusqu’au bout : les premières doivent sembler faciles.' }) },
  '30/15': { level: 2, ages: [18, 59], outdoor: true, fits: (c) => c.r.week >= 2, make: fractions({ name: 'VMA', work: 30, rest: 15, pct: [92, 97], rpe: '8', reps: [12, 30], set: 10, tip: 'La récup est très courte : moins vite que sur du 30/30, mais sans jamais casser le rythme.' }) },
  '45/45': { make: fractions({ name: 'VMA', work: 45, rest: 45, pct: [98, 103], rpe: '8', reps: [5, 20], set: 10, tip: same }) },
  '1 min': { make: fractions({ name: 'VMA', work: 60, rest: 60, pct: [98, 102], rpe: '8 à 9', reps: [4, 16], tip: same }) },
  '200 m': { ages: [15, 49], outdoor: true, fits: (c) => c.vma >= 10, make: fractions({ name: 'VMA', meters: 200, rest: 45, pct: [102, 106], rpe: '8 à 9', reps: [6, 16], set: 8, tip: 'Vite mais relâché : épaules basses, pas de sprint. Sur piste ou un plat mesuré.' }) },
  '400 m': { outdoor: true, fits: (c) => c.vma >= 11, make: fractions({ name: 'VMA', meters: 400, rest: 75, pct: [95, 100], rpe: '8 à 9', reps: [3, 12], tip: `Un tour de piste à chaque fois. ${same}` }) },
  '2 min': { make: fractions({ name: 'VMA', work: 120, rest: 120, pct: [94, 98], rpe: '8 à 9', reps: [3, 9], share: 1.1, tip: same }) },
  '3 min': { ages: ADULT, make: fractions({ name: 'VMA', work: 180, rest: 150, pct: [92, 96], rpe: '8 à 9', reps: [3, 6], share: 1.15, tip: 'Le premier effort doit sembler trop facile : c’est la fin de chaque effort qui fait progresser.' }) },
  '4 min': { level: 2, ages: [18, 59], make: fractions({ name: 'VMA', work: 240, rest: 180, pct: [91, 95], rpe: '8 à 9', reps: [3, 5], share: 1.15, tip: 'Trouve l’allure dans la première minute, puis ne bouge plus.' }) },
  '1000 m': { level: 2, ages: [18, 59], fits: (c) => c.vma >= 14, make: fractions({ name: 'VMA', meters: 1000, rest: 150, pct: [91, 95], rpe: '8 à 9', reps: [3, 5], share: 1.15, tip: same }) },
  pyramide: { make: pyramid },
  fartlek: { outdoor: true, make: fractions({ name: 'Fartlek VMA', work: 60, rest: 60, pct: [92, 100], rpe: '7 à 8', reps: [5, 18], share: 1.1, feel: true, tip: 'Sur chemin ou en nature, sans regarder ton allure : relance vers un arbre, un virage, une bosse. Une minute à peu près, pas besoin d’être précis.' }) },
  // 3000 m du Class Tri : le chrono visé s'il y en a un, sinon 94 % de VMA (goalGaps.ts)
  '3000 long': { make: fractions({ name: 'VMA, allure 3000 m,', work: 180, rest: 120, pct: (c) => [c.race!, c.race!], rpe: '8', reps: [3, 6], share: 1.15, tip: 'C’est l’allure visée sur ton 3000 m : régulier dès le premier, sans partir plus vite.' }) },
  '3000 court': { make: fractions({ name: 'VMA, allure 3000 m,', work: 120, rest: 60, pct: (c) => [c.race!, c.race!], rpe: '8', reps: [3, 9], share: 1.15, tip: 'Récup courte pour t’habituer à repartir sans être frais, comme dans la deuxième moitié du 3000 m.' }) },
  // Seuil
  'seuil 3': { make: fractions({ name: 'Seuil', work: 180, rest: 60, pct: [85, 88], rpe: '7', reps: [3, 10], tip: talk }) },
  'seuil 4': { make: fractions({ name: 'Seuil', work: 240, rest: 60, pct: [84, 88], rpe: '7', reps: [2, 8], tip: talk }) },
  'seuil 6': { make: fractions({ name: 'Seuil', work: 360, rest: 120, pct: [84, 87], rpe: '7', reps: [2, 5], tip: talk }) },
  'seuil 8': { ages: ADULT, make: fractions({ name: 'Seuil', work: 480, rest: 120, pct: [83, 87], rpe: '7', reps: [2, 4], tip: talk }) },
  'seuil 10': { ages: ADULT, make: fractions({ name: 'Seuil', work: 600, rest: 120, pct: [82, 86], rpe: '7', reps: [2, 3], tip: talk }) },
  'seuil 12': { level: 2, ages: ADULT, make: fractions({ name: 'Seuil', work: 720, rest: 180, pct: [82, 85], rpe: '7', reps: [2, 3], tip: talk }) },
  'seuil 1000': { fits: (c) => c.vma >= 11, make: fractions({ name: 'Seuil', meters: 1000, rest: 60, pct: [84, 88], rpe: '7', reps: [3, 8], tip: talk }) },
  'seuil course': { fits: (c) => !!c.race && c.race >= 82 && c.race <= 92, make: fractions({ name: 'Seuil, allure de course', work: 300, rest: 90, pct: (c) => [c.race!, c.race!], rpe: '7', reps: [2, 6], tip: 'C’est l’allure que tu vises le jour J : apprends à la trouver sans regarder ta montre.' }) },
  // Tempo
  'tempo 4': { make: fractions({ name: 'Tempo', work: 240, rest: 90, pct: [80, 84], rpe: '6', reps: [2, 5], tip: 'Tu dois finir en te disant que tu pouvais en faire une de plus.' }) },
  'tempo 5': { make: fractions({ name: 'Tempo', work: 300, rest: 120, pct: [80, 84], rpe: '6', reps: [2, 6], tip: 'Tu dois finir en te disant que tu pouvais en faire une de plus.' }) },
  'tempo 8': { ages: ADULT, make: fractions({ name: 'Tempo', work: 480, rest: 120, pct: [79, 83], rpe: '6', reps: [2, 5], tip: 'Tu dois finir en te disant que tu pouvais en faire une de plus.' }) },
  'tempo continu': { ages: ADULT, make: steady },
  'tempo progressif': { make: rising },
  'tempo course': { ages: ADULT, fits: (c) => !!c.race && c.race >= 70 && c.race < 86, make: fractions({ name: 'Tempo, allure de course', work: 480, rest: 120, pct: (c) => [c.race!, c.race!], rpe: '5 à 6', reps: [2, 5], tip: 'C’est l’allure que tu vises le jour J : elle doit sembler presque facile aujourd’hui.' }) },
  // Affûtage : quelques minutes à l'allure du jour J, sans fatigue
  'rappel course': { fits: (c) => !!c.race && c.race >= 65 && c.race <= 90, make: fractions({ name: 'Allure de course', work: 300, rest: 120, pct: (c) => [c.race!, c.race!], rpe: '6 à 7', reps: [2, 5], tip: 'C’est l’allure du jour J : cale-la sans regarder ta montre à chaque minute, elle doit sembler facile.' }) },
  // Côtes
  'côtes courtes': { ages: [15, 59], outdoor: true, make: fractions({ name: 'Côtes courtes', work: 12, rest: 90, pct: [100, 100], rpe: '8', reps: [5, 12], share: 0.3, slope: '6 à 10', tip: 'Vite et relâché, sans grimacer. La récup est longue exprès : chaque montée se fait avec des jambes fraîches.' }) },
  'côtes 30 s': { make: fractions({ name: 'Côtes', work: 30, rest: 75, pct: [100, 100], rpe: '8', reps: [5, 14], share: 0.9, slope: '5 à 8', tip: uphill }) },
  'côtes 45 s': { make: fractions({ name: 'Côtes', work: 45, rest: 90, pct: [100, 100], rpe: '8', reps: [4, 13], slope: '5 à 8', tip: uphill }) },
  'côtes 1 min': { make: fractions({ name: 'Côtes', work: 60, rest: 120, pct: [100, 100], rpe: '8', reps: [3, 10], slope: '5 à 8', tip: uphill }) },
  'côtes 1 min 30': { make: fractions({ name: 'Côtes longues', work: 90, rest: 120, pct: [100, 100], rpe: '7', reps: [3, 12], slope: '4 à 6', tip: `Le même effort que ton seuil : tu dois pouvoir dire quelques mots en haut. ${uphill}` }) },
  'côtes 2 min': { make: fractions({ name: 'Côtes longues', work: 120, rest: 150, pct: [100, 100], rpe: '7', reps: [3, 10], slope: '4 à 6', tip: `Le même effort que ton seuil : tu dois pouvoir dire quelques mots en haut. Bosse trop courte ? Fais deux fois plus de montées d’une minute.` }) },
  'côtes 3 min': { level: 2, ages: ADULT, make: fractions({ name: 'Côtes longues', work: 180, rest: 180, pct: [100, 100], rpe: '7', reps: [3, 7], slope: '4 à 6', tip: `Le même effort que ton seuil. ${uphill}` }) },
  // Versions douces : débutant qui court déjà 30 min, ou envie d'alléger
  'vma douce': { level: 0, outdoor: true, make: fractions({ name: 'VMA douce', work: 30, rest: 30, pct: [88, 92], rpe: '6', reps: [5, 16], set: 8, tip: 'Rythme vif mais tranquille : tu dois pouvoir finir en souriant.' }) },
  'vma douce 45': { level: 0, make: fractions({ name: 'VMA douce', work: 45, rest: 75, pct: [86, 90], rpe: '6', reps: [3, 12], tip: 'Rythme vif mais tranquille : tu dois pouvoir finir en souriant.' }) },
  'tempo doux 3': { level: 0, make: fractions({ name: 'Tempo doux', work: 180, rest: 90, pct: [78, 82], rpe: '5 à 6', reps: [2, 6], tip: 'Un cran au-dessus du footing, pas plus : tu peux encore dire une phrase.' }) },
  'tempo doux 5': { level: 0, make: fractions({ name: 'Tempo doux', work: 300, rest: 120, pct: [77, 81], rpe: '5 à 6', reps: [2, 4], tip: 'Un cran au-dessus du footing, pas plus : tu peux encore dire une phrase.' }) },
  'côtes douces 20': { level: 0, make: fractions({ name: 'Côtes douces', work: 20, rest: 75, pct: [100, 100], rpe: '6', reps: [4, 10], slope: '4 à 6', tip: 'Monte en petites foulées, sans chercher la vitesse.' }) },
  'côtes douces 40': { level: 0, make: fractions({ name: 'Côtes douces', work: 40, rest: 90, pct: [100, 100], rpe: '6', reps: [3, 8], slope: '4 à 6', tip: 'Monte en petites foulées, sans chercher la vitesse.' }) },
  // Facile
  footing: { make: flowing('Footing', '', 'Si tu ne peux plus faire une phrase entière, ralentis : c’est le bon réflexe.') },
  lignes: { outdoor: true, fits: (c) => c.r.min >= 35, make: strides },
  'footing progressif': { fits: (c) => c.r.min >= 35, make: flowing('Footing progressif', '', 'Tu accélères à peine : la fin est plus vive, jamais dure.', (_c, room) => clamp(round(room / 4, 1), 5, 12)) },
  'footing vallonné': { outdoor: true, fits: (c) => c.r.min >= 35, make: flowing('Footing vallonné', ', sur un parcours avec des bosses', 'Raccourcis la foulée quand ça monte et garde le même effort, même si tu ralentis beaucoup.') },
  récup: { make: flowing('Footing de récupération', ', sur du plat', 'Plus lent que d’habitude, et c’est voulu : tu dois finir plus frais qu’au départ.', undefined, [58, 66]) },
  longue: { make: flowing('Sortie longue', '', 'Pars plus lentement que tu n’en as envie : la fin doit ressembler au début.') },
  'longue vallonnée': { outdoor: true, make: flowing('Sortie longue vallonnée', ', sur un parcours avec des bosses', 'Garde le même effort quand ça monte, même si tu ralentis beaucoup, et descends en souplesse.') },
  'longue progressive': { make: flowing('Sortie longue, fin progressive', '', 'Finir un peu plus vite apprend à courir juste avec des jambes fatiguées.', (_c, room) => clamp(round(room / 5, 5), 10, 20)) },
  'longue course': { fits: (c) => raceLong(c), make: longRace },
} satisfies Record<string, Forme>;
type Id = keyof typeof FORMES;

// ---------- Quand ----------

type When = 'foncier' | 'developpement' | 'specifique' | 'loin' | 'affutage' | 'doux';
type Family = 'vma' | 'seuil' | 'tempo' | 'cotes' | 'montees' | 'long' | 'endurance';

// `loin` : phase spécifique d'une course longue, où la VMA s'entretient et l'allure de course prend la place
const MENUS: Record<Family, Record<When, Id[]>> = {
  vma: {
    foncier: ['30/30', 'fartlek', '45/45', '30/15', '200 m', '1 min'],
    developpement: ['1 min', '400 m', '2 min', 'pyramide', '30/15', '3 min', '200 m', '45/45'],
    specifique: ['3 min', '400 m', 'pyramide', '1000 m', '2 min', '4 min'],
    loin: ['1 min', '2 min', '30/30', 'pyramide', 'fartlek'],
    affutage: ['30/30', '1 min', '400 m', '45/45'],
    doux: ['vma douce', 'vma douce 45'],
  },
  seuil: {
    foncier: ['seuil 3', 'seuil 6', 'seuil 4'],
    developpement: ['seuil 4', 'seuil 6', 'seuil 1000', 'seuil 8'],
    specifique: ['seuil course', 'seuil 8', 'seuil 1000', 'seuil 6', 'seuil 10', 'seuil 4'],
    loin: ['seuil 8', 'seuil 10', 'seuil 12', 'seuil 6', 'seuil 4'],
    affutage: ['rappel course'],
    doux: ['tempo doux 5', 'tempo doux 3'],
  },
  tempo: {
    foncier: ['tempo 5', 'tempo progressif', 'tempo 4', 'tempo 8'],
    developpement: ['tempo 8', 'tempo continu', 'tempo progressif', 'tempo 5', 'tempo 4'],
    specifique: ['tempo course', 'tempo continu', 'tempo progressif', 'tempo 5', 'tempo 4'],
    loin: ['tempo course', 'tempo continu', 'tempo 8', 'tempo progressif', 'tempo 5'],
    affutage: ['rappel course'],
    doux: ['tempo doux 5', 'tempo doux 3'],
  },
  cotes: {
    foncier: ['côtes courtes', 'côtes 30 s', 'côtes 45 s'],
    developpement: ['côtes 45 s', 'côtes 1 min', 'côtes 30 s'],
    specifique: ['côtes 1 min', 'côtes 45 s', 'côtes 30 s'],
    loin: ['côtes 1 min', 'côtes 45 s', 'côtes courtes'],
    affutage: ['côtes courtes', 'côtes 30 s', 'côtes 45 s'],
    doux: ['côtes douces 20', 'côtes douces 40'],
  },
  // Côtes longues : la dose et l'effort d'un seuil
  montees: {
    foncier: ['côtes 1 min 30', 'côtes 2 min'],
    developpement: ['côtes 2 min', 'côtes 1 min 30', 'côtes 3 min'],
    specifique: ['côtes 2 min', 'côtes 3 min', 'côtes 1 min 30'],
    loin: ['côtes 3 min', 'côtes 2 min', 'côtes 1 min 30'],
    affutage: ['côtes 1 min 30', 'côtes 2 min'],
    doux: ['côtes douces 40', 'côtes douces 20'],
  },
  long: {
    foncier: ['longue', 'longue vallonnée'],
    developpement: ['longue progressive', 'longue', 'longue vallonnée'],
    specifique: ['longue course', 'longue'],
    loin: ['longue course', 'longue'],
    affutage: ['longue'],
    doux: ['longue'],
  },
  endurance: {
    foncier: ['lignes', 'footing vallonné', 'footing', 'footing progressif'],
    developpement: ['lignes', 'footing', 'footing progressif'],
    specifique: ['lignes', 'footing progressif', 'footing'],
    loin: ['lignes', 'footing', 'footing progressif'],
    affutage: ['lignes', 'footing', 'récup'],
    doux: ['récup', 'footing'],
  },
};
/** Class Tri : on répète l'allure du 3000 m */
const CLASSTRI: Id[] = ['3000 long', '400 m', '3000 court', '1 min'];
/** Rien ne rentre dans le créneau : la forme la plus courte de la famille */
const SHORTEST: Partial<Record<Family, Id>> = { vma: '45/45', seuil: 'seuil 3', tempo: 'tempo doux 3', cotes: 'côtes 30 s', montees: 'côtes 1 min 30' };

function when({ phase, specific, event }: Recipe): When {
  if (phase === 'affutage' || phase === 'competition') return 'affutage';
  if (phase === 'specifique' || (!phase && specific)) return event && ['M', 'L', 'XL', 'marathon', 'velo'].includes(event) ? 'loin' : 'specifique';
  return phase && phase !== 'developpement' ? 'foncier' : 'developpement';
}

// ---------- Combien ----------

/** Minutes d'effort par niveau : départ, gain par semaine de charge, plafond */
const DOSES: Record<Exclude<Family, 'long' | 'endurance'>, [number, number, number][]> = {
  vma: [[3, 0.5, 5], [7, 1, 12], [10, 1.5, 18]],
  seuil: [[7, 1, 12], [14, 2, 24], [20, 2.5, 34]],
  tempo: [[7, 1, 12], [13, 2, 24], [18, 3, 40]],
  cotes: [[1.5, 0.25, 3], [4, 0.6, 7], [6, 0.8, 10]],
  montees: [[2, 0.5, 5], [9, 1.5, 18], [12, 2, 24]],
};
/** Une phase plus avancée repart d'un peu plus haut */
const HEAD_START: Partial<Record<Phase, number>> = { developpement: 1, specifique: 2 };
const byAge = (age: number) => (age < 18 ? 0.75 : age >= 60 ? 0.75 : age >= 50 ? 0.85 : 1);

function doseOf(c: Ctx, family: keyof typeof DOSES): number {
  const [from, step, most] = DOSES[family][c.level];
  const { phase, week, soft } = c.r;
  // Affûtage : moitié du travail, même vitesse, et encore moins la dernière semaine
  const full = when(c.r) === 'affutage' ? (from + step * 3) * (week > 0 ? 0.45 : 0.55) : Math.min(most, from + step * (week + (HEAD_START[phase ?? 'foncier'] ?? 0)));
  return full * byAge(c.age) * (soft ? 0.7 : 1) * (phase === 'calibrage' || phase === 'transition' ? 0.7 : 1);
}

// ---------- Choisir ----------

/** La forme sans ses nombres de répétitions : « VMA 2 × 8 × 30/30 » et « VMA 12 × 30/30 » sont la même */
export const shapeOf = (title: string) =>
  title
    .toLowerCase()
    .replace(/^rappel : /, '')
    .replace(/\d+ × /g, '')
    .replace(/(?:\d-)+\d min/, '')
    .replace(/\d+ (?=lignes)/, '')
    .replace(/(continu|progressif|longue, allure de course).*/, '$1')
    .trim();

/** La forme vue il y a le plus longtemps ; à égalité, chacune son tour */
function choose(c: Ctx, ids: Id[], dose: number, room: number): Corps | undefined {
  const { indoor, recent = [], turn, week, second } = c.r;
  const all = ids.flatMap((id) => {
    const f: Forme = FORMES[id];
    const [young, old] = f.ages ?? [0, 99];
    if (c.level < (f.level ?? 1) || c.age < young || c.age > old || (indoor && f.outdoor) || (f.fits && !f.fits(c))) return [];
    const body = f.make(c, dose, room);
    return body ? { ...body, id } : [];
  });
  // Même dose d'une forme à l'autre : on écarte celles que le créneau ampute ou qui en demandent trop, tant qu'il reste du choix
  const whole = all.filter((x) => x.kept >= 0.75 && x.kept <= 1.35);
  const list = whole.length > 1 ? whole : all;
  if (!list.length) return undefined;
  const first = (turn ?? week) % list.length;
  const seen = recent.map(shapeOf);
  const age = (x: Corps) => (seen.includes(shapeOf(x.title)) ? seen.indexOf(shapeOf(x.title)) : Infinity);
  const order = [...list.slice(first), ...list.slice(0, first)].sort((a, b) => (age(a) === age(b) ? 0 : age(b) - age(a)));
  if (!second) return order[0];
  // Deuxième séance de la semaine : la forme suivante, un peu plus courte
  const next = order[1 % order.length];
  return (FORMES[next.id] as Forme).make(c, dose * 0.85, room) ?? next;
}

// ---------- Débutant : marche et course ----------

/** Répétitions, course et marche en minutes. Étapes de NHS Couch to 5K, à blocs réguliers */
const WALK_RUN: [number, number, number][] = [[8, 1, 1.5], [6, 1.5, 2], [5, 2, 2], [4, 3, 2], [3, 5, 3], [2, 8, 4], [2, 10, 3], [1, 25, 0], [1, 28, 0], [1, 30, 0]];
const RUNS_30 = WALK_RUN.length - 1;

/** Où il en est : la semaine de charge, corrigée par ce qu'il a vraiment fait ces deux dernières semaines */
function stageOf({ week, recent }: Recipe, age: number): number {
  // Après 60 ans, les tendons s'adaptent moins vite : on répète une étape de temps en temps
  const plan = age >= 60 ? Math.floor(week * 0.75) : week;
  if (!recent) return plan;
  // Rien couru depuis deux semaines : on ne reprend pas au milieu
  if (!recent.length) return Math.min(plan, 2);
  const done = recent.flatMap((t) => {
    const [, run, half] = /^Marche-course \d+ × (\d+) min( 30)?/.exec(t) ?? [];
    const flat = +(/^Footing en continu (\d+) min/.exec(t)?.[1] ?? 0);
    if (flat) return flat >= 30 ? RUNS_30 + Math.floor((flat - 30) / 5) : flat >= 28 ? RUNS_30 - 1 : flat >= 25 ? RUNS_30 - 2 : [];
    const i = WALK_RUN.findIndex(([, x]) => x === +run + (half ? 0.5 : 0));
    return run && i >= 0 ? i : [];
  });
  if (!done.length) return plan;
  const top = Math.max(...done);
  // Deux séances à la même étape : la suivante. Sinon on la refait, même si une nouvelle phase remet `week` à zéro
  const next = done.filter((x) => x === top).length > 1 ? top + 1 : top;
  // Jamais plus d'une étape au-dessus de ce qui a été fait
  return Math.max(next, Math.min(plan, top + 1));
}

function walkRun(c: Ctx): Content {
  const { min, quality } = c.r;
  const stage = stageOf(c.r, c.age);
  const [least, end] = min < 28 ? [3, 2] : [5, 5];
  const room = min - least - end;
  const total = (n: number, run: number, walk: number) => Math.ceil(n * run + (n - 1) * walk);
  // Créneau court : moins de répétitions de cette étape, ou d'une étape d'avant si on y court davantage
  const [reps, work, walk] = WALK_RUN.slice(0, Math.min(stage, RUNS_30) + 1)
    .map(([most, run, walk]) => {
      if (most === 1) return [1, Math.min(run + 5 * Math.max(0, stage - RUNS_30), room), 0];
      let n = most;
      while (n > 1 && total(n, run, walk) > room) n--;
      return n > 1 ? [n, run, walk] : [0, 0, 0];
    })
    .reduce((a, b) => (b[0] * b[1] >= a[0] * a[1] ? b : a));
  const body = total(reps, work, walk);
  // Le temps en plus devient de la marche, jusqu'à 10 min de chaque côté pour la sortie longue
  const spare = min - body;
  const warm = clamp(Math.floor(spare / 2), least, quality === 'long' ? 10 : 5);
  const cool = clamp(spare - warm, end, quality === 'long' ? 10 : 5);
  const runS = reps * work * 60;
  const walkS = (warm + cool + (reps - 1) * walk) * 60;
  return {
    sport: 'run',
    title: reps > 1 ? `Marche-course ${reps} × ${time(work * 60)}` : `Footing en continu ${work} min`,
    description: [
      `Échauffement : ${warm} min de marche, de plus en plus vive.`,
      `Corps : ${reps > 1 ? `${reps} × ${time(work * 60)} de course très lente, récup ${time(walk * 60)} en marchant (${body} min en tout)` : `${work} min de course très lente, sans t'arrêter`}. Ressenti 3 à 4/10 : tu dois pouvoir parler. ${reps > 1 ? 'Essoufflé ? Marche plus longtemps, ça compte autant.' : 'Besoin de souffler ? Marche une minute et repars.'}`,
      `Retour au calme : ${cool} min de marche tranquille. Trop dur aujourd'hui ? Dis-le-moi : on refait la même avant de passer à la suite.`,
    ].join('\n'),
    durationMin: warm + body + cool,
    distanceKm: c.vma ? km(c, runS * EASY) + round((walkS * 5) / 3600, 0.5) : undefined,
    intensity: 'easy',
  };
}

// ---------- Tests ----------

/** Repère sans se vider : pour un débutant, ou quelqu'un qui veut du doux */
function softTest(c: Ctx): Content {
  const cool = clamp(c.r.min - 22, 5, 10);
  const warm = clamp(c.r.min - 12 - cool, 10, 15);
  return {
    sport: 'run',
    title: 'Test doux, 12 minutes',
    description: `Échauffement : ${warm} min, d'abord en marchant puis en trottinant.\nCorps : 12 min à 4/10 de ressenti, en pouvant parler, sur du plat. Marche quand tu veux. Note la distance parcourue.\nRetour au calme : ${cool} min de marche. Ce n'est pas un effort à fond : refais-le dans 6 semaines au même ressenti, tu verras la différence.`,
    durationMin: warm + 12 + cool,
    distanceKm: c.vma ? km(c, (warm + 12 + cool) * 60 * JOG) : undefined,
    intensity: 'easy',
  };
}

function maxTest(c: Ctx): Content | undefined {
  const least = c.age >= 50 ? 15 : 10;
  // 4 accélérations de 15 s, 45 s en trottinant : 4 min ; puis 3 min de marche ; puis 6 min de test
  const rest = c.r.min - 13;
  if (rest < least + 5) return undefined;
  const cool = clamp(Math.round(rest * 0.35), 5, 10);
  const warm = Math.min(rest - cool, WARM[c.level]);
  return {
    sport: 'run',
    title: 'Test VMA, 6 minutes',
    description: `Échauffement : ${warm} min ${easyPace(c)}, puis 4 accélérations de 15 s avec 45 s en trottinant, puis 3 min de marche.\nCorps : 6 min à fond, le plus régulier possible, ${c.r.indoor ? 'tapis à 1 % de pente, en réglant toi-même la vitesse' : 'sur piste ou terrain plat'}. Pars un peu en dedans, accélère dans la dernière minute. Note la distance : 1 500 m = 15 km/h de VMA.\nRetour au calme : ${cool} min très facile. Donne-moi ta distance après.${c.age >= 50 ? ' Si tu n’as pas fait d’effort à fond depuis longtemps, parles-en d’abord à ton médecin.' : ''}`,
    durationMin: warm + 13 + cool,
    distanceKm: c.vma ? km(c, (warm + cool) * 60 * EASY + 60 * 100 + 180 * JOG + 180 * 45 + 360 * 100) : undefined,
    intensity: 'hard',
  };
}

// ---------- Assembler ----------

/** Échauffement le plus long par niveau : au-delà, le créneau est plus grand que la séance utile */
const WARM: Record<Level, number> = { 0: 15, 1: 30, 2: 40 };
const easyPace = (c: Ctx) => (c.vma && !tooSlow(c, EASY) ? `à {allure:${EASY_PACE}}` : 'à 3/10 de ressenti');
const km = (c: Ctx, load: number) => round((c.vma * load) / 360000, 0.5);

function dress(c: Ctx, body: Corps, intensity: Content['intensity'], warm: number, cool: number): Content {
  const easy = intensity === 'easy' || body.effort === 0 || /^Sortie/.test(body.title);
  const taper = when(c.r) === 'affutage' && !easy && !c.r.soft;
  const ready = c.r.indoor ? '3 accélérations progressives de 20 s' : '3 lignes droites de 20 s';
  const drills = easy ? ', très tranquille' : ` ${easyPace(c)}${intensity !== 'hard' ? '' : warm >= 15 ? `, avec à la fin 3 min de gammes (montées de genoux, talons-fesses) et ${ready}` : `, avec ${ready} à la fin`}`;
  return {
    sport: 'run',
    title: taper ? `Rappel : ${body.title}` : body.title,
    description: [
      `Échauffement : ${warm} min${drills}.`,
      `Corps : ${body.text}. ${body.tip}${easy && !!c.vma && tooSlow(c, EASY) ? ' Marche une minute dès que le souffle s’emballe.' : ''}`,
      `Retour au calme : ${cool} min ${easy ? 'en ralentissant, puis un peu de marche' : 'très facile'}.${taper ? ' C’est court exprès : garde ta vitesse, garde ton envie, ne rajoute rien.' : c.r.min >= 75 && easy && !body.effort ? ' Prends à boire, et de quoi manger au-delà d’une heure et demie.' : ''}`,
    ].join('\n'),
    durationMin: warm + body.min + cool,
    distanceKm: c.vma ? km(c, body.load + (warm + cool) * 60 * (easy ? 65 : EASY)) : undefined,
    intensity,
  };
}

/** Facile, long ou court : le corps prend toute la place */
function easyRun(c: Ctx, family: 'long' | 'endurance', gentle = !!c.r.soft): Content {
  const long = family === 'long' && c.r.min >= 45;
  // Un jeune ne dépasse pas 1 h 15 à pied (usage d'entraîneur)
  const min = c.age < 18 ? Math.min(c.r.min, 75) : c.r.min;
  const [warm, cool] = min < 30 ? [3, 2] : [10, 5];
  const calm = gentle || c.r.phase === 'transition' || (!long && c.r.second && min <= 35);
  const w = calm ? 'doux' : when(c.r);
  // Pas d'allure de course à répéter (très court, très long, moins de 18 ans) : on garde de la variété
  const plain = long && (w === 'specifique' || w === 'loin') && !raceLong(c);
  const menu = MENUS[long ? 'long' : 'endurance'][plain ? 'developpement' : w];
  const body = choose(c, menu, 0, min - warm - cool)!;
  return dress(c, body, body.effort ? 'moderate' : 'easy', warm, cool);
}

/** Un footing en jeu, au ressenti : il reste facile */
const GAME = '\nPour jouer : 4 à 6 fois, quand tu en as envie, choisis un repère devant toi (un arbre, un banc) et accélère un peu jusqu’à lui, sans sprinter, puis ralentis le temps qu’il faut. Range la montre et change de chemin.';

export function run(r: Recipe, p: Profile): Content {
  const c = build(r, p);
  return r.play && c.intensity === 'easy' && !r.spare?.includes('jambes') ? { ...c, title: `${c.title} en jeu`, description: c.description.replace(/\nRetour au calme/, `${GAME}\nRetour au calme`) } : c;
}

function build(r: Recipe, p: Profile): Content {
  const race = r.racePct ?? (r.event === 'classtri' ? 94 : r.event && FORMATS[r.event].runPct);
  const c: Ctx = { r, level: r.level ?? 1, age: r.age ?? 30, vma: p.vmaKmh || 0, race };
  const novice = c.level === 0;
  if (r.quality === 'test' && (novice || r.soft) && r.min >= 27) return softTest(c);
  // Débutant : d'abord courir 30 min d'affilée ; le rythme vient deux semaines plus tard
  if (novice && (!HARD_OR_TEMPO.includes(r.quality) || r.quality === 'test' || stageOf(r, c.age) < RUNS_30 + 2)) return walkRun(c);
  if (r.quality === 'long') return easyRun(c, 'long');
  if (!HARD_OR_TEMPO.includes(r.quality)) return easyRun(c, 'endurance');
  // Plus joueur : le même effort au ressenti, sur la dose d'une séance de VMA
  if (r.play && r.quality !== 'vma' && r.quality !== 'test') return build({ ...r, quality: 'vma' }, p);
  // Jambes à épargner : on court facile, sans vitesse ni côtes
  if (r.spare?.includes('jambes')) return novice ? walkRun(c) : easyRun(c, 'endurance', true);
  if (r.quality === 'test') return (r.soft ? undefined : maxTest(c)) ?? easyRun(c, 'endurance');

  const family = r.quality === 'cotes' && r.longHills ? 'montees' : (r.quality as 'vma' | 'seuil' | 'tempo' | 'cotes');
  const gentle = novice || !!r.soft;
  const w = when(r);
  const wide = r.play && !novice && !r.indoor ? (['fartlek'] as Id[]) : gentle ? MENUS[family].doux : family === 'vma' && r.event === 'classtri' && w === 'affutage' ? (['3000 court'] as Id[]) : family === 'vma' && r.event === 'classtri' && w === 'specifique' ? CLASSTRI : MENUS[family][w];
  // Les 30/15 ne laissent pas souffler : pour qui court quatre fois par semaine ou plus
  const menu = r.fewRuns && wide.length > 2 ? wide.filter((x) => x !== '30/15') : wide;
  const dose = doseOf(c, family);
  // Après 50 ans, 5 min d'échauffement de plus avant d'aller vite (usage d'entraîneur)
  const least = c.age >= 50 && !gentle && family !== 'tempo' && r.min >= 40 ? 15 : family === 'vma' && !gentle && r.min >= 50 ? 15 : 10;
  const room = r.min - least - 5;
  const body = choose(c, menu, dose, room) ?? (gentle ? undefined : choose(c, [SHORTEST[family]!], dose, room));
  if (!body) return novice ? walkRun(c) : easyRun(c, 'endurance');
  const rest = r.min - body.min;
  const cool = clamp(Math.round(rest * 0.35), 5, Math.min(10, rest - least));
  const warm = Math.min(rest - cool, w === 'affutage' ? 20 : WARM[c.level]);
  return dress(c, body, gentle || family === 'tempo' ? 'moderate' : 'hard', warm, cool);
}

const HARD_OR_TEMPO: Quality[] = ['vma', 'seuil', 'cotes', 'tempo', 'test'];
