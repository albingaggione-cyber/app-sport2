import { exercise, Equip, Exercise } from '../../renfo/exercises';
import { estimateMin, missingFor, planExercises, repsCount, buildSteps, workSec, DEFAULT_RENFO_SETTINGS } from '../../renfo/plan';
import type { RenfoBlock, RenfoFree, RenfoItem, RenfoPlan } from '../../types';
import { clamp, Content, Level, Recipe, round, Zone } from '../recette';

// Le spécialiste musculation. Une séance guidée = une FORME (liste de gestes, du plus utile au moins utile) × une DOSE
// (phase, semaine, niveau, âge) × ce qui est PERMIS (matériel, âge, zones à épargner), réduite jusqu'à tenir dans le créneau.
// Sources (recherche/musculation.md) : ACSM 2026 (2-3 séries, l'échec n'apporte rien de constant) ; NSCA jeunes (1-3 × 6-15,
// charges encadrées) ; NSCA seniors (10-15 puis 6-12 répétitions). Sans mention : usage d'entraîneur.

// ---------- Ce que chaque exercice sollicite ----------

const has = (s: string, id: string) => s.split(' ').includes(id);
/** Le champ `fatigue` dit « gainage » : les cuisses ou les fessiers y travaillent pourtant pour de vrai */
const LEGS_TOO = 'ours planche_inversee battements';
/** Travail secondaire (tenir, stabiliser, prendre appui) : sans poids pour la suite de la semaine, mais exclu si la zone est à épargner */
const LIGHT_LEGS = 'releve_jambes hollow mountain_climbers rollout_ballon marche_fermier superman bird_dog planche_laterale balances_jambe rowing_table nage_elastique coude_haut dips_chaise montees_genoux';
const LIGHT_ARMS =
  'planche planche_laterale planche_inversee ours mountain_climbers superman bird_dog rollout_ballon pallof marche_fermier battements moulinets_bras montees_genoux ' +
  'squat_goblet sdt_roumain sdt_kettlebell kb_swing squat_barre hip_thrust_barre nordic squat_saute box_jump saut_longueur sauts_groupes foulees_bondissantes fentes_sautees';

function zonesOf(e: Exercise, strict: boolean): Zone[] {
  const legs = e.fatigue.includes('jambes') || e.fatigue.includes('impacts') || has(LEGS_TOO, e.id) || (strict && has(LIGHT_LEGS, e.id));
  const arms = e.fatigue.includes('haut') || (strict && has(LIGHT_ARMS, e.id));
  return [...(legs ? ['jambes' as const] : []), ...(arms ? ['haut' as const] : [])];
}

/**
 * Zones sollicitées par une séance guidée. Par défaut, celles qui pèsent sur la suite de la semaine (au moins 15 % du travail :
 * dans un corps entier, les gestes sur une jambe durent le double et cachent le haut). `strict` : la moindre sollicitation, échauffement compris, pour vérifier une zone à épargner.
 */
export function solicits(plan: RenfoPlan, strict = false): Zone[] {
  if (strict) return (['jambes', 'haut'] as const).filter((z) => planExercises(plan).some((e) => zonesOf(e, true).includes(z)));
  const work = buildSteps(plan).filter((s) => s.kind === 'work');
  const sum = (z?: Zone) => work.reduce((t, s) => t + (!z || zonesOf(s.ex, false).includes(z) ? workSec(s) : 0), 0);
  return (['jambes', 'haut'] as const).filter((z) => sum(z) > 0 && sum(z) >= sum() * 0.15);
}

export const freeZones = (libre: RenfoFree): Zone[] => (libre === 'complet' ? ['jambes', 'haut'] : libre === 'gainage' ? [] : [libre]);

// ---------- Les gestes : quel exercice pour quelle personne ----------

/** `best` : le premier possible (matériel d'abord). `ladder` : au poids du corps, du plus simple au plus dur, selon le palier. */
interface Move {
  best?: string;
  ladder?: string;
}
const MOVES = {
  genou: { best: 'squat_barre presse squat_goblet', ladder: 'squat fente_arriere squat_bulgare' },
  uneJambe: { ladder: 'step_up fente_arriere squat_bulgare' },
  hanche: { best: 'sdt_roumain sdt_kettlebell leg_curl', ladder: 'pont sdt_1j sdt_1j' },
  equilibre: { ladder: 'sdt_1j' },
  fessier: { best: 'hip_thrust_barre', ladder: 'pont hip_thrust pont_1j' },
  ischio: { best: 'nordic leg_curl', ladder: 'pont pont_1j pont_1j' },
  mollet: { best: 'mollets_assis', ladder: 'mollets mollets_1j mollets_1j' },
  molletDebout: { ladder: 'mollets mollets_1j mollets_1j' },
  soleaire: { best: 'mollets_assis mollets' },
  bassin: { best: 'marche_laterale', ladder: 'pont pont_1j pont_1j' },
  pousser: { best: 'developpe_machine pompes' },
  epaules: { best: 'developpe_epaules', ladder: 'planche_dynamique dips_chaise dips_chaise' },
  triceps: { ladder: 'planche_dynamique pompes dips_chaise' },
  tirer: { best: 'tirage_horizontal rowing_haltere tirage_elastique rowing_table pullover y_raise' },
  tirerHaut: { best: 'tirage_vertical tractions tirage_bras_tendus rowing_table pullover' },
  dosNage: { best: 'tirage_bras_tendus pullover' },
  omoplate: { best: 'y_raise' },
  coiffe: { best: 'rotation_externe' },
  coude: { best: 'coude_haut' },
  // Gainage
  ventre: { best: 'dead_bug' },
  planche: { ladder: 'planche planche rollout_ballon' },
  cote: { best: 'planche_laterale' },
  rotation: { best: 'pallof bird_dog' },
  monte: { best: 'planche_dynamique' },
  porter: { best: 'marche_fermier' },
  dos: { best: 'bird_dog' },
  dosAllonge: { best: 'superman' },
  arriere: { best: 'planche_inversee' },
  creux: { best: 'hollow dead_bug' },
  basVentre: { best: 'releve_jambes' },
  pontCalme: { best: 'pont' },
} satisfies Record<string, Move>;
type MoveId = keyof typeof MOVES;

