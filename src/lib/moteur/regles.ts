import { addDays, daysBetween, dayName, formatDuration, formatShort } from '../dates';
import { planExercises } from '../renfo/plan';
import { sportInfo } from '../sports';
import { Goal, Intensity, Session, Sport } from '../types';

// Les règles d'entraînement, en code : le moteur s'en sert pour construire une semaine, et elles jugent aussi bien
// une semaine écrite par une IA. Une règle = une condition + un poids (combien il coûte de la casser) + une phrase.
// Sources : pic de séance de course > 10 % (BJSM 2025, 5 205 coureurs, risque × 1,64) ; heures par semaine > âge chez
// les jeunes (Jayanthi 2015, risque × 2) ; affûtage (méta-analyse 2023). Le reste est de l'usage d'entraîneurs.

export type Quality = 'endurance' | 'long' | 'vma' | 'seuil' | 'pma' | 'technique' | 'allure400' | 'renfo';

export interface Problem {
  rule: string;
  /** Coût pour le moteur ; à partir de BLOCKING, la semaine n'est pas acceptable */
  weight: number;
  text: string;
  ids: string[];
}
export const BLOCKING = 60;

export interface RuleContext {
  monday: string;
  /** Plafond de la semaine, club compris, en minutes (0 = inconnu) */
  maxMin: number;
  /** Séances dures par semaine, club compris */
  maxHard: number;
  /** Course la plus longue des 30 derniers jours, en minutes (0 = inconnue) */
  longestRunMin: number;
  /** Jours qui doivent rester calmes (examen, déplacement…) : rien de dur ce jour-là ni la veille */
  calm: string[];
  banned: { sport: Sport; until: string }[];
  goals: Goal[];
  young: boolean;
}

/** Ce que travaille une séance du club, lu dans son texte. Rien de lisible = rien rendu (elle sera comptée comme dure). */
// shortcut: mots-clés, sans comprendre la phrase (« pas vite » est lu « vite ») ; à confier à la petite IA à l'arrivée de la séance
export function readClub(text: string, sport: Sport): { quality?: Quality; intensity?: Intensity } {
  const has = (re: RegExp) => re.test(text);
  if (sport === 'swim') {
    if (has(/\bvite|allure\s+(?:du\s+)?400|sprint|à fond|\bmax\b|plongé/i)) return { quality: 'allure400', intensity: 'hard' };
    if (has(/éducatif|technique|amplitude|rattrapé|manchot/i)) return { quality: 'technique', intensity: 'moderate' };
  }
  if (sport === 'run') {
    if (has(/\bVMA\b|30\s*\/\s*30/i)) return { quality: 'vma', intensity: 'hard' };
    if (has(/seuil|tempo|allure\s+(?:semi|10)/i)) return { quality: 'seuil', intensity: 'hard' };
    if (has(/footing|endurance|souple/i)) return { quality: 'endurance', intensity: 'easy' };
  }
  if (sport === 'bike') {
    if (has(/\bPMA\b|sprint|relance/i)) return { quality: 'pma', intensity: 'hard' };
    if (has(/seuil|\bFTP\b|force/i)) return { quality: 'seuil', intensity: 'hard' };
    if (has(/endurance|souple|sortie longue/i)) return { quality: 'endurance', intensity: 'easy' };
  }
  return {};
}

/** Intensité retenue : celle de la séance, sinon son contenu ; une séance du club illisible compte comme dure */
export function hardness(s: Pick<Session, 'intensity' | 'source' | 'sport' | 'description' | 'title'>): Intensity {
  if (s.intensity) return s.intensity;
  const read = readClub(`${s.title}\n${s.description}`, s.sport).intensity;
  return read ?? (s.source === 'club' ? 'hard' : 'moderate');
}

export const isUnknown = (s: Pick<Session, 'intensity' | 'source' | 'sport' | 'description' | 'title'>) => s.source === 'club' && !s.intensity && !readClub(`${s.title}\n${s.description}`, s.sport).intensity;

/** Créneau du club que le moteur propose de cocher : une séance du club, mais c'est lui qui la choisit */
export const TICK = 'creneau:';
const decidable = (s: Session) => s.status === 'planned' && (s.source === 'ai' || s.id.startsWith(TICK));

