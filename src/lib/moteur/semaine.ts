import type { Proposal } from '../coach';
import { clubManages } from '../clubCoaching';
import { addDays, dayName, daysBetween, formatDuration, todayISO } from '../dates';
import { manualActivities } from '../forme';
import { parseClock, parseTargets, predictRun } from '../goalGaps';
import { overlapping } from '../overlap';
import { currentBlock, isEasyWeek, weekOfBlock } from '../season';
import { sportInfo } from '../sports';
import { AppData, ClubSlot, Goal, Phase, Session, Sport } from '../types';
import { hardness, isUnknown, Problem, Quality, readClub, RuleContext, TICK, weekProblems } from './regles';
import { buildSession, Content } from './seances';

// Le moteur : construit ou adapte UNE semaine à partir des données de l'app et d'une commande chiffrée.
// L'IA n'écrit pas les séances : elle traduit la demande en commande (Order), et explique le résultat.
// Méthode : chaque séance a plusieurs options (garder, déplacer, alléger, raccourcir, supprimer…), chacune avec un coût ;
// on cherche la combinaison qui casse le moins de règles (regles.ts) en changeant le moins de choses.

export interface Window {
  /** AAAA-MM-JJ */
  date: string;
  from: string;
  to: string;
  /** Une piscine est accessible sur ce créneau, hors club */
  pool?: boolean;
}

/** La commande : ce que la petite IA tire du message de l'athlète */
export interface Order {
  monday: string;
  windows: Window[];
  /** Ajouter ce qui manque pour la course visée (sinon : adapter seulement les séances prévues) */
  fill?: boolean;
  /** N'ajouter que dans ces sports */
  only?: Sport[];
  /** Séances voulues dans un sport, club compris */
  want?: Partial<Record<Sport, number>>;
  /** Part du volume prévu à garder (fatigue : 0,8) */
  keep?: number;
  /** Jours à garder calmes (examens…) */
  calm?: string[];
  /** Jours sans entraînement possible */
  off?: string[];
  banned?: { sport: Sport; until: string }[];
  /** Déplacements demandés par l'athlète : non discutés, le reste s'adapte autour */
  move?: { id: string; date: string; startTime: string }[];
  /** Le club lève le pied en ce moment : l'intensité vient d'abord de ses séances */
  clubEasy?: boolean;
  today?: string;
}

export interface WeekPlan {
  proposal: Proposal;
  /** Créneaux du club à cocher sur Epeak, avant toute séance en plus */
  ticks: { slot: ClubSlot; why: string }[];
  /** Pourquoi chaque changement : id de séance (ou titre d'une nouvelle) → raisons */
  reasons: { name: string; why: string[] }[];
  notes: string[];
  /** La semaine obtenue, club compris */
  week: Session[];
  /** Règles encore cassées (impossible de faire mieux avec ces disponibilités) */
  problems: Problem[];
}

// ---------- Ce qu'il faut pour chaque course, par ordre d'importance ----------

type Format = 'classtri' | 'S' | 'M' | 'L' | 'course';
/** sport, qualité, durée idéale, durée minimale, importance */
type Need = { sport: Sport; quality: Quality; min: number; least: number; value: number };
const need = (sport: Sport, quality: Quality, min: number, least: number, value: number): Need => ({ sport, quality, min, least, value });