interface Form {
  title: string;
  zone: RenfoFree;
  goal: string;
  main: MoveId[];
  core?: MoveId[];
  /** Effort au temps, enchaîné */
  timed?: boolean;
  jumps?: boolean;
  easy?: boolean;
}
const form = (title: string, zone: RenfoFree, goal: string, main: MoveId[], core?: MoveId[], more: Partial<Form> = {}): Form => ({ title, zone, goal, main, core, ...more });

// Du plus utile au moins utile : un créneau court garde le début. Les gestes opposés se suivent, l'un récupère pendant l'autre.
const FORMS = {
  decouverteA: form('Découverte, corps entier', 'complet', 'Apprendre les gestes de base, sans chercher la fatigue.', ['genou', 'pousser', 'fessier', 'tirer'], ['ventre']),
  decouverteB: form('Découverte, équilibre et posture', 'complet', 'Tenir sur une jambe, se tenir droit : la base pour courir et rouler.', ['uneJambe', 'tirerHaut', 'mollet', 'pousser'], ['dos']),
  forceA: form('Force A, corps entier', 'complet', 'Un geste de poussée et un de tirage pour les jambes et pour le haut.', ['genou', 'tirer', 'mollet', 'pousser', 'hanche'], ['planche', 'cote']),
  forceB: form('Force B, corps entier', 'complet', 'Les jambes une par une, le dos et les épaules : ce que la séance A laisse de côté.', ['uneJambe', 'tirerHaut', 'fessier', 'epaules', 'ischio', 'omoplate'], ['rotation', 'cote']),
  circuit: form('Circuit corps entier', 'complet', 'Tout le corps, sans charge, avec peu de repos : une reprise en douceur.', ['genou', 'pousser', 'fessier', 'tirer', 'planche'], undefined, { timed: true }),
  jambes: form('Force des jambes', 'jambes', 'Des cuisses et des fessiers plus forts : pédaler et courir en dépensant moins.', ['genou', 'hanche', 'uneJambe', 'mollet', 'fessier'], ['cote', 'ventre']),
  mollets: form('Mollets et tendons', 'jambes', 'Des mollets et des tendons plus solides pour encaisser la course. Mouvements lents.', ['molletDebout', 'ischio', 'soleaire', 'bassin'], ['cote']),
  prevention: form('Prévention course', 'jambes', 'Mollets, arrière des cuisses et bassin : ce qui encaisse à chaque foulée.', ['molletDebout', 'equilibre', 'bassin', 'fessier', 'uneJambe'], ['cote', 'dos']),
  puissance: form('Puissance, sauts courts', 'jambes', 'Peu de sauts, tous de qualité, puis un peu de force. Arrête dès que les appuis deviennent lourds.', ['genou', 'mollet', 'hanche'], ['cote'], { jumps: true }),
  haut: form('Haut du corps', 'haut', 'Pousser et tirer à parts égales : des épaules équilibrées.', ['pousser', 'tirer', 'epaules', 'tirerHaut', 'omoplate'], ['planche', 'rotation']),
  poussee: form('Haut du corps, poussée', 'haut', 'Pectoraux, épaules et triceps, avec un geste pour les omoplates.', ['pousser', 'omoplate', 'epaules', 'triceps'], ['planche', 'ventre']),
  tirage: form('Haut du corps, tirage', 'haut', 'Le dos et l’arrière des épaules : la traction en nage, la tenue à vélo.', ['tirer', 'tirerHaut', 'omoplate', 'coiffe', 'dosNage'], ['ventre', 'rotation']),
  nageur: form('Épaules et dos du nageur', 'haut', 'Tirer comme dans l’eau et protéger les épaules. Léger et précis.', ['tirer', 'coiffe', 'dosNage', 'omoplate', 'coude'], ['creux', 'cote']),
  gainageA: form('Gainage, face et côtés', 'gainage', 'Un tronc qui ne bouge pas quand les bras et les jambes travaillent.', ['ventre', 'planche', 'cote', 'rotation', 'monte', 'porter'], undefined, { easy: true }),
  gainageB: form('Gainage, dos et bassin', 'gainage', 'L’arrière du corps : tenir la position à vélo et finir de courir droit.', ['dos', 'cote', 'dosAllonge', 'arriere', 'creux'], undefined, { easy: true }),
  gainageC: form('Gainage au sol, sans les bras', 'gainage', 'Le ventre et le bassin, allongé, sans appui sur les bras.', ['ventre', 'pontCalme', 'basVentre', 'creux'], undefined, { easy: true }),
  entretien: form('Rappel de force', 'complet', 'Garder la force sans fatigue : gestes connus, peu de séries, rien de nouveau.', ['pousser', 'tirer', 'genou'], ['planche'], { easy: true }),
} satisfies Record<string, Form>;
type FormId = keyof typeof FORMS;

// ---------- La personne et la dose ----------

interface Ctx {
  r: Recipe;
  level: Level;
  age: number;
  week: number;
  gym: boolean;
  spare: Zone[];
  soft: boolean;
  isNew: boolean;
  minor: boolean;
  taper: boolean;
  /** Bloc de trois semaines : répétitions qui montent, puis exercice, rythme ou charge plus durs */
  cycle: number;
  /** Palier des exercices au poids du corps, 0 à 2 */
  stage: number;
}

