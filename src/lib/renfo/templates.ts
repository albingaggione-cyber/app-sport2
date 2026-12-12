// Séances types sans matériel, prêtes à lancer sans passer par le coach.
import { RenfoPlan } from '../types';

export interface RenfoTemplate {
  id: string;
  title: string;
  /** Ce que la séance travaille, en une ligne */
  summary: string;
  durationMin: number;
  plan: RenfoPlan;
}

const WARMUP = {
  name: 'Échauffement',
  rounds: 1,
  restRoundSec: 30,
  items: [
    { ex: 'montees_genoux', sec: 30, restSec: 10, rpe: 4 },
    { ex: 'balances_jambe', sec: 20, restSec: 10, rpe: 3 },
    { ex: 'moulinets_bras', sec: 30, restSec: 10, rpe: 3 },
    { ex: 'squat', reps: '10', restSec: 0, rpe: 4, note: 'Tranquille, pour chauffer les genoux.' },
  ],
};

export const RENFO_TEMPLATES: RenfoTemplate[] = [
  {
    id: 'jambes-gainage',
    title: 'Jambes et gainage',
    summary: 'Cuisses, fessiers, mollets, tronc · sans matériel',
    durationMin: 25,
    plan: {
      place: 'maison',
      blocks: [
        WARMUP,
        {
          name: 'Circuit',
          rounds: 3,
          restRoundSec: 90,
          items: [
            { ex: 'squat', sec: 40, restSec: 20, rpe: 6 },
            { ex: 'fente_arriere', sec: 40, restSec: 20, rpe: 6 },
            { ex: 'pont', sec: 40, restSec: 20, rpe: 5 },
            { ex: 'pompes', sec: 30, restSec: 20, rpe: 7, note: 'Genoux au sol dès que le corps ne reste plus droit.' },
            { ex: 'planche', sec: 45, restSec: 20, rpe: 6 },
            { ex: 'mollets', sec: 40, restSec: 0, rpe: 6 },
          ],
        },
      ],
    },
  },
  {
    id: 'prevention-course',
    title: 'Prévention course',
    summary: "Mollets, tendons d'Achille, arrière des cuisses, bassin · sans matériel",
    durationMin: 25,
    plan: {
      place: 'maison',
      blocks: [
        WARMUP,
        {
          name: 'Circuit',
          rounds: 2,
          restRoundSec: 90,
          items: [
            { ex: 'mollets_1j', reps: '12', restSec: 30, rpe: 6 },
            { ex: 'sdt_1j', reps: '8', restSec: 30, rpe: 6 },
            { ex: 'pont_1j', reps: '10', restSec: 30, rpe: 6 },
            { ex: 'planche_laterale', sec: 30, restSec: 20, rpe: 6 },
            { ex: 'bird_dog', reps: '10', restSec: 20, rpe: 5 },
            { ex: 'sauts_pointes', sec: 20, restSec: 0, rpe: 6, note: 'Petits rebonds rapides, sans forcer la hauteur.' },
          ],
        },
      ],
    },
  },
  {
    id: 'haut-nageur',
    title: 'Haut du corps du nageur',
    summary: 'Épaules, dos, bras, gainage · sans matériel',
    durationMin: 25,
    plan: {
      place: 'maison',
      blocks: [
        {
          name: 'Échauffement',
          rounds: 1,
          restRoundSec: 30,
          items: [
            { ex: 'moulinets_bras', sec: 40, restSec: 10, rpe: 3 },
            { ex: 'y_raise', reps: '10', restSec: 0, rpe: 3, note: 'Léger, pour réveiller les épaules.' },
          ],
        },
        {
          name: 'Circuit',
          rounds: 3,
          restRoundSec: 90,
          items: [
            { ex: 'pompes', sec: 30, restSec: 20, rpe: 7 },
            { ex: 'y_raise', reps: '12', restSec: 20, rpe: 6 },
            { ex: 'dips_chaise', reps: '10', restSec: 20, rpe: 7 },
            { ex: 'superman', reps: '10', restSec: 20, rpe: 6 },
            { ex: 'dead_bug', reps: '10', restSec: 20, rpe: 6 },
            { ex: 'hollow', sec: 30, restSec: 0, rpe: 7 },
          ],
        },
      ],
    },
  },
  {
    id: 'sauts-course',
    title: 'Sauts pour la course',
    summary: 'Mollets, chevilles, puissance des jambes · environ 85 sauts · sans matériel',
    durationMin: 18,
    plan: {
      place: 'maison',
      blocks: [
        WARMUP,
        {
          name: 'Rebonds',
          rounds: 2,
          restRoundSec: 60,
          items: [
            { ex: 'sauts_pointes', sec: 8, restSec: 30, rpe: 5, note: 'Rebonds courts et rapides, talons qui ne touchent pas le sol.' },
            { ex: 'sauts_ligne', sec: 6, restSec: 0, rpe: 5 },
          ],
        },
        {
          name: 'Puissance',
          rounds: 2,
          restRoundSec: 90,
          items: [
            { ex: 'squat_saute', reps: '5', restSec: 45, rpe: 7, note: 'Chaque saut au maximum, atterrissage silencieux.' },
            { ex: 'cloche_pied', reps: '5', restSec: 0, rpe: 6 },
          ],
        },
        {
          name: 'Tendons',
          rounds: 1,
          restRoundSec: 30,
          items: [
            { ex: 'mollets_1j', reps: '12', restSec: 30, rpe: 6, note: 'Descente lente : ça renforce le tendon d’Achille.' },
            { ex: 'pont_1j', reps: '10', restSec: 0, rpe: 5 },
          ],
        },
      ],
    },
  },
  {
    id: 'gainage-express',
    title: 'Gainage express',
    summary: 'Abdos, dos, fessiers, épaules · sans matériel',
    durationMin: 11,
    plan: {
      place: 'maison',
      blocks: [
        {
          name: 'Circuit',
          rounds: 2,
          restRoundSec: 45,
          items: [
            { ex: 'planche', sec: 30, restSec: 15, rpe: 6 },
            { ex: 'ours', sec: 30, restSec: 15, rpe: 6 },
            { ex: 'planche_inversee', sec: 25, restSec: 15, rpe: 6 },
            { ex: 'releve_jambes', reps: '8', restSec: 15, rpe: 6 },
            { ex: 'planche_laterale', sec: 20, restSec: 15, rpe: 6 },
            { ex: 'battements', sec: 30, restSec: 0, rpe: 5 },
          ],
        },
      ],
    },
  },
];
