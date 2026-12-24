import { parseClock } from '../../goalGaps';
import type { Intensity, Profile } from '../../types';
import type { Format } from '../besoins';
import { clamp as cap, Content, Level, Recipe, round } from '../recette';
import type { Quality } from '../regles';

// ---------- Natation ----------
// Un catalogue de séries. Le texte, les mètres et la durée sortent des mêmes chiffres : ils ne peuvent pas se contredire.
// Preuves : volumes par niveau d'après le plan grand public FFN (400-1 000, 800-1 500, 1 400-2 200 m) ; seuil = vitesse
// critique, environ 5 % plus lente que le 400 m (étude 2023, petit groupe). Tout le reste (écarts d'allure, doses, récups,
// progressions, âges) est de l'usage d'entraîneur, sans étude solide. Jamais d'apnée, jamais de plaquettes.

// ---------- Allures : part du temps au 100 m en plus du 400 m, mots de la fiche, ressenti /10 ----------

type Pace = 'souple' | 'aisance' | 'soutenu' | 'seuil' | 'a400' | 'vite' | 'pull' | 'educatif' | 'jambes';
const PACES: Record<Pace, { more: number; say: string; feel?: number; blind?: string }> = {
  souple: { more: 0.22, say: 'souple' },
  aisance: { more: 0.15, say: 'en aisance', feel: 4 },
  soutenu: { more: 0.08, say: 'à un rythme soutenu', feel: 5 },
  seuil: { more: 0.05, say: 'au seuil', feel: 6 },
  a400: { more: 0, say: 'à l’allure de ton 400 m', feel: 8, blind: 'à un rythme fort' },
  vite: { more: -0.06, say: 'vite' },
  pull: { more: 0.15, say: 'au pull-buoy, souple' },
  // Pas une cible : sert à estimer la durée
  educatif: { more: 0.3, say: 'éducatif' },
  jambes: { more: 0.9, say: 'de battements' },
};

// ---------- Une série : des répétitions d'un ou plusieurs morceaux ----------

type Bit = [meters: number, pace: Pace];
interface Unit {
  bits: Bit[];
  /** Récup après chaque répétition, et la plus courte où elle descend une fois la dose atteinte */
  rest: number;
  restMin?: number;
  /** Récup entre les morceaux ; absente = on enchaîne */
  inner?: number;
  note?: string;
}
interface Line { text: string; m: number; sec: number; pull: number }

/** La personne et la semaine, une fois pour toutes */
interface Ctx {
  level: Level;
  age: number;
  /** 400 m connu */
  known: boolean;
  /** Secondes au 100 m : son 400 m, sinon une estimation lente qui ne sert qu'à la durée */
  pace: number;
  /** Peu à l'aise dans l'eau */
  shy: boolean;
  week: number;
  turn: number;
  phase: NonNullable<Recipe['phase']>;
  specific: boolean;
  taper: boolean;
  event?: Format;
  soft: boolean;
  drill: Drill;
  /** Secondes au 100 m à gagner pour le 400 m visé, quand il est à portée (7 % au plus) */
  aim: number;
  budget: number;
  /** Mètres au plus dans la séance */
  most: number;
  longs?: number;
  /** Débutant : la distance à tenir d'une traite aujourd'hui */
  next: number;
}

const metersOf = (u: Unit) => u.bits.reduce((t, [m]) => t + m, 0);
const secondsAt = (c: Ctx, [m, pace]: Bit) => (m / 100) * c.pace * (1 + PACES[pace].more);
const pause = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60}` : ''}`);
const same = (xs: unknown[]) => xs.every((x) => x === xs[0]);

function target(c: Ctx, pace: Pace): string {
  const { say, feel, more, blind } = PACES[pace];
  if (!feel) return say;
  const aim = pace === 'a400' && c.specific ? c.aim : 0;
  const s = Math.round(c.pace * more) - aim;
  return c.known ? `${aim ? 'à l’allure visée sur ton 400 m' : say} ({nage${s ? `:${s > 0 ? '+' : ''}${s}` : ''}})` : `${blind ?? say} (${feel}/10 de ressenti)`;
}

function line(c: Ctx, reps: number, u: Unit): Line {
  const n = u.bits.length;
  const samePace = same(u.bits.map((b) => b[1]));
  const list = u.bits.map(([m, p]) => (samePace ? `${m} m` : `${m} m ${target(c, p)}`)).join(' + ');
  const inner = u.inner ? `, récup ${pause(u.inner)} entre les distances` : n > 1 ? ', enchaînés' : '';
  const goal = target(c, u.bits[0][1]);
  const flat = samePace && same(u.bits.map((b) => b[0]));
  const once =
    n === 1 ? `${u.bits[0][0]} m ${goal}`
    : flat ? `(${n} × ${u.bits[0][0]} m ${goal}, récup ${pause(u.inner!)})`
    : samePace ? `(${list}) ${goal}${inner}`
    : `(${list})${inner}`;
  const text = `${reps > 1 ? `${reps} × ` : ''}${reps > 1 ? once : once.replace(/^\((.*?m)\) /, '$1 ')}${reps > 1 && !(u.inner && !flat && u.inner === u.rest) ? `, récup ${pause(u.rest)}${n > 1 ? ' ensuite' : ''}` : ''}${u.note ? ` : ${u.note}` : ''}.`;
  return {
    text,
    m: reps * metersOf(u),
    // 20 s pour lire la suite et se placer
    sec: 20 + reps * (u.bits.reduce((t, b) => t + secondsAt(c, b), 0) + (u.inner ?? 0) * (n - 1) + u.rest),
    pull: reps * u.bits.filter((b) => b[1] === 'pull').reduce((t, [m]) => t + m, 0),
  };
}