function context(r: Recipe): Ctx {
  const level = r.level ?? 1;
  const week = Math.max(0, Math.floor(r.week || 0));
  const past = r.phase === 'developpement' || r.phase === 'specifique' || r.phase === 'affutage' || r.phase === 'competition' ? 1 : 0;
  const rest = r.phase === 'calibrage' || r.phase === 'transition';
  const cycle = rest || r.newToStrength ? 0 : past + (r.phase === 'affutage' || r.phase === 'competition' ? 0 : Math.floor(week / 3));
  const age = r.age ?? 30;
  return {
    r, level, age, week, cycle,
    gym: !!r.gym && !r.indoor && r.min >= 20,
    spare: r.spare ?? [],
    soft: !!r.soft,
    isNew: !!r.newToStrength,
    minor: age < 18,
    taper: r.phase === 'affutage' || r.phase === 'competition',
    // Reprise ou affûtage : pas l'exercice le plus dur, les courbatures coûteraient trop
    stage: clamp(level + Math.min(1, cycle), 0, r.newToStrength || r.phase === 'affutage' || r.phase === 'competition' ? 1 : 2),
  };
}

const weighted = (e: Exercise) => !!e.gymOnly || e.needs.includes('halteres') || e.needs.includes('kettlebell');
const owns = (c: Ctx, q: Equip) => c.gym || !!c.r.equip?.includes(q);

function allowed(id: string, c: Ctx): boolean {
  const e = exercise(id);
  if (!e || missingFor(e, c.gym ? 'salle' : 'maison', { ...DEFAULT_RENFO_SETTINGS, homeEquip: c.r.equip ?? [] })) return false;
  if (zonesOf(e, true).some((z) => c.spare.includes(z))) return false;
  // Aucune charge prescrite à un mineur : l'app ne sait pas s'il est encadré (NSCA)
  if (c.minor && weighted(e)) return false;
  const adult = !c.minor && c.age < 50;
  if (id === 'squat_barre') return adult && c.level === 2 && !c.isNew;
  if (id === 'nordic') return adult && c.level === 2 && !c.isNew && !c.soft && !c.taper && c.week >= 3;
  // « Jambes » peut être un genou, une cheville ou une cuisse : ni appui à genoux, ni appui sur les orteils
  if ((id === 'planche' || id === 'planche_dynamique') && c.spare.includes('jambes')) return false;
  if (id === 'dips_chaise') return c.level > 0 && adult;
  if (id === 'rollout_ballon' && !adult) return false;
  // Épaules décollées, la nuque porte la tête : « haut du corps » peut être une nuque
  if (id === 'hollow' && c.spare.includes('haut')) return false;
  if (id === 'hip_thrust_barre' || id === 'coude_haut') return c.level > 0;
  if (id === 'tractions') return c.level > 0 && c.age < 65;
  // Se glisser sous une table, tenir jambes tendues ou bras derrière soi : trop pour des épaules et un dos de 65 ans et plus
  if (has('rowing_table hollow releve_jambes planche_inversee squat_bulgare superman rollout_ballon', id)) return c.age < 65;
  return true;
}

function pickMove(m: MoveId, c: Ctx, used: string[]): string | undefined {
  const { best = '', ladder = '' }: Move = MOVES[m];
  const ok = (id: string) => !!id && !used.includes(id) && allowed(id, c);
  const steps = ladder.split(' ');
  return best.split(' ').find(ok) ?? [...steps.slice(0, c.stage + 1).reverse(), ...steps.slice(c.stage + 1)].find(ok);
}

const EASY_REPS = 'squat pont hip_thrust mollets fente_arriere';
const LIGHT_REPS = 'y_raise rotation_externe coude_haut tirage_bras_tendus nage_elastique tirage_elastique pullover pallof marche_laterale';
const CORE_REPS = 'dead_bug bird_dog releve_jambes superman rollout_ballon';
/** Se simplifient au premier palier */
const TO_EASE = 'pompes planche planche_laterale sdt_1j rowing_table hollow releve_jambes planche_dynamique';
/** Se chargent avec des haltères dans les mains */
const TO_LOAD = 'squat_bulgare step_up sdt_1j';

const NOTE: Record<string, string> = {
  pompes: 'Genoux au sol dès que le corps ne reste plus droit.',
  rowing_table: 'Table lourde et stable, testée avant. Un doute : fais les élévations en Y à la place.',
  squat_barre: 'Seulement si tu connais le geste, avec les sécurités du rack.',
  sdt_1j: 'Une main au mur si l’équilibre manque.',
  nordic: 'Courbatures possibles : petite amplitude au début.',
  hollow: 'Genoux pliés si le bas du dos décolle.',
};
/** Comment faire sans la zone à épargner */
const NOTE_SPARE: Record<Zone, Record<string, string>> = {
  jambes: {
    pompes: 'Debout, mains sur une table ou contre un mur. Jamais à genoux, pas d’appui sur la pointe des pieds.',
    dead_bug: 'Pieds posés au sol, genoux pliés : seuls les bras bougent.',
    y_raise: 'Allongé sur le ventre, jambes posées : elles ne tiennent rien.',
    pullover: 'Pieds posés, sans pousser dans le sol.',
    developpe_epaules: 'Assis, dos droit, ventre gainé.',
    tirage_elastique: 'Assis sur une chaise, dos droit.',
    tirage_bras_tendus: 'Assis sur une chaise, dos droit.',
    rotation_externe: 'Assis sur une chaise, dos droit.',
    pallof: 'Assis sur une chaise, buste droit.',
    tirage_vertical: 'Boudins juste posés sur les cuisses, sans serrer.',
    tirage_horizontal: 'Pieds posés, sans pousser avec les jambes.',
    rowing_haltere: 'Assis au bord d’un banc, avant-bras libre en appui sur une table : les jambes ne portent rien.',
  },
  haut: { dead_bug: 'Bras posés le long du corps : seules les jambes bougent.', hollow: 'Bras posés le long du corps, genoux pliés.' },
};

const reserveText = (left: number) => `${left} répétitions en réserve`;
const STEP = [0, 1, 2] as const;

