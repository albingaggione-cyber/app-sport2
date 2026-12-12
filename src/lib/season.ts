import { addDays, daysBetween, todayISO } from './dates';
import { AppData, Phase, SeasonBlock, SeasonPlan } from './types';

// Plan de saison : les grandes phases jusqu'aux échéances. Le coach le propose et le révise,
// l'athlète le valide. Le détail des séances reste sur 1 à 2 semaines.

export const PHASES: Record<Phase, { label: string; color: string; hint: string }> = {
  calibrage: { label: 'Calibrage', color: '#9AA3B2', hint: 'Tests et repères pour régler le plan' },
  foncier: { label: 'Foncier', color: '#38BDF8', hint: 'Endurance, volume progressif, technique' },
  developpement: { label: 'Développement', color: '#4ADE80', hint: 'Qualités clés : seuil, VMA, vitesse' },
  specifique: { label: 'Spécifique', color: '#FACC15', hint: "Efforts proches de l'échéance, enchaînements" },
  affutage: { label: 'Affûtage', color: '#FB923C', hint: 'Moins de volume, on garde l’intensité' },
  competition: { label: 'Compétition', color: '#FF5A5F', hint: 'Échéance et récupération' },
  transition: { label: 'Transition', color: '#C084FC', hint: 'Coupure, récupération active' },
};

export const CALIBRATION_DAYS = 14;

export function weeksIn(b: SeasonBlock): number {
  return Math.max(1, Math.round((daysBetween(b.start, b.end) + 1) / 7));
}

/** Bloc en cours aujourd'hui (ou au jour donné) */
export function currentBlock(plan: SeasonPlan | undefined, day = todayISO()): SeasonBlock | undefined {
  return plan?.blocks.find((b) => b.start <= day && day <= b.end);
}

/** Numéro de la semaine dans le bloc (1 = première) */
export function weekOfBlock(b: SeasonBlock, day = todayISO()): number {
  return Math.floor(daysBetween(b.start, day) / 7) + 1;
}

/** Lundi de la semaine qui contient ce jour */
export function mondayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;
  return addDays(day, -dow);
}

export function isEasyWeek(b: SeasonBlock, day = todayISO()): boolean {
  return !!b.easyWeeks?.includes(mondayOf(day));
}

/** Où en est le calibrage : jour 1 à 14, ou rien */
export function calibrationDay(plan: SeasonPlan | undefined, day = todayISO()): number | undefined {
  if (plan?.status !== 'calibrage' || !plan.calibrationStart) return undefined;
  const n = daysBetween(plan.calibrationStart, day) + 1;
  return n >= 1 ? Math.min(n, CALIBRATION_DAYS) : undefined;
}

/** « Plan provisoire · calibrage J5/14 », « Plan calibré »… */
export function statusLabel(plan: SeasonPlan): string {
  if (plan.status === 'calibre') return 'Plan calibré';
  const d = calibrationDay(plan);
  if (plan.status === 'calibrage') return d ? `Plan provisoire · calibrage J${d}/${CALIBRATION_DAYS}` : 'Plan provisoire · calibrage';
  return 'Plan provisoire';
}

/** Une ligne « où j'en suis » : « Foncier · sem. 2/4 », « Calibrage J5/14 », « Plan de saison à faire » */
export function seasonSummary(plan: SeasonPlan | undefined, day = todayISO()): string {
  if (!plan) return 'Plan de saison à faire';
  const cal = calibrationDay(plan, day);
  if (cal !== undefined) return `Calibrage J${cal}/${CALIBRATION_DAYS}`;
  const b = currentBlock(plan, day);
  if (b) return `${PHASES[b.phase].label} · sem. ${weekOfBlock(b, day)}/${weeksIn(b)}${isEasyWeek(b, day) ? ' (décharge)' : ''}`;
  return statusLabel(plan);
}

/** Blocs terminés récemment sans bilan : le coach doit le faire */
export function blocksToReview(plan: SeasonPlan | undefined, day = todayISO()): SeasonBlock[] {
  return (plan?.blocks ?? []).filter((b) => b.end < day && b.end >= addDays(day, -21) && !b.review);
}

/** Problèmes d'un plan proposé (dates, chevauchements) ; vide = OK */
export function checkSeason(plan: { blocks: Omit<SeasonBlock, 'id'>[] }): string[] {
  const out: string[] = [];
  const blocks = [...plan.blocks].sort((a, b) => a.start.localeCompare(b.start));
  if (!blocks.length) out.push('plan de saison sans bloc');
  blocks.forEach((b, i) => {
    if (b.end < b.start) out.push(`bloc « ${b.title} » : fin avant le début`);
    const next = blocks[i + 1];
    if (next && next.start <= b.end) out.push(`blocs « ${b.title} » et « ${next.title} » qui se chevauchent`);
    for (const w of b.easyWeeks ?? []) if (w < mondayOf(b.start) || w > b.end) out.push(`bloc « ${b.title} » : semaine de décharge ${w} hors du bloc`);
  });
  return out;
}

/** Nombre de semaines avec au moins une activité de la montre (sur les 12 dernières) */
export function historyWeeks(data: AppData, day = todayISO()): number {
  const from = addDays(day, -84);
  return new Set(data.activities.filter((a) => a.date >= from).map((a) => mondayOf(a.date))).size;
}
