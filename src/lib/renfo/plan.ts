// Séances de renfo guidées : découpage en étapes (effort / repos), durée estimée,
// fatigue par zone, charge estimée, vérification des séances proposées par le coach.
import { AppData, RenfoBlock, RenfoItem, RenfoPlace, RenfoPlan, RenfoResult, RenfoSettings } from '../types';
import { EQUIP_LABEL, Equip, Exercise, FATIGUE_LABEL, FatigueZone, exercise } from './exercises';

export const PLACE_LABEL: Record<RenfoPlace, string> = { maison: 'à la maison', salle_club: 'salle du club', salle: 'en salle' };

export const DEFAULT_RENFO_SETTINGS: RenfoSettings = {
  clubGym: false,
  clubGymDay: 3,
  clubGymFrom: '17:30',
  clubGymTo: '18:30',
  outsideGym: false,
  outsideGymDays: [],
  homeEquip: [],
  clubCrossfit: false,
};

export function renfoSettings(data: Pick<AppData, 'renfoSettings'>): RenfoSettings {
  return { ...DEFAULT_RENFO_SETTINGS, ...(data.renfoSettings ?? {}) };
}

/** Repos entre les deux côtés d'un exo fait un côté puis l'autre */
export const SIDE_SWITCH_SEC = 5;

export interface Step {
  kind: 'work' | 'rest';
  /** Durée en secondes ; absente pour un effort en répétitions (l'athlète appuie sur « Fait ») */
  sec?: number;
  block: number;
  blockName: string;
  round: number;
  rounds: number;
  /** Place de l'exo dans le bloc (à partir de 0) et nombre d'exos du bloc */
  pos: number;
  count: number;
  item: RenfoItem;
  ex: Exercise;
  side?: 1 | 2;
  /** Repos : entre deux exos, changement de côté, entre deux tours, avant le bloc suivant */
  rest?: 'item' | 'side' | 'round' | 'block';
}

/** Découpe la séance en étapes, dans l'ordre. Les exos inconnus sont ignorés. */
export function buildSteps(plan: RenfoPlan): Step[] {
  const steps: Step[] = [];
  plan.blocks.forEach((b, bi) => {
    const items = b.items.filter((it) => exercise(it.ex));
    const rounds = Math.max(1, Math.round(b.rounds || 1));
    for (let r = 1; r <= rounds; r++) {
      items.forEach((item, pos) => {
        const ex = exercise(item.ex)!;
        const base = { block: bi, blockName: b.name, round: r, rounds, pos, count: items.length, item, ex };
        const timed = item.sec && item.sec > 0 ? item.sec : undefined;
        if (ex.sided && timed) {
          steps.push({ ...base, kind: 'work', sec: timed, side: 1 });
          steps.push({ ...base, kind: 'rest', sec: SIDE_SWITCH_SEC, rest: 'side' });
          steps.push({ ...base, kind: 'work', sec: timed, side: 2 });
        } else steps.push({ ...base, kind: 'work', sec: timed });
        const lastItem = pos === items.length - 1;
        const lastRound = r === rounds;
        const lastBlock = bi === plan.blocks.length - 1;
        let rest = 0;
        let kind: Step['rest'] = 'item';
        if (!lastItem) rest = item.restSec;
        else if (!lastRound) {
          rest = b.restRoundSec || item.restSec;
          kind = 'round';
        } else if (!lastBlock) {
          rest = b.restRoundSec || 60;
          kind = 'block';
        }
        if (rest > 0) steps.push({ ...base, kind: 'rest', sec: Math.round(rest), rest: kind });
      });
    }
  });
  return steps;
}

/** Nombre de répétitions moyen d'un texte « 12 », « 8 à 10 », « 10 par jambe » */
export function repsCount(reps?: string): number {
  const n = (reps ?? '').match(/\d+/g)?.map(Number) ?? [];
  if (!n.length) return 10;
  return n.length >= 2 ? (n[0] + n[1]) / 2 : n[0];
}

