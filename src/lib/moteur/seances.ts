import { Profile, WorkoutStep } from '../types';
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
 * Raccourcit ou allonge une séance vélo structurée. L'effort = les blocs au plus haut %.
 * Raccourcir, dans l'ordre : endurance, échauffement et retour au calme, récups, puis des efforts un peu plus courts, puis une
 * répétition de moins ; on garde ce qui laisse le plus de travail.
 * Efforts courts en séries, blocs à plusieurs paliers, effort unique ou test : le corps ne bouge pas, seul le facile autour change.
 * Rien si ça ne tient pas : l'appelant refait une séance.
 */
export function resizeSteps(steps: WorkoutStep[], min: number): WorkoutStep[] | null {
  if (!steps.length) return null;
  const total = (ss: WorkoutStep[]) => ss.reduce((t, x) => t + x.min, 0);
  const top = Math.max(...steps.map((x) => x.pct));
  // À l'allure d'un long, l'effort est à peine plus haut que l'endurance : c'est son numéro (« 2/3 ») qui le dit
  const effort = (x: WorkoutStep) => x.pct === top && (top > 78 || /\d\s*\/\s*\d/.test(x.label ?? ''));
  const worksOf = (ss: WorkoutStep[]) => ss.flatMap((x, i) => (effort(x) ? [i] : []));
  const works = worksOf(steps);
  const n = works.length;
  const [from, to] = [works[0], works[n - 1]];
  const inside = (i: number) => n > 0 && i > from && i < to;
  // Rien que des blocs pareils séparés par du souple : les seuls dont on peut changer le nombre ou la durée
  const plain =
    n > 1 &&
    works.every((i) => steps[i].min === steps[from].min && steps[i].min >= 1 && !/^test/i.test(steps[i].label ?? '')) &&
    works.every((i, k) => !k || (i === works[k - 1] + 2 && steps[i - 1].pct < 78)) &&
    !steps.some((x, i) => i > to && x.pct >= 78);

  let out: WorkoutStep[];
  if (total(steps) > min) {
    let best: { work: number; out: WorkoutStep[]; full: number[] } | undefined;
    for (let reps = n; reps >= (plain ? 2 : n); reps--)
      for (const f of plain ? [1, 0.88, 0.75] : [1]) {
        // Une répétition retirée part avec la récup qui la précède
        const last = n ? works[reps - 1] : 0;
        const next = steps.filter((_, i) => !n || i <= last || i > to).map((x) => (effort(x) && plain ? { ...x, min: Math.max(1, Math.round(x.min * f)) } : { ...x }));
        const floor = next.map((x, i) => (i === 0 ? Math.min(x.min, 9) : inside(i) && i < last ? (plain && !effort(x) ? Math.ceil(x.min * 0.6) : x.min) : x.pct >= 78 || effort(x) ? x.min : Math.min(x.min, 5)));
        const work = total(next.filter(effort));
        if (floor.reduce((t, x) => t + x, 0) <= min + 0.001 && (!best || work > best.work)) best = { work, out: next.map((x, i) => ({ ...x, min: floor[i] })), full: next.map((x) => x.min) };
      }
    if (!best) return null;
    out = best.out;
    const full = best.full;
    const end = worksOf(out).at(-1) ?? 0;
    // Le temps qui reste revient d'abord aux récups, toutes pareilles, puis à l'échauffement, puis au reste du facile
    const rests = out.flatMap((x, i) => (plain && i > from && i < end && !effort(x) ? [i] : []));
    let left = min - total(out);
    while (rests.length && left >= rests.length && rests.every((i) => out[i].min + 1 <= full[i])) {
      for (const i of rests) out[i].min += 1;
      left -= rests.length;
    }
    const around = out.flatMap((_, i) => (i > 0 && i < out.length - 1 && (!n || i < from || i > end) ? [i] : []));
    for (const i of [0, ...around, out.length - 1]) {
      const more = Math.min(Math.max(0, left), full[i] - out[i].min);
      out[i].min += more;
      left -= more;
    }
    if (left > 0.001) out[0].min += left;
  } else {
    out = steps.map((x) => ({ ...x }));
    // Plus de temps : un tiers de répétitions en plus au maximum, le reste en endurance
    for (let more = plain ? Math.ceil(n / 3) : 0; more > 0 && total(out) + out[from].min + out[from + 1].min <= min; more--) out.splice(worksOf(out).at(-1)! + 1, 0, { ...out[from + 1] }, { ...out[from] });
    const left = min - total(out);
    const end = worksOf(out).at(-1) ?? -1;
    const rides = out.flatMap((x, i) => (i > 0 && i < out.length - 1 && x.pct < 78 && !effort(x) && (!n || i < from || i > end) ? [i] : [])).sort((a, b) => out[b].min - out[a].min);
    if (left <= 0.001) return out.map(relabel(out, effort, plain));
    if (rides.length && out[rides[0]].min >= 5) out[rides[0]].min += left;
    else if (left >= 10 && out.length > 1 && n) out.splice(out.length - 1, 0, { min: left, pct: Math.min(65, top), label: 'Endurance' });
    else {
      const easy = out.findIndex((x) => x.pct < 78 && !effort(x));
      if (easy < 0) return null;
      out[easy].min += left;
    }
  }
  return out.map(relabel(out, effort, plain));
}

/** « Seuil 2/3 » suit le nouveau nombre de répétitions */
function relabel(out: WorkoutStep[], effort: (x: WorkoutStep) => boolean, plain: boolean) {
  const count = out.filter(effort).length;
  let k = 0;
  return (x: WorkoutStep) => (plain && effort(x) && x.label ? { ...x, label: `${x.label.replace(/\s*\d+\s*\/\s*\d+/, '')} ${++k}/${count}` } : x);
}