const sum = (xs: Line[], k: 'm' | 'sec' | 'pull') => xs.reduce((t, x) => t + x[k], 0);
/** Durée réelle, avec une petite marge : une ligne d'eau n'est jamais vide */
const seconds = (xs: Line[]) => 60 + sum(xs, 'sec') * 1.03;
const fits = (c: Ctx, xs: Line[]) => seconds(xs) <= c.budget && sum(xs, 'm') <= c.most;

// ---------- Éducatifs : un seul thème, gardé deux semaines ----------

interface Drill { name: string; how: string; easy?: boolean }
const DRILLS: Drill[] = [
  { name: 'rattrapé', how: 'une main attend devant que l’autre la rejoigne', easy: true },
  { name: 'doigts qui frôlent', how: 'au retour du bras, le coude est haut et le bout des doigts frôle l’eau', easy: true },
  { name: '6 temps', how: 'six battements sur le côté, un bras devant, puis change de côté' },
  { name: 'poings fermés', how: 'poings fermés, cherche l’appui sur l’avant-bras, puis rouvre les mains', easy: true },
  { name: 'manchot', how: 'un seul bras nage, l’autre reste devant ; change de bras à la répétition suivante' },
  { name: 'respiration des deux côtés', how: 'respire tous les 3 mouvements en soufflant sans arrêt dans l’eau ; reviens à 2 dès que l’air manque' },
  { name: 'godille', how: 'bras devant, les mains dessinent de petits huit sur quelques mètres, puis nage' },
  { name: 'water-polo', how: 'tête hors de l’eau sur six mouvements, puis repose-la et allonge-toi' },
];

function drillOf(names: string[] | undefined, turn: number, level: Level): Drill {
  const club = (names ?? []).map((n) => DRILLS.find((d) => d.name === n) ?? { name: n, how: 'comme au club, lentement et proprement' });
  // Ceux qui débutent n'apprennent que les plus simples ; la godille et le water-polo ne viennent que du club
  const own = DRILLS.slice(0, 6).filter((d) => (level ? true : d.easy) && !club.includes(d));
  const theme = Math.floor(turn / 2);
  // Un seul éducatif vu au club : un thème sur deux
  if (club.length === 1) return theme % 2 ? own[Math.floor(theme / 2) % own.length] : club[0];
  return (club.length ? club : own)[theme % (club.length || own.length)];
}
const drillUnit = (c: Ctx, m = 50): Unit => ({ bits: [[m, 'educatif']], rest: c.level ? 15 : 25, note: `${m > 25 ? 'moitié' : 'une longueur'} ${c.drill.name}, ${m > 25 ? 'moitié' : 'une'} en nage complète. Consigne : ${c.drill.how}` });

// ---------- Doses : minutes d'effort par séance ----------

type Dose = 'tempo' | 'seuil' | 'a400';
/** Par niveau : départ, ajout par semaine, plafond. En minutes : un nageur lent ne fait pas deux fois plus d'effort qu'un rapide. */
const DOSES: Record<Dose, [number, number, number][]> = {
  tempo: [[4, 1, 8], [12, 2, 24], [18, 3, 34]],
  seuil: [[0, 0, 0], [12, 2, 22], [16, 3, 30]],
  a400: [[0, 0, 0], [8, 1.5, 14], [10, 1.5, 16]],
};
const ageFactor = (age: number) => (age < 18 ? 0.75 : age >= 60 ? 0.7 : age >= 50 ? 0.85 : 1);

/** Répétitions voulues et récup : d'abord plus de répétitions, puis moins de récup */
function dosed(c: Ctx, dose: Dose, u: Unit, before: number, least: number): { reps: number; rest: number } {
  const [from, step, top] = DOSES[dose][c.level];
  const share = ageFactor(c.age) * (c.taper ? 0.5 : 1) * (c.soft ? 0.7 : 1);
  const effort = u.bits.reduce((t, b) => t + secondsAt(c, b), 0);
  const full = Math.ceil((top - from) / step);
  const want = Math.min(top, from + step * c.week) * share * 60 - before;
  // Un peu plus que la dose plutôt que pas de séance du tout
  const reps = least * effort <= 1.5 * want ? Math.max(least, Math.round(want / effort)) : 0;
  // Au-delà de vingt fois la même chose, on se trompe de compte
  return { reps: Math.min(20, reps), rest: c.taper ? u.rest : shorter(u, c.week - full) };
}
const shorter = (u: Unit, over: number) => Math.max(u.restMin ?? u.rest, u.rest - 5 * Math.max(0, over));

// ---------- Le catalogue ----------