/** Durée d'une étape d'effort, en secondes (estimée pour les répétitions) */
export function workSec(step: Pick<Step, 'sec' | 'item' | 'ex'>): number {
  if (step.sec) return step.sec;
  const per = repsCount(step.item.reps) * step.ex.repSec;
  return Math.round(step.ex.sided ? per * 2 : per);
}

/** Durée estimée de la séance, en minutes (5 s de mise en place par exo) */
export function estimateMin(plan: RenfoPlan): number {
  const sec = buildSteps(plan).reduce((t, s) => t + (s.kind === 'rest' ? s.sec ?? 0 : workSec(s) + 5), 0);
  return Math.round(sec / 60);
}

/** Zones fatiguées, triées par temps d'effort ; une zone qui pèse moins de 20 % est laissée de côté */
export function fatigueOf(steps: Step[]): FatigueZone[] {
  const t: Partial<Record<FatigueZone, number>> = {};
  let total = 0;
  for (const s of steps) {
    if (s.kind !== 'work') continue;
    const sec = workSec(s);
    total += sec;
    for (const z of s.ex.fatigue) t[z] = (t[z] ?? 0) + sec;
  }
  return (Object.entries(t) as [FatigueZone, number][])
    .filter(([, v]) => total && v / total >= 0.2)
    .sort((a, b) => b[1] - a[1])
    .map(([z]) => z);
}

/**
 * Charge estimée, à l'échelle d'Intervals.icu (1 h à fond = 100) :
 * heures passées dans la séance × (ressenti / 10)². Prudent : 30 min à 7/10 = 24.
 */
export function renfoLoad(activeMin: number, rpe: number): number {
  return Math.round((activeMin / 60) * (rpe / 10) ** 2 * 100);
}

export function fatigueText(zones: FatigueZone[]): string {
  if (!zones.length) return 'peu de fatigue (échauffement, mobilité)';
  return zones.map((z) => FATIGUE_LABEL[z]).join(', ');
}

const FATIGUE_PHRASE: Record<FatigueZone, string> = { jambes: 'les jambes', haut: 'le haut du corps', gainage: 'le gainage', impacts: 'les impacts des sauts' };

/** « surtout les jambes, puis le gainage » */
export function fatigueSentence(zones: FatigueZone[]): string {
  if (!zones.length) return 'peu de fatigue';
  const [first, ...rest] = zones.map((z) => FATIGUE_PHRASE[z]);
  return `surtout ${first}${rest.length ? `, puis ${rest.join(' et ')}` : ''}`;
}

/** Phrase de fin de séance : ce que le coach va en faire */
export function fatigueAdvice(zones: FatigueZone[], rpe: number, activeMin: number): string {
  if (activeMin < 15) return 'Séance courte : peu d’effet sur la suite.';
  const legs = zones.includes('jambes');
  const impacts = zones.includes('impacts');
  if (rpe >= 7 && (legs || impacts)) return 'Le coach évitera une séance dure de course ou de vélo demain.';
  if (rpe >= 7 && zones.includes('haut')) return 'Le coach en tiendra compte pour ta prochaine séance de natation.';
  return 'Le coach le note pour la suite de ta semaine.';
}

/** Les exos de la séance, dans l'ordre, sans doublon */
export function planExercises(plan: RenfoPlan): Exercise[] {
  const seen = new Set<string>();
  const out: Exercise[] = [];
  for (const b of plan.blocks)
    for (const it of b.items) {
      const ex = exercise(it.ex);
      if (ex && !seen.has(ex.id)) {
        seen.add(ex.id);
        out.push(ex);
      }
    }
  return out;
}

/** Effort prévu pour un exo : « 40 s », « 30 s par côté », « 12 répétitions », « 10 par jambe » */
export function effortLabel(item: RenfoItem, ex: Exercise): string {
  if (item.sec) return `${item.sec} s${ex.sided ? ' par côté' : ''}`;
  const r = (item.reps ?? '').trim() || '10';
  if (/[a-z]/i.test(r)) return r;
  return `${r} répétitions${ex.sided ? ' par côté' : ''}`;
}

// ---------- Vérification d'une séance proposée par le coach ----------

export function placeAllowed(place: RenfoPlace, s: RenfoSettings): boolean {
  if (place === 'salle_club') return s.clubGym;
  if (place === 'salle') return s.outsideGym;
  return true;
}

