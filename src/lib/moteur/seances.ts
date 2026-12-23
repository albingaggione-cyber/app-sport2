import { Profile, WorkoutStep } from '../types';
import { stepsMinutes } from '../zwo';
import { run } from './disciplines/course';
import { strength } from './disciplines/muscu';
import { swim } from './disciplines/natation';
import { bike } from './disciplines/velo';
import type { Content, Recipe } from './recette';

// La bibliothèque de séances : chaque séance est calculée pour la personne (allures, volume) et le temps qu'elle a.
// Les cibles sont des repères vivants ({allure:94}) : elles suivent le profil comme les textes du coach.

export type { Content, Recipe } from './recette';

export function buildSession(r: Recipe, p: Profile): Content {
  if (r.sport === 'swim') return swim(r, p);
  if (r.sport === 'bike') return bike(r, p);
  if (r.sport === 'strength') return strength(r);
  return run(r, p);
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
