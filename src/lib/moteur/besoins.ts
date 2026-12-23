import { manualActivities } from '../forme';
import { parseClock, parseTargets, predictRun } from '../goalGaps';
import { addDays, daysBetween, startOfWeek, todayISO } from '../dates';
import { currentBlock, historyWeeks } from '../season';
import { AppData, Goal, Phase, Sport } from '../types';
import { withCap } from './cap';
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
    need('bike', 'long', 120, 70, 28),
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
    need('swim', 'allure400', 60, 40, 26),
    need('run', 'endurance', 45, 30, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 60, 45, 14),
    need('swim', 'technique', 60, 40, 12),
  ],
  L: [
    need('bike', 'long', 210, 100, 40),
    need('run', 'long', 90, 50, 38),
    need('bike', 'seuil', 75, 45, 36),
    need('swim', 'technique', 70, 40, 32),
    need('run', 'seuil', 60, 40, 28),
    need('swim', 'technique', 60, 40, 24),
    need('run', 'endurance', 50, 30, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 75, 45, 16),
    need('swim', 'allure400', 60, 40, 14),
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
    need('swim', 'allure400', 60, 40, 10),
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
/** Des côtes valent une VMA à pied, de la force vaut un seuil à vélo */
export const alike = (sport: Sport, a: Quality, b: Quality) => a === b || ((a === 'cotes' || b === 'cotes') && [a, b].includes(sport === 'bike' ? 'seuil' : 'vma'));

/** Le repère du profil qui manque pour ce sport */
export function missingMark(data: Pick<AppData, 'profile'>, sport: Sport): boolean {
  const p = data.profile;
  return sport === 'run' ? !p.vmaKmh : sport === 'bike' ? !p.ftpW : sport === 'swim' ? !p.swim400 : false;
}

/** Débute, ou reprend de si loin que c'est pareil : peu de dur, séances courtes */
export function isNovice(data: AppData, day: string): boolean {
  return /débute|découvre/i.test(data.profile.category) && historyWeeks(data, day) < 8;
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
  const t = parseTargets(goal?.targets ?? '').find((x) => x.sport === 'run' && x.meters >= 5000);
  if (!t || !p.vmaKmh || !usual) return usual;
  return Math.min(usual + 3, Math.round((((t.meters / t.sec) * 3.6) / p.vmaKmh) * 100));
}

/** Les besoins de la semaine : course visée × phase × écarts × niveau, dans l'ordre d'importance */
export function needsFor(data: AppData, monday: string, phase: Phase, goal?: Goal, end = addDays(monday, 6)): Need[] {
  const behind = gap(data, 'swim', goal) - gap(data, 'run', goal);
  const first: Sport | undefined = Math.abs(behind) < 0.01 ? undefined : behind > 0 ? 'swim' : 'run';
  const taper = phase === 'affutage' || phase === 'competition';
  const novice = isNovice(data, monday);
  const tested = new Set<Sport>();
  const needs = NEEDS[formatOf(goal)]
    .map((n) => {
      const hard = HARD.includes(n.quality);
      // Calibrage : la séance dure de chaque sport devient le test du repère qui manque
      if (phase === 'calibrage' && hard && missingMark(data, n.sport) && !tested.has(n.sport)) {
        tested.add(n.sport);
        return { ...n, quality: 'test' as Quality, min: n.sport === 'bike' ? 60 : 45, least: 40, value: 45 };
      }
      let value = n.value + (n.sport === first ? 5 : 0);
      if ((phase === 'foncier' || phase === 'calibrage') && hard) value *= 0.7;
      if (novice && hard) value *= 0.5;
      if (phase === 'transition' && hard) value = 0;
      if (taper && (n.quality === 'renfo' || n.quality === 'long')) value *= 0.4;
      // Affûtage : volume réduit d'environ moitié, intensité et fréquence gardées
      const scale = taper || phase === 'transition' ? 0.6 : novice ? 0.8 : 1;
      const least = novice ? Math.round((n.least * 0.75) / 5) * 5 : n.least;
      return { ...n, value, least, min: Math.max(least, Math.round((n.min * scale) / 5) * 5) };
    })
    .filter((n) => n.value > 0);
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
    if (before.length >= 3 && now > usual * 1.5) return { usual, now, weeks: k };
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