interface Form {
  name: string | ((c: Ctx) => string);
  /** La série, de la plus longue à la plus courte : on garde la première qui tient */
  units: (c: Ctx) => Unit[];
  /** Séance facile : répétitions au départ et au plus, par niveau (+ 1 par semaine) ; null = pas pour ce niveau */
  n?: ([number, number] | null)[];
  /** Séance d'effort : la dose en minutes commande les répétitions */
  dose?: Dose;
  levels?: Level[];
  least?: number;
  when?: (c: Ctx) => boolean;
  /** Petite série avant la principale, comptée dans la dose */
  before?: [number, Unit];
}
type Menu = 'technique' | 'endurance' | 'long' | 'tempo' | 'seuil' | 'allure400';

const one = (m: number, pace: Pace, rest: number, note?: string, restMin?: number): Unit => ({ bits: [[m, pace]], rest, note, restMin });
const steps = (ms: number[], pace: Pace, inner: number, note: string): Unit => ({ bits: ms.map((m): Bit => [m, pace]), rest: inner, inner, note });
/** Triathlon en eau libre bientôt : on répète en bassin ce que le lac demandera */
const openWater = (c: Ctx) => c.specific && !!c.event && ['S', 'M', 'L', 'XL'].includes(c.event);
const base = (c: Ctx) => c.phase === 'foncier' || c.phase === 'calibrage';
const RACE: Partial<Record<Format, number>> = { classtri: 400, S: 800, M: 1500, L: 2000, XL: 3000 };
const REGARD = 'lève les yeux deux fois par longueur pour viser un point devant toi, puis repose la tête, et fais demi-tour avant le mur';
/** D'une traite, étape par étape, jusqu'à de quoi finir un triathlon S sans s'affoler */
export const SWIM_STEPS = [50, 75, 100, 150, 200, 300, 400, 500, 600];
const MENU: Record<Menu, Form[]> = {
  technique: [
    { name: 'Technique, souffle', n: [[6, 16], null, null], units: () => [one(25, 'souple', 30, 'souffle sans arrêt dans l’eau, tourne la tête et respire tous les 2 mouvements', 20)] },
    { name: 'Technique, glisse', n: [[6, 14], null, null], units: () => [one(25, 'souple', 30, 'pousse au mur, bras allongés devant, corps long, souffle tout de suite, puis nage lentement')] },
    { name: 'Technique, dos et crawl', n: [[6, 14], [6, 10], [8, 12]], when: (c) => !c.specific, units: (c) => [one(c.level ? 50 : 25, 'souple', c.level ? 15 : 30, 'une fois sur le dos, une fois en crawl, bassin haut et hanches qui tournent')] },
    { name: 'Technique, battements', n: [[4, 8], null, null], units: () => [one(25, 'jambes', 30, 'planche devant, visage dans l’eau : souffle, puis relève la tête pour inspirer ; jambes souples depuis la hanche. Autre choix : sur le dos')] },
    { name: (c) => `Technique, ${c.drill.name}`, n: [[4, 10], [8, 12], [10, 16]], when: (c) => !c.shy, units: (c) => [drillUnit(c)] },
    { name: 'Technique et endurance', n: [null, [3, 6], [4, 8]], units: () => [one(200, 'aisance', 20, 'même geste au début et à la fin de chaque répétition', 15), one(100, 'aisance', 15, 'même geste au début et à la fin de chaque répétition')] },
    { name: 'Technique et glisse', n: [null, [8, 12], [10, 14]], units: () => [one(50, 'aisance', 20, 'compte tes mouvements de bras ; essaie d’en enlever un par longueur, au même rythme', 15)] },
    { name: 'Technique et pull-buoy', n: [null, [2, 4], [3, 5]], units: () => [{ bits: [[200, 'aisance'], [100, 'pull']], rest: 20, inner: 15, note: 'garde au pull-buoy la même longueur de bras qu’en nage complète' }, { bits: [[100, 'aisance'], [50, 'pull']], rest: 20, inner: 15, note: 'garde au pull-buoy la même longueur de bras qu’en nage complète' }] },
    { name: 'Technique et jambes', n: [null, [6, 10], [8, 12]], when: (c) => !c.specific, units: (c) => [one(c.level > 1 ? 50 : 25, 'jambes', 20, 'sur le dos ou avec une planche, petits battements réguliers, chevilles relâchées')] },
    { name: 'Technique quatre nages', n: [null, [6, 10], [8, 12]], when: (c) => !c.specific && (c.age < 18 || (c.level > 1 && c.age < 50)), units: () => [one(50, 'souple', 20, 'une nage différente à chaque fois, ondulations ou papillon facile, dos, brasse, crawl. Une nage que tu ne connais pas ? Prends le crawl')] },
    { name: 'Technique eau libre', n: [null, [5, 10], [6, 12]], when: openWater, units: () => [one(100, 'aisance', 20, REGARD, 15)] },
  ],
  endurance: [
    { name: 'Nage coupée', n: [[6, 16], null, null], units: () => [one(25, 'souple', 30, 'pars lentement et souffle dans l’eau ; tu dois repartir sans être essoufflé', 15)] },
    { name: 'Nage coupée', n: [[3, 10], null, null], units: () => [one(50, 'souple', 35, 'ralentis plutôt que de t’arrêter ; pause au bord dès que tu en as besoin', 20)] },
    { name: 'Nage coupée, échelle', n: [[1, 2], null, null], units: (c) => [...(c.shy ? [] : [steps([50, 100, 100, 50], 'souple', 30, 'même rythme tranquille du début à la fin')]), steps([25, 50, 50, 25], 'souple', 30, 'même rythme tranquille du début à la fin')] },
    { name: 'Endurance nage', n: [[3, 6], [6, 10], [10, 16]], when: (c) => !c.shy, units: () => [one(100, 'aisance', 20, 'toutes au même temps', 10)] },
    { name: 'Endurance nage', n: [null, [3, 8], [5, 10]], units: () => [one(200, 'aisance', 20, 'garde des mouvements longs, même sur la fin', 15)] },
    { name: 'Pyramide en aisance', n: [null, [1, 1], [1, 2]], units: (c) => [...(c.level > 1 ? [steps([100, 200, 300, 200, 100], 'aisance', 15, 'le même rythme au sommet et sur les bords')] : []), steps([50, 100, 150, 200, 150, 100, 50], 'aisance', 15, 'le même rythme au sommet et sur les bords'), steps([50, 100, 150, 100, 50], 'aisance', 15, 'le même rythme au sommet et sur les bords')] },
    { name: 'Endurance nage', n: [null, [2, 5], [3, 6]], units: () => [one(300, 'aisance', 20, 'respire régulièrement, sans accélérer au départ', 15)] },
    { name: 'Endurance eau libre', n: [null, [3, 6], [4, 8]], when: openWater, units: () => [one(200, 'aisance', 20, REGARD, 15)] },
  ],
  long: [
    // Débutant : la même nage tranquille, un peu plus loin d'une traite à chaque étape réussie ; le total suit doucement
    ...SWIM_STEPS.map((m): Form => {
      const reps = Math.max(1, Math.min(8, Math.round((m < 200 ? 300 + m : 2 * m) / m)));
      return { name: 'Nage longue', n: [[reps, reps], null, null], when: (c) => c.next === m, units: () => [one(m, 'souple', m < 100 ? 35 : 60, 'pars très lentement ; besoin de souffler ? Quelques mouvements sur le dos, puis repars', 30)] };
    }),
    {
      name: 'Nage longue',
      n: [null, [1, 1], [1, 1]],
      // D'une traite : on allonge chaque semaine, jusqu'à la distance de course quand elle approche
      units: (c) => {
        const race = RACE[c.event!] ?? 1500;
        const top = c.specific ? Math.max(400, race * [0.55, 0.8, 1, 1][Math.min(c.week, 3)]) : Math.min(c.level > 1 ? 1000 + 200 * c.week : 600 + 150 * c.week, c.level > 1 ? 2000 : 1200);
        return [3000, 2500, 2000, 1800, 1500, 1200, 1000, 800, 600, 400].filter((m) => m <= Math.max(400, top)).map((m) => one(m, 'aisance', 0, 'd’une traite, en partant plus lentement que tu n’en as envie'));
      },
    },
    { name: 'Nage longue', n: [null, [2, 4], [3, 6]], when: (c) => !c.specific, units: () => [one(400, 'aisance', 30, 'le dernier comme le premier', 20), one(300, 'aisance', 30, 'le dernier comme le premier', 20)] },
    { name: 'Nage longue, échelle', n: [null, [1, 1], [1, 1]], when: (c) => !c.specific, units: (c) => [...(c.level > 1 ? [steps([200, 400, 600, 400, 200], 'aisance', 20, 'reste relâché quand la distance s’allonge')] : []), steps([200, 300, 400, 300], 'aisance', 20, 'reste relâché quand la distance s’allonge'), steps([100, 200, 300, 200], 'aisance', 20, 'reste relâché quand la distance s’allonge')] },
    { name: 'Nage longue, eau libre', n: [null, [2, 3], [2, 4]], when: openWater, units: () => [one(500, 'aisance', 30, REGARD, 20), one(300, 'aisance', 30, REGARD, 20)] },
  ],
  tempo: [
    { name: 'Nage soutenue', dose: 'tempo', levels: [0], least: 4, when: (c) => !c.shy, units: () => [one(25, 'soutenu', 30, 'un peu plus appuyé, sans perdre ton souffle')] },
    { name: 'Nage soutenue', dose: 'tempo', levels: [0], least: 2, when: (c) => !c.shy, units: () => [one(50, 'soutenu', 40, 'un peu plus appuyé, sans perdre ton souffle')] },
    { name: 'Tempo nage', dose: 'tempo', levels: [1, 2], least: 3, units: () => [one(100, 'soutenu', 20, 'finis en pouvant en faire deux de plus', 10)] },
    { name: 'Tempo nage', dose: 'tempo', levels: [1, 2], least: 2, units: () => [one(200, 'soutenu', 20, 'les 50 derniers mètres aussi propres que les premiers', 15)] },
    { name: 'Tempo nage', dose: 'tempo', levels: [1, 2], least: 4, when: (c) => c.pace > 130 || c.age < 18, units: () => [one(50, 'soutenu', 15, 'mouvements longs, respiration calme', 10)] },
    { name: 'Tempo nage, pyramide', dose: 'tempo', levels: [1, 2], least: 1, units: () => [steps([50, 100, 150, 200, 150, 100, 50], 'soutenu', 15, 'le même rythme partout'), steps([50, 100, 150, 100, 50], 'soutenu', 15, 'le même rythme partout')] },
    { name: 'Tempo nage, progressif', dose: 'tempo', levels: [1, 2], least: 2, units: () => [{ bits: [[100, 'aisance'], [100, 'soutenu'], [100, 'seuil']], rest: 30, inner: 15, note: 'chaque 100 un peu plus appuyé que le précédent' }] },
  ],
  seuil: [
    { name: 'Seuil nage', dose: 'seuil', levels: [1, 2], least: 2, units: () => [one(100, 'seuil', 15, 'un peu plus lent que ton allure 400 m, et toutes au même temps', 10)] },
    { name: 'Seuil nage', dose: 'seuil', levels: [1, 2], least: 2, when: (c) => !c.taper, units: () => [one(200, 'seuil', 20, 'un peu plus lent que ton allure 400 m ; la dernière comme la première', 15)] },
    { name: 'Seuil nage', dose: 'seuil', levels: [1, 2], least: 4, when: (c) => c.pace > 100 || c.age < 18 || c.age >= 50 || c.taper, units: () => [one(50, 'seuil', 10, 'un peu plus lent que ton allure 400 m, sans t’essouffler')] },
    { name: 'Seuil nage, progressif', dose: 'seuil', levels: [1, 2], least: 2, when: (c) => !c.taper, units: () => [{ bits: [[100, 'aisance'], [100, 'soutenu'], [100, 'seuil'], [100, 'a400']], rest: 30, inner: 15, note: 'le premier 100 facile, le quatrième à l’allure 400 m' }] },
    { name: 'Seuil nage', dose: 'seuil', levels: [1, 2], least: 3, when: (c) => !c.taper && c.age >= 18 && !base(c) && !['classtri', 'S'].includes(c.event ?? ''), units: () => [one(400, 'seuil', 30, 'un peu plus lent que ton allure 400 m ; pars calmement', 20)] },
    { name: 'Départ de course', dose: 'seuil', levels: [1, 2], least: 2, when: (c) => c.specific && c.age < 60 && ['classtri', 'S', 'M'].includes(c.event ?? ''), units: (c) => [{ bits: [[50, 'vite'], [c.taper ? 100 : 200, 'seuil']], rest: 30, note: 'pars vite, puis retrouve ton souffle et ton rythme sans t’arrêter' }] },
  ],
  allure400: [
    { name: 'Allure 400 m,', dose: 'a400', levels: [1, 2], least: 4, units: () => [one(50, 'a400', 20, 'la même allure sur toutes, gestes longs', 10)] },
    { name: 'Allure 400 m,', dose: 'a400', levels: [1, 2], least: 3, when: (c) => !base(c) || c.age >= 60, units: () => [one(100, 'a400', 30, 'pars sans te presser, le dernier doit valoir le premier', 20)] },
    { name: 'Allure 400 m,', dose: 'a400', levels: [1, 2], least: 6, when: (c) => c.pace > 130 || c.age < 18, units: () => [one(25, 'a400', 15, 'gestes longs, souffle bien dans l’eau', 10)] },
    { name: 'Allure 400 m et vitesse,', dose: 'a400', levels: [1, 2], least: 3, when: (c) => !c.specific && c.age < 60, before: [8, one(25, 'vite', 40, 'mouvements rapides mais propres, corps bien allongé')], units: () => [one(50, 'a400', 20, 'même allure sur toutes', 15)] },
    { name: 'Allure 400 m, cassé', dose: 'a400', levels: [1, 2], least: 2, when: (c) => c.known && !base(c) && !c.taper && c.age < 60, units: (c) => [{ bits: Array.from({ length: 4 }, (): Bit => [100, 'a400']), rest: 180, inner: cap(20 - 5 * Math.floor(c.week / 2), 5, 20), note: 'presque un 400 m entier, garde la même allure à chaque morceau' }] },
    { name: 'Départ de course', dose: 'a400', levels: [1, 2], least: 2, when: (c) => c.specific && c.age < 60 && ['classtri', 'S', 'M'].includes(c.event ?? ''), units: () => [{ bits: [[50, 'vite'], [100, 'a400']], rest: 40, note: 'pars vite, puis cale-toi à l’allure sans t’arrêter' }] },
  ],
};
const EFFORT: Record<Menu, Intensity> = { technique: 'easy', endurance: 'easy', long: 'easy', tempo: 'moderate', seuil: 'hard', allure400: 'hard' };
/** Aucune forme ne tient : la plus proche en plus simple */
const NEXT: Partial<Record<Menu, Menu>> = { allure400: 'tempo', seuil: 'tempo', tempo: 'endurance', long: 'endurance', endurance: 'technique' };
const menuOf = (q: Quality, c: Ctx): Menu => {
  if (['vma', 'pma', 'cotes', 'allure400', 'seuil'].includes(q)) return c.phase === 'transition' ? 'endurance' : c.soft ? 'tempo' : q === 'seuil' ? 'seuil' : 'allure400';
  return q === 'tempo' || q === 'endurance' || q === 'long' ? q : 'technique';
};