/** Répétitions et réserve d'un geste chargé, selon la phase, la semaine et l'âge */
function heavy(c: Ctx): { reps: number; left: number } {
  const i = STEP[c.week % 3];
  const of = (reps: number[], left: number) => ({ reps: c.taper || c.soft ? reps[0] : reps[i], left: c.soft || c.isNew ? 4 : left });
  if (c.level === 0 || c.isNew) return of(c.cycle ? [8, 10, 12] : [10, 12, 12], c.cycle > 0 ? 3 : 4);
  if (c.r.phase === 'calibrage' || c.r.phase === 'transition') return of([10, 12, 12], 4);
  // NSCA seniors : 10-15 répétitions, puis 6-12
  if (c.age >= 50) return of(c.cycle ? [8, 10, 12] : [10, 12, 15], 3);
  if (c.taper) return of([5, 5, 5], 3);
  if (c.r.phase === 'specifique') return of([6, 6, 6], 3);
  if (c.r.phase === 'developpement') return c.level === 2 ? of(c.week >= 3 ? [4, 5, 6] : [6, 6, 6], 2) : of([6, 7, 8], c.week >= 3 ? 2 : 3);
  return c.cycle ? of([6, 7, 8], c.level === 2 ? 2 : 3) : of([8, 10, 12], 3);
}

/** Un exercice dosé. Trois en réserve = effort 7/10. */
function dose(id: string, c: Ctx, timed?: boolean): RenfoItem {
  const e = exercise(id)!;
  const i = c.taper || c.soft ? 0 : STEP[c.week % 3];
  const free = !c.spare.length && !c.soft && !c.isNew && !c.taper;
  const hands = has(TO_LOAD, id) && !c.minor && c.level > 0 && !c.isNew && c.stage > 0 && !c.spare.length && owns(c, 'halteres');
  // Le poids du corps ne se charge pas : on ralentit la descente, puis on passe à la version plus dure
  const past = c.cycle - (c.level === 2 ? 1 : 2);
  const note = c.spare.map((z) => NOTE_SPARE[z][id]).find(Boolean) ?? NOTE[id];
  const base = { ex: id, ...(note ? { note } : {}), ...(c.stage === 0 && has(TO_EASE, id) && !c.spare.length ? { variant: 'facile' as const } : {}) };
  if (id === 'tractions') return { ...base, reps: `${[4, 5, 6][i]}`, restSec: 75, rpe: 7, ...(c.level < 2 ? { variant: 'facile' as const } : {}) };
  if (id === 'nordic') return { ...base, reps: '4', restSec: 75, rpe: 7, variant: 'facile' };
  if (e.hold || timed) {
    const sec = timed && !e.hold ? 30 + i * 5 : has('planche_laterale hollow planche_inversee', id) ? 15 + c.level * 5 + i * 5 : 20 + c.level * 5 + i * 5;
    // Un côté puis l'autre : le temps se partage
    return { ...base, sec: timed && e.sided && !e.hold ? 20 : sec, restSec: timed ? 20 : 15, rpe: 6 };
  }
  if (weighted(e) || hands) {
    const { reps, left } = heavy(c);
    const long = reps <= 6 || c.age >= 50;
    return { ...base, reps: `${id === 'marche_fermier' ? 20 + i * 5 : id === 'mollets_assis' ? Math.max(10, reps) : reps}`, restSec: long ? 75 : 60, rpe: 10 - left, load: `${hands ? (id === 'sdt_1j' ? 'un haltère dans la main opposée, ' : 'un haltère dans chaque main, ') : ''}charge qui te laisse ${reserveText(left)}` };
  }
  if (has(CORE_REPS, id) || id === 'planche_dynamique') return { ...base, reps: `${(id === 'planche_dynamique' ? 6 : 8) + i * 2}`, restSec: 15, rpe: 6 };
  if (has(LIGHT_REPS, id))
    return { ...base, reps: `${[10, 12, 15][i]}`, restSec: 30, rpe: 6, ...(id === 'pullover' ? { load: c.minor ? 'une bouteille d’eau de 1,5 L' : 'une grosse bouteille d’eau ou un haltère léger' } : {}), ...(free && past >= 0 && !c.minor ? { variant: 'dure' as const } : {}) };
  const reps = has(EASY_REPS, id) ? (c.level > 0 && !c.minor && c.age < 50 ? 12 : 10) + [0, 3, 5][i] : 8 + i * 2;
  const more = !free || c.level === 0 || past < 0 ? {} : past === 0 || c.minor || c.age >= 50 ? { tempo: 'descente en 4 s' } : { variant: 'dure' as const };
  // Les fentes alternent : le compte est pour les deux jambes, une fois et demie celui d'un geste à deux jambes
  const lunges = id === 'fente_arriere' ? 2 * Math.round(reps * 0.75) : 0;
  return { ...base, ...(lunges ? { note: `En alternant : ${lunges / 2} par jambe.` } : {}), reps: `${lunges || reps}`, restSec: 40, rpe: c.soft || c.isNew || c.level === 0 ? 6 : 7, ...more };
}

// ---------- Composer la séance ----------

function warmUp(ids: string[], c: Ctx, short: boolean): RenfoBlock {
  const works = (z: Zone) => ids.some((id) => zonesOf(exercise(id)!, false).includes(z));
  const items: RenfoItem[] = [];
  const add = (it: RenfoItem) => allowed(it.ex, c) && items.push(it);
  if (works('haut')) add({ ex: 'moulinets_bras', sec: 30, restSec: 5, rpe: 2 });
  if (works('jambes')) add({ ex: 'balances_jambe', sec: 15, restSec: 5, rpe: 2 });
  if (works('jambes')) add({ ex: 'squat', reps: '8', restSec: 10, rpe: 3, note: 'Tranquille, un peu plus bas à chaque répétition.' });
  if (!short && works('haut') && ids.some((id) => id !== 'y_raise')) add({ ex: 'y_raise', reps: '8', restSec: 10, rpe: 3, note: c.spare.includes('jambes') ? NOTE_SPARE.jambes.y_raise : 'Sans poids, pour réveiller les épaules.' });
  // En salle : une série légère des deux premiers gestes chargés (un seul si le créneau est court)
  if (!short && c.gym)
    for (const id of ids.filter((x) => dose(x, c).load?.includes('réserve')).slice(0, c.r.min < 35 ? 1 : 2)) {
      add({ ex: id, reps: '8', restSec: 30, rpe: 4, load: 'la moitié de ta charge du jour' });
      // Charge lourde : un palier de plus avant la première vraie série
      if (heavy(c).reps <= 6) add({ ex: id, reps: '4', restSec: 45, rpe: 5, load: 'les trois quarts de ta charge du jour' });
    }
  if (!items.length) add({ ex: 'dead_bug', reps: '6', restSec: 10, rpe: 3, note: c.spare.map((z) => NOTE_SPARE[z].dead_bug)[0] ?? 'Lentement, en soufflant.' });
  return { name: 'Échauffement', rounds: 1, restRoundSec: 30, items };
}

