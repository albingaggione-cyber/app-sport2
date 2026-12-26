import { addDays, daysBetween as countDays, dayName, formatDuration, formatShort } from '../dates';
import { planExercises } from '../renfo/plan';
import { sportInfo } from '../sports';
import { Goal, Intensity, Session, Sport } from '../types';
import { freeZones, solicits } from './disciplines/muscu';
import type { Zone } from './recette';

// Les règles d'entraînement, en code : le moteur s'en sert pour construire une semaine, et elles jugent aussi bien
// une semaine écrite par une IA. Une règle = une condition + un poids (combien il coûte de la casser) + une phrase.
// Sources : pic de séance de course > 10 % (BJSM 2025, 5 205 coureurs, risque × 1,64) ; heures par semaine > âge chez
// les jeunes (Jayanthi 2015, risque × 2) ; affûtage (méta-analyse 2023). Le reste est de l'usage d'entraîneurs.

export type Quality = 'endurance' | 'long' | 'vma' | 'seuil' | 'pma' | 'technique' | 'allure400' | 'renfo' | 'test' | 'cotes' | 'tempo';

export interface Problem {
  rule: string;
  /** Coût pour le moteur ; à partir de BLOCKING, la semaine n'est pas acceptable */
  weight: number;
  text: string;
  ids: string[];
  /** Déjà là avant la demande : signalé, pas corrigé sans son accord */
  known?: boolean;
}
export const BLOCKING = 60;

/** Un sport impossible un moment : interdit par un soignant, ou pas de matériel, pas de piscine… */
export interface Ban {
  sport: Sport;
  from?: string;
  until: string;
  /** Empêchement pratique, pas une question de santé */
  gear?: boolean;
  /** Le sport n'est écarté que pour laisser cette partie du corps tranquille */
  zone?: Zone;
}
export const isBanned = (bans: Ban[], sport: Sport, date: string) => bans.find((b) => b.sport === sport && date <= b.until && (!b.from || date >= b.from));

export interface RuleContext {
  monday: string;
  /** Plafond de la semaine, club compris, en minutes (0 = inconnu) */
  maxMin: number;
  /** Séances dures par semaine, club compris */
  maxHard: number;
  /** Course la plus longue des 30 derniers jours, en minutes (0 = inconnue) */
  longestRunMin: number;
  /** Vélo le plus long des 30 derniers jours, en minutes (0 = inconnu) */
  longestRideMin?: number;
  /** Plus grosse semaine de course à pied du dernier mois, en minutes (0 = inconnue) */
  runWeekMin?: number;
  /** Jours qui doivent rester calmes (examen, déplacement…) : rien de dur ce jour-là ni la veille */
  calm: string[];
  banned: Ban[];
  /** Reprise après un arrêt : rien de dur avant ce jour */
  easyUntil?: string;
  /** S'entraîne moins de 5 fois par semaine : deux séances le même jour restent l'exception */
  few?: boolean;
  /** Facile à cause de la fatigue, pas d'un arrêt */
  tired?: boolean;
  goals: Goal[];
  young: boolean;
  /** Semaine allégée : les sorties longues raccourcissent aussi */
  light?: boolean;
  /** Le volume vient de bondir : le dur à pied saute en premier */
  jumped?: boolean;
  /** Parties du corps à épargner : aucun exercice de renfo ne les charge */
  spare?: { zone: Zone; from?: string; until: string; gymOnly?: boolean }[];
  /** Sport jamais vu ces dernières semaines : durée de la première séance, au plus */
  first?: Partial<Record<Sport, number>>;
  /** Natation et vélo : minutes de la semaine, au plus, d'après les quatre dernières */
  sportMax?: Partial<Record<Sport, number>>;
  /** 60 ans et plus : trois jours entre deux séances dures pour les jambes */
  older?: boolean;
  /** Débute la course : volume de la semaine, au plus */
  runMax?: number;
}

