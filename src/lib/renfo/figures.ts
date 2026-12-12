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