const NEEDS: Record<Format, Need[]> = {
  classtri: [
    need('swim', 'allure400', 60, 40, 40),
    need('run', 'vma', 55, 40, 40),
    need('swim', 'technique', 60, 40, 32),
    need('run', 'endurance', 45, 30, 30),
    need('run', 'seuil', 55, 40, 24),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 75, 45, 16),
    need('swim', 'technique', 60, 40, 15),
  ],
  S: [
    need('run', 'vma', 55, 40, 38),
    need('swim', 'allure400', 60, 40, 36),
    need('bike', 'pma', 60, 45, 36),
    need('swim', 'technique', 60, 40, 30),
    need('bike', 'long', 120, 70, 28),
    need('run', 'endurance', 45, 30, 28),
    need('run', 'seuil', 55, 40, 20),
    need('strength', 'renfo', 25, 11, 18),
  ],
  M: [
    need('bike', 'seuil', 65, 45, 38),
    need('run', 'seuil', 55, 40, 36),
    need('bike', 'long', 150, 80, 34),
    need('swim', 'technique', 60, 40, 32),
    need('run', 'long', 75, 45, 30),
    need('swim', 'allure400', 60, 40, 26),
    need('run', 'endurance', 45, 30, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 60, 45, 14),
  ],
  L: [
    need('bike', 'long', 210, 100, 40),
    need('run', 'long', 90, 50, 38),
    need('bike', 'seuil', 75, 45, 36),
    need('swim', 'technique', 70, 40, 32),
    need('run', 'seuil', 60, 40, 28),
    need('swim', 'technique', 60, 40, 24),
    need('run', 'endurance', 50, 30, 20),
    need('strength', 'renfo', 25, 11, 18),
    need('bike', 'endurance', 75, 45, 16),
  ],
  course: [
    need('run', 'seuil', 60, 40, 38),
    need('run', 'long', 90, 45, 36),
    need('run', 'vma', 55, 40, 32),
    need('run', 'endurance', 45, 30, 30),
    need('strength', 'renfo', 25, 11, 20),
    need('run', 'endurance', 40, 30, 18),
    need('bike', 'endurance', 60, 45, 12),
  ],
};
/** Importance d'une séance demandée par l'athlète : elle passe avant son volume maximum, mais pas avant sa santé */
const WANTED = 150;
const HARD: Quality[] = ['vma', 'seuil', 'pma', 'allure400'];

const ROLE: Record<Quality, string> = {
  endurance: 'du fond sans fatigue, pour encaisser les séances dures',
  long: 'l’endurance dont la course a besoin',
  vma: 'la vitesse de base en course à pied',
  seuil: 'tenir une allure rapide longtemps',
  pma: 'la puissance à vélo, sans impact',
  technique: 'avancer plus vite à effort égal dans l’eau',
  allure400: 'l’allure exacte à tenir sur le 400 m',
  renfo: 'protéger tendons et épaules',
};

function formatOf(g?: Goal): Format {
  const t = `${g?.name ?? ''} ${g?.targets ?? ''}`;
  if (/class\s*tri|class\s*triathlon/i.test(t)) return 'classtri';
  if (/\b(XL|L)\b|half|70\.3|iron\s?man|longue distance/i.test(t)) return 'L';
  if (/\b(XS|S)\b|sprint|découverte/i.test(t)) return 'S';
  if (/marathon|\bsemi\b|\b(5|10)\s?km\b|trail|cross/i.test(t) && !/tri/i.test(t)) return 'course';
  return 'M';
}

/** Phase de la semaine : celle du plan de saison, sinon comptée à rebours depuis la course */
function phaseOf(data: AppData, monday: string, goal?: Goal): Phase {
  const b = currentBlock(data.season, monday);
  if (b) return b.phase;
  const weeks = goal ? daysBetween(monday, goal.date) / 7 : 99;
  return weeks < 2 ? 'affutage' : weeks < 8 ? 'specifique' : weeks < 16 ? 'developpement' : 'foncier';
}

/** Retard sur le chrono visé, en part du temps (0,05 = 5 %) */
function gap(data: AppData, sport: 'swim' | 'run', goal?: Goal): number {
  const t = parseTargets(goal?.targets ?? '').find((x) => x.sport === sport);
  if (!t) return 0;
  const p = data.profile;
  const now = sport === 'run' ? (p.vmaKmh ? predictRun(t.meters, p.vmaKmh) : 0) : t.meters === 400 ? parseClock(p.swim400 || '') : 0;
  return now ? Math.max(0, now / t.sec - 1) : 0;
}

