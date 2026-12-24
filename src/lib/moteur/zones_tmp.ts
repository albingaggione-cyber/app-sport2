// TEMPORAIRE : en attendant les exports de disciplines/muscu.ts
import type { RenfoFree, RenfoPlan } from '../types';
import { fatigueOf, buildSteps } from '../renfo/plan';
import * as m from './disciplines/muscu';
import type { Content, Recipe, Zone } from './recette';
const x = m as unknown as Record<string, any>;
export const freeZones = (l: RenfoFree): Zone[] => (x.freeZones ? x.freeZones(l) : l === 'haut' ? ['haut'] : l === 'jambes' ? ['jambes'] : l === 'complet' ? ['jambes', 'haut'] : []);
export const solicits = (p: RenfoPlan): Zone[] => (x.solicits ? x.solicits(p) : fatigueOf(buildSteps(p)).flatMap((z) => (z === 'haut' ? ['haut'] : z === 'gainage' ? [] : ['jambes'])) as Zone[]);
export const freeSessions = (n: number, min: number, o: Partial<Recipe> & { theme?: string }): Content[] =>
  x.freeSessions ? x.freeSessions(n, min, o) : Array.from({ length: n }, (_, i) => ({ sport: 'strength', title: o.theme ?? ['Haut du corps, tirage', 'Gainage', 'Haut du corps, poussée'][i % 3], description: '', durationMin: min, intensity: 'moderate', libre: o.target ?? (i % 2 ? 'gainage' : 'haut') }));
