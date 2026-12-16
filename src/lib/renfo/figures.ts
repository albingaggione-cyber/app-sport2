// Les positions du mannequin pour chaque exercice de la bibliothèque.
// Repères : debout, hanche à [0, 91.5] et chevilles à y = 6 ; buste 0 = droit, 90 = penché à l'horizontale.
// Bras et jambes en fk : 0 = vers le bas, 90 = vers l'avant, 180 = vers le haut, -90 = vers l'arrière.
import type { Figure, LimbSpec, Pose } from './mannequin';

const standLegs = { legN: { ik: [2, 6], pref: [1, 0] } as LimbSpec, legF: { ik: [-1, 6], pref: [1, 0] } as LimbSpec };
const STAND: Pose = { hip: [0, 91.5], torso: 1, ...standLegs, armN: { fk: [6, 10] }, armF: { fk: [2, 6] } };

/** Position de pompe (bras tendus) et planche sur les avant-bras, reprises par plusieurs exos */
const PUSHUP_TOP: Pose = {
  hip: [78.9, 43.1],
  torso: 66,
  head: 4,
  legN: { ik: [0, 8], pref: [0, -1], toe: [10, 1] },
  legF: { ik: [-1, 8], pref: [0, -1], toe: [9, 1] },
  armN: { ik: [124, 4], pref: [-1, 0.4] },
  armF: { ik: [121, 4], pref: [-1, 0.4] },
};
const PLANK: Pose = {
  hip: [84.8, 24.7],
  torso: 79,
  head: 2,
  legN: { ik: [0, 8], pref: [0, -1], toe: [10, 1] },
  legF: { ik: [-1, 8], pref: [0, -1], toe: [9, 1] },
  armN: { fk: [0, 90] },
  armF: { fk: [-3, 90] },
};
const BACK: Pose = {
  hip: [0, 10],
  torso: -90,
  legN: { ik: [46, 6], pref: [0, 1] },
  legF: { ik: [43, 6], pref: [0, 1] },
  armN: { fk: [86, 88] },
  armF: { fk: [86, 88] },
};
const FOURS: Pose = {
  hip: [0, 48],
  torso: 74,
  head: 6,
  legN: { fk: [0, -90], toeDir: -100 },
  legF: { fk: [-2, -90], toeDir: -100 },
  armN: { fk: [0, 0] },
  armF: { fk: [-2, -2] },
};
const PRONE: Pose = {
  hip: [0, 9],
  torso: 90,
  head: 4,
  legN: { fk: [-88, -88], toeDir: -170 },
  legF: { fk: [-89, -89], toeDir: -170 },
  armN: { fk: [91, 91] },
  armF: { fk: [92, 92] },
};
const LUNGE_N: Pose = {
  hip: [-30, 52],
  torso: 8,
  legN: { ik: [3, 6], pref: [1, 0] },
  legF: { ik: [-76, 13], pref: [0, -1], toe: [-64, 4] },
  armN: { fk: [14, 30] },
  armF: { fk: [-10, 6] },
};
const HINGE = { hip: [-16, 86] as [number, number], ...standLegs };