// ---------- Autour de la série : échauffement, complément, retour au calme ----------

/** size 0 complet, 1 court, 2 très court (jamais avant un effort) */
function around(c: Ctx, menu: Menu, size: number, ownDrill: boolean): { head: Line[]; tail: Line } {
  const older = c.age >= 50 && !size ? 100 : 0;
  if (!c.level) {
    const warm = one(25, 'souple', c.shy ? 30 : 20, c.shy ? 'nage au choix, sur le ventre ou sur le dos, là où tu as pied' : 'nage au choix, en soufflant bien dans l’eau');
    const more = !size && !c.shy && !ownDrill ? [line(c, 4, drillUnit(c, 25))] : [];
    return { head: [line(c, size ? 2 : 4, warm), ...more], tail: line(c, 1, one(50, 'souple', 0, 'sur le dos si tu veux, pause au milieu si besoin')) };
  }
  const hard = EFFORT[menu] !== 'easy';
  const warm = line(c, 1, one(size ? (size > 1 && !hard ? 100 : 200) : (c.level > 1 ? 400 : c.pace > 105 ? 200 : 300) + older, 'souple', 0, c.age >= 50 ? 'commence très lentement, en alternant dos et crawl' : 'crawl et dos, sans regarder le chrono'));
  const drills = size ? (hard ? [line(c, 4, one(25, 'aisance', 15, 'accélère un peu à chaque fois'))] : []) : ownDrill ? [] : [line(c, c.level > 1 ? 6 : 4, drillUnit(c))];
  return { head: [warm, ...drills], tail: line(c, 1, one(!size && c.level > 1 ? 200 : 100, 'souple', 0)) };
}

