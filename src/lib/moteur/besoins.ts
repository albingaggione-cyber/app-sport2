import { manualActivities } from '../forme';
import { parseClock, parseTargets, predictRun } from '../goalGaps';
import { addDays, daysBetween, startOfWeek, todayISO } from '../dates';
import { currentBlock, historyWeeks, isEasyWeek } from '../season';
import { AppData, Goal, Phase, Sport } from '../types';
import { withCap } from './cap';
import { hills } from './course';
import type { Level } from './recette';
import { Quality } from './regles';

// Ce que demande chaque course, et ce dont la personne a besoin cette semaine-là.
// Sert à la semaine (semaine.ts) et au plan de saison (saison.ts) : les deux parlent donc toujours de la même chose.

export type Format = 'classtri' | 'S' | 'M' | 'L' | 'XL' | 'duathlon' | 'course' | 'marathon' | 'velo' | 'forme';

export interface FormatInfo {
  /** Les sports que la course mesure */
  sports: Sport[];
  /** Semaines d'affûtage, et de récupération après */
  taper: number;
  recover: number;
  /** Blocs spécifiques avant l'affûtage quand le temps le permet */
  specific: number;
  /** Heures par semaine en dessous desquelles on vise seulement de finir */
  hours: number;
  /** Semaines de préparation en dessous desquelles c'est court pour quelqu'un qui part de peu */
  weeks: number;
  /** % de FTP et de VMA tenus en course, quand c'est utile à l'entraînement (repères d'usage) */
  bikePct?: number;
  runPct?: number;
  measures: string;
}

// Affûtage de 8 à 14 jours : Bosquet et al., méta-analyse 2007. Allures de course : usage d'entraîneurs.
export const FORMATS: Record<Format, FormatInfo> = {
  classtri: { sports: ['swim', 'run'], taper: 1, recover: 1, specific: 1, hours: 4, weeks: 6, measures: 'un 400 m nage et un 3000 m course chronométrés, sans vélo : de la vitesse tenue 5 à 12 minutes' },
  S: { sports: ['swim', 'bike', 'run'], taper: 1, recover: 1, specific: 1, hours: 4, weeks: 10, bikePct: 95, runPct: 86, measures: 'un effort intense d’environ une heure à une heure et demie : partir vite dans l’eau, relancer à vélo, courir fort ensuite' },
  M: { sports: ['swim', 'bike', 'run'], taper: 1, recover: 1, specific: 2, hours: 5, weeks: 14, bikePct: 85, runPct: 80, measures: 'deux à trois heures juste sous le seuil : le vélo fait la moitié du temps, et il faut encore courir 10 km derrière' },
  L: { sports: ['swim', 'bike', 'run'], taper: 2, recover: 2, specific: 2, hours: 7, weeks: 18, bikePct: 78, runPct: 75, measures: 'de l’endurance, une allure tenue loin sous le seuil, et un vélo assez sage pour bien courir le semi' },
  XL: { sports: ['swim', 'bike', 'run'], taper: 2, recover: 3, specific: 3, hours: 9, weeks: 26, bikePct: 70, runPct: 67, measures: 'une longue journée d’endurance : tenir l’allure facile, manger, et courir un marathon sur des jambes fatiguées' },
  duathlon: { sports: ['run', 'bike'], taper: 1, recover: 1, specific: 1, hours: 4, weeks: 10, bikePct: 95, runPct: 88, measures: 'courir vite, rouler fort, puis courir encore sur des jambes lourdes' },
  course: { sports: ['run'], taper: 1, recover: 1, specific: 1, hours: 3, weeks: 10, runPct: 82, measures: 'tenir longtemps une allure proche du seuil' },
  marathon: { sports: ['run'], taper: 2, recover: 2, specific: 2, hours: 4, weeks: 16, runPct: 77, measures: 'l’endurance : tenir l’allure après le 30e kilomètre, avec des jambes qui encaissent les impacts' },
  velo: { sports: ['bike'], taper: 1, recover: 1, specific: 1, hours: 4, weeks: 10, bikePct: 75, measures: 'plusieurs heures de vélo : l’endurance, le seuil dans les côtes, et bien manger en roulant' },
  forme: { sports: ['run', 'bike', 'strength'], taper: 0, recover: 0, specific: 0, hours: 2, weeks: 0, measures: 'la régularité : assez de séances faciles pour progresser sans se blesser' },
};