/** Les besoins de la semaine : course visée × phase × écarts, dans l'ordre d'importance */
function needsFor(data: AppData, order: Order, phase: Phase, goal?: Goal): Need[] {
  const behind = gap(data, 'swim', goal) - gap(data, 'run', goal);
  const first: Sport | undefined = Math.abs(behind) < 0.01 ? undefined : behind > 0 ? 'swim' : 'run';
  const taper = phase === 'affutage' || phase === 'competition';
  const list = NEEDS[formatOf(goal)].map((n) => {
    const hard = HARD.includes(n.quality);
    let value = n.value + (n.sport === first ? 5 : 0);
    if (phase === 'foncier' && hard) value *= 0.7;
    if (phase === 'transition' && hard) value = 0;
    if (taper && (n.quality === 'renfo' || n.quality === 'long')) value *= 0.4;
    // Affûtage : volume réduit d'environ moitié, intensité et fréquence gardées
    const scale = taper ? 0.6 : 1;
    return { ...n, value, min: Math.max(n.least, Math.round((n.min * scale) / 5) * 5) };
  });
  return list.filter((n) => n.value > 0 && (!order.only || order.only.includes(n.sport))).sort((a, b) => b.value - a.value);
}

// ---------- Les options de chaque séance ----------

const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const to5 = (x: number) => Math.round(x / 5) * 5;

interface Option {
  cost: number;
  /** Absent = séance supprimée ou besoin laissé de côté */
  session?: Session;
  why?: string;
}
interface State {
  sessions: Session[];
  cost: number;
  score: number;
  picks: Option[];
}

function qualityOf(s: Session): Quality {
  if (s.sport === 'strength') return 'renfo';
  const read = readClub(`${s.title}\n${s.description}`, s.sport).quality;
  // « 3 × 8 min à 88 % VMA » contient VMA : le titre tranche
  const title = readClub(s.title, s.sport).quality;
  if (s.intensity === 'easy') return /longue/i.test(s.title) ? 'long' : s.sport === 'swim' ? 'technique' : 'endurance';
  return title ?? read ?? (s.sport === 'swim' ? 'technique' : 'endurance');
}

const LEAST: Record<Sport, number> = { run: 25, bike: 40, swim: 30, strength: 11, other: 30 };
const BIKE_FOR: Partial<Record<Quality, Quality>> = { vma: 'pma', seuil: 'seuil', long: 'long', endurance: 'endurance' };

/** Les moments possibles pour une séance de cette durée */
function places(windows: Window[], min: number): { date: string; startTime: string }[] {
  return windows.flatMap((w) => {
    const [a, b] = [minutes(w.from), minutes(w.to)];
    if (b - a < min) return [];
    // Au début de la plage, ou calée à la fin (utile quand une autre séance occupe le début)
    return [...new Set([a, to5(b - min)])].map((m) => ({ date: w.date, startTime: hhmm(m) }));
  });
}