/** Ce qui manque pour faire l'exo à cet endroit (null = possible) */
export function missingFor(ex: Exercise, place: RenfoPlace, s: RenfoSettings): string | null {
  if (place !== 'maison') return null;
  if (ex.gymOnly) return 'une salle';
  if (!ex.needs.length) return null;
  if (ex.needs.some((e) => s.homeEquip.includes(e))) return null;
  return ex.needs.map((e) => EQUIP_LABEL[e as Equip].toLowerCase()).join(' ou ');
}

export function checkRenfo(plan: RenfoPlan, durationMin: number, s: RenfoSettings, name: string): string[] {
  const out: string[] = [];
  if (!placeAllowed(plan.place, s)) out.push(`renfo « ${name} » : l'athlète n'a pas coché ${plan.place === 'salle_club' ? 'la salle du club' : "de salle hors club"} dans ses réglages`);
  for (const b of plan.blocks)
    for (const it of b.items) {
      const ex = exercise(it.ex);
      if (!ex) {
        out.push(`renfo « ${name} » : exo inconnu « ${it.ex} », utilise seulement les id de la bibliothèque`);
        continue;
      }
      if (!it.sec && !it.reps) out.push(`renfo « ${name} » : ${ex.id} sans sec ni reps`);
      if (ex.hold && !it.sec) out.push(`renfo « ${name} » : ${ex.id} est une position tenue, donne sec`);
      const miss = missingFor(ex, plan.place, s);
      if (miss) out.push(`renfo « ${name} » : ${ex.id} demande ${miss}, que l'athlète n'a pas à la maison`);
    }
  if (!out.length) {
    const est = estimateMin(plan);
    if (Math.abs(est - durationMin) > Math.max(8, durationMin * 0.35))
      out.push(`renfo « ${name} » : le contenu fait environ ${est} min pour une durée de ${durationMin} min, mets-les d'accord`);
  }
  return out;
}

/** Résumé court pour le coach et les cartes : « à la maison · 2 blocs · squat 40 s, … » */
export function describeRenfo(plan: RenfoPlan): string {
  const blocks = plan.blocks.map(
    (b: RenfoBlock) =>
      `${b.name} ${b.rounds} tour${b.rounds > 1 ? 's' : ''} : ${b.items
        .map((it) => {
          const ex = exercise(it.ex);
          const eff = it.sec ? `${it.sec} s` : `${it.reps ?? '?'} rép.`;
          return `${it.ex} ${eff}${it.rpe ? ` à ${it.rpe}/10` : ''}${it.variant ? ` (${it.variant})` : ''}${ex ? '' : ' (inconnu)'}`;
        })
        .join(', ')}`,
  );
  const contacts = plioContacts(plan);
  return `${PLACE_LABEL[plan.place]} · ${blocks.join(' / ')}${contacts ? ` · environ ${contacts} contacts de sauts` : ''}`;
}

export function describeResult(r: RenfoResult): string {
  if (r.declared) return `${r.activeMin} min${r.what ? ` (${r.what})` : ''}, charge ${r.load}, fatigue : ${fatigueText(r.fatigue)}`;
  return `${r.activeMin} min, ${r.workDone}/${r.workTotal} efforts faits, charge ${r.load}, fatigue : ${fatigueText(r.fatigue)}`;
}

/** Nombre de contacts au sol des sauts de la séance (c'est comme ça qu'on dose la pliométrie) */
export function plioContacts(plan: RenfoPlan): number {
  let n = 0;
  for (const b of plan.blocks)
    for (const it of b.items) {
      const ex = exercise(it.ex);
      if (!ex || ex.group !== 'plio') continue;
      let per = 0;
      if (it.sec) per = it.sec / ex.repSec;
      else {
        // « 8 à 10 » : on compte le haut de la fourchette
        const nums = (it.reps ?? '').match(/\d+/g);
        per = nums ? Number(nums[nums.length - 1]) : 10;
      }
      n += per * (ex.sided ? 2 : 1) * Math.max(1, b.rounds);
    }
  return Math.round(n);
}