const JUMPS: RenfoItem[] = [
  { ex: 'squat_saute', reps: '5', restSec: 60, rpe: 7, note: 'Haut et silencieux. Marche entre deux séries.' },
  { ex: 'sauts_ligne', sec: 6, restSec: 45, rpe: 6 },
  { ex: 'cloche_pied', reps: '5', restSec: 0, rpe: 6 },
];

/** Durée réelle : estimateMin, plus les descentes ralenties qu'il ne connaît pas */
const lasts = (plan: RenfoPlan) =>
  estimateMin(plan) + Math.round(plan.blocks.reduce((t, b) => t + b.rounds * b.items.reduce((n, it) => n + (it.tempo ? repsCount(it.reps) * 2 * (exercise(it.ex)!.sided ? 2 : 1) : 0), 0), 0) / 60);

/** Gestes, tours, gestes de gainage : du plus complet au plus court (45 min : 4-5 × 3 ; 25 min : 3-4 × 2-3 ; 12 min : 2-3 × 2) */
const SIZES = [[6, 3, 2], [5, 3, 2], [4, 3, 2], [4, 3, 1], [4, 3, 0], [5, 2, 2], [4, 2, 2], [4, 2, 1], [3, 2, 2], [3, 2, 1], [4, 2, 0], [3, 2, 0], [2, 2, 1], [2, 2, 0], [3, 1, 0], [2, 1, 0], [1, 1, 0]];

function moves(f: Form, c: Ctx): { main: string[]; core: string[] } {
  const used: string[] = [];
  const take = (ms: MoveId[] = []) => ms.flatMap((m) => { const id = pickMove(m, c, used); if (id) used.push(id); return id ? [id] : []; });
  // La séance B travaille aussi les mollets de qui court : trois semaines de charge sans eux, c'est trop peu
  const main = take(f === FORMS.forceB && c.r.event && c.r.event !== 'velo' ? ['uneJambe', 'tirerHaut', 'mollet', 'epaules', 'ischio', 'omoplate'] : f.main);
  const core = take(f.core);
  if (f.core && !core.length) core.push(...take(['ventre', 'planche', 'monte', 'basVentre']).slice(0, 1));
  return { main, core };
}

/** En salle : le temps de régler les machines et de changer les charges */
const setup = (min: number) => (min < 35 ? 3 : 5);

function compose(f: Form, c: Ctx): RenfoPlan | undefined {
  const { main, core } = moves(f, c);
  const gainage = f.zone === 'gainage';
  // Phase spécifique, affûtage, reprise, débutant : deux tours. Semaine légère : la moitié.
  const cap = c.level === 0 || c.isNew || c.taper || c.r.phase === 'specifique' || c.r.phase === 'transition' || c.r.phase === 'calibrage' ? 2 : 3;
  // Dans moins de 35 minutes, une semaine normale ne fait déjà que deux tours
  const most = c.soft ? (c.r.min < 35 ? 1 : Math.ceil(cap / 2)) : cap;
  const budget = c.r.min - (c.gym ? setup(c.r.min) : c.r.min >= 20 ? 1 : 0);
  const legsOnly = f.zone === 'jambes';
  for (const [n, r, k] of SIZES) {
    if (!gainage && ((c.level === 0 && (n > 4 || k > 1)) || (c.soft && (n > (most > 1 ? 3 : 4) || k > 1)))) continue;
    const ids = main.slice(0, n);
    const rounds = Math.min(r, most);
    // En salle, deux machines à la fois ; à la maison, un circuit de quatre gestes au plus
    const size = f.timed || gainage ? 6 : c.gym ? 2 : ids.length > 4 ? 3 : 4;
    const groups = ids.reduce<string[][]>((g, id, i) => (i % size ? g[g.length - 1].push(id) : g.push([id]), g), []);
    const build = (c: Ctx): RenfoPlan => {
    const blocks: RenfoBlock[] = groups.map((g, i) => {
      const items = g.map((id) => dose(id, c, f.timed));
      // Sans machine, le muscle profond du mollet se travaille genoux pliés
      if (ids.includes('mollets_1j')) for (const it of items) if (it.ex === 'mollets') it.note = 'Genoux légèrement pliés tout du long : ça vise le muscle profond du mollet.';
      // Même zone deux fois de suite : plus de repos
      if (gainage) for (const it of items) Object.assign(it, { rpe: it.load ? it.rpe : 6, restSec: Math.min(it.restSec, 15) });
      if (legsOnly) for (const it of items) it.restSec += 15;
      const rest = Math.max(...items.map((it) => it.restSec));
      return { name: gainage ? 'Gainage' : f.timed ? 'Circuit' : groups.length > 1 ? `Force ${i + 1}` : 'Force', rounds, restRoundSec: gainage ? 45 : f.timed ? 75 : clamp(rest + 30, 60, 120), items };
    });
    if (f.jumps) blocks.unshift({ name: 'Sauts', rounds: c.week >= 3 ? 3 : 2, restRoundSec: 90, items: JUMPS.map((it) => ({ ...it })) });
    if (!gainage && k && core.length) blocks.push({ name: 'Gainage', rounds: Math.min(2, most), restRoundSec: 30, items: core.slice(0, k).map((id) => dose(id, c)) });
    if (!gainage) blocks.unshift(warmUp(ids, c, c.r.min < 20));
    for (const b of blocks) if (b.items.length > 1) b.items[b.items.length - 1].restSec = 0;
    return { place: c.gym ? 'salle' : 'maison', blocks };
    };
    // La taille se choisit sur la semaine la plus chargée du bloc de trois : les tours ne baissent pas quand les répétitions montent
    if (lasts(build({ ...c, week: c.week - (c.week % 3) + 2 })) <= budget) return build(c);
  }
  return undefined;
}

