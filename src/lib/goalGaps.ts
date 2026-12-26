import { daysBetween, todayISO } from './dates';
import { AppData } from './types';

// Écarts aux objectifs, calculés par l'application et donnés au coach.
// Le coach raisonne mieux quand le retard est écrit en chiffres : sans ça, il garde
// des répartitions par sport toutes faites au lieu de partir de ce qui manque.

export interface ParsedTarget {
  sport: 'run' | 'swim' | null;
  meters: number;
  /** Temps visé en secondes */
  sec: number;
}

/** « 5'20 », « 5:20 », « 10’00 », « 1h05'00 » → secondes */
export function parseClock(s: string): number | null {
  const m = s.trim().match(/^(?:(\d{1,2})\s*h\s*)?(\d{1,2})\s*['’:]\s*(\d{2})/);
  if (!m) return null;
  return (m[1] ? +m[1] * 3600 : 0) + +m[2] * 60 + +m[3];
}

/** Lit les chronos visés d'un objectif : « 400 m nage en moins de 5'20 ; 3000 m course en moins de 10'00 » */
export function parseTargets(text: string): ParsedTarget[] {
  const out: ParsedTarget[] = [];
  for (const part of text.split(/[;\n]|,\s(?=\d)|\bet\s(?=\d)/)) {
    const m = part.match(/(\d+(?:[.,]\d+)?)\s*(km|m)\b(.*?)((?:\d{1,2}\s*h\s*)?\d{1,2}\s*['’:]\s*\d{2})/i);
    if (!m) continue;
    const meters = parseFloat(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'km' ? 1000 : 1);
    const sec = parseClock(m[4]);
    if (!sec || !meters) continue;
    const words = part.toLowerCase();
    const sport = /nag|natation|nager|bassin|crawl/.test(words)
      ? 'swim'
      : /course|cap\b|à pied|courir|run|piste|cross/.test(words)
        ? 'run'
        : null;
    out.push({ sport, meters, sec });
  }
  return out;
}

/**
 * Part de la VMA tenue sur une course selon sa durée (minutes) : environ 93 à 96 % sur 10 min
 * (un 3000 m), un peu plus sur plus court, moins sur plus long. Repère de terrain, pas une mesure.
 */
export function vmaShare(minutes: number): number {
  return 0.945 - 0.06 * Math.log2(minutes / 10);
}
const SHARE_BAND = 0.015;

/** Temps prédit (secondes) sur une distance de course, pour une VMA et une marge de part de VMA */
export function predictRun(meters: number, vmaKmh: number, delta = 0): number {
  let t = meters / ((vmaKmh / 3.6) * 0.9); // départ
  for (let i = 0; i < 30; i++) t = meters / ((vmaKmh / 3.6) * (vmaShare(t / 60) + delta));
  return t;
}

/** VMA nécessaire (km/h) pour courir une distance dans un temps donné */
export function vmaNeeded(meters: number, sec: number, delta = 0): number {
  return ((meters / sec) * 3.6) / (vmaShare(sec / 60) + delta);
}

export const clock = (sec: number) => {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}h${String(m).padStart(2, '0')}'${r}` : `${m}'${r}`;
};
const kmh = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const kmh1 = (n: number) => n.toFixed(1).replace('.', ',');
const pct = (n: number) => `${Math.round(n * 100)}`;
const dist = (m: number) => (m >= 5000 && m % 1000 === 0 ? `${m / 1000} km` : `${m} m`);

interface Gap {
  line: string;
  /** Écart relatif au temps visé (0,04 = 4 % trop lent) ; négatif = déjà sous la cible */
  rel: number;
  label: string;
}

function runGap(t: ParsedTarget, vma: number): Gap | null {
  const minutes = t.sec / 60;
  if (!vma || minutes < 3 || minutes > 60) return null;
  const fast = predictRun(t.meters, vma, SHARE_BAND);
  const slow = predictRun(t.meters, vma, -SHARE_BAND);
  const mid = predictRun(t.meters, vma);
  const needLo = vmaNeeded(t.meters, t.sec, SHARE_BAND);
  const needHi = vmaNeeded(t.meters, t.sec, -SHARE_BAND);
  const share = vmaShare(minutes);
  const head = `${dist(t.meters)} course en ${clock(t.sec)} : avec la VMA du profil (${kmh(vma)} km/h), prédiction ≈ ${clock(fast)} à ${clock(slow)} (${dist(t.meters)} tenu à environ ${pct(share - SHARE_BAND)} à ${pct(share + SHARE_BAND)} % de la VMA).`;
  const rel = (mid - t.sec) / t.sec;
  let tail: string;
  if (fast <= t.sec)
    tail = slow <= t.sec ? ' Déjà dans la cible : on entretient et on affûte.' : ` À la limite : la cible est dans la fourchette, une VMA d'environ ${kmh1(needHi)} km/h la sécurise.`;
  else
    tail = ` Écart ≈ ${Math.round(fast - t.sec)} à ${Math.round(slow - t.sec)} s (${pct((fast - t.sec) / t.sec)} à ${pct((slow - t.sec) / t.sec)} %). Il faudrait une VMA d'environ ${kmh1(needLo)} à ${kmh1(needHi)} km/h (+${pct(needLo / vma - 1)} à +${pct(needHi / vma - 1)} %).`;
  return { line: head + tail, rel, label: `course (${dist(t.meters)})` };
}

function swimGap(t: ParsedTarget, swim400: string): Gap | null {
  const cur = parseClock(swim400 || '');
  if (!cur) return null;
  // Autre distance que 400 m : on extrapole le temps actuel (Riegel, exposant 1,06), repère grossier
  const now = t.meters === 400 ? cur : cur * Math.pow(t.meters / 400, 1.06);
  const src = t.meters === 400 ? `actuel ${clock(cur)} (profil)` : `≈ ${clock(now)} estimé d'après le 400 m du profil (${clock(cur)})`;
  const diff = now - t.sec;
  const rel = diff / t.sec;
  const tail =
    Math.abs(diff) < 1
      ? ' Pile à la cible : il faut passer dessous, quelques secondes à gagner.'
      : diff > 0
        ? ` Écart ≈ ${Math.round(diff)} s (${pct(rel)} %).`
        : ` Déjà ${Math.round(-diff)} s sous la cible : on entretient et on affûte.`;
  return { line: `${dist(t.meters)} nage en ${clock(t.sec)} : ${src}.${tail}`, rel, label: `natation (${dist(t.meters)})` };
}

/** Section « Écarts aux objectifs » du contexte du coach */
export function goalGapsText(data: Pick<AppData, 'goals' | 'profile'>, today = todayISO()): string {
  const lines: string[] = [];
  const gaps: Gap[] = [];
  const goals = [...data.goals].filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  for (const g of goals) {
    const targets = parseTargets(g.targets || '');
    const weeks = Math.round(daysBetween(today, g.date) / 7);
    const head = `- ${g.name} (${g.priority}, ${g.date}, dans ${weeks} semaine${weeks > 1 ? 's' : ''})`;
    if (!targets.length) {
      lines.push(`${head} : pas de chrono chiffré à comparer.`);
      continue;
    }
    for (const t of targets) {
      const gap = t.sport === 'run' ? runGap(t, data.profile.vmaKmh) : t.sport === 'swim' ? swimGap(t, data.profile.swim400) : null;
      if (!gap) {
        lines.push(`${head} · ${dist(t.meters)} en ${clock(t.sec)} : pas de repère pour comparer.`);
        continue;
      }
      gaps.push(gap);
      lines.push(`${head} · ${gap.line}`);
    }
  }
  if (!lines.length) return '- aucune échéance à venir';
  const worst = gaps.filter((g) => g.rel > 0).sort((a, b) => b.rel - a.rel)[0];
  if (worst) lines.push(`→ Plus gros écart relatif : ${worst.label}. C'est là que la période doit mettre le plus de travail, sauf raison contraire (blessure, club).`);
  lines.push("(Estimations de l'app à partir du profil : un test récent fait foi.)");
  return lines.join('\n');
}

/**
 * Écarts courts à afficher sous un objectif, un par chrono visé :
 * « Course : 3 à 7 % à gagner », « Nage : pile sur la cible », « Nage : 4 s d'avance ».
 */
export function goalGapBadges(goal: { targets?: string }, profile: AppData['profile']): { text: string; ok: boolean }[] {
  const out: { text: string; ok: boolean }[] = [];
  for (const t of parseTargets(goal.targets || '')) {
    if (t.sport === 'run') {
      const minutes = t.sec / 60;
      if (!profile.vmaKmh || minutes < 3 || minutes > 60) continue;
      const fast = predictRun(t.meters, profile.vmaKmh, SHARE_BAND);
      const slow = predictRun(t.meters, profile.vmaKmh, -SHARE_BAND);
      if (slow <= t.sec) out.push({ text: 'Course : dans la cible', ok: true });
      else if (fast <= t.sec) out.push({ text: 'Course : à la limite', ok: false });
      else out.push({ text: `Course : ${pct((fast - t.sec) / t.sec)} à ${pct((slow - t.sec) / t.sec)} % à gagner`, ok: false });
    } else if (t.sport === 'swim') {
      const cur = parseClock(profile.swim400 || '');
      if (!cur) continue;
      const now = t.meters === 400 ? cur : cur * Math.pow(t.meters / 400, 1.06);
      const diff = Math.round(now - t.sec);
      // Autre distance que le test : une estimation, dite comme telle
      const about = t.meters === 400 ? '' : 'environ ';
      if (diff === 0) out.push({ text: `Nage : ${about ? 'à la limite' : 'pile sur la cible'}`, ok: false });
      else if (diff > 0) out.push({ text: `Nage : ${about}${diff} s à gagner`, ok: false });
      else out.push({ text: `Nage : ${about}${-diff} s d'avance`, ok: true });
    }
  }
  return out;
}
