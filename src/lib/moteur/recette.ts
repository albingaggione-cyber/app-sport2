import type { Equip } from '../renfo/exercises';
import type { Phase, RenfoFree, Session, Sport } from '../types';
import type { Format } from './besoins';
import type { Quality } from './regles';

// Ce que toutes les disciplines partagent : la commande d'une séance (Recipe) et son résultat (Content).
// Chaque sport écrit ses séances dans son fichier (disciplines/) ; la semaine (semaine.ts) les met ensemble.

export type Content = Pick<Session, 'sport' | 'title' | 'description' | 'durationMin' | 'distanceKm' | 'intensity' | 'steps' | 'renfo' | 'libre'>;

/** Une partie du corps à épargner : gêne déjà vue avec un soignant ou le coach, ou simple envie de l'athlète */
export type Zone = 'jambes' | 'haut';

/** 0 débute dans ce sport, 1 régulier, 2 confirmé (assez de séances récentes, pas seulement un bon chrono) */
export type Level = 0 | 1 | 2;

export interface Recipe {
  sport: Sport;
  quality: Quality;
  min: number;
  /** Semaines de charge déjà faites dans cette phase, à partir de 0 : la séance grossit un peu à chaque fois */
  week: number;
  /** Semaines depuis un point fixe, jamais remises à zéro : sert à faire tourner les formes de séance */
  turn?: number;
  level?: Level;
  age?: number;
  phase?: Phase;
  /** Course proche : efforts plus longs */
  specific?: boolean;
  /** La course préparée */
  event?: Format;
  /** Allure de course visée, en % de VMA (chrono visé) ; sinon celle d'usage pour ce format */
  racePct?: number;
  /** Natation : secondes au 100 m à gagner pour atteindre le 400 m visé, quand c'est à portée */
  swimAim?: number;
  /** La semaine de la course */
  raceWeek?: boolean;
  /** Version plus douce : moins d'allure, moins de répétitions */
  soft?: boolean;
  /** Éducatifs vus dans les séances du club (natation) */
  drills?: string[];
  /** Deuxième séance du même type dans la semaine : contenu différent */
  second?: boolean;
  /** Titres des séances de ce sport ces deux dernières semaines, la plus récente d'abord : ne pas resservir la même forme */
  recent?: string[];
  /** Il nage : le renfo du nageur sert (par défaut) */
  swims?: boolean;
  /** Au ressenti, sans regarder sa montre : fartlek, lignes droites */
  play?: boolean;
  /** Natation, débutant : la prochaine distance à tenir d'une traite, en mètres */
  swimNext?: number;
  /** Nages longues déjà faites ces deux derniers mois : la forme tourne là-dessus, pas sur la semaine */
  longs?: number;
  /** Première séance de ce type depuis des semaines : la version d'entrée */
  first?: boolean;
  /** Moins de quatre courses par semaine : pas d'efforts à récup très courte */
  fewRuns?: boolean;
  /** Côtes longues, au même effort qu'un seuil */
  longHills?: boolean;
  /** Il a accès à une salle de sport ce jour-là */
  gym?: boolean;
  /** Matériel de renfo à la maison */
  equip?: Equip[];
  /** Aucun renfo depuis des semaines : deux tours au lieu de trois */
  newToStrength?: boolean;
  /** Parties du corps à épargner */
  spare?: Zone[];
  /** Renfo : la partie du corps voulue ; sinon la discipline choisit selon la phase et la semaine */
  target?: RenfoFree;
  /** Renfo : ses mots, « dos », « pecs »… */
  theme?: string;
  /** Sur tapis ou home trainer */
  indoor?: boolean;
}

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export const round = (x: number, to: number) => Math.round(x / to) * to;