export const FIGURES: Record<string, Figure> = {
  // ---------- Jambes ----------
  squat: {
    hot: ['cuisses', 'fessiers'],
    tempo: [2, 0.3, 1, 0.5],
    A: { hip: [-1, 91.5], torso: 2, ...standLegs, armN: { fk: [8, 12] }, armF: { fk: [4, 8] } },
    B: { hip: [-26, 50], torso: 42, head: -22, ...standLegs, armN: { fk: [88, 92] }, armF: { fk: [84, 88] } },
  },
  fente_arriere: {
    hot: ['cuisses', 'fessiers'],
    tempo: [1.6, 0.4, 1.2, 0.5],
    A: { hip: [-1, 91.5], torso: 2, legN: { ik: [3, 6], pref: [1, 0] }, legF: { ik: [-1, 6], pref: [1, 0] }, armN: { fk: [10, 25] }, armF: { fk: [-6, 10] } },
    B: LUNGE_N,
  },
  squat_bulgare: {
    hot: ['cuisses', 'fessiers'],
    tempo: [2, 0.3, 1, 0.5],
    props: [{ kind: 'box', x: -84, w: 30, h: 40 }],
    A: { hip: [-10, 86], torso: 8, legN: { ik: [24, 6], pref: [1, 0] }, legF: { ik: [-62, 47], pref: [0, -1], toe: [-74, 42] }, armN: { fk: [8, 14] }, armF: { fk: [2, 8] } },
    B: { hip: [-20, 52], torso: 20, legN: { ik: [24, 6], pref: [1, 0] }, legF: { ik: [-62, 47], pref: [0, -1], toe: [-74, 42] }, armN: { fk: [24, 40] }, armF: { fk: [16, 30] } },
  },
  step_up: {
    hot: ['cuisses', 'fessiers'],
    tempo: [1.2, 0.4, 2, 0.4],
    props: [{ kind: 'box', x: 16, w: 46, h: 32 }],
    A: { hip: [-2, 90], torso: 14, legN: { ik: [30, 38], pref: [1, 0] }, legF: { ik: [-4, 6], pref: [1, 0] }, armN: { fk: [10, 20] }, armF: { fk: [-4, 6] } },
    B: { hip: [26, 121], torso: 4, legN: { ik: [30, 38], pref: [1, 0] }, legF: { ik: [16, 46], pref: [1, 0], toeDir: 60 }, armN: { fk: [4, 10] }, armF: { fk: [0, 6] } },
  },
  chaise: {
    hot: ['cuisses'],
    tempo: [2.5, 0, 2.5, 0],
    still: true,
    props: [{ kind: 'wall', x: -12 }],
    A: { hip: [0, 47], torso: 0, legN: { ik: [46, 6], pref: [1, 0] }, legF: { ik: [43, 6], pref: [1, 0] }, armN: { fk: [2, 4] }, armF: { fk: [0, 2] } },
    B: { hip: [0, 46], torso: 0, legN: { ik: [46, 6], pref: [1, 0] }, legF: { ik: [43, 6], pref: [1, 0] }, armN: { fk: [2, 4] }, armF: { fk: [0, 2] } },
  },
  pont: {
    hot: ['fessiers', 'cuisses'],
    tempo: [1, 1, 2, 0.4],
    A: BACK,
    B: { ...BACK, hip: [-4, 42], torso: -125, head: 35, armN: { fk: [84, 88] }, armF: { fk: [84, 88] } },
  },
  pont_1j: {
    hot: ['fessiers', 'cuisses'],
    tempo: [1, 1, 2, 0.4],
    A: { ...BACK, legF: { fk: [132, 132] } },
    B: { ...BACK, hip: [-4, 42], torso: -125, head: 35, legF: { fk: [100, 100] }, armN: { fk: [84, 88] }, armF: { fk: [84, 88] } },
  },
  sdt_1j: {
    hot: ['cuisses', 'fessiers'],
    tempo: [2, 0.4, 1, 0.5],
    A: { hip: [0, 91.5], torso: 1, legN: { ik: [2, 6], pref: [1, 0] }, legF: { ik: [-10, 10], pref: [1, 0], toeDir: 120 }, armN: { fk: [3, 3] }, armF: { fk: [0, 0] } },
    B: { hip: [-4, 87], torso: 82, legN: { ik: [2, 6], pref: [1, 0] }, legF: { fk: [-84, -84], toeDir: -10 }, armN: { fk: [2, 2] }, armF: { fk: [0, 0] } },
  },
  mollets: {
    hot: ['mollets'],
    tempo: [1, 1, 2, 0.4],
    A: { hip: [0, 91.5], torso: 1, legN: { ik: [1, 6], pref: [1, 0], toe: [14, 4] }, legF: { ik: [-2, 6], pref: [1, 0], toe: [11, 4] }, armN: { fk: [6, 10] }, armF: { fk: [2, 6] } },
    B: { hip: [4, 101.5], torso: 1, legN: { ik: [5, 16], pref: [1, 0], toe: [14, 4] }, legF: { ik: [2, 16], pref: [1, 0], toe: [11, 4] }, armN: { fk: [6, 10] }, armF: { fk: [2, 6] } },
  },
  mollets_1j: {
    hot: ['mollets'],
    tempo: [3, 0.3, 1, 1],
    props: [{ kind: 'box', x: 2, w: 40, h: 22 }],
    A: { hip: [-2, 106], torso: 1, legN: { ik: [-1, 22], pref: [1, 0], toe: [13, 26] }, legF: { fk: [-12, -80], toeDir: -100 }, armN: { fk: [6, 10] }, armF: { fk: [2, 6] } },
    B: { hip: [4, 122], torso: 1, legN: { ik: [4, 38], pref: [1, 0], toe: [13, 26] }, legF: { fk: [-12, -80], toeDir: -100 }, armN: { fk: [6, 10] }, armF: { fk: [2, 6] } },
  },
  nordic: {
    hot: ['cuisses'],
    tempo: [4, 0.2, 2, 1],
    A: { hip: [0, 48], torso: 0, legN: { fk: [0, -90], toeDir: -100 }, legF: { fk: [-2, -90], toeDir: -100 }, armN: { fk: [20, 150] }, armF: { fk: [18, 148] } },
    B: { hip: [30, 36], torso: 43, head: -6, legN: { fk: [43, -90], toeDir: -100 }, legF: { fk: [41, -90], toeDir: -100 }, armN: { fk: [70, 100] }, armF: { fk: [68, 98] } },
  },
  squat_goblet: {
    hot: ['cuisses', 'fessiers'],
    tempo: [2, 0.3, 1, 0.5],
    props: [{ kind: 'weight', hand: 'N', type: 'db' }],
    A: { hip: [-1, 91.5], torso: 2, legN: { ik: [4, 6], pref: [1, 0] }, legF: { ik: [-1, 6], pref: [1, 0] }, armN: { fk: [14, 168] }, armF: { fk: [12, 166] } },
    B: { hip: [-24, 48], torso: 32, head: -16, legN: { ik: [4, 6], pref: [1, 0] }, legF: { ik: [-1, 6], pref: [1, 0] }, armN: { fk: [40, 175] }, armF: { fk: [38, 173] } },
  },
  sdt_roumain: {
    hot: ['cuisses', 'fessiers'],
    tempo: [2, 0.3, 1, 0.5],
    props: [{ kind: 'weight', hand: 'both', type: 'db' }],
    A: { hip: [0, 91.5], torso: 1, ...standLegs, armN: { fk: [6, 6] }, armF: { fk: [4, 4] } },
    B: { ...HINGE, torso: 72, armN: { fk: [6, 6] }, armF: { fk: [4, 4] } },
  },
  kb_swing: {
    hot: ['fessiers', 'cuisses'],
    tempo: [0.6, 0.15, 0.6, 0.15],
    props: [{ kind: 'weight', hand: 'N', type: 'kb' }],
    A: { hip: [-18, 80], torso: 66, legN: { ik: [8, 6], pref: [1, 0] }, legF: { ik: [5, 6], pref: [1, 0] }, armN: { fk: [-22, -26] }, armF: { fk: [-24, -28] } },
    B: { hip: [0, 91.5], torso: -4, legN: { ik: [8, 6], pref: [1, 0] }, legF: { ik: [5, 6], pref: [1, 0] }, armN: { fk: [92, 92] }, armF: { fk: [90, 90] } },
  },
  presse: {
    hot: ['cuisses', 'fessiers'],
    tempo: [2, 0.2, 1, 0.5],
    props: [{ kind: 'box', x: -50, w: 60, h: 22 }, { kind: 'plate' }],
    A: { hip: [0, 32], torso: -58, head: 20, legN: { ik: [36, 66], pref: [0, 1], toeDir: 135 }, legF: { ik: [34, 64], pref: [0, 1], toeDir: 135 }, armN: { fk: [12, 60] }, armF: { fk: [10, 58] } },
    B: { hip: [0, 32], torso: -58, head: 20, legN: { ik: [58, 92], pref: [0, 1], toeDir: 135 }, legF: { ik: [56, 90], pref: [0, 1], toeDir: 135 }, armN: { fk: [12, 60] }, armF: { fk: [10, 58] } },
  },

  hip_thrust: {
    hot: ['fessiers', 'cuisses'],
    tempo: [1, 1, 2, 0.4],
    props: [{ kind: 'box', x: -80, w: 40, h: 36 }],
    A: { hip: [-2, 15], torso: -56, head: 30, legN: { ik: [44, 6], pref: [0, 1] }, legF: { ik: [41, 6], pref: [0, 1] }, armN: { fk: [-60, -80] }, armF: { fk: [-62, -82] } },
    B: { hip: [7, 46], torso: -90, head: 40, legN: { ik: [44, 6], pref: [0, 1] }, legF: { ik: [41, 6], pref: [0, 1] }, armN: { fk: [-80, -90] }, armF: { fk: [-82, -92] } },
  },
  squat_barre: {
    hot: ['cuisses', 'fessiers', 'tronc'],
    tempo: [2, 0.3, 1, 0.5],
    props: [{ kind: 'weight', hand: 'N', type: 'disc' }],
    A: { hip: [-1, 91.5], torso: 2, ...standLegs, armN: { fk: [-60, 135] }, armF: { fk: [-62, 133] } },
    B: { hip: [-26, 50], torso: 42, head: -24, ...standLegs, armN: { fk: [-100, 95] }, armF: { fk: [-102, 93] } },
  },

  // ---------- Pliométrie ----------
  squat_saute: {
    hot: ['cuisses', 'fessiers', 'mollets'],
    tempo: [0.35, 0.15, 0.35, 0.45],
    A: { hip: [-14, 70], torso: 28, head: -10, ...standLegs, armN: { fk: [-35, -25] }, armF: { fk: [-38, -28] } },
    B: { hip: [0, 110], torso: 0, legN: { ik: [2, 26], pref: [1, 0], toeDir: 30 }, legF: { ik: [-1, 26], pref: [1, 0], toeDir: 30 }, armN: { fk: [165, 170] }, armF: { fk: [162, 168] } },
  },
  fentes_sautees: {
    hot: ['cuisses', 'fessiers'],
    tempo: [0.5, 0.3, 0.5, 0.3],
    jump: 26,
    A: { ...LUNGE_N, armN: { fk: [-25, 0] }, armF: { fk: [35, 70] } },
    B: { ...LUNGE_N, legN: { ik: [-76, 13], pref: [0, -1], toe: [-64, 4] }, legF: { ik: [3, 6], pref: [1, 0] }, armN: { fk: [35, 70] }, armF: { fk: [-25, 0] } },
  },
  sauts_pointes: {
    hot: ['mollets'],
    tempo: [0.18, 0.04, 0.18, 0.04],
    A: { hip: [0, 93], torso: 1, legN: { ik: [1, 8], pref: [1, 0], toe: [14, 3] }, legF: { ik: [-2, 8], pref: [1, 0], toe: [11, 3] }, armN: { fk: [-8, 60] }, armF: { fk: [-10, 58] } },
    B: { hip: [0, 104], torso: 1, legN: { ik: [1, 19], pref: [1, 0], toeDir: 30 }, legF: { ik: [-2, 19], pref: [1, 0], toeDir: 30 }, armN: { fk: [-8, 60] }, armF: { fk: [-10, 58] } },
  },
  montees_genoux: {
    hot: ['cuisses'],
    tempo: [0.32, 0, 0.32, 0],
    A: { hip: [0, 93], torso: 2, legN: { fk: [92, 14], toeDir: 60 }, legF: { fk: [2, 0], toeDir: 70 }, armN: { fk: [-35, 55] }, armF: { fk: [35, 125] } },
    B: { hip: [0, 93], torso: 2, legN: { fk: [2, 0], toeDir: 70 }, legF: { fk: [92, 14], toeDir: 60 }, armN: { fk: [35, 125] }, armF: { fk: [-35, 55] } },
  },

  box_jump: {
    hot: ['cuisses', 'fessiers', 'mollets'],
    tempo: [0.5, 0.9, 0, 0.9],
    jump: 26,
    props: [{ kind: 'box', x: 30, w: 50, h: 36 }],
    A: { hip: [-14, 70], torso: 28, head: -10, ...standLegs, armN: { fk: [-35, -25] }, armF: { fk: [-38, -28] } },
    B: { hip: [36, 104], torso: 26, head: -10, legN: { ik: [54, 42], pref: [1, 0] }, legF: { ik: [51, 42], pref: [1, 0] }, armN: { fk: [70, 85] }, armF: { fk: [66, 82] } },
  },
  reception_contrebas: {
    hot: ['cuisses', 'fessiers'],
    tempo: [0.45, 1.4, 0, 1],
    jump: 6,
    props: [{ kind: 'box', x: -76, w: 50, h: 32 }],
    A: { hip: [-46, 123.5], torso: 1, legN: { ik: [-43, 38], pref: [1, 0] }, legF: { ik: [-46, 38], pref: [1, 0] }, armN: { fk: [6, 10] }, armF: { fk: [2, 6] } },
    B: { hip: [6, 64], torso: 32, head: -12, legN: { ik: [22, 6], pref: [1, 0] }, legF: { ik: [19, 6], pref: [1, 0] }, armN: { fk: [50, 70] }, armF: { fk: [46, 66] } },
  },
  sauts_ligne: {
    hot: ['mollets'],
    tempo: [0.24, 0.05, 0.24, 0.05],
    jump: 10,
    props: [{ kind: 'box', x: -2, w: 4, h: 3 }],
    A: { hip: [-12, 90], torso: 6, legN: { ik: [-10, 8], pref: [1, 0], toeDir: 105 }, legF: { ik: [-13, 8], pref: [1, 0], toeDir: 105 }, armN: { fk: [10, 80] }, armF: { fk: [6, 76] } },
    B: { hip: [12, 90], torso: 6, legN: { ik: [14, 8], pref: [1, 0], toeDir: 105 }, legF: { ik: [11, 8], pref: [1, 0], toeDir: 105 }, armN: { fk: [10, 80] }, armF: { fk: [6, 76] } },
  },
  cloche_pied: {
    hot: ['mollets', 'cuisses'],
    tempo: [0.3, 0.05, 0.3, 0.15],
    jump: 16,
    A: { hip: [0, 84], torso: 12, legN: { ik: [4, 6], pref: [1, 0] }, legF: { fk: [-20, -100], toeDir: -110 }, armN: { fk: [-30, 40] }, armF: { fk: [30, 110] } },
    B: { hip: [0, 90], torso: 8, legN: { ik: [3, 7], pref: [1, 0], toeDir: 110 }, legF: { fk: [-10, -95], toeDir: -110 }, armN: { fk: [30, 110] }, armF: { fk: [-30, 40] } },
  },
  saut_longueur: {
    hot: ['fessiers', 'cuisses', 'mollets'],
    tempo: [0.55, 0.9, 0, 0.9],
    jump: 24,
    A: { hip: [-16, 72], torso: 40, head: -14, ...standLegs, armN: { fk: [-50, -40] }, armF: { fk: [-54, -44] } },
    B: { hip: [62, 64], torso: 36, head: -12, legN: { ik: [82, 6], pref: [1, 0] }, legF: { ik: [79, 6], pref: [1, 0] }, armN: { fk: [70, 85] }, armF: { fk: [66, 82] } },
  },
  foulees_bondissantes: {
    hot: ['fessiers', 'cuisses', 'mollets'],
    tempo: [0.38, 0.06, 0.38, 0.06],
    A: { hip: [0, 98], torso: 8, legN: { fk: [62, 8], toeDir: 85 }, legF: { fk: [-28, -48], toeDir: -20 }, armN: { fk: [-40, 40] }, armF: { fk: [50, 130] } },
    B: { hip: [0, 98], torso: 8, legN: { fk: [-28, -48], toeDir: -20 }, legF: { fk: [62, 8], toeDir: 85 }, armN: { fk: [50, 130] }, armF: { fk: [-40, 40] } },
  },
  sauts_groupes: {
    hot: ['cuisses', 'fessiers', 'tronc'],
    tempo: [0.35, 0.12, 0.35, 0.4],
    A: { hip: [-14, 70], torso: 28, head: -10, ...standLegs, armN: { fk: [-35, -25] }, armF: { fk: [-38, -28] } },
    B: { hip: [0, 122], torso: 10, legN: { fk: [104, 0], toeDir: 70 }, legF: { fk: [100, -4], toeDir: 70 }, armN: { fk: [70, 100] }, armF: { fk: [66, 96] } },
  },

  // ---------- Gainage ----------
  planche: {
    hot: ['tronc', 'epaules'],
    tempo: [2.5, 0, 2.5, 0],
    still: true,
    A: PLANK,
    B: { ...PLANK, hip: [84.7, 25.9] },
  },
  planche_laterale: {
    hot: ['tronc'],
    tempo: [2.5, 0, 2.5, 0],
    still: true,
    A: { ...PLANK, hip: [84.2, 23.7], torso: 78, armF: { fk: [178, 178] } },
    B: { ...PLANK, hip: [84.2, 25.5], torso: 77, armF: { fk: [178, 178] } },
  },
  dead_bug: {
    hot: ['tronc'],
    tempo: [2, 0.5, 2, 0.5],
    A: { hip: [0, 10], torso: -90, legN: { fk: [178, 90], toeDir: 100 }, legF: { fk: [176, 90], toeDir: 100 }, armN: { fk: [180, 180] }, armF: { fk: [178, 178] } },
    B: { hip: [0, 10], torso: -90, legN: { fk: [178, 90], toeDir: 100 }, legF: { fk: [96, 96], toeDir: 150 }, armN: { fk: [266, 266] }, armF: { fk: [178, 178] } },
  },
  bird_dog: {
    hot: ['tronc', 'fessiers'],
    tempo: [2, 1, 2, 0.5],
    A: FOURS,
    B: { ...FOURS, armN: { fk: [100, 100] }, legF: { fk: [-92, -92], toeDir: -170 } },
  },
  superman: {
    hot: ['tronc', 'fessiers'],
    tempo: [1, 2, 1, 0.6],
    A: PRONE,
    B: { ...PRONE, torso: 82, head: -4, legN: { fk: [-100, -100], toeDir: -175 }, legF: { fk: [-101, -101], toeDir: -175 }, armN: { fk: [104, 104] }, armF: { fk: [105, 105] } },
  },
  mountain_climbers: {
    hot: ['tronc', 'cuisses'],
    tempo: [0.3, 0, 0.3, 0],
    A: { ...PUSHUP_TOP, legN: { fk: [40, -40], toeDir: 30 }, legF: { fk: [-66, -66], toeDir: 55 } },
    B: { ...PUSHUP_TOP, legN: { fk: [-66, -66], toeDir: 55 }, legF: { fk: [40, -40], toeDir: 30 } },
  },
  hollow: {
    hot: ['tronc'],
    tempo: [2.5, 0, 2.5, 0],
    still: true,
    A: { hip: [0, 12], torso: -78, head: 14, legN: { fk: [101, 101], toeDir: 150 }, legF: { fk: [102, 102], toeDir: 150 }, armN: { fk: [-102, -102] }, armF: { fk: [-103, -103] } },
    B: { hip: [0, 12], torso: -77, head: 14, legN: { fk: [99, 99], toeDir: 150 }, legF: { fk: [100, 100], toeDir: 150 }, armN: { fk: [-100, -100] }, armF: { fk: [-101, -101] } },
  },

  planche_dynamique: {
    hot: ['tronc', 'epaules', 'bras'],
    tempo: [1.2, 0.3, 1.2, 0.3],
    A: { ...PLANK, armN: { ik: [163.8, 4.6], pref: [0, -1] }, armF: { ik: [160.8, 4.6], pref: [0, -1] } },
    B: PUSHUP_TOP,
  },
  ours: {
    hot: ['tronc', 'cuisses', 'epaules'],
    tempo: [2.5, 0, 2.5, 0],
    still: true,
    A: { hip: [0, 52], torso: 76, head: 6, legN: { ik: [-34, 12], pref: [1, -1], toe: [-22, 2] }, legF: { ik: [-36, 12], pref: [1, -1], toe: [-24, 2] }, armN: { fk: [2, 2] }, armF: { fk: [0, 0] } },
    B: { hip: [0, 53], torso: 76, head: 6, legN: { ik: [-34, 12], pref: [1, -1], toe: [-22, 2] }, legF: { ik: [-36, 12], pref: [1, -1], toe: [-24, 2] }, armN: { fk: [2, 2] }, armF: { fk: [0, 0] } },
  },
  planche_inversee: {
    hot: ['fessiers', 'tronc'],
    tempo: [2.5, 0, 2.5, 0],
    still: true,
    A: { hip: [0, 40], torso: -69, head: 12, legN: { ik: [80, 9], pref: [0, 1], toeDir: 160 }, legF: { ik: [77, 9], pref: [0, 1], toeDir: 160 }, armN: { fk: [-8, -8] }, armF: { fk: [-10, -10] } },
    B: { hip: [0, 41.5], torso: -70, head: 12, legN: { ik: [80, 9], pref: [0, 1], toeDir: 160 }, legF: { ik: [77, 9], pref: [0, 1], toeDir: 160 }, armN: { fk: [-8, -8] }, armF: { fk: [-10, -10] } },
  },
  releve_jambes: {
    hot: ['tronc'],
    tempo: [3, 0.3, 1.5, 0.6],
    A: { ...BACK, legN: { fk: [180, 180], toeDir: 200 }, legF: { fk: [178, 178], toeDir: 198 } },
    B: { ...BACK, legN: { fk: [100, 100], toeDir: 150 }, legF: { fk: [98, 98], toeDir: 148 } },
  },
  rollout_ballon: {
    hot: ['tronc', 'epaules'],
    tempo: [2, 0.5, 2, 0.5],
    props: [{ kind: 'ball', r: 30 }],
    A: { hip: [0, 48], torso: 27, head: 4, legN: { fk: [0, -90], toeDir: -100 }, legF: { fk: [-2, -90], toeDir: -100 }, armN: { fk: [0, 90] }, armF: { fk: [-2, 88] } },
    B: { hip: [22, 42], torso: 62, head: 4, legN: { fk: [-30, -90], toeDir: -100 }, legF: { fk: [-32, -90], toeDir: -100 }, armN: { fk: [85, 90] }, armF: { fk: [83, 88] } },
  },

  // ---------- Haut du corps ----------
  pompes: {
    hot: ['tronc', 'bras'],
    tempo: [2, 0.2, 1, 0.5],
    A: PUSHUP_TOP,
    B: { ...PUSHUP_TOP, hip: [85.5, 19.7], torso: 82, armN: { ik: [124, 4], pref: [-1, 0.6] }, armF: { ik: [121, 4], pref: [-1, 0.6] } },
  },
  dips_chaise: {
    hot: ['bras'],
    tempo: [2, 0.2, 1, 0.5],
    props: [{ kind: 'box', x: -48, w: 42, h: 40 }],
    A: { hip: [6, 48], torso: 0, legN: { ik: [60, 6], pref: [0, 1] }, legF: { ik: [57, 6], pref: [0, 1] }, armN: { ik: [-8, 44], pref: [-1, 0] }, armF: { ik: [-10, 44], pref: [-1, 0] } },
    B: { hip: [6, 22], torso: 0, legN: { ik: [60, 6], pref: [0, 1] }, legF: { ik: [57, 6], pref: [0, 1] }, armN: { ik: [-8, 44], pref: [-1, 0] }, armF: { ik: [-10, 44], pref: [-1, 0] } },
  },
  tirage_elastique: {
    hot: ['bras', 'tronc'],
    tempo: [1, 1, 2, 0.4],
    props: [{ kind: 'band', anchor: [118, 140], hand: 'both' }],
    A: { hip: [0, 90], torso: 0, ...standLegs, armN: { fk: [88, 88] }, armF: { fk: [87, 87] } },
    B: { hip: [0, 90], torso: 0, ...standLegs, armN: { fk: [-35, 78] }, armF: { fk: [-36, 77] } },
  },
  y_raise: {
    hot: ['epaules'],
    tempo: [2, 1, 2, 0.5],
    A: { ...HINGE, torso: 58, armN: { fk: [4, 4] }, armF: { fk: [2, 2] } },
    B: { ...HINGE, torso: 58, armN: { fk: [124, 124] }, armF: { fk: [122, 122] } },
  },
  nage_elastique: {
    hot: ['bras', 'tronc'],
    tempo: [1, 0.2, 2, 0.3],
    props: [{ kind: 'band', anchor: [150, 130], hand: 'both' }],
    A: { ...HINGE, hip: [-14, 86], torso: 75, armN: { fk: [106, 106] }, armF: { fk: [105, 105] } },
    B: { ...HINGE, hip: [-14, 86], torso: 75, armN: { fk: [-28, -28] }, armF: { fk: [-27, -27] } },
  },
  tractions: {
    hot: ['bras', 'tronc'],
    tempo: [1, 0.4, 2.5, 0.6],
    noGround: true,
    props: [{ kind: 'bar', x: 10, y: 200 }],
    A: { hip: [6, 92], torso: 2, legN: { fk: [-4, -40], toeDir: 20 }, legF: { fk: [-6, -44], toeDir: 20 }, armN: { ik: [11, 200], pref: [0.4, -1] }, armF: { ik: [9, 200], pref: [0.4, -1] } },
    B: { hip: [2, 137], torso: 2, legN: { fk: [-4, -40], toeDir: 20 }, legF: { fk: [-6, -44], toeDir: 20 }, armN: { ik: [11, 200], pref: [0.4, -1] }, armF: { ik: [9, 200], pref: [0.4, -1] } },
  },
  rowing_haltere: {
    hot: ['bras', 'tronc'],
    tempo: [1, 1, 2, 0.4],
    props: [
      { kind: 'box', x: 40, w: 36, h: 38 },
      { kind: 'weight', hand: 'N', type: 'db' },
    ],
    A: { hip: [0, 84], torso: 74, head: 6, legN: { ik: [18, 6], pref: [1, 0] }, legF: { ik: [-28, 6], pref: [1, 0] }, armN: { fk: [2, 2] }, armF: { ik: [58, 42], pref: [-1, 0] } },
    B: { hip: [0, 84], torso: 74, head: 6, legN: { ik: [18, 6], pref: [1, 0] }, legF: { ik: [-28, 6], pref: [1, 0] }, armN: { fk: [-100, -8] }, armF: { ik: [58, 42], pref: [-1, 0] } },
  },
  developpe_epaules: {
    hot: ['epaules', 'bras'],
    tempo: [1, 0.3, 2, 0.4],
    props: [{ kind: 'weight', hand: 'both', type: 'db' }],
    A: { hip: [0, 91.5], torso: 0, ...standLegs, armN: { fk: [20, 170] }, armF: { fk: [18, 168] } },
    B: { hip: [0, 91.5], torso: 0, ...standLegs, armN: { fk: [176, 178] }, armF: { fk: [174, 176] } },
  },
  tirage_vertical: {
    hot: ['bras', 'tronc'],
    tempo: [1, 0.4, 2, 0.4],
    props: [
      { kind: 'box', x: -24, w: 44, h: 44 },
      { kind: 'weight', hand: 'N', type: 'bar' },
    ],
    A: { hip: [0, 55], torso: -4, legN: { ik: [46, 6], pref: [1, 0] }, legF: { ik: [43, 6], pref: [1, 0] }, armN: { fk: [172, 176] }, armF: { fk: [170, 174] } },
    B: { hip: [0, 55], torso: -10, legN: { ik: [46, 6], pref: [1, 0] }, legF: { ik: [43, 6], pref: [1, 0] }, armN: { fk: [-22, 162] }, armF: { fk: [-24, 160] } },
  },

  // ---------- Spécial natation ----------
  tirage_bras_tendus: {
    hot: ['bras', 'tronc'],
    tempo: [1, 0.3, 2, 0.3],
    props: [{ kind: 'band', anchor: [110, 196], hand: 'both' }],
    A: { hip: [-4, 90], torso: 14, ...standLegs, armN: { fk: [140, 140] }, armF: { fk: [138, 138] } },
    B: { hip: [-4, 90], torso: 14, ...standLegs, armN: { fk: [-6, -6] }, armF: { fk: [-8, -8] } },
  },
  coude_haut: {
    hot: ['epaules', 'bras'],
    tempo: [1, 0.3, 2, 0.3],
    props: [{ kind: 'band', anchor: [160, 128], hand: 'both' }],
    A: { ...HINGE, hip: [-14, 86], torso: 75, armN: { fk: [104, 104] }, armF: { fk: [103, 103] } },
    B: { ...HINGE, hip: [-14, 86], torso: 75, armN: { fk: [100, 12] }, armF: { fk: [99, 11] } },
  },
  pullover: {
    hot: ['bras', 'tronc'],
    tempo: [2, 0.3, 1, 0.5],
    props: [{ kind: 'weight', hand: 'N', type: 'db' }],
    A: { ...BACK, armN: { fk: [180, 180] }, armF: { fk: [178, 178] } },
    B: { ...BACK, armN: { fk: [262, 262] }, armF: { fk: [260, 260] } },
  },
  rowing_table: {
    hot: ['bras', 'tronc'],
    tempo: [1, 0.4, 2, 0.4],
    props: [{ kind: 'bar', x: 0, y: 74 }],
    A: { hip: [51.8, 12.2], torso: -85.8, head: 6, legN: { ik: [137, 6], pref: [0, 1], toeDir: 170 }, legF: { ik: [134, 6], pref: [0, 1], toeDir: 170 }, armN: { ik: [1, 73], pref: [0.3, -1] }, armF: { ik: [-1, 73], pref: [0.3, -1] } },
    B: { hip: [59.1, 40.8], torso: -65.9, head: 6, legN: { ik: [137, 6], pref: [0, 1], toeDir: 170 }, legF: { ik: [134, 6], pref: [0, 1], toeDir: 170 }, armN: { ik: [1, 73], pref: [0.3, -1] }, armF: { ik: [-1, 73], pref: [0.3, -1] } },
  },
  battements: {
    hot: ['fessiers', 'tronc'],
    tempo: [0.3, 0, 0.3, 0],
    A: { ...PRONE, torso: 88, legN: { fk: [-97, -97], toeDir: -175 }, legF: { fk: [-83, -83], toeDir: -165 } },
    B: { ...PRONE, torso: 88, legN: { fk: [-83, -83], toeDir: -165 }, legF: { fk: [-97, -97], toeDir: -175 } },
  },

  // ---------- Échauffement ----------
  balances_jambe: {
    hot: ['cuisses', 'fessiers'],
    tempo: [0.7, 0, 0.7, 0],
    props: [{ kind: 'wall', x: 66 }],
    A: { hip: [0, 91.5], torso: 0, legN: { fk: [55, 48], toeDir: 120 }, legF: { ik: [-2, 6], pref: [1, 0] }, armN: { fk: [6, 12] }, armF: { fk: [84, 86] } },
    B: { hip: [0, 91.5], torso: 3, legN: { fk: [-35, -40], toeDir: 20 }, legF: { ik: [-2, 6], pref: [1, 0] }, armN: { fk: [6, 12] }, armF: { fk: [84, 86] } },
  },
  moulinets_bras: {
    hot: ['epaules'],
    tempo: [1.8, 0, 0, 0],
    loop: true,
    A: { ...STAND, armN: { fk: [0, 0] }, armF: { fk: [180, 180] } },
    B: { ...STAND, armN: { fk: [360, 360] }, armF: { fk: [540, 540] } },
  },
};