export function planWeek(data: AppData, order: Order): WeekPlan {
  const { monday } = order;
  const today = order.today ?? todayISO();
  const sunday = addDays(monday, 6);
  const p = data.profile;
  const goal = [...data.goals].filter((g) => g.date >= monday).sort((a, b) => a.priority.localeCompare(b.priority) || a.date.localeCompare(b.date))[0];
  const phase = phaseOf(data, monday, goal);
  const block = currentBlock(data.season, monday);
  const easyWeek = !!block && isEasyWeek(block, monday);
  const age = p.birthYear ? +monday.slice(0, 4) - p.birthYear : 30;
  const inWeek = (d: string) => d >= monday && d <= sunday;
  const windows = order.windows.filter((w) => inWeek(w.date) && w.date >= today && !order.off?.includes(w.date));

  const near = data.sessions.filter((s) => s.date >= addDays(monday, -2) && s.date <= addDays(sunday, 2) && s.status !== 'missed');
  // Demande limitée à un sport : les séances des autres sports ne bougent pas
  const mine = near.filter((s) => inWeek(s.date) && s.source === 'ai' && s.status === 'planned' && s.date >= today && (!order.only || order.only.includes(s.sport)));
  const fixed = near.filter((s) => !mine.includes(s));
  const planned = near.filter((s) => inWeek(s.date)).reduce((t, s) => t + s.durationMin, 0);

  const month = addDays(today, -30);
  const runs = [...data.activities, ...manualActivities(data)].filter((a) => a.sport === 'run' && a.date >= month);
  const hours = p.weeklyHoursMax || (age < 18 ? age : 0);
  let cap = Math.min(hours, age < 18 ? age : 99) * 60 * (easyWeek ? 0.7 : 1);
  // Historique connu : pas plus d'un tiers au-dessus de la plus grosse semaine récente
  const recent = recentWeeks(data, monday);
  if (cap && recent.filter(Boolean).length >= 3) cap = Math.min(cap, Math.max(150, Math.max(...recent) * 1.33));
  // Les séances du club ne bougent pas : la cible ne descend pas en dessous
  const clubMin = fixed.filter((s) => inWeek(s.date)).reduce((t, s) => t + s.durationMin, 0);
  const target = order.keep ? Math.min(cap || Infinity, planned * order.keep * 1.05) : cap;
  const ctx: RuleContext = {
    monday,
    maxMin: target && to5(Math.max(clubMin, target)),
    maxHard: order.keep || order.clubEasy || easyWeek || phase === 'foncier' || phase === 'affutage' || (p.weeklyHoursMax && p.weeklyHoursMax < 5) ? 2 : 3,
    longestRunMin: Math.max(0, ...runs.map((a) => a.durationMin)),
    calm: order.calm ?? [],
    banned: order.banned ?? [],
    goals: data.goals,
    young: age < 18,
  };
  // Sans plan de saison : cycles de 4 semaines comptés à rebours depuis la course
  const week = block ? weekOfBlock(block, monday) - 1 : goal ? (400 - Math.floor(daysBetween(monday, goal.date) / 7)) % 4 : 0;
  const format = formatOf(goal);
  const drills = clubDrills(data);
  const make = (sport: Sport, quality: Quality, min: number, second?: boolean): Content => buildSession({ sport, quality, min, week, specific: phase === 'specifique' || phase === 'affutage', event: format === 'classtri' || format === 'course' ? format : undefined, drills, second }, p);
  const isBanned = (sport: Sport, date: string) => ctx.banned.some((b) => b.sport === sport && date <= b.until);

  // 1. Séances déjà prévues par le coach
  const adapt = (s: Session): Option[] => {
    const q = qualityOf(s);
    const intensity = hardness(s);
    const value = s.key || intensity === 'hard' ? 34 : intensity === 'moderate' || q === 'long' ? 20 : 16;
    const pinned = order.move?.find((m) => m.id === s.id);
    const variants: { cost: number; content?: Content }[] = [{ cost: 0 }];
    const shorter = (sport: Sport, quality: Quality, cost: number) => {
      for (const [f, extra] of [[0.75, 3], [0.6, 6], [0.45, 10]] as const) {
        const min = to5(s.durationMin * f);
        if (min >= LEAST[sport]) variants.push({ cost: cost + extra, content: make(sport, quality, min) });
      }
    };
    if (s.sport === 'run' && isBanned('run', s.date)) {
      const b = BIKE_FOR[q] ?? 'endurance';
      variants.push({ cost: 4, content: make('bike', b, Math.max(45, s.durationMin)) });
    } else {
      shorter(s.sport, q, intensity === 'hard' ? 2 : 0);
      if (intensity !== 'easy' && s.sport !== 'strength') {
        const easy: Quality = s.sport === 'swim' ? 'technique' : 'endurance';
        const cost = intensity === 'hard' ? 20 : 3;
        variants.push({ cost, content: make(s.sport, easy, Math.max(LEAST[s.sport], Math.min(60, to5(s.durationMin)))) });
        shorter(s.sport, easy, cost);
      }
    }
    const out: Option[] = [{ cost: value }];
    for (const v of variants) {
      const next: Session = { ...s, ...(v.content ?? {}) };
      if (v.content) {
        // Un contenu neuf ne garde ni les blocs ni les exos de l'ancien
        next.steps = v.content.steps;
        next.distanceKm = v.content.distanceKm;
        next.renfo = v.content.renfo;
        next.key = s.key && v.content.intensity !== 'easy' ? true : undefined;
        if (next.sport !== s.sport && clubManages(data, next.sport)) next.whyNotClub = `remplace la séance de ${sportInfo(s.sport).label.toLowerCase()}, interdite en ce moment`;
      }
      if (pinned) {
        out.push({ cost: v.cost, session: { ...next, date: pinned.date, startTime: pinned.startTime } });
        continue;
      }
      if (!order.off?.includes(s.date)) out.push({ cost: v.cost, session: next });
      for (const w of places(next.sport === 'swim' ? windows.filter((x) => x.pool) : windows, next.durationMin))
        if (w.date !== s.date) out.push({ cost: v.cost + 4 + Math.abs(daysBetween(s.date, w.date)) / 2, session: { ...next, ...w } });
    }
    // Créneau demandé déjà pris par le club : elle reste où elle est, et on le dit
    return pinned ? [...out.slice(1), { cost: 500, session: s }] : out;
  };
  const items: Option[][] = [...mine].sort((a, b) => +!!order.move?.some((m) => m.id === b.id) - +!!order.move?.some((m) => m.id === a.id)).map(adapt);

  // 2. Ce qui manque : les séances du club comptent d'abord, puis celles déjà prévues
  const roles: { s: Session; n: Need }[] = [];
  if (order.fill || order.want) {
    let open = needsFor(data, order, phase, goal);
    const present = near.filter((s) => inWeek(s.date) && !isBanned(s.sport, s.date)).sort((a, b) => +(b.source === 'club') - +(a.source === 'club'));
    const cover = (s: Session, n?: Need) => {
      if (!n) return false;
      open = open.filter((x) => x !== n);
      roles.push({ s, n });
      return true;
    };
    const rest = present.filter((s) => !cover(s, open.find((n) => n.sport === s.sport && n.quality === qualityOf(s) && !isUnknown(s))));
    // Contenu inconnu ou autre : elle compte quand même pour une séance de ce sport
    for (const s of rest) cover(s, open.find((n) => n.sport === s.sport && (isUnknown(s) || !HARD.includes(n.quality))));
    for (const sport of Object.keys(order.want ?? {}) as Sport[]) {
      const missing = order.want![sport]! - present.filter((s) => s.sport === sport).length;
      const list = open.filter((n) => n.sport === sport).slice(0, Math.max(0, missing)).map((n) => ({ ...n, value: WANTED }));
      while (list.length < missing) list.push(need(sport, sport === 'swim' ? 'technique' : sport === 'strength' ? 'renfo' : 'endurance', 50, 35, WANTED));
      open = [...open.filter((n) => n.sport !== sport && order.fill), ...list];
    }
    const seen = new Set<string>();
    let k = 0;
    const newId = (): string => (data.sessions.some((x) => x.id === `nouvelle-${++k}`) ? newId() : `nouvelle-${k}`);
    for (const n of open.sort((a, b) => b.value - a.value)) {
      const kind = n.sport + n.quality;
      items.push(fillOptions(n, newId(), seen.has(kind)));
      seen.add(kind);
    }
  }

  function fillOptions(n: Need, id: string, second: boolean): Option[] {
    const out: Option[] = [{ cost: n.value }];
    const club = clubManages(data, n.sport);
    const why = ROLE[n.quality];
    for (const slot of data.clubPlanning?.slots ?? []) {
      if (slot.mine || slot.sport !== n.sport || isBanned(slot.sport, slot.date) || !inside(slot, windows)) continue;
      // Contenu inconnu avant de cocher : on se fie à la dernière séance du même créneau
      const last = data.clubPlanning!.past.filter((x) => x.title === slot.title && x.sport === slot.sport).sort((a, b) => b.date.localeCompare(a.date))[0];
      const s: Session = { id: `${TICK}${slot.date} ${slot.startTime}`, date: slot.date, startTime: slot.startTime, sport: slot.sport, title: slot.title, description: last?.description ?? '', durationMin: slot.durationMin, source: 'club', status: 'planned' };
      const q = last && qualityOf(s);
      out.push({ cost: q === n.quality ? 0 : 6, session: s, why: q === n.quality ? `ce créneau travaille d'habitude ${why}` : 'une séance encadrée par tes coachs avant une séance seul' });
    }
    for (const f of [1, 0.8, 0.65]) {
      const min = to5(n.min * f);
      if (min < n.least && f < 1) continue;
      const content = make(n.sport, n.quality, min, second);
      const ok = windows.filter((w) => n.sport !== 'swim' || w.pool);
      for (const w of places(ok, content.durationMin)) {
        if (isBanned(n.sport, w.date)) continue;
        // Une sortie longue se fait mieux le week-end
        const cost = (1 - f) * 12 + (club ? 10 : 0) + (n.quality === 'long' && w.date < addDays(monday, 5) ? 6 : 0);
        out.push({ cost, session: { ...content, ...w, id, source: 'ai', status: 'planned', ...(HARD.includes(n.quality) || (n.quality === 'long' && n.value >= 30) ? { key: true } : {}), ...(club ? { whyNotClub: whyNotClub(data, n.sport, w.date) } : {}) }, why });
      }
    }
    return out;
  }

  // 3. Recherche : on garde les 80 meilleures semaines partielles à chaque étape
  // shortcut: recherche approchée, assez pour une semaine de ~12 séances ; élargir si on planifie plusieurs semaines d'un coup
  const score = (ss: Session[], cost: number) => cost + weekProblems(ss, ctx).reduce((t, x) => t + x.weight, 0);
  let beam: State[] = [{ sessions: fixed, cost: 0, score: 0, picks: [] }];
  for (const options of items) {
    const next: State[] = [];
    for (const st of beam)
      for (const o of options) {
        if (o.session && (st.sessions.some((x) => x.id === o.session!.id) || overlapping(st.sessions, o.session).length)) continue;
        const sessions = o.session ? [...st.sessions, o.session] : st.sessions;
        const cost = st.cost + o.cost;
        next.push({ sessions, cost, score: score(sessions, cost), picks: [...st.picks, o] });
      }
    beam = next.sort((a, b) => a.score - b.score).slice(0, 80);
  }
  let best = beam[0] ?? { sessions: near, cost: 0, score: 0, picks: [] };
  // Puis on retouche une séance à la fois tant que ça améliore : rattrape ce que la recherche a élagué trop tôt
  for (let better = best.picks.length > 0; better; ) {
    better = false;
    items.forEach((options, i) => {
      for (const o of options) {
        const picks = best.picks.map((x, j) => (j === i ? o : x));
        const chosen = picks.flatMap((x) => x.session ?? []);
        if (o.session && (chosen.some((x) => x !== o.session && x.id === o.session!.id) || overlapping([...fixed, ...chosen], o.session).length)) continue;
        const sessions = [...fixed, ...chosen];
        const cost = picks.reduce((t, x) => t + x.cost, 0);
        const total = score(sessions, cost);
        if (total < best.score - 0.01) {
          best = { sessions, cost, score: total, picks };
          better = true;
        }
      }
    });
  }
  return toPlan(best, { data, order, ctx, mine, near, roles });
}