// ---------- Choisir la forme ----------

/** Les formes possibles, deux par deux : la deuxième séance de la semaine complète la première */
function candidates(c: Ctx): FormId[] {
  const { r, spare, level } = c;
  const swims = r.swims !== false;
  const runner = r.event === 'course' || r.event === 'marathon' || r.event === 'duathlon';
  const zone = spare.length && r.target !== 'gainage' ? (spare.includes('jambes') ? 'haut' : 'jambes') : r.target;
  const boost = level === 2 && c.age >= 18 && c.age < 50 && !c.isNew && !c.soft && !spare.length && r.phase === 'developpement' && r.min >= 30 && !r.second && (r.turn ?? c.week) % 4 === 3;
  const core: FormId[] = ['gainageA', 'gainageB', 'gainageC'];
  if (zone === 'gainage') return core;
  if (zone === 'haut' && /\bdos\b|dorsa|tirage|traction|biceps/i.test(r.theme ?? '')) return ['tirage', 'nageur'];
  if (zone === 'haut' && /\bpecs?\b|pector|poussée|pompe|triceps/i.test(r.theme ?? '')) return ['poussee', 'haut'];
  if (zone === 'haut') return c.taper ? ['haut', 'nageur'] : level ? ['haut', 'nageur', 'poussee', 'tirage'] : ['haut', 'nageur'];
  if (zone === 'jambes') return boost ? ['puissance'] : r.min < 30 || !swims || runner ? ['jambes', 'prevention', 'mollets'] : ['jambes', 'prevention'];
  // Rappel de force une semaine avant, plus rien pour les jambes la semaine de la course
  if (c.taper) return r.raceWeek || c.week > 0 ? ['gainageA', 'gainageB'] : ['entretien', 'gainageA'];
  if (r.min < 20 && !zone) return swims ? ['gainageA', 'nageur', 'gainageB'] : ['gainageA', 'gainageB'];
  if (level === 0) return ['decouverteA', 'decouverteB'];
  if (zone === 'complet') return ['forceA', 'forceB', 'circuit'];
  const extra: FormId = swims && !runner ? 'nageur' : 'prevention';
  if (r.phase === 'calibrage' || r.phase === 'transition') return ['circuit', extra];
  if (r.phase === 'specifique') return ['forceA', extra, 'forceB', 'gainageA'];
  return boost ? ['puissance'] : ['forceA', 'forceB'];
}

/** Une forme vidée par les zones à épargner ou le matériel ne vaut plus son titre */
const holds = (id: FormId, c: Ctx) => moves(FORMS[id], c).main.length >= (FORMS[id].zone === 'gainage' ? 3 : 2);

function chooseForm(c: Ctx): FormId | undefined {
  const all = candidates(c).filter((id) => holds(id, c));
  // Chaque titre passé désigne une seule forme, la plus précise (« Haut du corps, tirage », pas « Haut du corps »)
  const past = (c.r.recent ?? []).map((t) => (Object.keys(FORMS) as FormId[]).filter((id) => t.toLowerCase().includes(FORMS[id].title.toLowerCase())).sort((a, b) => FORMS[b].title.length - FORMS[a].title.length)[0]);
  const age = (id: FormId) => (past.includes(id) ? past.indexOf(id) : Infinity);
  // À l'affûtage, l'ordre est voulu : le rappel de force d'abord, rien pour les jambes la semaine de la course
  const turn = c.taper && !c.r.target ? 0 : Math.abs(Math.floor(c.r.turn ?? c.week));
  const rotated = all.map((_, i) => all[(i + turn) % all.length]);
  const first = rotated.reduce<FormId | undefined>((b, id) => (b === undefined || age(id) > age(b) ? id : b), undefined);
  if (!c.r.second || !first) return first;
  return all[all.indexOf(first) ^ 1] ?? all.find((id) => id !== first) ?? first;
}