/** Le temps qui reste : pull-buoy (30 % de la séance au plus), battements ou aisance, selon la semaine */
function complement(c: Ctx, done: Line[]): Line[] {
  const out: Line[] = [];
  const add = (us: Unit[], from: number, most: number, ok: (l: Line) => boolean = () => true) => {
    for (const u of us)
      for (let n = most; n >= from; n--) {
        const l = line(c, n, u);
        if (ok(l) && fits(c, [...done, ...out, l])) return void out.push(l);
      }
  };
  if (!c.level) {
    if (!c.shy) add([one(50, 'souple', 25, 'tranquille, pour finir')], 2, 8);
    return out;
  }
  const hasLegs = done.some((l) => l.text.includes('battements'));
  const pullOk = (l: Line) => sum([...done, l], 'pull') <= 0.3 * sum([...done, l], 'm');
  if (c.turn % 2 && !hasLegs) add([one(25, 'jambes', 15, 'sur le dos ou avec une planche, chevilles relâchées')], 4, 8);
  else if (!sum(done, 'pull')) add([one(100, 'pull', 15, 'cherche des mouvements longs, sans tirer fort')], 2, c.level > 1 ? 6 : 4, pullOk);
  add([one(200, 'aisance', 20, 'nage complète, relâchée'), one(100, 'aisance', 15, 'nage complète, relâchée')], 2, 8);
  add([one(100, 'aisance', 15, 'pour finir, sans forcer')], 2, 6);
  return out;
}