/** Ce qu'on relit des centaines de fois par séance pendant la recherche : calculé une seule fois */
interface Facts {
  level: Intensity;
  dayNumber: number;
  legs: boolean;
  jumps: boolean;
}
const cache = new WeakMap<Session, Facts>();
function facts(s: Session): Facts {
  let f = cache.get(s);
  if (!f) {
    const zones = s.renfo ? planExercises(s.renfo).flatMap((e) => e.fatigue) : [];
    const jumps = zones.includes('impacts');
    f = { level: hardness(s), dayNumber: daysBetween('2020-01-01', s.date), legs: s.sport === 'strength' && (!s.renfo || jumps || zones.includes('jambes')), jumps };
    cache.set(s, f);
  }
  return f;
}
const day = (s: Session) => dayName(s.date);
const LEGS: Sport[] = ['run', 'bike'];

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
  const banned = (s: Session) => c.banned.find((b) => b.sport === s.sport && s.date <= b.until);
  // Une séance du club interdite par le médecin n'aura pas lieu : elle ne compte pas
  const list = sessions.filter((s) => s.status !== 'missed' && !(s.source === 'club' && s.status === 'planned' && banned(s)));
  const week = list.filter((s) => s.date >= c.monday && s.date <= sunday);
  const hard = new Set(list.filter((s) => facts(s).level === 'hard'));

  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const gap = Math.abs(facts(a).dayNumber - facts(b).dayNumber);
      if (gap > 1) continue;
      const [first, second] = a.date + a.startTime <= b.date + b.startTime ? [a, b] : [b, a];
      const bothHard = hard.has(a) && hard.has(b);
      if (bothHard && a.sport === b.sport)
        add('dur-sur-dur', 100, `deux séances dures de ${sportInfo(a.sport).label.toLowerCase()} ${gap ? `d'affilée (${day(first)} et ${day(second)})` : `le même jour (${day(a)})`}`, a, b);
      else if (bothHard && gap === 0) add('dur-sur-dur', BLOCKING, `deux séances dures le même jour (${day(a)})`, a, b);
      else if (bothHard && LEGS.includes(a.sport) && LEGS.includes(b.sport)) add('jambes', 10, `jambes sollicitées dur deux jours de suite (${day(first)} et ${day(second)})`, a, b);
      if (gap === 0 && a.sport === b.sport && !bothHard)
        add('meme-sport', a.sport !== 'run' ? 8 : hard.has(a) || hard.has(b) ? 100 : 20, `deux séances de ${sportInfo(a.sport).label.toLowerCase()} le même jour (${day(a)})`, a, b);
      if (gap === 1 && a.sport === 'run' && b.sport === 'run' && hard.has(second) && facts(first).level === 'moderate') add('veille-de-dur', 8, `course soutenue la veille d'une séance dure (${day(second)})`, first, second);
      if (hard.has(second) && LEGS.includes(second.sport) && facts(first).legs) add('renfo-avant-dur', 40, `renfo des jambes avant une séance dure (${day(second)})`, first, second);
    }
  }

  for (const s of week) {
    const ban = banned(s);
    if (ban) add('interdit', 1000, `${sportInfo(s.sport).label.toLowerCase()} interdit${s.sport === 'bike' ? '' : 'e'} jusqu'au ${formatShort(ban.until)}`, s);
    if (s.sport === 'strength' && c.banned.some((b) => b.sport === 'run' && s.date <= b.until) && facts(s).jumps) add('interdit', 1000, 'sauts interdits tant que la course est arrêtée', s);
    for (const d of c.calm) {
      const n = daysBetween(s.date, d);
      if (hard.has(s) && (n === 0 || n === 1)) add('jour-calme', 200, `séance dure ${n ? 'la veille d’un' : 'un'} jour à garder calme (${dayName(d)})`, s);
      else if (n === 1 && facts(s).level === 'moderate' && s.sport !== 'strength') add('jour-calme', 25, `séance soutenue la veille d’un jour à garder calme (${dayName(d)})`, s);
      else if (n === 0) add('jour-calme', facts(s).level === 'moderate' ? 25 : 6, `séance un jour à garder calme (${dayName(d)})`, s);
    }
    for (const g of c.goals) {
      const n = daysBetween(s.date, g.date);
      if (n === 0) add('jour-de-course', 200, `séance le jour de ${g.name}`, s);
      else if (g.priority === 'A' && n > 0 && n <= 2 && (hard.has(s) || facts(s).legs)) add('avant-course', 200, `séance dure à ${n} jour${n > 1 ? 's' : ''} de ${g.name}`, s);
    }
    if (s.sport === 'run' && c.longestRunMin && s.durationMin > Math.max(40, c.longestRunMin * 1.1))
      add('course-longue', 80, `course de ${formatDuration(s.durationMin)}, plus de 10 % au-dessus de la plus longue connue du dernier mois (${formatDuration(c.longestRunMin)})`, s);
  }

  // Une séance du club illisible est évitée comme une dure (jour, veille), mais ne compte que pour une demie dans le total
  const hardWeek = week.filter((s) => hard.has(s));
  const count = hardWeek.reduce((t, s) => t + (s.source === 'club' && isUnknown(s) ? 0.5 : 1), 0);
  if (count > c.maxHard) add('trop-de-dur', BLOCKING * Math.ceil(count - c.maxHard), `trop de séances dures dans la semaine, club compris (${c.maxHard} au plus)`, ...hardWeek);

  const total = week.reduce((t, s) => t + (s.durationMin || 0), 0);
  const mine = week.filter((s) => s.source === 'ai');
  if (c.maxMin && total > c.maxMin) add('volume', total - c.maxMin, `semaine de ${formatDuration(total)} pour ${formatDuration(c.maxMin)} au plus`, ...mine);

  const byDay = new Map<string, Session[]>();
  for (const s of week) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  for (const [, ss] of byDay) {
    if (ss.length < 2) continue;
    // Vélo puis course facile le même jour : un enchaînement, utile en triathlon
    const brick = ss.length === 2 && LEGS.every((x) => ss.some((s) => s.sport === x)) && ss.some((s) => facts(s).level === 'easy');
    add('journee-chargee', ss.length > 2 ? 200 : brick ? 6 : 12, `${ss.length} séances le même jour (${day(ss[0])})`, ...ss);
  }
  if (byDay.size === 7) add('repos', c.young ? BLOCKING : 30, 'aucun jour de repos dans la semaine', ...mine);
  return out;
}