export function strength(r: Recipe): Content {
  const c = context(r);
  const id = chooseForm(c);
  const plan = id && compose(FORMS[id], c);
  // Les deux zones à épargner, ou un créneau de quelques minutes : respirer et tenir le ventre, rien d'autre
  if (!id || !plan) return quiet(r, c);
  // Un pullover à la bouteille d'eau ne remplace pas un tirage : le titre et la phrase ne le promettent pas
  const pulls = planExercises(plan).some((e) => has('tirage_horizontal rowing_haltere tirage_elastique rowing_table tirage_vertical tractions tirage_bras_tendus nage_elastique', e.id));
  const f: Form = pulls || !['haut', 'tirage', 'nageur'].includes(id) ? FORMS[id] : id === 'forceA' || id === 'forceB' ? FORMS[id] : { ...FORMS[id], title: id === 'tirage' ? 'Haut du corps, dos et posture' : FORMS[id].title, goal: 'Épaules, omoplates et posture. Sans élastique ni barre, le dos ne tire pas vraiment : un élastique à une dizaine d’euros change tout.' };
  const short = r.min < 20;
  const work = plan.blocks.filter((b) => b.name !== 'Échauffement' && !(b.name === 'Gainage' && f.zone !== 'gainage'));
  const warm = plan.blocks.find((b) => b.name === 'Échauffement');
  const count = work.filter((b) => b.name !== 'Sauts').reduce((t, b) => t + b.items.length, 0);
  const rounds = work[work.length - 1].rounds;
  const loaded = work.some((b) => b.items.some((it) => it.load?.includes('réserve')));
  const left = loaded ? heavy(c).left : c.level === 0 || c.soft || c.isNew ? 4 : 3;
  const lines = [
    !pulls && id === 'forceA' ? 'Un geste de poussée pour les jambes et pour le haut. Sans élastique ni barre, le dos ne tire pas vraiment : un élastique à une dizaine d’euros change tout.' : f.goal,
    warm && `Échauffement : ${warm.items.some((it) => it.load) ? 'mobilité, puis une série légère des premiers gestes' : 'quelques gestes faciles pour chauffer ce qui va travailler'}.`,
    `Corps : ${f.jumps ? 'sauts courts, puis ' : ''}${count} exercice${count > 1 ? 's' : ''}, ${rounds} tour${rounds > 1 ? 's' : ''}${plan.blocks.some((b) => b.name === 'Gainage') && f.zone !== 'gainage' ? ', et un peu de gainage' : ''}. ${f.zone === 'gainage' || f.timed ? 'Arrête un exercice dès que la position se dégrade.' : `À la fin de chaque série, il doit te rester ${left} répétitions propres. Moins : ${loaded ? 'allège' : 'prends la version plus facile'}. Plus de 5 : ${loaded ? 'charge un peu' : 'ralentis la descente'}.`}`,
    'Retour au calme : une minute à souffler, épaules relâchées.',
    ...advice(c, f, loaded),
  ].filter(Boolean);
  const est = lasts(plan);
  // Séance express : la durée exacte, chaque minute compte dans une semaine pleine. checkRenfo refuse plus de 8 minutes d'écart avec son estimation
  const durationMin = Math.min(r.min, estimateMin(plan) + 8, c.gym ? round(est + setup(r.min), 5) : short ? est : Math.ceil((est + 1) / 5) * 5);
  const title = `${short ? 'Express : ' + f.title[0].toLowerCase() + f.title.slice(1) : f.title}${c.soft ? ' (légère)' : ''}`;
  return { sport: 'strength', title, description: lines.join('\n'), durationMin, intensity: f.easy || short || c.soft || c.taper ? 'easy' : 'moderate', renfo: plan };
}

function advice(c: Ctx, f: Form, loaded: boolean): string[] {
  const out: string[] = [];
  if (c.spare.length) out.push(`Rien pour ${c.spare.map((z) => (z === 'jambes' ? 'les jambes' : 'les bras et les épaules')).join(' ni ')}. Un geste réveille la gêne : passe-le.`);
  if (c.soft) out.push('Séance courte exprès : moins d’exercices et de séries, tu dois en sortir frais.');
  else if (c.isNew) out.push('Première séance depuis un moment : deux tours suffisent, ça limite les courbatures.');
  else if (loaded && !c.taper && c.week % 3 === 2) out.push('Toutes les séries propres au nombre prévu : la prochaine fois, ajoute 2,5 à 5 % de charge et fais moins de répétitions.');
  else if (loaded && c.r.phase === 'developpement' && c.level === 2 && c.week < 3 && !c.minor && c.age < 50) out.push('Même nombre de répétitions chaque semaine : si tout était propre, ajoute 2,5 à 5 % de charge.');
  else if (loaded && c.r.phase === 'specifique') out.push('Moins de séries, même charge : la force reste, la fraîcheur va à tes séances clés.');
  if (c.minor) out.push('Au poids du corps ou à l’élastique. Les charges, seulement avec un adulte formé à côté de toi.');
  else if (c.age >= 50 && f.zone !== 'gainage') out.push('Souffle en poussant, ne bloque jamais ta respiration.');
  return out;
}

function quiet(r: Recipe, c: Ctx): Content {
  const note = c.spare.length > 1 ? 'Pieds au sol, bras posés : plaque le bas du dos et souffle 4 s, sans bouger ni bras ni jambes. Une répétition = une longue expiration.' : (c.spare.map((z) => NOTE_SPARE[z].dead_bug)[0] ?? 'Lentement, en soufflant.');
  const plan: RenfoPlan = { place: 'maison', blocks: [{ name: 'Au sol', rounds: r.min >= 8 ? 4 : 1, restRoundSec: 45, items: [{ ex: 'dead_bug', reps: '8', restSec: 0, rpe: 3, note }] }] };
  return { sport: 'strength', title: 'Respiration et gainage doux', description: 'Corps : quelques minutes au sol, ventre serré, sans forcer.\nRien ne doit gêner. Si ça gêne, prends plutôt un jour de repos.', durationMin: Math.min(r.min, 5), intensity: 'easy', renfo: plan };
}

// ---------- Séances libres : le créneau et le thème, l'athlète choisit ses exercices ----------