const inside = (s: { date: string; startTime: string; durationMin: number }, ws: Window[]) =>
  ws.some((w) => w.date === s.date && !!s.startTime && minutes(w.from) <= minutes(s.startTime) && minutes(s.startTime) + s.durationMin <= minutes(w.to));

/** Minutes d'entraînement des 4 dernières semaines connues */
function recentWeeks(data: AppData, monday: string): number[] {
  const weeks = [0, 0, 0, 0];
  for (const a of [...data.activities, ...manualActivities(data)]) {
    const w = Math.floor((daysBetween(a.date, monday) - 1) / 7);
    if (w >= 0 && w < 4) weeks[w] += a.durationMin;
  }
  return weeks;
}

/** Les éducatifs vus dans les séances du club récentes, pour écrire dans le même style */
function clubDrills(data: AppData): string[] {
  const text = (data.clubPlanning?.past ?? []).filter((x) => x.sport === 'swim').map((x) => x.description).join(' ').toLowerCase();
  return ['rattrapé', 'manchot', 'poings fermés', 'godille', '6 temps', 'water-polo'].filter((d) => text.includes(d));
}

function whyNotClub(data: AppData, sport: Sport, date: string): string {
  const slots = (data.clubPlanning?.slots ?? []).filter((s) => s.sport === sport && s.date === date && !s.mine);
  if (!data.clubPlanning?.slots) return 'planning du club pas encore lu dans l’app';
  return slots.length ? `créneau du club du ${dayName(date)} (${slots.map((s) => s.startTime).join(', ')}) hors de tes disponibilités` : `pas de créneau du club possible le ${dayName(date)}`;
}