interface Built { title: string; key: string; lines: { head: Line[]; body: Line[]; tail: Line } }
/** Ce qui fait la forme, sans le nombre de répétitions : « Seuil nage 8 × 100 m » et « 10 × 100 m » sont la même */
const keyOf = (title: string) => title.replace(/\d+ × (?=[(\d])/, '');

function build(c: Ctx, menu: Menu, f: Form, size: number): Built | null {
  if (f.when && !f.when(c)) return null;
  const range = f.n?.[c.level];
  if (f.dose ? !f.levels!.includes(c.level) : !range) return null;
  const name = typeof f.name === 'string' ? f.name : f.name(c);
  const { head, tail } = around(c, menu, size, name.includes(c.drill.name));
  // Récups un peu plus longues pour les nageurs lents et après 50 ans
  const ease = c.level && (c.age >= 50 || c.pace > 130) ? 5 : 0;
  for (const raw of f.units(c)) {
    const u = { ...raw, rest: raw.rest && raw.rest + ease };
    const n = f.before ? Math.max(4, Math.round(f.before[0] * (c.taper || c.level < 2 ? 0.75 : 1))) : 0;
    const before = f.before ? [line(c, n, f.before[1])] : [];
    const { reps, rest } = f.dose ? dosed(c, f.dose, u, f.before ? n * secondsAt(c, f.before[1].bits[0]) : 0, f.least!) : { reps: Math.min(range![1], range![0] + c.week), rest: shorter(u, c.week - (range![1] - range![0])) };
    const least = f.least ?? Math.min(range?.[0] ?? 1, metersOf(u) >= 200 ? 2 : 4);
    // Mieux vaut un échauffement plus court qu'une série coupée en deux
    for (let k = reps; k >= Math.max(least, size < 2 ? Math.ceil(reps * 0.6) : 1); k--) {
      // Un nombre impair de longueurs finit au mauvais mur
      if (metersOf(u) === 25 && k % 2) continue;
      const core = line(c, k, { ...u, rest });
      if (!fits(c, [...head, ...before, core, tail])) continue;
      const each = same(u.bits.map((b) => b.join())) && u.bits.length > 1 ? `(${u.bits.length} × ${u.bits[0][0]} m)` : `${metersOf(u)} m`;
      const title = `${name}${c.taper && EFFORT[menu] === 'hard' ? ' rappel' : ''} ${k > 1 ? `${k} × ` : ''}${each}`;
      const body = [...before, core];
      return { title, key: keyOf(title), lines: { head, body: [...body, ...complement(c, [...head, ...body, tail])], tail } };
    }
  }
  return null;
}

/** La forme du jour : on tourne, en évitant ce qui vient d'être fait */
function pick(c: Ctx, menu: Menu, second: boolean, recent: string[]): Built | null {
  // Deuxième séance de la semaine : jamais la même forme que la première
  const twin = second ? pick(c, menu, false, recent)?.key : undefined;
  let best: Built[] = [];
  for (const size of [0, 1, 2]) {
    const found = MENU[menu].flatMap((f) => build(c, menu, f, size) ?? []);
    if (found.length > best.length && best.length < 2) best = found;
  }
  if (!best.length) return null;
  if (best.some((b) => b.key !== twin)) best = best.filter((b) => b.key !== twin);
  const from = c.turn + (second ? 2 : 0);
  // Nage longue près de la course : d'une traite une fois sur deux, à commencer par la première
  const order = best.map((_, i) => best[((menu === 'long' && c.specific && c.longs !== undefined ? c.longs : from) + i) % best.length]);
  const seen = recent.map(keyOf);
  const age = (b: Built) => (seen.includes(b.key) ? seen.indexOf(b.key) : Infinity);
  return order.reduce((a, b) => (age(b) > age(a) ? b : a));
}

// ---------- La séance ----------

const LEVEL_MOST = (c: Pick<Ctx, 'level' | 'known' | 'shy' | 'week'>) =>
  // Débutant : `week` compte ici les semaines où il a nagé (semaine.ts), pas celles du bloc
  c.level === 0 ? Math.min(1100, 300 + 60 * c.week)
  : c.level === 1 ? Math.min(2200, 1700 + 100 * c.week) * (c.known ? 1 : 0.75)
  : Math.min(3500, 2600 + 200 * c.week) * (c.known ? 1 : 0.8);

function content(min: number, title: string, intensity: Intensity, head: Line[], label: string, body: Line[], tail: Line | undefined, extra = ''): Content {
  const all = [...head, ...body, ...(tail ? [tail] : [])];
  const say = (xs: Line[]) => xs.map((x, i) => (i ? `Puis ${x.text}` : x.text)).join(' ');
  const text = [head.length && `Échauffement : ${say(head)}`, `${label} : ${say(body)}`, tail && `Retour au calme : ${tail.text}`, extra].filter(Boolean).join('\n');
  return { sport: 'swim', title, description: text, durationMin: Math.min(min, Math.ceil(seconds(all) / 300) * 5), distanceKm: sum(all, 'm') / 1000, intensity };
}

export function swim(r: Recipe, p: Profile): Content {
  const { min, quality, second = false, recent = [], spare = [] } = r;
  const level = r.level ?? 1;
  const age = r.age ?? 30;
  const t400 = parseClock(p.swim400 || '');
  // 400 m inconnu : allure lente supposée, seulement pour que la séance tienne dans le créneau
  const pace = t400 ? cap(t400 / 4, 55, 400) : [200, 150, 120][level];
  const phase = r.phase ?? (r.specific ? 'specifique' : 'developpement');
  const taper = phase === 'affutage' || phase === 'competition';
  const week = Math.max(0, r.week);
  const turn = Math.max(0, r.turn ?? week);
  const known = !!t400;
  // Il quitte les 25 m là où il a pied quand il tient 50 m d'une traite, pas à une date ; sans séance à lire, au bout de six semaines
  const shy = level === 0 && (!known || pace > 210) && (r.swimNext ? r.swimNext <= 75 : week < 6);
  const limits = LEVEL_MOST({ level, known, shy, week }) * (taper ? 0.6 : 1) * (r.soft ? 0.8 : 1) * (level === 2 && (age < 18 || age >= 60) ? 0.85 : 1);
  const c: Ctx = { level, age, known, pace, shy, week, turn, phase, specific: phase === 'specifique' || taper, taper, event: r.event, soft: !!r.soft, longs: r.longs, aim: r.swimAim ?? 0, next: r.swimNext ?? SWIM_STEPS[cap(Math.floor((week - 2) / 2), 0, 8)], drill: drillOf(shy ? [] : r.drills, turn, level), budget: min * 60, most: Math.max(200, round(limits, 50)) };

  if (spare.length) return spared(c, min, quality, spare);
  if (quality === 'test' && !c.soft) {
    const test = level ? test400(c, min) : easyTest(c, min);
    if (test) return test;
  }
  let menu: Menu | undefined = quality === 'test' ? (c.soft ? 'tempo' : 'endurance') : menuOf(quality, c);
  for (; menu; menu = NEXT[menu]) {
    const b = pick(c, menu, second, recent);
    if (!b) continue;
    const intensity = EFFORT[menu];
    const extra = c.shy ? 'Reste là où tu as pied et arrête-toi quand tu veux. Un maître-nageur peut t’aider dès la première séance.' : !level ? 'Près du bord, dans un bassin surveillé. Souffle court ? Pause au mur, ça compte autant.' : intensity === 'hard' ? 'Si ton allure baisse sur deux répétitions de suite, arrête la série et finis souple.' : '';
    return content(min, b.title, intensity, b.lines.head, 'Corps', b.lines.body, b.lines.tail, extra);
  }
  // Créneau minuscule
  return tiny(c, min, 'Nage facile', one(25, 'souple', 20, 'tranquille, en soufflant bien dans l’eau'));
}

/** Une seule série, autant de fois que le temps le permet */
function tiny(c: Ctx, min: number, name: string, u: Unit, most = 12, extra = ''): Content {
  let n = most;
  while (n > 1 && !fits(c, [line(c, n, u)])) n--;
  return content(min, `${name} ${n} × ${metersOf(u)} m`, 'easy', [], 'Corps', [line(c, n, u)], undefined, extra);
}

function test400(c: Ctx, min: number): Content | null {
  for (const size of [0, 1]) {
    const warm = line(c, 1, one((size ? 200 : 300) + (c.age >= 50 && !size ? 100 : 0), 'souple', 0, 'crawl et dos'));
    const speed = line(c, 4, one(size ? 25 : 50, 'aisance', 20, 'accélère un peu à chaque fois'));
    const test = line(c, 1, one(400, 'a400', 60));
    const tail = line(c, 1, one(size ? 100 : 200, 'souple', 0));
    // La distance d'un test ne dépend pas de la semaine : seul le temps compte
    if (seconds([warm, speed, test, tail]) > c.budget) continue;
    return content(min, 'Test 400 m nage', 'hard', [warm, speed], 'Test', [{ ...test, text: '400 m chronométré, départ dans l’eau. Pars calmement et reste régulier : les 100 derniers doivent valoir les 100 premiers.' }], tail, 'Donne-moi ton temps après, et la longueur du bassin (25 ou 50).');
  }
  return null;
}

/** Niveau 0 : un point de départ, jamais un effort maximal */
function easyTest(c: Ctx, min: number): Content | null {
  for (const m of c.shy ? [200, 100] : [400, 200, 100]) {
    const warm = line(c, 4, one(25, 'souple', 30, 'nage au choix'));
    const tail = line(c, 1, one(50, 'souple', 0, 'sur le dos si tu veux'));
    // Les pauses au bord comptent : 20 s tous les 50
    const raw = line(c, 1, one(m, 'souple', (m / 50) * 20));
    if (!fits({ ...c, most: 600 }, [warm, raw, tail])) continue;
    return content(min, `Test ${m} m tranquille`, 'moderate', [warm], 'Test', [{ ...raw, text: `${m} m à ton rythme, sans forcer, pauses au bord permises. Regarde l’heure au départ et à l’arrivée, et compte tes pauses.` }], tail, `Donne-moi ton temps et tes pauses après.${c.shy ? ' Reste là où tu as pied.' : ''}`);
  }
  return null;
}

/** Une partie du corps à épargner : court, facile, et seulement si rien ne fait mal */
function spared(c: Ctx, min: number, quality: Quality, spare: NonNullable<Recipe['spare']>): Content {
  const stop = 'Seulement si tu ne sens aucune gêne ; sinon sors de l’eau.';
  if (spare.length > 1 && new Set(spare).size > 1)
    return { sport: 'swim', title: 'Marche dans l’eau', description: `Corps : ${Math.min(min, 20)} min de marche lente là où tu as pied, bras relâchés.\n${stop}`, durationMin: Math.min(min, 20), intensity: 'easy' };
  if (spare[0] === 'haut') return tiny({ ...c, most: Math.min(c.most, 300) }, min, 'Battements sur le dos', one(25, 'jambes', 30, 'sur le dos, bras le long du corps, petits battements souples, sans planche'), 8 + Math.min(4, c.week), stop);
  // Tout passe par les bras : un tiers de volume en moins
  const small = { ...c, most: Math.max(200, round(c.most * 0.65, 50)) };
  const m = c.level ? (quality === 'long' ? [200, 150] : [100, 50, 200])[c.turn % (quality === 'long' ? 2 : 3)] : c.shy || c.turn % 2 ? 25 : 50;
  const u = one(m, 'pull', m > 100 ? 25 : 20, `jambes immobiles, pull-buoy posé sans serrer, ${['cherche des bras longs', 'souffle bien dans l’eau', 'roule d’une épaule à l’autre'][c.turn % 3]}`);
  const warm = line(c, 2, one(50, 'pull', 20, 'très lentement'));
  const tail = line(c, 1, one(50, 'pull', 0));
  const extra = `Sans battements ni palmes, et pousse doucement au mur. ${stop}`;
  const name = quality === 'long' ? 'Nage longue, jambes au repos' : 'Technique, jambes au repos';
  for (let n = Math.floor(small.most / m); n >= 2; n--) {
    const core = line(c, n, u);
    if (fits(small, [warm, core, tail])) return content(min, `${name} ${n} × ${m} m`, 'easy', [warm], 'Corps', [core], tail, extra);
  }
  return tiny(small, min, name, { ...u, bits: [[25, 'pull']] }, 12, extra);
}