interface Theme {
  name: string;
  libre: RenfoFree;
  what: string;
  easy?: boolean;
}
const theme = (name: string, libre: RenfoFree, what: string, easy?: boolean): Theme => ({ name, libre, what, easy });
const T = {
  haut: theme('haut du corps complet', 'haut', 'pousser et tirer à parts égales'),
  poussee: theme('poussée', 'haut', 'pectoraux, épaules et triceps'),
  tirage: theme('tirage', 'haut', 'dos, arrière des épaules et biceps'),
  epaules: theme('épaules et gainage', 'haut', 'épaules en léger et ventre solide', true),
  gainage: theme('gainage', 'gainage', 'ventre, côtés et bas du dos', true),
  complet: theme('corps entier', 'complet', 'un geste de poussée et un de tirage, en haut et en bas'),
  leger: theme('corps entier, léger', 'complet', 'tout le corps, sans forcer', true),
  jambes: theme('jambes', 'jambes', 'cuisses, fessiers et mollets'),
  cuisses: theme('jambes, avant des cuisses', 'jambes', 'avant des cuisses et fessiers'),
  arriere: theme('jambes, arrière et mollets', 'jambes', 'arrière des cuisses, fessiers et mollets'),
};
/** Répartition par nombre de séances, dans l'ordre où les placer : jamais le même groupe deux fois de suite */
const SPLIT: Record<RenfoFree, Theme[][]> = {
  haut: [[T.haut], [T.poussee, T.tirage], [T.poussee, T.tirage, T.epaules], [T.poussee, T.tirage, T.gainage, T.epaules]],
  jambes: [[T.jambes], [T.cuisses, T.arriere], [T.cuisses, T.gainage, T.arriere]],
  gainage: [[T.gainage], [theme('gainage, face et côtés', 'gainage', 'avant du ventre et côtés', true), theme('gainage, dos et bassin', 'gainage', 'bas du dos et bassin', true)]],
  complet: [[T.complet], [T.jambes, T.haut], [T.jambes, T.haut, T.leger], [T.poussee, T.jambes, T.tirage, T.gainage]],
};

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** La partie du corps que visent ses mots ; rien de reconnu : undefined */
function zoneOf(words: string): RenfoFree | undefined {
  // « haut du corps sans les jambes » ne parle pas de jambes
  const t = plain(words).replace(/\b(?:sans|pas|sauf|hors|ni)\s+(?:(?:de|du|des|les|le|la|toucher|aux|au|mes)\s+)*\w+/g, ' ');
  if (/full|corps entier|tout le corps|complet/.test(t) && !/haut du corps|bas du corps/.test(t)) return 'complet';
  const legs = /jambe|cuisse|quadri|ischio|fessier|mollet|adducteur|hanche|squat|presse|souleve|bas du corps|\blegs?\b/.test(t);
  const core = /gainage|abdo|\bcore\b|sangle|tronc|oblique|lombaire|bas du dos|ventre/.test(t);
  const arms = /\bpecs?\b|pector|\bdos\b|bras|biceps|triceps|epaule|delto|trapeze|dorsa|poussee|tirage|traction|pompe|developpe|haut du corps|\bhaut\b|\bpush\b|\bpull\b|poitrine/.test(t.replace(/bas du dos/g, ''));
  return legs && arms ? 'complet' : legs ? 'jambes' : arms ? 'haut' : core ? 'gainage' : undefined;
}

export function freeSessions(n: number, min: number, o: { target?: RenfoFree; theme?: string; spare?: Zone[]; level?: Level; swims?: boolean; recent?: string[] } = {}): Content[] {
  const spare = o.spare ?? [];
  // Bras et jambes à épargner : souvent un dos. Aucune séance sans programme, même du gainage
  if (new Set(spare).size > 1) return [];
  const rest: RenfoFree = spare.includes('jambes') ? 'haut' : spare.includes('haut') ? 'jambes' : 'complet';
  const fits = (z: RenfoFree) => !freeZones(z).some((x) => spare.includes(x));
  const past = (o.recent ?? []).map(plain);
  /** Le thème fait il y a le plus longtemps d'abord */
  const freshFirst = (ts: Theme[]) => {
    const age = (t: Theme) => { const i = past.findIndex((p) => p.endsWith(plain(t.name))); return i < 0 ? Infinity : i; };
    return ts.map((t, i) => ({ t, i })).sort((a, b) => (age(a.t) === age(b.t) ? a.i - b.i : age(b.t) - age(a.t))).map((x) => x.t);
  };
  const spread = (zone: RenfoFree, count: number): Theme[] => {
    // Une seule séance du haut : le thème le plus ancien, pour ne pas refaire la dernière
    if (count === 1 && zone === 'haut') return freshFirst([T.haut, ...(o.swims ? [T.tirage, T.poussee] : [T.poussee, T.tirage])]).slice(0, 1);
    const sets = SPLIT[zone];
    const set = freshFirst(sets[Math.min(count, sets.length) - 1]);
    return Array.from({ length: count }, (_, i) => set[i % set.length]);
  };

  const said = o.theme?.trim();
  let list: Theme[];
  if (n <= 0) list = [];
  else if (!said) list = spread(o.target && fits(o.target) ? o.target : rest, n);
  else {
    const parts = said.split(/\s*(?:[,;/+]|\bet\b|\bpuis\b)\s*/i).filter(Boolean);
    const zone = zoneOf(said) ?? o.target ?? rest;
    // « pecs, dos » pour deux séances : une chacun, dans son ordre
    if (n > 1 && parts.length === n) list = parts.map((p) => theme(p, zoneOf(p) ?? zone, 'le thème que tu as choisi'));
    else if (n === 1) list = [theme(said, zone, 'le thème que tu as choisi')];
    // « haut du corps » pour trois séances : ses mots, et des parties différentes
    else if (/^(?:du |le |les |tout le |muscu )*(?:haut|haut du corps|bas du corps|jambes|corps entier|full body|gainage)\b/.test(plain(said))) list = spread(zone, n).map((t) => ({ ...t, name: plain(t.name) === plain(said) ? said : `${said} : ${t.name}` }));
    // Un seul muscle plusieurs fois : la charge change, pas le thème
    else list = Array.from({ length: n }, (_, i) => theme(`${said}, ${['lourd', 'volume', 'léger'][i % 3]}`, zone, 'le même groupe, avec un effort différent, à 48 h d’écart', i % 3 === 2));
  }
  const left = o.level === 0 ? '3 à 4' : '2 à 3';
  const without = spare.map((z) => (z === 'jambes' ? 'les jambes' : 'les bras et les épaules')).join(' et ');
  return list.filter((t) => fits(t.libre)).map((t) => ({
    sport: 'strength',
    title: `Muscu libre : ${t.name}`,
    description: `${min} min à toi : ${t.what}${without ? `, en laissant ${without} tranquilles, échauffement compris` : ''}. ${t.libre === 'gainage' ? 'Arrête chaque position dès que le dos se creuse ou que le bassin tombe.' : `${t.easy ? 'Reste léger et garde' : 'Garde'} ${left} répétitions de marge à chaque série.`}`,
    durationMin: min,
    intensity: t.easy ? 'easy' : 'moderate',
    libre: t.libre,
  }));
}