export function formatOf(g?: Goal): Format {
  if (!g) return 'forme';
  // Parcours trouvé chez l'organisateur (course.ts) : il passe avant tout ce que le nom laisse deviner
  const noted = /Parcours : (XL|S|M|L|duathlon|course à pied|marathon|vélo),/.exec(g.targets)?.[1];
  if (noted) return ({ 'course à pied': 'course', vélo: 'velo' } as Record<string, Format>)[noted] ?? (noted as Format);
  const t = `${g.name} ${g.targets}`;
  if (/class\s*tri/i.test(t)) return 'classtri';
  if (/duathlon/i.test(t)) return 'duathlon';
  if (/half|70\.3/i.test(t)) return 'L';
  if (/iron\s?man|\bXL\b|\b226\b/i.test(t)) return 'XL';
  // Majuscule seule, pas le « L’ » de « L’Isle »
  if (/\bL\b(?!['’])|longue distance|\b113\b/.test(t)) return 'L';
  if (/\b(XS|S)\b(?!['’])/.test(t) || /sprint|découverte/i.test(t)) return 'S';
  if (/tri/i.test(g.name)) return 'M';
  // Avant de lire le but visé : « 10 km, test pour le marathon » n'est pas un marathon
  if (/\b(5|10|15|20)\s?km\b/i.test(g.name)) return 'course';
  if (/cyclo|gravel|granfondo|\bvélo\b/i.test(t)) return 'velo';
  if (/semi/i.test(t)) return 'course';
  if (/marathon/i.test(t)) return 'marathon';
  if (/\b(5|10|15|20)\s?km\b|trail|cross|course|foulées|corrida/i.test(t)) return 'course';
  return 'M';
}

/** Ce que mesure la course, en clair */
export function measuresOf(g?: Goal): string {
  if (/\bXS\b/.test(g?.name ?? '')) return 'un effort très intense d’une demi-heure à trois quarts d’heure, avec des transitions qui comptent autant que les jambes';
  return FORMATS[formatOf(g)].measures;
}

/** sport, qualité, durée idéale, durée minimale, importance */
export type Need = { sport: Sport; quality: Quality; min: number; least: number; value: number };
export const need = (sport: Sport, quality: Quality, min: number, least: number, value: number): Need => ({ sport, quality, min, least, value });

const NEEDS: Record<Format, Need[]> = {
  classtri: [
    need('swim', 'allure400', 60, 40, 40),
    need('run', 'vma', 55, 40, 40),
    need('swim', 'technique', 60, 40, 32),
    need('run', 'endurance', 45, 30, 30),
    need('run', 'seuil', 55, 40, 24),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 75, 45, 16),
    need('swim', 'technique', 60, 40, 15),
    need('bike', 'long', 90, 60, 12),
    need('run', 'endurance', 50, 30, 11),
  ],
  S: [
    need('run', 'vma', 55, 40, 38),
    need('swim', 'allure400', 60, 40, 36),
    need('bike', 'pma', 60, 45, 36),
    need('swim', 'technique', 60, 40, 30),
    need('bike', 'long', 120, 70, 32),
    need('run', 'endurance', 45, 30, 28),
    need('run', 'seuil', 55, 40, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('swim', 'technique', 60, 40, 17),
    need('bike', 'endurance', 60, 45, 14),
    need('run', 'long', 70, 45, 13),
    need('swim', 'technique', 60, 40, 10),
  ],
  M: [
    need('bike', 'seuil', 65, 45, 38),
    need('run', 'seuil', 55, 40, 36),
    need('bike', 'long', 150, 80, 34),
    need('swim', 'technique', 60, 40, 32),
    need('run', 'long', 75, 45, 30),
    need('swim', 'allure400', 60, 40, 30),
    need('run', 'endurance', 45, 30, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 60, 45, 14),
    need('swim', 'technique', 60, 40, 14),
  ],
  L: [
    need('bike', 'long', 210, 100, 40),
    need('run', 'long', 90, 50, 38),
    need('bike', 'seuil', 75, 45, 36),
    need('swim', 'technique', 70, 40, 32),
    need('run', 'seuil', 60, 40, 28),
    need('swim', 'technique', 60, 40, 20),
    need('run', 'endurance', 50, 30, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 75, 45, 16),
    need('swim', 'allure400', 60, 40, 26),
    need('run', 'endurance', 45, 30, 10),
  ],
  XL: [
    need('bike', 'long', 270, 120, 42),
    need('run', 'long', 110, 60, 38),
    need('bike', 'seuil', 80, 45, 34),
    need('swim', 'technique', 75, 45, 32),
    need('run', 'endurance', 55, 30, 28),
    need('swim', 'technique', 70, 40, 26),
    need('run', 'seuil', 60, 40, 24),
    need('bike', 'endurance', 90, 45, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('run', 'endurance', 45, 30, 12),
    need('swim', 'allure400', 60, 40, 22),
  ],
  duathlon: [
    need('run', 'vma', 55, 40, 38),
    need('bike', 'pma', 60, 45, 36),
    need('run', 'endurance', 45, 30, 30),
    need('bike', 'long', 120, 70, 28),
    need('run', 'seuil', 55, 40, 26),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 60, 45, 16),
    need('run', 'long', 70, 45, 14),
    need('swim', 'technique', 60, 40, 12),
  ],
  course: [
    need('run', 'seuil', 60, 40, 38),
    need('run', 'long', 90, 45, 36),
    need('run', 'vma', 55, 40, 32),
    need('run', 'endurance', 45, 30, 30),
    need('strength', 'renfo', 25, 11, 20),
    need('run', 'endurance', 40, 30, 18),
    need('bike', 'endurance', 60, 45, 12),
  ],
  marathon: [
    need('run', 'long', 130, 60, 40),
    need('run', 'seuil', 65, 40, 36),
    need('run', 'endurance', 55, 30, 32),
    need('run', 'vma', 55, 40, 24),
    need('strength', 'renfo', 25, 11, 20),
    need('run', 'endurance', 45, 30, 18),
    need('bike', 'endurance', 60, 45, 14),
  ],
  velo: [
    need('bike', 'long', 180, 90, 40),
    need('bike', 'seuil', 75, 45, 36),
    need('bike', 'endurance', 75, 45, 28),
    need('bike', 'pma', 60, 45, 26),
    need('strength', 'renfo', 25, 11, 20),
    need('run', 'endurance', 40, 25, 12),
  ],
  forme: [
    need('run', 'endurance', 45, 25, 34),
    need('strength', 'renfo', 30, 11, 32),
    need('bike', 'endurance', 75, 45, 30),
    need('run', 'seuil', 50, 40, 24),
    need('strength', 'renfo', 30, 11, 22),
    need('run', 'endurance', 40, 25, 16),
    need('swim', 'technique', 45, 30, 12),
  ],
};
export const HARD: Quality[] = ['vma', 'seuil', 'pma', 'allure400', 'test', 'cotes'];
/** Des côtes valent une VMA à pied, de la force vaut un seuil à vélo, du tempo remplace un seuil ; en nage, les séances dures se valent, les faciles aussi */
export const alike = (sport: Sport, a: Quality, b: Quality) => a === b || ((a === 'cotes' || b === 'cotes') && [a, b].includes(sport === 'bike' ? 'seuil' : 'vma')) || ([a, b].includes('tempo') && [a, b].includes('seuil')) || (sport === 'swim' && [a, b].every((x) => x === 'allure400' || x === 'seuil')) || (sport === 'swim' && [a, b].every((x) => x === 'technique' || x === 'endurance' || x === 'long'));

/** Le repère du profil qui manque pour ce sport */
export function missingMark(data: Pick<AppData, 'profile'>, sport: Sport): boolean {
  const p = data.profile;
  return sport === 'run' ? !p.vmaKmh : sport === 'bike' ? !p.ftpW : sport === 'swim' ? !p.swim400 : false;
}

/** Débute, ou reprend de si loin que c'est pareil : peu de dur, séances courtes */
export function isNovice(data: AppData, day: string): boolean {
  return isBeginner(data) && historyWeeks(data, day) < 8;
}
const isBeginner = (data: AppData) => /débute|découvre/i.test(data.profile.category);

/** Semaines avec au moins une séance de ce sport avant ce jour (tous sports sans `sport`), sur un an au plus */
export function activeWeeks(data: AppData, day: string, sport?: Sport): number {
  const from = addDays(day, -364);
  return new Set([...data.activities, ...manualActivities(data)].filter((a) => (!sport || a.sport === sport) && a.date >= from && a.date < day).map((a) => startOfWeek(a.date))).size;
}

/**
 * Niveau dans UN sport : un bon coureur peut découvrir la nage. Il monte avec les semaines pratiquées, pas d'un coup avec un chrono.
 * Seuils (8 et 10 semaines) : usage d'entraîneurs.
 */
export function levelOf(data: AppData, sport: Sport, day: string): Level {
  const weeks = activeWeeks(data, day, sport);
  if (isBeginner(data)) return weeks < 8 || !ready(data, sport, day) ? 0 : 1;
  // Montre reliée depuis des semaines et ce sport n'y est jamais, sans repère non plus : il le découvre
  if (!weeks) return sport !== 'strength' && historyWeeks(data, day) >= 8 && missingMark(data, sport) ? 0 : 1;
  const last = [...data.activities, ...manualActivities(data)].filter((a) => a.sport === sport && a.date >= addDays(day, -84) && a.date < day);
  return new Set(last.map((a) => startOfWeek(a.date))).size >= 10 && last.length >= 20 ? 2 : 1;
}

/**
 * Huit semaines ne suffisent pas à sortir du niveau débutant : il faut avoir réussi l'étape. À pied, deux fois 30 min d'affilée,
 * la première il y a dix jours au moins ; dans l'eau, 200 m d'affilée. Sans séance de l'app à lire, on ne sait pas : les semaines décident.
 */
function ready(data: AppData, sport: Sport, day: string): boolean {
  if (sport !== 'run' && sport !== 'swim') return true;
  const from = addDays(day, -42);
  const done = [...data.sessions.filter((s) => s.status === 'done').map((s) => ({ sport: s.sport, date: s.date, title: s.title })), ...data.activities.map((a) => ({ sport: a.sport, date: a.date, title: a.name }))].filter((x) => x.sport === sport && x.date >= from && x.date < day);
  const steps = done.filter((x) => (sport === 'run' ? /^(Marche-course|Footing en continu)/ : /^(Technique|Nage|Endurance nage|Test).* \d+ m/).test(x.title));
  if (!steps.length) return true;
  if (sport === 'swim') return steps.some((x) => +(/(\d+) m(?: nage| tranquille)?$/.exec(x.title)?.[1] ?? 0) >= 200 && !/échelle|pull|jambes/.test(x.title));
  const flat = steps.filter((x) => +(/^Footing en continu (\d+)/.exec(x.title)?.[1] ?? 0) >= 30);
  return new Set(flat.map((x) => x.date)).size >= 2 && flat.some((x) => x.date <= addDays(day, -10));
}

/** Sorti du niveau débutant depuis peu : les premières séances dures restent en version douce */
export const isFresh = (data: AppData, sport: Sport, day: string) => isBeginner(data) && activeWeeks(data, day, sport) < 14;

/** Séances dures possibles dans la semaine, club compris */
export function hardLimit(data: AppData, monday: string, x: { light: boolean; jump: boolean; phase: Phase; weekly: number }): number {
  const p = data.profile;
  const age = p.birthYear ? +monday.slice(0, 4) - p.birthYear : 30;
  // Après 60 ans, une seule en semaine légère, test compris
  if (isNovice(data, monday) || x.jump || age < 14 || (x.light && age >= 60)) return 1;
  if (isBeginner(data) && activeWeeks(data, monday) < 16) return 1;
  // Moins de cinq séances par semaine, avant 18 ans, après 60 : deux au plus, tous sports confondus (usage d'entraîneurs)
  if (x.light || x.weekly < 5 || age < 18 || age >= 60 || (x.phase === 'foncier' && x.weekly < 8) || x.phase === 'calibrage' || x.phase === 'affutage' || (p.weeklyHoursMax && p.weeklyHoursMax < 5)) return 2;
  return 3;
}

/** Semaines de charge déjà faites dans la phase, blocs voisins de même phase compris */
export function loadWeek(data: Pick<AppData, 'season'>, monday: string): number {
  const blocks = [...(data.season?.blocks ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  let i = blocks.findIndex((b) => b.start <= monday && monday <= b.end);
  if (i < 0) return 0;
  const { phase } = blocks[i];
  while (i > 0 && blocks[i - 1].phase === phase && addDays(blocks[i - 1].end, 1) === blocks[i].start) i--;
  let n = 0;
  for (let w = startOfWeek(blocks[i].start); w < monday; w = addDays(w, 7)) {
    const b = currentBlock(data.season, w < blocks[i].start ? blocks[i].start : w);
    if (b && !isEasyWeek(b, w)) n++;
  }
  return n;
}

/** Les semaines légères où le plan de saison prévoit des tests, et lesquels : deux au plus, à tour de rôle */
export function examsOf(blocks: { phase: Phase; easyWeeks?: string[] }[], goals: Goal[], sports: Sport[], x: { age?: number; format?: Format } = {}): { monday: string; sports: Sport[] }[] {
  const light = blocks
    .filter((b) => b.phase === 'developpement' || b.phase === 'foncier')
    .flatMap((b) => b.easyWeeks ?? [])
    .filter((w) => !goals.some((g) => g.date >= w && g.date <= addDays(w, 6)))
    .sort();
  const weeks = goals.length ? light.filter((_, i) => i % 2 === 1).slice(0, 2) : light.slice(-1);
  const measured = sports.filter((s) => s === 'swim' || s === 'bike' || s === 'run');
  // Longue distance : le vélo fait la moitié de la course, sa FTP se mesure d'abord
  const bikeFirst = ['M', 'L', 'XL'].includes(x.format ?? '');
  // Class Tri : un 400 m ou un 3000 m à battre se chronomètre à chaque semaine légère, les deux dernières au plus
  if (x.format === 'classtri') return light.slice(-2).map((monday) => ({ monday, sports: measured }));
  return weeks.map((monday, i) => {
    const list = measured.length < 3 ? measured : measured.filter((s) => s !== (!i === bikeFirst ? 'swim' : 'bike'));
    // Un seul effort à fond par semaine légère après 60 ans, à tour de rôle
    return { monday, sports: (x.age ?? 30) >= 60 ? list.slice(i % list.length, (i % list.length) + 1) : list };
  });
}

/** L'objectif qui commande la semaine : la prochaine priorité A, sinon le prochain tout court */
export function leadGoal(data: Pick<AppData, 'goals'>, day: string): Goal | undefined {
  return [...data.goals].filter((g) => g.date >= day).sort((a, b) => a.priority.localeCompare(b.priority) || a.date.localeCompare(b.date))[0];
}

/** Phase de la semaine : celle du plan de saison, sinon comptée à rebours depuis la course */
export function phaseOf(data: AppData, monday: string, goal?: Goal): Phase {
  const b = currentBlock(data.season, monday);
  if (b) return b.phase;
  const weeks = goal ? daysBetween(monday, goal.date) / 7 : 99;
  return weeks < FORMATS[formatOf(goal)].taper ? 'affutage' : weeks < 8 ? 'specifique' : weeks < 16 ? 'developpement' : 'foncier';
}

/** Retard sur le chrono visé, en part du temps (0,05 = 5 %) */
export function gap(data: Pick<AppData, 'profile'>, sport: 'swim' | 'run', goal?: Goal): number {
  const t = parseTargets(goal?.targets ?? '').find((x) => x.sport === sport);
  if (!t) return 0;
  const p = data.profile;
  const now = sport === 'run' ? (p.vmaKmh && t.meters <= 10000 ? predictRun(t.meters, p.vmaKmh) : 0) : t.meters === 400 ? parseClock(p.swim400 || '') : 0;
  return now ? Math.max(0, now / t.sec - 1) : 0;
}

/** Allure du chrono visé en % de VMA, bornée à ce qui se tient vraiment sur ce format (+3 points au plus) */
export function racePct(p: AppData['profile'], goal?: Goal): number | undefined {
  const usual = FORMATS[formatOf(goal)].runPct;
  // Class Tri : l'allure du 3000 m visé, tant qu'elle reste possible avec sa VMA
  if (formatOf(goal) === 'classtri') {
    const short = parseTargets(goal?.targets ?? '').find((x) => x.sport === 'run' && x.meters === 3000);
    return short && p.vmaKmh ? Math.max(90, Math.min(98, Math.round((((short.meters / short.sec) * 3.6) / p.vmaKmh) * 100))) : 94;
  }
  const t = parseTargets(goal?.targets ?? '').find((x) => x.sport === 'run' && x.meters >= 5000);
  if (!t || !p.vmaKmh || !usual) return usual;
  return Math.min(usual + 3, Math.round((((t.meters / t.sec) * 3.6) / p.vmaKmh) * 100));
}

/** Les besoins de la semaine : course visée × phase × écarts × niveau, dans l'ordre d'importance */
export function needsFor(data: AppData, monday: string, phase: Phase, goal?: Goal, end = addDays(monday, 6), turn?: number): Need[] {
  const behind = gap(data, 'swim', goal) - gap(data, 'run', goal);
  const first: Sport | undefined = Math.abs(behind) < 0.01 ? undefined : behind > 0 ? 'swim' : 'run';
  const taper = phase === 'affutage' || phase === 'competition';
  // Avant-dernière semaine : on baisse d'un tiers et la sortie longue reste, plus courte
  const early = taper && !!goal && goal.date > addDays(monday, 6);
  const novice = isNovice(data, monday);
  const tested = new Set<Sport>();
  const p = data.profile;
  const age = p.birthYear ? +monday.slice(0, 4) - p.birthYear : 30;
  const level = { run: levelOf(data, 'run', monday), bike: levelOf(data, 'bike', monday), swim: levelOf(data, 'swim', monday) } as Record<Sport, Level | undefined>;
  const climb = hills(goal);
  // Le renfo saute le premier quand le temps manque : une semaine sans, la suivante le remonte
  const lately = [...data.activities, ...manualActivities(data)].some((a) => a.sport === 'strength' && a.date >= addDays(monday, -10));
  let gym = 0;
  let glide = 0;
  let far = 0;
  const known = recentWeeks(data, monday).filter(Boolean).length >= 3;
  /** La même qualité, sous la forme qui sert à ce moment de la saison ; `turn` alterne d'une semaine à l'autre */
  const form = (n: Need): Need => {
    const base = phase === 'foncier' || phase === 'transition';
    const even = turn !== undefined && turn % 2 === 0;
    // Première prise de contact : du facile seulement, l'intensité attend quatre semaines de pratique
    if (HARD.includes(n.quality) && level[n.sport] === 0 && activeWeeks(data, monday, n.sport) < 4) return { ...n, quality: n.sport === 'swim' ? 'technique' : 'endurance', value: n.value * 0.7 };
    // Débutant dans l'eau : nager plus loin d'une traite, pas plus vite ; une nage longue par semaine dès la quatrième
    if (n.sport === 'swim' && level.swim === 0) return FORMATS[formatOf(goal)].sports.includes('swim') && activeWeeks(data, monday, 'swim') >= 3 && !far++ ? { ...n, quality: 'long' } : { ...n, quality: 'technique' };
    if (level[n.sport] === 0) return n;
    // Sorti du niveau débutant depuis peu : rien de nouveau les deux dernières semaines
    if (taper && HARD.includes(n.quality) && isFresh(data, n.sport, monday)) return { ...n, quality: n.sport === 'swim' ? 'technique' : 'endurance' };
    if (n.sport === 'swim') {
      // Au-delà du 400 m, c'est le seuil qui décide ; et une nage continue par semaine en plus de la technique
      const open = ['M', 'L', 'XL'].includes(formatOf(goal));
      if (n.quality === 'allure400' && (['L', 'XL'].includes(formatOf(goal)) || (even && (open || base)))) return { ...n, quality: 'seuil' };
      // Une semaine sur deux, la nage d'une traite : jusqu'à la distance de la course quand elle approche
      if (n.quality === 'technique' && (!even || phase === 'specifique') && turn !== undefined && (open || formatOf(goal) === 'S') && (phase === 'developpement' || phase === 'specifique') && !far++) return { ...n, quality: 'long' };
      if (n.quality === 'technique' && open && glide++) return { ...n, quality: 'endurance' };
    }
    if (n.sport === 'run' && n.quality === 'vma' && even && (base || (climb.run >= 10 && !taper))) return { ...n, quality: 'cotes' };
    // Longue distance : à l'affûtage, la VMA ne sert plus à rien, l'allure de course si
    if (n.sport === 'run' && n.quality === 'vma' && taper && ['marathon', 'L', 'XL'].includes(formatOf(goal))) return { ...n, quality: 'endurance' };
    // Triathlon S : du seuil une semaine sur trois. Marathon tout près : l'allure de course, la VMA une fois sur trois
    if (n.sport === 'run' && n.quality === 'vma' && turn !== undefined && !base && !taper && age < 60) {
      if (formatOf(goal) === 'S' && turn % 3 === 2) return { ...n, quality: 'seuil' };
      if (formatOf(goal) === 'marathon' && phase === 'specifique' && turn % 3) return { ...n, quality: 'tempo' };
    }
    if (n.sport === 'run' && n.quality === 'seuil' && base) return { ...n, quality: 'tempo' };
    if (n.sport === 'bike' && n.quality === 'seuil' && even && (base || (climb.bike >= 10 && phase === 'developpement'))) return { ...n, quality: 'cotes' };
    return n;
  };
  const needs = NEEDS[formatOf(goal)]
    .map((one) => {
      const n = phase === 'calibrage' && missingMark(data, one.sport) && level[one.sport] ? one : form(one);
      const hard = HARD.includes(n.quality);
      // Calibrage : la séance dure de chaque sport devient le test du repère qui manque
      if (phase === 'calibrage' && hard && missingMark(data, n.sport) && level[n.sport] && !tested.has(n.sport)) {
        tested.add(n.sport);
        return { ...n, quality: 'test' as Quality, min: n.sport === 'bike' ? 60 : 45, least: 40, value: 45 };
      }
      let value = n.value + (n.sport === first ? 5 : 0);
      if ((phase === 'foncier' || phase === 'calibrage') && hard) value *= 0.7;
      if (novice && hard) value *= 0.5;
      if (phase === 'transition' && hard) value = 0;
      // Un sport ni dans la course ni dans ses habitudes n'arrive pas tout seul dans la semaine
      if (known && n.sport !== 'strength' && !FORMATS[formatOf(goal)].sports.includes(n.sport) && !usualCount(data, n.sport, monday)) value = 0;
      // Après 60 ans, VMA et PMA une semaine sur deux chacune
      if (age >= 60 && turn !== undefined && (n.quality === 'pma' || n.quality === 'vma')) value += (turn % 2 === 0) === (n.quality === 'pma') ? 8 : -8;
      // Qui découvre la nage a besoin d'y aller deux fois par semaine
      if (n.sport === 'swim' && !level.swim && FORMATS[formatOf(goal)].sports.includes('swim')) value += 8;
      // Qui sort du niveau débutant garde deux courses par semaine
      if (n.sport === 'run' && n.quality === 'endurance' && level.run && isFresh(data, 'run', monday)) value += 8;
      if (taper && (n.quality === 'renfo' || (n.quality === 'long' && !early))) value *= 0.4;
      else if (n.quality === 'renfo' && !gym++) value += (lately ? 0 : 10) + (age >= 50 ? 8 : 0);
      // Affûtage : volume réduit d'environ moitié, intensité et fréquence gardées
      const scale = early && n.quality !== 'long' ? 0.8 : taper || phase === 'transition' ? 0.6 : novice ? 0.8 : 1;
      // Sorti du niveau débutant depuis peu : la durée monte par paliers, pas de 20 à 60 minutes d'une semaine à l'autre
      const fresh = !novice && level[n.sport] !== 0 && isFresh(data, n.sport, monday) && n.sport !== 'strength' ? (activeWeeks(data, monday, n.sport) < 11 ? 0.6 : 0.8) : 1;
      // Courir 30 minutes d'affilée demande 45 minutes avec la marche autour
      if (n.sport === 'run' && level.run === 0) return { ...n, value, least: 30, min: Math.min(45, 25 + 5 * Math.floor(activeWeeks(data, monday, 'run') / 2)) };
      const least = Math.round((n.least * (novice ? 0.75 : fresh)) / 5) * 5;
      return { ...n, value, least, min: Math.max(least, Math.round((n.min * scale * fresh) / 5) * 5) };
    })
    .filter((n) => n.value > 0);
  // Les premières semaines de rythme : une seule séance par sport, le reste en facile
  for (const sport of ['run', 'bike', 'swim'] as const) {
    if (!isFresh(data, sport, monday)) continue;
    needs.filter((n) => n.sport === sport && (HARD.includes(n.quality) || n.quality === 'tempo')).slice(1).forEach((n) => Object.assign(n, { quality: sport === 'swim' ? 'technique' : 'endurance', value: n.value * 0.6 }));
  }
  // Dès 50 ans, deux renfos par semaine quand il y a la place : la force baisse plus vite que le souffle
  // Avant : un petit deuxième dès cinq heures par semaine
  if (!novice && !taper && gym === 1 && (age >= 50 || (p.weeklyHoursMax >= 5 && phase !== 'calibrage' && phase !== 'transition'))) needs.push(age >= 50 ? need('strength', 'renfo', 25, 11, 16) : need('strength', 'renfo', 20, 11, 12));
  return withCap(needs, data, monday, end, phase, HARD, alike).sort((a, b) => b.value - a.value);
}

/** Minutes d'entraînement de chaque semaine passée, de la plus récente à la plus ancienne */
export function recentWeeks(data: AppData, monday: string, count = 4, sport?: Sport): number[] {
  const weeks = Array.from({ length: count }, () => 0);
  for (const a of [...data.activities, ...manualActivities(data)]) {
    if (sport && a.sport !== sport) continue;
    const w = Math.floor((daysBetween(a.date, monday) - 1) / 7);
    if (w >= 0 && w < count) weeks[w] += a.durationMin;
  }
  return weeks;
}

/** Les dernières semaines ont bondi de moitié ou plus au-dessus de celles d'avant : le volume d'avant, et la plus petite des grosses */
export function overload(data: AppData, monday: string, thisMonday = startOfWeek(todayISO())): { usual: number; now: number; weeks: number } | null {
  // Semaine à venir : celle d'aujourd'hui n'est pas finie, on compte jusqu'à dimanche dernier
  const w = recentWeeks(data, monday < thisMonday ? monday : thisMonday, 8);
  for (const k of [2, 3, 1]) {
    const before = w.slice(k, k + 4).filter(Boolean);
    const usual = before.reduce((t, x) => t + x, 0) / before.length;
    const now = Math.min(...w.slice(0, k));
    // De 20 à 100 minutes, ce n'est pas un bond : c'est quelqu'un qui commence
    if (before.length >= 3 && now > Math.max(120, usual * 1.5) && now - usual > 75) return { usual, now, weeks: k };
  }
  return null;
}

/** Volume habituel en minutes : moyenne des semaines avec activité sur les deux derniers mois, la plus grosse et la plus petite à part */
export function usualMinutes(data: AppData, monday: string): number {
  const w = recentWeeks(data, monday, 8)
    .filter(Boolean)
    .sort((a, b) => a - b);
  const kept = w.length > 4 ? w.slice(1, -1) : w;
  return kept.length ? kept.reduce((t, x) => t + x, 0) / kept.length : 0;
}

/** Séances par semaine dans un sport, en moyenne sur les semaines avec activité des deux derniers mois */
export function usualCount(data: AppData, sport: Sport, monday: string): number {
  const weeks = recentWeeks(data, monday, 8).filter(Boolean).length;
  const n = [...data.activities, ...manualActivities(data)].filter((a) => a.sport === sport && a.date >= addDays(monday, -56) && a.date < monday).length;
  return weeks ? Math.round(n / weeks) : 0;
}

/** Le lac et sa sécurité : dit dans le plan de saison, et dans la semaine de qui n'en a pas */
export const openWaterText = (g: Goal) => `Entre cinq semaines et dix jours avant ${g.name}, prévois deux sorties en eau libre avec ta combinaison, jamais seul${g.date.slice(5) < '05-20' ? ' : l’eau sera froide' : ''}. Le bassin n’y prépare pas tout à fait.`;

/** Ce qu'un débutant doit savoir nager à trois semaines de la course */
export const SWIM_MARK: Partial<Record<Format, number>> = { S: 400, M: 1000, L: 1300, XL: 2500 };
export const swimMarkText = (g: Goal) => {
  const f = formatOf(g);
  return `Côté nage, un repère simple : trois semaines avant ${g.name}, tu dois pouvoir nager ${{ S: '400 m', M: '1 000 m', L: '1 300 m', XL: '2 500 m' }[f as 'S']} en bassin sans t'arrêter longtemps. Sinon, choisis une distance plus courte ou un duathlon : l’eau libre ne pardonne pas l’à-peu-près.`;
};
