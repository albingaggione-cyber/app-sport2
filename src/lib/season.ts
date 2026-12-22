import { clubCoaching } from './clubCoaching';
import { addDays, daysBetween, formatShort, todayISO } from './dates';
import { liveText, oldValueMentions } from './liveText';
import { sportInfo } from './sports';
import { AppData, Phase, SeasonBasis, SeasonBlock, SeasonPlan, SeasonSplit } from './types';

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

// ---------- Plan à jour avec le reste de l'app ----------

/** Les repères du moment, gardés avec le plan quand il est écrit */
export function seasonBasis(data: Pick<AppData, 'profile' | 'goals' | 'clubCoaching'>): SeasonBasis {
  return {
    ftpW: data.profile.ftpW,
    vmaKmh: data.profile.vmaKmh,
    swim400: data.profile.swim400,
    goals: Object.fromEntries(data.goals.map((g) => [g.id, `${g.name}|${g.date}|${g.priority}`])),
    clubSports: [...clubCoaching(data).sports],
  };
}

const fr = (n: number) => String(n).replace('.', ',');

/**
 * Ce qui a changé dans l'app depuis que le plan a été écrit (repères, objectifs, coachs du club),
 * et les textes du plan qui citent encore une ancienne valeur. Vide = le plan suit.
 */
export function seasonDrift(data: AppData): string[] {
  const plan = data.season;
  if (!plan?.basis) return [];
  const b = plan.basis;
  const p = data.profile;
  const out: string[] = [];
  // Repères du profil : signalés seulement si un texte du plan cite encore l'ancienne valeur
  // (un plan écrit avec des valeurs vivantes suit tout seul).
  for (const m of seasonStaleTexts(plan, b, p))
    out.push(`le plan parle encore de ${m} (${m.startsWith('FTP') ? `${p.ftpW} W` : m.startsWith('VMA') ? `${fr(p.vmaKmh)} km/h` : p.swim400.replace(':', "'")} aujourd'hui)`);
  const now = new Map(data.goals.map((g) => [g.id, g]));
  for (const [id, was] of Object.entries(b.goals)) {
    const [name, date, prio] = was.split('|');
    const g = now.get(id);
    if (!g) {
      if (date >= todayISO()) out.push(`objectif « ${name} » supprimé`);
      continue;
    }
    if (g.date !== date) out.push(`« ${g.name} » déplacé du ${formatShort(date)} au ${formatShort(g.date)}`);
    if (g.priority !== prio) out.push(`« ${g.name} » passé en priorité ${g.priority}`);
  }
  for (const g of data.goals) if (!(g.id in b.goals) && g.date >= todayISO()) out.push(`nouvel objectif « ${g.name} » (${formatShort(g.date)})`);
  const club = clubCoaching(data).sports;
  const added = club.filter((s) => !b.clubSports.includes(s));
  const removed = b.clubSports.filter((s) => !club.includes(s));
  if (added.length) out.push(`${added.map((s) => sportInfo(s).label.toLowerCase()).join(', ')} désormais géré par le club`);
  if (removed.length) out.push(`${removed.map((s) => sportInfo(s).label.toLowerCase()).join(', ')} plus géré par le club`);
  for (const c of data.capClub ?? [])
    if (c.publie > plan.updatedAt && c.fin >= todayISO()) out.push(`nouveau cap du club : « ${c.texte.length > 90 ? `${c.texte.slice(0, 90).trimEnd()}…` : c.texte} »`);
  // Blocs à venir qui prévoient des séances du coach dans un sport que le club gère
  const today = todayISO();
  for (const blk of plan.blocks) {
    if (blk.end < today) continue;
    const clash = (blk.split ?? []).filter((x) => x.coach > 0 && club.includes(x.sport));
    if (clash.length && !added.length)
      out.push(`bloc « ${blk.title} » : séances du coach prévues en ${clash.map((x) => sportInfo(x.sport).label.toLowerCase()).join(', ')}, géré par le club`);
  }
  return out;
}

/** Textes du plan qui écrivent encore en dur une valeur du profil qui a changé */
export function seasonStaleTexts(plan: SeasonPlan, old: SeasonBasis | undefined, profile: AppData['profile']): string[] {
  if (!old) return [];
  const texts = [plan.summary, plan.why, ...plan.blocks.flatMap((b) => (b.end >= todayISO() ? [b.title, b.focus, b.why] : []))];
  return [...new Set(texts.flatMap((t) => oldValueMentions(t, old, profile)))];
}

/** « Course 3 (1 club) » ; les sports sans séance sont omis */
export function splitLabel(x: SeasonSplit): string {
  const total = x.club + x.coach;
  const who = x.club && x.coach ? ` (${x.club} club)` : x.club ? ' club' : '';
  return `${sportInfo(x.sport).label} ${total}${who}`;
}

/** Texte du plan rendu avec les valeurs vivantes */
export function seasonText(text: string | undefined, data: AppData): string {
  return liveText(text, data);
}