/** Ce que travaille une séance du club, lu dans son texte. Rien de lisible = rien rendu (elle sera comptée comme dure). */
// shortcut: mots-clés, sans comprendre la phrase ; en mode Éco la petite IA lit le texte une fois (club.ts) et passe avant
export function readClub(text: string, sport: Sport): { quality?: Quality; intensity?: Intensity } {
  const has = (re: RegExp) => re.test(text);
  // Des répétitions ou une allure : « 5' footing » en fin de séance n'en fait pas un footing
  const effort = has(/\d\s*[x×]\s*\(?\s*\d|zone\s*[45]|@/i);
  if (sport === 'swim') {
    if (has(/^tempo/i)) return { quality: 'tempo', intensity: 'moderate' };
    if (has(/seuil/i)) return { quality: 'seuil', intensity: 'hard' };
    if (has(/\bvit(?:e|esse)?\b|allure\s+(?:du\s+)?400|sprint|à fond|\bmax\b|plongé/i)) return { quality: 'allure400', intensity: 'hard' };
    if (has(/éducatif|technique|amplitude|rattrapé|manchot/i)) return { quality: 'technique', intensity: 'moderate' };
  }
  if (sport === 'run') {
    if (has(/^(?:rappel : )?allure de course/i)) return { quality: 'seuil', intensity: 'hard' };
    if (has(/côtes?\b/i)) return { quality: 'cotes', intensity: 'hard' };
    // Des fractions de 400 m ou moins, répétées, se courent à la VMA ou au-dessus
    if (has(/\bVMA\b|30\s*\/\s*30|[x×]\s*[1-4]\d\d\s*m\b/i)) return { quality: 'vma', intensity: 'hard' };
    if (has(/seuil|tempo|allure\s+(?:semi|10)|zone\s*4|@\s*(?:10|21|42)/i)) return { quality: 'seuil', intensity: 'hard' };
    if (!effort && has(/footing|endurance|souple/i)) return { quality: 'endurance', intensity: 'easy' };
  }
  if (sport === 'bike') {
    if (has(/\bPMA\b|sprint|relance/i)) return { quality: 'pma', intensity: 'hard' };
    if (has(/\bforce\b/i)) return { quality: 'cotes', intensity: 'hard' };
    if (has(/seuil|\bFTP\b/i)) return { quality: 'seuil', intensity: 'hard' };
    if (has(/tempo/i)) return { quality: 'tempo', intensity: 'moderate' };
    if (!effort && has(/endurance|souple|sortie longue/i)) return { quality: 'endurance', intensity: 'easy' };
  }
  return {};
}

type Read = Pick<Session, 'sport' | 'description' | 'title' | 'reading'>;
/** Une séance comprise : par la petite IA si elle l'a lue, sinon par ses mots-clés */
export const understand = (s: Read) => (s.reading?.intensity ? s.reading : readClub(`${s.title}\n${s.description}`, s.sport));

/** Intensité retenue : celle de la séance, sinon son contenu ; une séance du club illisible compte comme dure */
export function hardness(s: Pick<Session, 'intensity' | 'source'> & Read): Intensity {
  if (s.intensity) return s.intensity;
  return understand(s).intensity ?? (s.source === 'club' ? 'hard' : 'moderate');
}

export const isUnknown = (s: Pick<Session, 'intensity' | 'source'> & Read) => s.source === 'club' && !s.intensity && !understand(s).intensity;

/** Créneau du club que le moteur propose de cocher : une séance du club, mais c'est lui qui la choisit */
export const TICK = 'creneau:';
const decidable = (s: Session) => s.status === 'planned' && (s.source === 'ai' || s.id.startsWith(TICK));

/** Ce qu'on relit des centaines de fois par séance pendant la recherche : calculé une seule fois */
interface Facts {
  level: Intensity;
  dayNumber: number;
  legs: boolean;
  jumps: boolean;
  test: boolean;
  /** Parties du corps que ce renfo charge */
  zones: Zone[];
  /** Celles qu'il touche, même un peu : pour une zone à épargner */
  touches: Zone[];
}
const cache = new WeakMap<Session, Facts>();
/** Numéro du jour : la recherche compare les mêmes dates des dizaines de milliers de fois */
const numbers = new Map<string, number>();
function dayNumber(d: string): number {
  let n = numbers.get(d);
  if (n === undefined) numbers.set(d, (n = countDays('2020-01-01', d)));
  return n;
}
const daysBetween = (a: string, b: string) => dayNumber(b) - dayNumber(a);
function facts(s: Session): Facts {
  let f = cache.get(s);
  if (!f) {
    const zones = s.renfo ? planExercises(s.renfo).flatMap((e) => e.fatigue) : [];
    const jumps = zones.includes('impacts');
    const zone = s.sport !== 'strength' ? [] : s.renfo ? solicits(s.renfo) : freeZones(s.libre ?? 'complet');
    f = { zones: zone, touches: s.renfo ? solicits(s.renfo, true) : zone, level: hardness(s), dayNumber: dayNumber(s.date), legs: jumps || zone.includes('jambes'), jumps, test: s.sport !== 'strength' && (/^test\b/i.test(s.title) || s.reading?.quality === 'test') };
    cache.set(s, f);
  }
  return f;
}
const day = (s: Session) => dayName(s.date);
const LEGS: Sport[] = ['run', 'bike'];
const isLong = (s: Session) => (s.sport === 'run' && s.durationMin >= 75) || (s.sport === 'bike' && s.durationMin >= 120);
const brick = (s: Session) => s.sport === 'run' && /après le vélo/i.test(s.title);
/** Heures entre la fin de l'une et le début de l'autre ; sans heure connue, la première est en fin de journée et la seconde le matin */
const restHours = (a: Session, b: Session) => {
  const at = (t: string) => +t.slice(0, 2) + +t.slice(3) / 60;
  return (facts(b).dayNumber - facts(a).dayNumber) * 24 + (b.startTime ? at(b.startTime) : 9) - (a.startTime ? at(a.startTime) : 18) - a.durationMin / 60;
};
const gapText = (b: Ban) => (b.from ? `${daysBetween(b.from, b.until) + 1} jours` : 'une coupure');

/**
 * Ce qui ne va pas dans une semaine. `sessions` déborde de deux jours de chaque côté (la veille du lundi compte).
 * Un problème qui ne touche que des séances du club n'est pas rendu : le moteur ne les change pas.
 */
export function weekProblems(sessions: Session[], c: RuleContext): Problem[] {
  const out: Problem[] = [];
  const sunday = addDays(c.monday, 6);
  const add = (rule: string, weight: number, text: string, ...ss: Session[]) => {
    if (ss.some(decidable)) out.push({ rule, weight, text, ids: ss.map((s) => s.id) });
  };
  const banned = (s: Session) => isBanned(c.banned, s.sport, s.date);
  // Une séance du club interdite ou impossible n'aura pas lieu : elle ne compte pas
  const list = sessions.filter((s) => s.status !== 'missed' && !(s.source === 'club' && s.status === 'planned' && banned(s)));
  const week = list.filter((s) => s.date >= c.monday && s.date <= sunday);
  const hard = new Set(list.filter((s) => facts(s).level === 'hard'));

  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const gap = Math.abs(facts(a).dayNumber - facts(b).dayNumber);
      if (gap > 2) continue;
      const rested = [a, b].find((s) => facts(s).test && s.sport !== 'swim');
      if (gap === 2 && rested && [a, b].some((s) => s !== rested && facts(s).legs && s.date < rested.date)) add('test', 35, `renfo des jambes à moins de deux jours d'un test (${day(rested)})`, a, b);
      // Un test ne dit rien sur des jambes fatiguées, et se récupère comme une course
      const tests = [a, b].filter((s) => facts(s).test);
      if (tests.length && hard.has(a) && hard.has(b)) {
        const early = a.date + a.startTime <= b.date + b.startTime ? a : b;
        const other = tests[0] === a ? b : a;
        // Les 48 h après tout test ; les deux jours avant, un autre test ou du dur à pied
        if (facts(early).test || tests.length > 1 || other.sport === 'run') add('test', isUnknown(other) ? 20 : 160, `${tests.length > 1 ? 'deux tests' : `séance dure (${day(other)})`} à moins de deux jours ${tests.length > 1 ? 'd’écart' : `d’un test (${day(tests[0])})`}`, a, b);
      }
      if (gap === 2 && c.older && hard.has(a) && hard.has(b) && LEGS.includes(a.sport) && LEGS.includes(b.sport)) add('jambes', 45, `deux séances dures pour les jambes à moins de trois jours (${day(a.date < b.date ? a : b)} et ${day(a.date < b.date ? b : a)})`, a, b);
      if (gap > 1) continue;
      const [first, second] = a.date + a.startTime <= b.date + b.startTime ? [a, b] : [b, a];
      const bothHard = hard.has(a) && hard.has(b);
      if (bothHard && a.sport === b.sport)
        add('dur-sur-dur', 100, `deux séances dures de ${sportInfo(a.sport).label.toLowerCase()} ${gap ? `d'affilée (${day(first)} et ${day(second)})` : `le même jour (${day(a)})`}`, a, b);
      else if (bothHard && gap === 0) add('dur-sur-dur', BLOCKING, `deux séances dures le même jour (${day(a)})`, a, b);
      else if (bothHard && LEGS.includes(a.sport) && LEGS.includes(b.sport)) add('jambes', second.source === 'club' ? 34 : 18, `jambes sollicitées dur deux jours de suite (${day(first)} et ${day(second)})`, a, b);
      if (gap === 0 && a.sport === b.sport && !bothHard)
        add('meme-sport', a.sport !== 'run' ? 8 : hard.has(a) || hard.has(b) ? 100 : 20, `deux séances de ${sportInfo(a.sport).label.toLowerCase()} le même jour (${day(a)})`, a, b);
      if (gap === 0 && hard.has(a) !== hard.has(b) && LEGS.includes(a.sport) && LEGS.includes(b.sport)) {
        const long = hard.has(a) ? b : a;
        const sharp = hard.has(a) ? a : b;
        if (long.durationMin >= (long.sport === 'run' ? 60 : sharp.sport === 'run' ? 90 : 150)) add('dur-et-long', 45, `séance dure et sortie longue le même jour (${day(a)})`, a, b);
      }
      if (gap === 0 && a.sport !== b.sport && [a, b].some((s) => s.sport === 'bike' && s.durationMin >= 120) && [a, b].some((s) => s.sport === 'run' && s.durationMin >= 60)) add('deux-longues', 25, `long vélo et longue course le même jour (${day(a)})`, a, b);
      // Une course de plus d'1 h 40 remplit la journée ; un test ne se fait pas le lendemain d'une grosse sortie
      if (gap === 0 && a.sport !== 'strength' && b.sport !== 'strength' && [a, b].some((s) => s.sport === 'run' && s.durationMin >= 100)) add('longue-et-autre', 30, `autre séance le jour d'une longue course (${day(a)})`, a, b);
      // Sortie bien plus longue que d'habitude : le lendemain, ni longue course ni séance dure
      if (gap === 1 && first.sport === 'bike' && first.durationMin > Math.max(240, (c.longestRideMin ?? 0) * 1.3) && LEGS.includes(second.sport) && (hard.has(second) || second.durationMin >= 60)) add('lendemain', 35, `${hard.has(second) ? 'séance dure' : 'longue séance'} le lendemain de ${formatDuration(first.durationMin)} de vélo (${day(second)})`, first, second);
      // Deux jours lourds pour les jambes, puis du dur : la longue du dimanche se récupère le lundi
      else if (gap === 1 && LEGS.includes(first.sport) && LEGS.includes(second.sport) && hard.has(second) && !hard.has(first) && first.durationMin >= 120) add('lendemain', 40, `séance dure le lendemain d'une longue sortie (${day(second)})`, first, second);
      if (gap === 1 && !hard.has(second) && hard.has(first) && LEGS.includes(first.sport) && isLong(second) && facts(second).level === 'moderate') add('veille-de-longue', 20, `séance dure la veille d'une sortie longue soutenue (${day(second)})`, first, second);
      // Dès 60 ans, courir à l'allure de course après le vélo compte comme une séance dure
      if (c.older && gap && gap <= 2 && LEGS.includes(a.sport) && LEGS.includes(b.sport) && [a, b].some((s) => brick(s) && facts(s).level === 'moderate') && [a, b].some((s) => hard.has(s))) add('jambes', 40, `séance dure trop près d'un enchaînement à allure de course (${day(second)})`, first, second);
      if (gap === 0 && LEGS.includes(a.sport) && LEGS.includes(b.sport) && a.sport !== b.sport && [a, b].some((s) => s.sport === 'bike' && s.durationMin >= 90)) {
        const foot = a.sport === 'run' ? a : b;
        // Un tempo, ou un footing deux heures après la longue : la fatigue sans le bénéfice de l'enchaînement
        if (!brick(foot)) add('apres-long-velo', facts(foot).level === 'moderate' ? 35 : 12, `course ${facts(foot).level === 'moderate' ? 'soutenue ' : ''}le jour d'un long vélo (${day(foot)})`, a, b);
      }
      if (gap === 1 && a.sport === 'swim' && b.sport === 'swim') add('nages-collees', 4, `natation deux jours de suite (${day(first)} et ${day(second)})`, a, b);
      if (gap === 1 && !bothHard && isLong(first) && facts(second).test) add('test', 40, `test le lendemain d'une longue sortie (${day(second)})`, first, second);
      else if (gap === 1 && first.sport === 'run' && first.durationMin >= 75 && hard.has(second) && LEGS.includes(second.sport)) add('lendemain', 10, `séance dure le lendemain d'une longue course (${day(second)})`, first, second);
      if (gap === 1 && a.sport === 'run' && b.sport === 'run' && facts(first).level === 'hard' && facts(second).level === 'moderate' && second.durationMin >= 35) add('lendemain-de-dur', c.older ? 30 : 22, `course soutenue le lendemain d'une séance dure (${day(second)})`, first, second);
      if (gap === 1 && a.sport === 'run' && b.sport === 'run' && hard.has(second) && facts(first).level === 'moderate') add('veille-de-dur', second.source === 'club' ? 20 : 16, `course soutenue la veille d'une séance dure (${day(second)})`, first, second);
      // Un muscle travaillé demande environ 48 h
      const same = facts(a).zones.filter((z) => facts(b).zones.includes(z));
      if (same.length) add('meme-zone', gap ? 30 : 45, `${same.includes('jambes') ? 'renfo des jambes' : 'renfo du haut du corps'} ${gap ? `deux jours de suite (${day(first)} et ${day(second)})` : `deux fois le même jour (${day(a)})`}`, a, b);
      if (gap === 0 && first.sport === 'strength' && second.sport !== 'strength') add('renfo-dabord', 5, `renfo juste avant une autre séance (${day(first)})`, first, second);
      if (!hard.has(second) && facts(first).legs && (isLong(second) || (second.sport === 'run' && facts(second).level === 'moderate'))) add('renfo-avant-long', restHours(first, second) < 24 ? 45 : 20, `renfo des jambes juste avant ${isLong(second) ? 'une sortie longue' : 'une course soutenue'} (${day(second)})`, first, second);
      if ((hard.has(second) || (second.sport === 'bike' && facts(second).level === 'moderate' && !isLong(second))) && LEGS.includes(second.sport) && facts(first).legs) add('renfo-avant-dur', restHours(first, second) < 24 ? 55 : 30, `renfo des jambes avant une séance dure (${day(second)})`, first, second);
    }
  }

  for (const s of week) {
    const ban = banned(s);
    if (ban) add('interdit', 1000, ban.zone ? `${ban.zone === 'jambes' ? 'jambes' : 'haut du corps'} à laisser tranquille${ban.zone === 'jambes' ? 's' : ''} jusqu'au ${formatShort(ban.until)}` : ban.gear ? `${sportInfo(s.sport).label.toLowerCase()} pas possible ${ban.from === ban.until ? dayName(ban.until) : `jusqu'au ${formatShort(ban.until)}`}` : `${sportInfo(s.sport).label.toLowerCase()} interdit${s.sport === 'bike' ? '' : 'e'} jusqu'au ${formatShort(ban.until)}`, s);
    const tender = s.sport === 'strength' && c.spare?.find((z) => facts(s).touches.includes(z.zone) && s.date <= z.until && (!z.from || s.date >= z.from));
    if (tender) add('zone', 1000, `ce renfo charge ${tender.zone === 'jambes' ? 'les jambes' : 'le haut du corps'}, à épargner jusqu'au ${formatShort(tender.until)}`, s);
    if (c.easyUntil && s.date < c.easyUntil && facts(s).level !== 'easy') add('reprise', hard.has(s) ? 200 : 25, `trop soutenu ${c.tired ? 'pour ta fatigue' : 'pour une reprise'} : du facile jusqu'au ${formatShort(addDays(c.easyUntil, -1))}`, s);
    if (s.sport === 'strength' && c.banned.some((b) => !b.gear && b.sport === 'run' && s.date <= b.until) && facts(s).jumps) add('interdit', 1000, 'sauts interdits tant que la course est arrêtée', s);
    // Cinq jours ou plus sans ce sport : on y revient par du court et facile
    const back = c.banned.find((b) => b.sport === s.sport && s.date > b.until && daysBetween(b.until, s.date) <= 3 && (!b.from || daysBetween(b.from, b.until) >= 4));
    if (back && hard.has(s)) add('retour', BLOCKING, `séance dure juste après ${gapText(back)} sans ${sportInfo(s.sport).label.toLowerCase()}`, s);
    else if (back && s.sport === 'run' && s.durationMin > Math.max(45, c.longestRunMin * 0.7)) add('retour', 20, `course trop longue juste après ${gapText(back)} sans courir`, s);
    for (const d of c.calm) {
      const n = daysBetween(s.date, d);
      if (hard.has(s) && (n === 0 || n === 1)) add('jour-calme', 200, `séance dure ${n ? 'la veille d’un' : 'un'} jour à garder calme (${dayName(d)})`, s);
      else if (n === 1 && facts(s).level === 'moderate' && s.sport !== 'strength') add('jour-calme', 25, `séance soutenue la veille d’un jour à garder calme (${dayName(d)})`, s);
      else if (n === 0) add('jour-calme', facts(s).level === 'moderate' ? 25 : 6, `séance un jour à garder calme (${dayName(d)})`, s);
    }
    for (const g of c.goals) {
      const n = daysBetween(s.date, g.date);
      const main = g.priority !== 'C';
      // La veille : de quoi se dérouiller, rien de plus. L'avant-veille : court.
      const most = { run: n === 1 ? 30 : 50, bike: n === 1 ? 45 : 80, swim: n === 1 ? 35 : 60, strength: 0, other: 30 }[s.sport];
      if (n === 0) add('jour-de-course', 200, `séance le jour de ${g.name}`, s);
      else if (!main && n > 1 && n <= 3 && hard.has(s)) add('avant-course', 22, `séance dure à ${n} jours de ${g.name}`, s);
      else if (main && n > 2 && n <= 4 && facts(s).legs) add('avant-course', 70, `renfo des jambes à ${n} jours de ${g.name}`, s);
      else if (n > 0 && n <= (g.priority === 'A' ? 2 : 1) && (hard.has(s) || facts(s).legs)) add('avant-course', main ? 200 : 30, `séance dure à ${n} jour${n > 1 ? 's' : ''} de ${g.name}`, s);
      else if (main && n > 0 && n <= 2 && s.durationMin > most) add('avant-course', n === 1 ? 70 : 45, `${s.sport === 'strength' ? 'renfo' : 'longue séance'} à ${n} jour${n > 1 ? 's' : ''} de ${g.name}`, s);
      else if (!main && n > 0 && n <= 2 && s.durationMin >= (s.sport === 'run' ? 60 : s.sport === 'bike' ? 100 : 999)) add('avant-course', 45, `longue séance à ${n} jour${n > 1 ? 's' : ''} de ${g.name}`, s);
      else if (main && n < 0 && n >= -3 && hard.has(s)) add('apres-course', 100, `séance dure ${-n} jour${n < -1 ? 's' : ''} après ${g.name}`, s);
    }
    // Sans impact, le vélo monte plus vite que la course, mais pas du simple au double
    const ride = Math.max(90, (c.longestRideMin ?? 0) + 20, (c.longestRideMin ?? 0) * 1.2);
    if (s.sport === 'bike' && c.longestRideMin && s.durationMin > ride) add('long-velo', 12 + (s.durationMin - ride), `vélo de ${formatDuration(s.durationMin)}, bien plus long que d'habitude (${formatDuration(c.longestRideMin)})`, s);
    const first = c.first?.[s.sport];
    // Une nage du club est encadrée : un débutant sort de l'eau quand il veut
    if (first && !(s.source === 'club' && s.sport === 'swim') && s.durationMin > first) add('premiere', 30 + (s.durationMin - first), `${formatDuration(s.durationMin)} de ${sportInfo(s.sport).label.toLowerCase()} pour commencer : ${formatDuration(first)} au plus`, s);
    const longest = Math.max(40, c.longestRunMin * 1.1 + 2);
    if (s.sport === 'run' && c.longestRunMin && s.durationMin > longest)
      add('course-longue', 80 + (s.durationMin - longest) * 3, `course de ${formatDuration(s.durationMin)}, plus de 10 % au-dessus de la plus longue connue du dernier mois (${formatDuration(c.longestRunMin)})`, s);
  }

  // Une séance du club illisible est évitée comme une dure (jour, veille), mais ne compte que pour une demie dans le total ;
  // la nage dure aussi, sans impact, sauf chez un jeune qui grandit
  const hardWeek = week.filter((s) => hard.has(s));
  const count = hardWeek.reduce((t, s) => t + ((s.source === 'club' && isUnknown(s)) || (s.sport === 'swim' && !c.young) ? 0.5 : 1), 0);
  if (count > c.maxHard) add('trop-de-dur', BLOCKING * Math.ceil(count - c.maxHard), `trop de séances dures dans la semaine, club compris (${c.maxHard} au plus)`, ...hardWeek);

  const tests = week.filter((s) => facts(s).test);
  if (tests.length > 2) add('test', 160 * (tests.length - 2), 'plus de deux tests dans la semaine', ...tests);
  if (c.jumped) for (const s of hardWeek.filter((x) => x.sport === 'run')) add('apres-bond', 15, 'course dure alors que ton volume vient de bondir', s);
  if (c.light)
    for (const s of week) {
      const most = s.sport === 'run' && c.longestRunMin ? Math.max(45, c.longestRunMin * 0.8) : s.sport === 'bike' && c.longestRideMin ? Math.max(75, c.longestRideMin * 0.8) : Infinity;
      if (s.durationMin > most) add('longue-legere', 30, `sortie de ${formatDuration(s.durationMin)} dans une semaine légère`, s);
    }

  const total = week.reduce((t, s) => t + (s.durationMin || 0), 0);
  const mine = week.filter((s) => s.source === 'ai');
  if (c.maxMin && total > c.maxMin) add('volume', total - c.maxMin + Math.max(0, total - c.maxMin - 30), `semaine de ${formatDuration(total)} pour ${formatDuration(c.maxMin)} au plus`, ...mine);

  // Les tendons s'adaptent moins vite que le cœur : le volume de course monte d'un tiers au plus
  const running = week.filter((s) => s.sport === 'run');
  const runMin = running.reduce((t, s) => t + s.durationMin, 0);
  const runMax = c.runMax ?? Math.max(75, (c.runWeekMin ?? 0) * (c.young ? 1.2 : 1.25));
  if (c.runMax && runMin > runMax) add('volume-course', Math.min(55, (runMin - runMax) * 1.2), `${formatDuration(runMin)} de course dans la semaine pour quelqu'un qui commence (${formatDuration(runMax)} au plus)`, ...running);
  else if (c.runWeekMin && runMin > runMax) add('volume-course', Math.min(55, (runMin - runMax) * 0.8), `${formatDuration(runMin)} de course dans la semaine, contre ${formatDuration(c.runWeekMin)} au plus ces dernières semaines`, ...running);

  // Un sport ne double pas pendant que le total de la semaine reste sage
  for (const [sport, most] of Object.entries(c.sportMax ?? {}) as [Sport, number][]) {
    const mins = week.filter((s) => s.sport === sport);
    const sum = mins.reduce((t, s) => t + s.durationMin, 0);
    if (sum > most) add(`volume-${sport}`, Math.min(50, (sum - most) * 0.6), `${formatDuration(sum)} de ${sportInfo(sport).label.toLowerCase()} dans la semaine, contre ${formatDuration(most)} conseillées d'après les dernières`, ...mins);
  }

  const byDay = new Map<string, Session[]>();
  for (const s of week) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  for (const [, ss] of byDay) {
    if (ss.length < 2) continue;
    // Vélo puis course facile le même jour : un enchaînement, utile en triathlon
    const brick = ss.length === 2 && LEGS.every((x) => ss.some((s) => s.sport === x)) && ss.some((s) => facts(s).level === 'easy');
    add('journee-chargee', ss.length > 2 ? 200 : brick ? (c.few ? 15 : 6) : c.few && ss.every((s) => s.sport !== 'strength') ? 26 : 12, `${ss.length} séances le même jour (${day(ss[0])})`, ...ss);
  }
  // Trois jours durs de suite : la troisième séance ne vaut plus rien, et le risque monte
  const hardDays = [...new Set([...hard].map((s) => s.date))].sort();
  for (let i = 0; i + 2 < hardDays.length; i++) {
    const row = hardDays.slice(i, i + 3);
    if (daysBetween(row[0], row[2]) === 2 && row[2] >= c.monday && row[0] <= sunday) add('trois-durs', BLOCKING, `trois jours durs de suite (${dayName(row[0])} à ${dayName(row[2])})`, ...[...hard].filter((s) => row.includes(s.date)));
  }
  if (c.older) {
    const runDays = [...new Set(list.filter((s) => s.sport === 'run').map((s) => s.date))].sort();
    for (let i = 0; i + 2 < runDays.length; i++) if (daysBetween(runDays[i], runDays[i + 2]) === 2 && runDays[i + 2] >= c.monday && runDays[i] <= sunday) add('trois-courses', 30, `trois jours de course de suite (${dayName(runDays[i])} à ${dayName(runDays[i + 2])})`, ...list.filter((s) => s.sport === 'run' && s.date >= runDays[i] && s.date <= runDays[i + 2]));
  }
  // Le lendemain d'un long vélo suivi d'une course, la sortie longue à pied se raccourcit
  for (const [d, ss] of byDay) {
    const ride = ss.find((s) => s.sport === 'bike' && s.durationMin >= 120);
    const next = !!ride && ss.some((s) => s.sport === 'run') && byDay.get(addDays(d, 1))?.find((s) => s.sport === 'run' && s.durationMin > 75);
    if (next) add('lendemain', 14, `longue course le lendemain d'un enchaînement (${dayName(d)})`, next);
  }
  if (byDay.size === 7) add('repos', BLOCKING, 'aucun jour de repos dans la semaine', ...mine);
  return out;
}