// ---------- Du résultat à la proposition de l'app ----------

const FIELDS = ['date', 'startTime', 'sport', 'title', 'description', 'durationMin', 'distanceKm', 'intensity', 'steps', 'renfo', 'key', 'whyNotClub'] as const;

function toPlan(st: State, c: { data: AppData; order: Order; ctx: RuleContext; mine: Session[]; near: Session[]; roles: { s: Session; n: Need }[] }): WeekPlan {
  const problems = weekProblems(st.sessions, c.ctx);
  const byId = new Map(st.sessions.map((s) => [s.id, s]));
  const proposal: Proposal = { summary: '', add: [], update: [], remove: [], goals: [] };
  const reasons: WeekPlan['reasons'] = [];
  const count = { moved: 0, lighter: 0 };

  for (const s of c.mine) {
    const now = byId.get(s.id);
    if (now && FIELDS.every((f) => JSON.stringify(s[f]) === JSON.stringify(now[f]))) continue;
    // La raison d'un changement : ce qui casserait si on remettait la séance comme avant
    const others = st.sessions.filter((x) => x.id !== s.id);
    const back = weekProblems([...others, s], c.ctx).filter((x) => x.ids.includes(s.id) && !problems.some((y) => y.rule === x.rule && y.weight >= x.weight / 2));
    const ban = back.find((x) => x.rule === 'interdit');
    const why = ban ? [ban.text] : [...new Set(back.sort((a, b) => b.weight - a.weight).map((x) => x.text))].slice(0, 2).map((t, i) => (i ? t : `sinon, ${t}`));
    if (c.order.off?.includes(s.date)) why.unshift(`pas possible ${dayName(s.date)}`);
    if (c.order.move?.some((m) => m.id === s.id)) why.splice(0, why.length, 'déplacée à ta demande');
    if (!why.length) why.push(overlapping(others, s).length ? 'son créneau sert à une autre séance' : 'laisse la place aux autres séances de la semaine');
    if (!now) {
      proposal.remove.push({ id: s.id, reason: why[0] });
      reasons.push({ name: `${s.title} (${dayName(s.date)}) retirée`, why });
      continue;
    }
    const change = Object.fromEntries(FIELDS.filter((f) => JSON.stringify(s[f]) !== JSON.stringify(now[f])).map((f) => [f, now[f] ?? (f === 'key' ? false : undefined)]));
    // Une séance vélo touchée part avec ses blocs, sinon la montre la reçoit vide
    if (now.sport === 'bike' && !now.steps?.length) {
      const b = buildSession({ sport: 'bike', quality: qualityOf(now), min: now.durationMin, week: 1 }, c.data.profile);
      Object.assign(change, { steps: b.steps, description: b.description, durationMin: b.durationMin });
    }
    proposal.update.push({ id: s.id, ...change });
    if (now.date !== s.date) count.moved++;
    if (now.durationMin < s.durationMin || hardness(now) !== hardness(s)) count.lighter++;
    reasons.push({ name: `${s.title} (${dayName(s.date)})${now.title !== s.title ? ` devient ${now.title}` : ''}${now.date !== s.date ? `, ${dayName(now.date)}` : ''}`, why });
  }

  const ticks: WeekPlan['ticks'] = [];
  for (const o of st.picks) {
    const s = o.session;
    if (!s) continue;
    if (s.id.startsWith(TICK)) ticks.push({ slot: c.data.clubPlanning!.slots!.find((x) => s.id === `${TICK}${x.date} ${x.startTime}` && x.sport === s.sport)!, why: o.why ?? '' });
    else if (o.why && !c.mine.some((m) => m.id === s.id)) {
      const { id: _id, status: _status, ...add } = s;
      proposal.add.push(add as Proposal['add'][number]);
      reasons.push({ name: `${s.title} (${dayName(s.date)})`, why: [o.why] });
    }
  }

  const notes: string[] = [];
  for (const m of c.order.move ?? []) {
    const s = byId.get(m.id);
    if (s && s.date + s.startTime !== m.date + m.startTime) notes.push(`${s.title} : impossible de la mettre ${dayName(m.date)} à ${m.startTime}, le créneau est déjà pris.`);
  }
  for (const [sport, n] of Object.entries(c.order.want ?? {})) {
    const got = st.sessions.filter((s) => s.sport === sport && s.date >= c.ctx.monday && s.date <= addDays(c.ctx.monday, 6)).length;
    if (got < n) notes.push(`${sportInfo(sport as Sport).label} : ${n} séances voulues, ${got} possibles avec tes disponibilités.`);
  }
  const inWeek = st.sessions.filter((s) => s.date >= c.ctx.monday && s.date <= addDays(c.ctx.monday, 6)).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  for (const s of inWeek.filter((x) => x.source === 'club' && x.status === 'planned')) {
    const ban = c.ctx.banned.find((b) => b.sport === s.sport && s.date <= b.until);
    if (ban) notes.push(`${s.title} (${dayName(s.date)}) : n'y va pas, et préviens ton coach.`);
    else if (c.data.goals.some((g) => g.priority === 'A' && daysBetween(s.date, g.date) >= 0 && daysBetween(s.date, g.date) <= 2) && hardness(s) === 'hard') notes.push(`${s.title} (${dayName(s.date)}) : trop près de ta course pour la faire en entier, demande à ton coach une version courte.`);
    else if (isUnknown(s) && !s.id.startsWith(TICK)) notes.push(`${s.title} (${dayName(s.date)}) : contenu pas encore connu, comptée comme dure.`);
  }
  for (const { s, n } of c.roles.filter((x) => x.s.source === 'club' && !isUnknown(x.s) && HARD.includes(x.n.quality))) notes.push(`${s.title} (${dayName(s.date)}) : c'est une de tes séances clés, ${ROLE[n.quality]}.`);
  // Une séance du club interdite par le médecin est signalée, mais pas comptée
  const week = inWeek.filter((s) => !(s.source === 'club' && s.status === 'planned' && c.ctx.banned.some((b) => b.sport === s.sport && s.date <= b.until)));
  const total = week.reduce((t, s) => t + s.durationMin, 0);
  // Fait à dire, pas une règle : l'app ne sait pas tout ce qui a été fait sans montre
  const recent = Math.max(...recentWeeks(c.data, c.ctx.monday));
  if (recent && total > recent * 1.5) notes.push(`${formatDuration(total)} cette semaine, contre ${formatDuration(recent)} au plus dans les 4 dernières semaines connues : grosse marche.`);
  const parts = [
    ticks.length ? `${ticks.length} créneau${ticks.length > 1 ? 'x' : ''} du club à cocher` : '',
    proposal.add.length ? `${proposal.add.length} séance${proposal.add.length > 1 ? 's' : ''} ajoutée${proposal.add.length > 1 ? 's' : ''}` : '',
    count.moved ? `${count.moved} déplacée${count.moved > 1 ? 's' : ''}` : '',
    count.lighter ? `${count.lighter} allégée${count.lighter > 1 ? 's' : ''}` : '',
    proposal.remove.length ? `${proposal.remove.length} retirée${proposal.remove.length > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  proposal.summary = parts.length ? `${parts.join(', ')} : ${formatDuration(total)} dans la semaine, club compris` : 'Rien à changer cette semaine';
  return { proposal, ticks, reasons, notes, week, problems };
}
