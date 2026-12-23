import type { Proposal } from '../coach';
import { clubManages } from '../clubCoaching';
import { addDays, dayName, daysBetween, formatDuration, formatShort, todayISO } from '../dates';
import { manualActivities } from '../forme';
import { overlapping } from '../overlap';
import { currentBlock, isEasyWeek, weekOfBlock } from '../season';
import { sportInfo } from '../sports';
import { AppData, ClubSlot, Session, Sport } from '../types';
import { alike, formatOf, FORMATS, HARD, isNovice, leadGoal, Need, need, needsFor, phaseOf, racePct, recentWeeks, usualCount } from './besoins';
import { Ban, BLOCKING, hardness, isBanned, isUnknown, Problem, Quality, readClub, RuleContext, TICK, weekProblems } from './regles';
import { buildSession, Content, resizeSteps } from './seances';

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
  /** Rien que du facile pendant ce nombre de jours, à partir d'aujourd'hui (grosse fatigue) */
  easyDays?: number;
  /** Jours à garder calmes (examens…) */
  calm?: string[];
  /** Jours sans entraînement possible */
  off?: string[];
  /** Sports interdits (santé) ou impossibles (matériel, piscine fermée) */
  banned?: Ban[];
  /** Déplacements demandés par l'athlète : non discutés, le reste s'adapte autour */
  move?: { id: string; date: string; startTime: string }[];
  /** Séances à retirer à sa demande (une séance du club s'il ne peut pas y aller) */
  remove?: string[];
  /** Séances à changer à sa demande : durée, distance, dureté, contenu ou sport */
  edit?: Edit[];
  /** Décaler toute la semaine de n jours */
  shift?: number;
  /** Séances manquées qu'il voudrait rattraper : replacées seulement si la semaine le permet */
  redo?: string[];
  /** Enchaînement vélo puis course voulu ce jour-là */
  brick?: string;
  /** Tests à prévoir dans ces sports */
  tests?: Sport[];
  /** Minutes possibles dans la semaine, si elles changent de d'habitude */
  maxMin?: number;
  /** Il a plus de temps que d'habitude : le volume peut dépasser celui du profil, sans brûler les étapes */
  moreTime?: boolean;
  /** Reprise après ce nombre de jours sans entraînement */
  restart?: number;
  /** Ce qu'il fera de son côté : stage, sortie avec des amis, course… Compté, jamais modifié */
  extra?: Extra[];
  /** Le club lève le pied en ce moment : l'intensité vient d'abord de ses séances */
  clubEasy?: boolean;
  today?: string;
}

export interface Edit {
  id: string;
  min?: number;
  km?: number;
  effort?: 'plus' | 'moins';
  quality?: Quality;
  sport?: Sport;
  /** Tapis de course ou home trainer */
  indoor?: boolean;
}
export interface Extra {
  date: string;
  startTime?: string;
  sport: Sport;
  min: number;
  title: string;
  intensity?: 'easy' | 'moderate' | 'hard';
  /** C'est une course : elle devient un objectif de priorité C */
  race?: boolean;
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

/** Importance d'une séance demandée par l'athlète : elle passe avant son volume maximum, mais pas avant sa santé */
const WANTED = 150;

const ROLE: Record<Quality, string> = {
  endurance: 'du fond sans fatigue, pour encaisser les séances dures',
  long: 'l’endurance dont la course a besoin',
  vma: 'la vitesse de base en course à pied',
  seuil: 'tenir une allure rapide longtemps',
  pma: 'la puissance à vélo, sans impact',
  technique: 'avancer plus vite à effort égal dans l’eau',
  allure400: 'l’allure exacte à tenir sur le 400 m',
  renfo: 'protéger tendons et épaules',
  test: 'connaître ton niveau, pour régler toutes tes allures',
  cotes: 'de la force et de la vitesse sans courir très vite',
  tempo: 'du rythme sans se vider',
};

// ---------- Les options de chaque séance ----------

const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const to5 = (x: number) => Math.round(x / 5) * 5;

interface Option {
  cost: number;
  /** Absent = séance supprimée ou besoin laissé de côté */
  session?: Session;
  why?: string;
  /** Course qui n'a de sens que derrière un vélo le même jour */
  brick?: boolean;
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

const LEVEL = { easy: 0, moderate: 1, hard: 2 };
const LEAST: Record<Sport, number> = { run: 25, bike: 40, swim: 30, strength: 11, other: 30 };
/** Par quoi remplacer une séance quand son sport est impossible, du plus proche au plus lointain */
function swaps(sport: Sport, q: Quality): [Sport, Quality][] {
  if (sport === 'run') return [['bike', q === 'vma' || q === 'cotes' || q === 'test' ? 'pma' : q === 'technique' ? 'endurance' : q], ...(HARD.includes(q) ? [['swim', 'allure400'] as [Sport, Quality]] : [['swim', 'technique'] as [Sport, Quality]])];
  if (sport === 'bike') return [['run', q === 'pma' ? 'vma' : q === 'long' ? 'endurance' : q === 'test' ? 'seuil' : q], ['swim', 'technique'], ['run', 'endurance'], ['strength', 'renfo']];
  if (sport === 'swim') return [['strength', 'renfo'], ['bike', 'endurance'], ['run', 'endurance']];
  return [['run', 'endurance']];
}

/** Les moments possibles pour une séance de cette durée */
function places(windows: Window[], min: number): { date: string; startTime: string }[] {
  return windows.flatMap((w) => {
    const [a, b] = [minutes(w.from), minutes(w.to)];
    if (b - a < min) return [];
    // Au début de la plage, ou calée à la fin (utile quand une autre séance occupe le début)
    return [...new Set([a, to5(b - min)])].map((m) => ({ date: w.date, startTime: hhmm(m) }));
  });
}

export function planWeek(input: AppData, order: Order): WeekPlan {
  const { monday } = order;
  const today = order.today ?? todayISO();
  const sunday = addDays(monday, 6);
  const inWeek = (d: string) => d >= monday && d <= sunday;
  const races = (order.extra ?? []).filter((x) => x.race);
  const data: AppData = races.length ? { ...input, goals: [...input.goals, ...races.map((x, i) => ({ id: `course-${i}`, name: x.title, date: x.date, priority: 'C' as const, targets: '' }))] } : input;
  const p = data.profile;
  const goal = leadGoal(input, monday);
  const phase = phaseOf(data, monday, goal);
  const block = currentBlock(data.season, monday);
  const easyWeek = !!block && isEasyWeek(block, monday);
  const age = p.birthYear ? +monday.slice(0, 4) - p.birthYear : 30;
  const novice = isNovice(data, monday);
  const bans = order.banned ?? [];
  const windows = order.windows.filter((w) => inWeek(w.date) && w.date >= today && !order.off?.includes(w.date));

  const extra: Session[] = (order.extra ?? []).map((x, i) => ({ id: `extra-${i}`, date: x.date, startTime: x.startTime ?? (x.race ? '10:00' : '12:00'), sport: x.sport, title: x.title, description: '', durationMin: x.min, source: 'perso', status: 'planned', intensity: x.race ? 'hard' : (x.intensity ?? 'moderate') }));
  // Une séance prévue le même jour dans le même sport qu'un stage ou une course laisse la place
  const near = [...data.sessions.filter((s) => s.date >= addDays(monday, -2) && s.date <= addDays(sunday, 2) && s.status !== 'missed'), ...extra];
  const cancelled = (s: Session) => s.source === 'club' && (!!order.remove?.includes(s.id) || (s.status === 'planned' && !!isBanned(bans, s.sport, s.date)?.gear));
  const asked = new Set([...(order.edit ?? []).map((e) => e.id), ...(order.move ?? []).map((m) => m.id), ...(order.remove ?? [])]);
  // Demande limitée à un sport : les séances des autres sports ne bougent pas
  const mine = near.filter((s) => inWeek(s.date) && s.source === 'ai' && s.status === 'planned' && s.date >= today && (!order.only || order.only.includes(s.sport) || asked.has(s.id)));
  const lost = near.filter((s) => inWeek(s.date) && cancelled(s));
  const fixed = near.filter((s) => !mine.includes(s) && !lost.includes(s));
  const planned = near.filter((s) => inWeek(s.date) && !lost.includes(s)).reduce((t, s) => t + s.durationMin, 0);

  const month = addDays(today, -30);
  const runs = [...data.activities, ...manualActivities(data)].filter((a) => a.sport === 'run' && a.date >= month);
  const hours = p.weeklyHoursMax || (age < 18 ? age : 0);
  let cap = Math.min(hours, age < 18 ? age : 99) * 60 * (easyWeek ? 0.7 : 1);
  // Historique connu : pas plus d'un tiers au-dessus de la plus grosse semaine récente
  const recent = recentWeeks(data, monday);
  const known = recent.filter(Boolean).length >= 3;
  if (order.moreTime) cap = known ? Math.max(cap, Math.max(...recent) * 1.33) : cap * 1.2;
  if (cap && known) cap = Math.min(cap, Math.max(150, Math.max(...recent) * 1.33));
  if (order.maxMin) cap = Math.min(cap || Infinity, order.maxMin);
  // Les séances du club ne bougent pas : la cible ne descend pas en dessous
  const clubMin = fixed.filter((s) => inWeek(s.date)).reduce((t, s) => t + s.durationMin, 0);
  // Reprise : une semaine d'arrêt ne fait presque rien perdre, un mois demande deux semaines faciles
  const n = order.restart ?? 0;
  const [back, soft] = n >= 28 ? [0.5, 14] : n >= 14 ? [0.6, 7] : n >= 7 ? [0.75, 3] : [0.85, 2];
  const keep = order.keep ?? (n ? back : undefined);
  const easyDays = Math.max(order.easyDays ?? 0, n ? soft : 0);
  const target = keep ? Math.min(cap || Infinity, (planned || cap) * keep * 1.05) : cap;
  // Une durée demandée est acceptée même si elle dépasse un peu le volume habituel
  const more = (order.edit ?? []).reduce((t, e) => t + Math.max(0, (e.min ?? 0) - (near.find((s) => s.id === e.id)?.durationMin ?? 0)), 0) + (order.want?.strength ?? 0) * 25;
  const ctx: RuleContext = {
    monday,
    maxMin: target && to5(Math.max(clubMin, target) + more),
    maxHard: novice ? 1 : keep || order.clubEasy || easyWeek || phase === 'foncier' || phase === 'calibrage' || phase === 'affutage' || (p.weeklyHoursMax && p.weeklyHoursMax < 5) ? 2 : 3,
    longestRunMin: Math.max(0, ...runs.map((a) => a.durationMin)),
    runWeekMin: Math.max(0, ...recentWeeks(data, monday, 4, 'run')),
    calm: order.calm ?? [],
    banned: bans,
    easyUntil: easyDays ? addDays(today > monday ? today : monday, easyDays) : undefined,
    few: (['swim', 'bike', 'run'] as const).reduce((t, x) => t + usualCount(data, x, monday), 0) < 5,
    tired: !n,
    goals: data.goals,
    young: age < 18,
  };
  // Sans plan de saison : cycles de 4 semaines comptés à rebours depuis la course
  const week = block ? weekOfBlock(block, monday) - 1 : goal ? (400 - Math.floor(daysBetween(monday, goal.date) / 7)) % 4 : 0;
  const drills = clubDrills(data);
  const swims = [...data.activities, ...data.sessions].some((x) => x.sport === 'swim') || (!!goal && FORMATS[formatOf(goal)].sports.includes('swim'));
  const make = (sport: Sport, quality: Quality, min: number, second?: boolean, soft?: boolean, harder = 0): Content =>
    buildSession({ sport, quality, min, week: week + harder, specific: phase === 'specifique' || phase === 'affutage', event: formatOf(goal), racePct: racePct(p, goal), drills, second, soft, swims }, p);
  const bricks = phase === 'specifique' && FORMATS[formatOf(goal)].bikePct && FORMATS[formatOf(goal)].runPct;
  const pools = (sport: Sport) => (sport === 'swim' ? windows.filter((x) => x.pool) : windows);

  // À choix égal, le début de la plage plutôt que la fin
  const late = (w: { date: string; startTime: string }) => (windows.some((x) => x.date === w.date && x.from === w.startTime) ? 0 : 0.5);

  // Déplacements demandés, décalage de la semaine compris (la dernière séance qui déborde du dimanche est replacée librement)
  const shifted = (s: Session, date: string) => {
    const there = windows.filter((w) => w.date === date);
    return { id: s.id, date, startTime: inside({ ...s, date }, there) ? s.startTime : (places(there, s.durationMin)[0]?.startTime ?? s.startTime) };
  };
  const move = [
    ...(order.move ?? []),
    ...(order.shift ? mine.filter((s) => !order.move?.some((m) => m.id === s.id) && inWeek(addDays(s.date, order.shift!))).map((s) => shifted(s, addDays(s.date, order.shift!))) : []),
  ];

  /** La séance raccourcie sans changer sa nature : ses propres blocs si elle en a, sinon une séance équivalente */
  const resize = (s: Session, q: Quality, min: number): Content => {
    const steps = s.steps?.length ? resizeSteps(s.steps, min) : null;
    if (!steps) return make(s.sport, q, min);
    const top = Math.max(...steps.map((x) => x.pct));
    const count = (x: Session['steps']) => x!.filter((y) => y.pct === top).length;
    const [was, now] = [count(s.steps), count(steps)];
    const swap = (t: string) => (was > 1 && was !== now ? t.replace(new RegExp(`\\b${was}\\s*([×x*])`, 'g'), `${now} $1`) : t);
    return { sport: s.sport, title: swap(s.title), description: swap(s.description), durationMin: min, distanceKm: s.distanceKm && Math.round(((s.distanceKm * min) / s.durationMin) * 2) / 2, intensity: s.intensity, steps };
  };

  /** La séance telle qu'il la demande */
  const edited = (s: Session, e: Edit): Content => {
    const q = e.quality ?? qualityOf(s);
    const sport = e.sport ?? s.sport;
    const speed = { run: p.vmaKmh ? p.vmaKmh * 0.68 : 9, bike: 28, swim: 2.2, strength: 0, other: 0 }[sport];
    let min = to5(e.min ?? (e.km && speed ? (e.km / speed) * 60 : s.durationMin));
    let c: Content;
    if (e.effort === 'moins') {
      if (!e.min) min = Math.max(LEAST[sport], to5(min * 0.85));
      c = hardness(s) === 'hard' ? make(sport, q, min, false, true) : resize(s, 'endurance', min);
    } else if (e.effort === 'plus') {
      const easy = hardness(s) === 'easy';
      if (!e.min && !easy) min = to5(min * 1.12);
      c = easy ? make(sport, sport === 'swim' ? 'allure400' : 'tempo', min) : s.steps?.length && !e.quality ? resize(s, q, min) : make(sport, q, min, false, false, 2);
      c = { ...c, intensity: easy ? 'moderate' : 'hard' };
    } else if (sport !== s.sport || e.quality) c = make(sport, sport !== s.sport && !e.quality ? (swaps(s.sport, q).find(([x]) => x === sport)?.[1] ?? 'endurance') : q, min);
    else if (min !== s.durationMin) c = resize(s, q, min);
    else c = { sport: s.sport, title: s.title, description: s.description, durationMin: s.durationMin, distanceKm: s.distanceKm, intensity: s.intensity, steps: s.steps, renfo: s.renfo };
    if (e.km) c = { ...c, distanceKm: e.km };
    if (e.indoor) c = { ...c, description: `${c.description}\n${sport === 'run' ? 'Sur tapis : pente à 1 %, ventilateur ou fenêtre ouverte, et bois plus que d’habitude.' : 'Sur home trainer : ventilateur, serviette, et bois un bidon par heure.'}`.trim() };
    return c;
  };

  // 1. Séances déjà prévues par le coach
  const wanted = new Map<string, number>();
  const adapt = (s: Session): Option[] => {
    if (order.remove?.includes(s.id)) return [{ cost: 0 }];
    const q = qualityOf(s);
    const intensity = hardness(s);
    const value = s.key || intensity === 'hard' ? 34 : intensity === 'moderate' || q === 'long' ? 20 : 16;
    const pinned = move.find((m) => m.id === s.id);
    const edit = order.edit?.find((e) => e.id === s.id);
    const variants: { cost: number; content?: Content }[] = [{ cost: edit ? 45 : 0 }];
    const shorter = (sport: Sport, quality: Quality, cost: number) => {
      for (const [f, extra] of [[0.9, 1.5], [0.75, 3], [0.6, 6], [0.45, 10]] as const) {
        const min = to5(s.durationMin * f);
        if (min >= LEAST[sport]) variants.push({ cost: cost + extra, content: sport === s.sport && quality === q ? resize(s, quality, min) : make(sport, quality, min) });
      }
    };
    if (edit) {
      const want = edited(s, edit);
      wanted.set(s.id, want.durationMin);
      variants.push({ cost: 0, content: want });
      // Demande déraisonnable : ce qui s'en approche le plus sans casser de règle
      if (want.durationMin > s.durationMin) for (const f of [0.25, 0.5, 0.75]) variants.push({ cost: 40 - f * 20, content: resize({ ...s, ...want }, q, to5(s.durationMin + (want.durationMin - s.durationMin) * f)) });
    } else if (isBanned(bans, s.sport, s.date)) {
      swaps(s.sport, q).forEach(([sport, quality], i) => {
        for (const f of [1, 0.75, 0.6]) {
          const min = sport === 'strength' ? 25 : sport === 'run' ? Math.min(to5(s.durationMin * f), quality === 'endurance' ? 60 : 70) : Math.max(LEAST[sport], to5(s.durationMin * f));
          if (min >= LEAST[sport]) variants.push({ cost: 4 + i * 3 + (1 - f) * 10, content: make(sport, quality, min) });
        }
      });
    } else {
      shorter(s.sport, q, intensity === 'hard' ? 2 : 0);
      if (intensity !== 'easy' && s.sport !== 'strength') {
        const easy: Quality = s.sport === 'swim' ? 'technique' : 'endurance';
        const cost = intensity === 'hard' ? 20 : 3;
        variants.push({ cost, content: make(s.sport, easy, Math.max(LEAST[s.sport], Math.min(60, to5(s.durationMin)))) });
        shorter(s.sport, easy, cost);
      }
    }
    const out: Option[] = [{ cost: edit ? 200 : value }];
    for (const v of variants) {
      const next: Session = { ...s, ...(v.content ?? {}) };
      if (v.content) {
        // Un contenu neuf ne garde ni les blocs ni les exos de l'ancien
        next.steps = v.content.steps;
        next.distanceKm = v.content.distanceKm;
        next.renfo = v.content.renfo;
        next.key = s.key && v.content.intensity !== 'easy' && next.sport !== 'strength' ? true : undefined;
        if (next.sport !== s.sport && clubManages(data, next.sport)) next.whyNotClub = `remplace la séance de ${sportInfo(s.sport).label.toLowerCase()}, impossible en ce moment`;
      }
      if (isBanned(bans, next.sport, s.date) && next.sport !== s.sport) continue;
      if (pinned) {
        out.push({ cost: v.cost, session: { ...next, date: pinned.date, startTime: pinned.startTime } });
        continue;
      }
      // Dans l'eau à la place d'un autre sport : seulement là où il a une piscine
      const stays = !order.off?.includes(s.date) && (next.sport !== 'swim' || s.sport === 'swim' || inside(next, pools('swim')));
      if (stays) out.push({ cost: v.cost, session: next });
      for (const w of places(pools(next.sport), next.durationMin))
        if (w.date === s.date && w.startTime !== s.startTime && !order.off?.includes(s.date)) out.push({ cost: v.cost + 2 + late(w), session: { ...next, ...w } });
        else if (w.date !== s.date && !isBanned(bans, next.sport, w.date)) out.push({ cost: v.cost + 4 + late(w) + (edit ? 12 : 0) + (q === 'long' && w.date < addDays(monday, 5) ? 9 : 0) + Math.abs(daysBetween(s.date, w.date)) / 2, session: { ...next, ...w } });
    }
    // Créneau demandé déjà pris par le club : elle reste où elle est, et on le dit
    return pinned ? [...out.slice(1), { cost: 500, session: s }] : out;
  };
  const items: Option[][] = [...mine].sort((a, b) => +asked.has(b.id) - +asked.has(a.id)).map(adapt);

  const seen = new Set<string>();
  let k = 0;
  const newId = (): string => (data.sessions.some((x) => x.id === `nouvelle-${++k}`) ? newId() : `nouvelle-${k}`);

  // Séance du club qui n'aura pas lieu pour lui (piscine fermée, créneau impossible) : un remplacement utile, si la place existe
  for (const s of lost.filter((x) => x.status === 'planned')) {
    const q = qualityOf(s);
    const same: [Sport, Quality][] = isBanned(bans, s.sport, s.date) ? [] : [[s.sport, isUnknown(s) ? 'technique' : q]];
    const id = newId();
    items.push([
      { cost: 14 },
      ...[...same, ...swaps(s.sport, q)].flatMap(([sport, quality], i) => {
        const c = make(sport, quality, sport === 'strength' ? 25 : Math.min(60, s.durationMin));
        const put = (w: { date: string; startTime: string }, cost: number): Option => ({ cost: cost + i * 4, session: { ...c, ...w, id, source: 'ai', status: 'planned', ...(clubManages(data, sport) ? { whyNotClub: 'séance du club impossible pour toi ce jour-là' } : {}) }, why: `prend la place de ${s.title}` });
        return [...(sport !== 'swim' && !order.off?.includes(s.date) && !isBanned(bans, sport, s.date) ? [put({ date: s.date, startTime: s.startTime }, 0)] : []), ...places(pools(sport), c.durationMin).filter((w) => !isBanned(bans, sport, w.date)).map((w) => put(w, 3 + Math.abs(daysBetween(s.date, w.date)) / 2))];
      }),
    ]);
  }

  // Séance manquée à rattraper : elle doit gagner sa place, sinon on la laisse passer
  for (const s of data.sessions.filter((x) => order.redo?.includes(x.id))) {
    const { id: _id, status: _status, rpe: _rpe, ...rest } = s;
    const id = newId();
    items.push([{ cost: s.key ? 16 : 6 }, ...places(pools(s.sport), s.durationMin).filter((w) => !isBanned(bans, s.sport, w.date)).map((w) => ({ cost: Math.abs(daysBetween(s.date, w.date)) / 2, session: { ...rest, ...w, id, source: 'ai' as const, status: 'planned' as const }, why: 'séance manquée replacée, la semaine a la place' }))]);
  }

  // Enchaînement demandé : une course courte dès la fin du vélo de ce jour-là
  if (order.brick) {
    const c = make('run', 'endurance', novice || age < 16 ? 15 : 20);
    const there = near.filter((x) => x.sport === 'bike' && x.date === order.brick && !order.remove?.includes(x.id));
    const rides = there.length ? there : items.flat().flatMap((o) => (o.session?.sport === 'bike' && o.session.date === order.brick ? [o.session] : []));
    const starts = [...new Set(rides.map((x) => hhmm(Math.min(23 * 60 + 30, minutes(x.startTime || '10:00') + x.durationMin + 5))))];
    const text = p.vmaKmh ? 'à {allure:70-80}' : 'à l’aise';
    const id = newId();
    items.push([{ cost: 120 }, ...starts.map((startTime) => ({ cost: 0, session: { ...c, title: 'Course après le vélo', description: `Pars dans les 5 minutes après le vélo : 5 min faciles, puis ${c.durationMin - 5} min ${text}. Cherche une foulée courte et rapide, les jambes lourdes passent après 10 minutes.`, date: order.brick!, startTime, id, source: 'ai' as const, status: 'planned' as const }, brick: true, why: 'l’enchaînement que tu voulais : les jambes apprennent à courir après le vélo' }))]);
  }

  // 2. Ce qui manque : les séances du club comptent d'abord, puis celles déjà prévues
  const roles: { s: Session; n: Need }[] = [];
  if (order.fill || order.want || order.tests) {
    let open = needsFor(data, monday, phase, goal).filter((n) => !order.only || order.only.includes(n.sport));
    const present = near.filter((s) => inWeek(s.date) && !lost.includes(s) && !isBanned(bans, s.sport, s.date)).sort((a, b) => +(b.source === 'club') - +(a.source === 'club'));
    const cover = (s: Session, n?: Need) => {
      if (!n) return false;
      open = open.filter((x) => x !== n);
      roles.push({ s, n });
      return true;
    };
    const rest = present.filter((s) => !cover(s, open.find((n) => n.sport === s.sport && alike(n.sport, n.quality, qualityOf(s)) && !isUnknown(s))));
    // Contenu inconnu ou autre : elle compte quand même pour une séance de ce sport
    for (const s of rest) cover(s, open.find((n) => n.sport === s.sport && (isUnknown(s) || !HARD.includes(n.quality))));
    for (const sport of Object.keys(order.want ?? {}) as Sport[]) {
      const missing = order.want![sport]! - present.filter((s) => s.sport === sport).length;
      const list = open.filter((n) => n.sport === sport).slice(0, Math.max(0, missing)).map((n) => ({ ...n, value: WANTED }));
      while (list.length < missing) list.push(need(sport, sport === 'swim' ? 'technique' : sport === 'strength' ? 'renfo' : 'endurance', 50, 35, WANTED));
      open = [...open.filter((n) => n.sport !== sport && (order.fill || n.value === WANTED)), ...list];
    }
    if (order.tests) {
      open = [...open.filter((n) => order.fill && !(order.tests!.includes(n.sport) && HARD.includes(n.quality))), ...order.tests.map((sport) => need(sport, 'test', sport === 'bike' ? 60 : 45, 40, WANTED))];
    }
    for (const n of open.sort((a, b) => b.value - a.value)) {
      const kind = n.sport + n.quality;
      items.push(fillOptions(n, newId(), seen.has(kind)));
      seen.add(kind);
    }
  }

  function rideTimes(w: Window): number[] {
    return [...new Set(items.flat().flatMap((o) => (o.session?.sport === 'bike' && o.session.date === w.date && o.session.startTime === w.from ? [o.session.durationMin] : [])))];
  }

  function fillOptions(n: Need, id: string, second: boolean): Option[] {
    const out: Option[] = [{ cost: n.value }];
    const club = clubManages(data, n.sport);
    const why = ROLE[n.quality];
    for (const slot of data.clubPlanning?.slots ?? []) {
      if (slot.mine || slot.sport !== n.sport || n.quality === 'test' || isBanned(bans, slot.sport, slot.date) || !inside(slot, windows)) continue;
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
      const spots = places(pools(n.sport), content.durationMin);
      // À l'approche d'un triathlon, un footing court peut suivre un vélo : l'enchaînement
      if (bricks && n.sport === 'run' && n.quality === 'endurance' && min <= 40)
        for (const w of windows) for (const ride of rideTimes(w)) if (minutes(w.from) + ride + 5 + min <= minutes(w.to)) spots.push({ date: w.date, startTime: hhmm(minutes(w.from) + ride + 5) });
      for (const w of spots) {
        if (isBanned(bans, n.sport, w.date)) continue;
        // Une sortie longue se fait mieux le week-end
        const cost = (1 - f) * 12 + late(w) + (club ? 10 : 0) + (n.quality === 'long' && w.date < addDays(monday, 5) ? 6 : 0);
        out.push({ cost, session: { ...content, ...w, id, source: 'ai', status: 'planned', ...(HARD.includes(n.quality) || (n.quality === 'long' && n.value >= 30) ? { key: true } : {}), ...(club ? { whyNotClub: whyNotClub(data, n.sport, w.date) } : {}) }, why });
      }
    }
    return out;
  }

  // Demande ponctuelle : ce qui clochait déjà avant ne donne pas le droit de toucher au reste de la semaine
  const local = !(order.fill || keep || easyDays || order.maxMin || order.moreTime || order.clubEasy);
  const key = (x: Problem) => (['volume', 'trop-de-dur', 'repos', 'volume-course'].includes(x.rule) ? x.rule : `${x.rule} ${[...x.ids].sort().join(' ')}`);
  const before = new Map(local ? weekProblems(near.filter((s) => !lost.includes(s) && !s.id.startsWith('extra-')), { ...ctx, banned: ctx.banned.filter((x) => !x.gear), calm: [], maxMin: cap && to5(cap), goals: input.goals }).map((x) => [key(x), x.weight]) : []);
  if (local) for (const [i, s] of [...mine].sort((a, b) => +asked.has(b.id) - +asked.has(a.id)).entries()) if (!asked.has(s.id)) for (const o of items[i]) if (o.session !== undefined && FIELDS.some((f) => JSON.stringify(s[f]) !== JSON.stringify(o.session![f]))) o.cost += 8;

  // 3. Recherche : on garde les 80 meilleures semaines partielles à chaque étape
  // shortcut: recherche approchée, assez pour une semaine de ~12 séances ; élargir si on planifie plusieurs semaines d'un coup
  const score = (ss: Session[], cost: number) => cost + weekProblems(ss, ctx).reduce((t, x) => t + Math.max(0, x.weight - (before.get(key(x)) ?? 0)), 0);
  const fits = (o: Option, ss: Session[]) => !ss.some((x) => x.id === o.session!.id) && !overlapping(ss, o.session!).length && (!o.brick || ss.some((x) => x.sport === 'bike' && x.date === o.session!.date));
  let beam: State[] = [{ sessions: fixed, cost: 0, score: 0, picks: [] }];
  for (const options of items) {
    const next: State[] = [];
    for (const st of beam)
      for (const o of options) {
        if (o.session && !fits(o, st.sessions)) continue;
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
        if (picks.some((x) => x.session && (x === o || x.brick) && !fits(x, [...fixed, ...chosen.filter((y) => y !== x.session)]))) continue;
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
  // Vélo raccourci ou déplacé en route : la course de l'enchaînement part toujours juste derrière
  for (const o of best.picks) {
    const ride = o.brick && best.sessions.find((x) => x.sport === 'bike' && x.date === o.session!.date);
    if (ride) o.session!.startTime = hhmm(Math.min(23 * 60 + 30, minutes(ride.startTime || '10:00') + ride.durationMin + 5));
  }
  return toPlan(best, { data, order: { ...order, move }, ctx, mine, near, roles, lost, races, before: new Set(before.keys()), key, wanted });
}

const inside = (s: { date: string; startTime: string; durationMin: number }, ws: Window[]) =>
  ws.some((w) => w.date === s.date && !!s.startTime && minutes(w.from) <= minutes(s.startTime) && minutes(s.startTime) + s.durationMin <= minutes(w.to));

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

function toPlan(st: State, c: { data: AppData; order: Order; ctx: RuleContext; mine: Session[]; near: Session[]; roles: { s: Session; n: Need }[]; lost: Session[]; races: Extra[]; before: Set<string>; key: (x: Problem) => string; wanted: Map<string, number> }): WeekPlan {
  const problems = weekProblems(st.sessions, c.ctx);
  const byId = new Map(st.sessions.map((s) => [s.id, s]));
  const proposal: Proposal = { summary: '', add: [], update: [], remove: [], goals: [] };
  const reasons: WeekPlan['reasons'] = [];
  const count = { moved: 0, lighter: 0, changed: 0 };

  for (const s of c.mine) {
    const now = byId.get(s.id);
    if (now && FIELDS.every((f) => JSON.stringify(s[f]) === JSON.stringify(now[f]))) continue;
    // La raison d'un changement : ce qui casserait si on remettait la séance comme avant
    const others = st.sessions.filter((x) => x.id !== s.id);
    const back = weekProblems([...others, s], c.ctx).filter((x) => x.ids.includes(s.id) && !problems.some((y) => y.rule === x.rule && y.weight >= x.weight / 2));
    const ban = back.find((x) => x.rule === 'interdit');
    const why = ban ? [ban.text] : [...new Set(back.sort((a, b) => b.weight - a.weight).map((x) => x.text))].slice(0, 2).map((t, i) => (i ? t : `sinon, ${t}`));
    if (c.order.off?.includes(s.date)) why.unshift(`pas possible ${dayName(s.date)}`);
    const edit = c.order.edit?.find((e) => e.id === s.id);
    if (c.order.move?.some((m) => m.id === s.id)) why.splice(0, why.length, c.order.shift ? 'décalée avec toute la semaine' : 'déplacée à ta demande');
    if (edit) why.splice(0, why.length, 'changée à ta demande');
    if (c.order.remove?.includes(s.id)) why.splice(0, why.length, 'retirée à ta demande');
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
    if (now.date !== s.date || now.startTime !== s.startTime) count.moved++;
    if (now.durationMin < s.durationMin || LEVEL[hardness(now)] < LEVEL[hardness(s)]) count.lighter++;
    else if (now.date === s.date && now.startTime === s.startTime) count.changed++;
    reasons.push({ name: `${s.title} (${dayName(s.date)})${now.title !== s.title ? ` devient ${now.title}` : ''}${now.date !== s.date ? `, ${dayName(now.date)}` : ''}`, why });
  }

  for (const s of c.lost) {
    const ban = isBanned(c.ctx.banned, s.sport, s.date);
    proposal.remove.push({ id: s.id, reason: ban ? `${sportInfo(s.sport).label.toLowerCase()} pas possible ce jour-là` : 'tu ne peux pas y aller' });
    reasons.push({ name: `${s.title} (${dayName(s.date)}) retirée`, why: ['retire aussi ta participation sur Epeak, sinon elle reviendra'] });
  }
  for (const x of c.races) proposal.goals.push({ name: x.title, date: x.date, priority: 'C', targets: '' });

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
  // Ce qu'il demandait a été changé en route : on dit ce qui aurait coincé
  for (const e of c.order.edit ?? []) {
    const [was, now] = [c.mine.find((s) => s.id === e.id), byId.get(e.id)];
    const asked = e.min ?? (e.km && c.wanted.get(e.id));
    if (!was || !now || !asked || now.durationMin === to5(asked)) continue;
    const forced = weekProblems([...st.sessions.filter((x) => x.id !== e.id), { ...now, durationMin: asked }], c.ctx).filter((x) => x.ids.includes(e.id) && x.weight >= BLOCKING);
    notes.push(`${e.min ? formatDuration(asked) : `${e.km} km (${formatDuration(asked)})`}, c'est trop d'un coup${forced[0] ? ` : ${forced[0].text}` : ''}. Je m'arrête à ${formatDuration(now.durationMin)}.`);
  }
  for (const id of c.order.redo ?? []) {
    const s = c.data.sessions.find((x) => x.id === id);
    if (s && !st.picks.some((o) => o.why?.startsWith('séance manquée'))) notes.push(`${s.title} manquée : on la laisse passer. La recaser empilerait trop de travail, et une séance de moins ne change rien à ta préparation.`);
  }
  for (const m of c.order.move ?? []) {
    const s = byId.get(m.id);
    if (s && s.date + s.startTime !== m.date + m.startTime) notes.push(`${s.title} : impossible de la mettre ${dayName(m.date)} à ${m.startTime}, le créneau est déjà pris.`);
  }
  for (const x of problems.filter((y) => y.weight >= BLOCKING && c.before.has(c.key(y))).slice(0, 2)) notes.push(`Je n'y touche pas sans ton accord, mais à surveiller : ${x.text}.`);
  for (const [sport, n] of Object.entries(c.order.want ?? {})) {
    const got = st.sessions.filter((s) => s.sport === sport && s.date >= c.ctx.monday && s.date <= addDays(c.ctx.monday, 6)).length;
    if (got < n) notes.push(`${sportInfo(sport as Sport).label} : ${n} séances voulues, ${got} possibles avec tes disponibilités.`);
  }
  const inWeek = st.sessions.filter((s) => s.date >= c.ctx.monday && s.date <= addDays(c.ctx.monday, 6)).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  for (const s of inWeek.filter((x) => x.source === 'club' && x.status === 'planned')) {
    const ban = isBanned(c.ctx.banned, s.sport, s.date);
    if (ban) notes.push(`${s.title} (${dayName(s.date)}) : n'y va pas, et préviens ton coach.`);
    else if (c.data.goals.some((g) => g.priority === 'A' && daysBetween(s.date, g.date) >= 0 && daysBetween(s.date, g.date) <= 2) && hardness(s) === 'hard') notes.push(`${s.title} (${dayName(s.date)}) : trop près de ta course pour la faire en entier, demande à ton coach une version courte.`);
    else if (s.source === 'club' && isUnknown(s) && !s.id.startsWith(TICK)) notes.push(`${s.title} (${dayName(s.date)}) : contenu pas encore connu, comptée comme dure.`);
  }
  if (c.ctx.easyUntil) for (const s of inWeek.filter((x) => x.source === 'club' && x.status === 'planned' && x.date < c.ctx.easyUntil! && hardness(x) === 'hard')) notes.push(`${s.title} (${dayName(s.date)}) : fais-la en souplesse, sans suivre les séries rapides, et dis-le à ton coach. Si tu te sens encore ${c.ctx.tired ? 'vidé' : 'lourd'}, saute-la.`);
  if (inWeek.filter((s) => s.id.startsWith('extra-') && s.durationMin >= 120).length >= 5) notes.push('Garde une demi-journée facile au milieu : une sortie courte et souple ce jour-là fait plus de bien qu’une grosse journée de plus.');
  for (const { s, n } of c.roles.filter((x) => x.s.source === 'club' && !isUnknown(x.s) && HARD.includes(x.n.quality))) notes.push(`${s.title} (${dayName(s.date)}) : c'est une de tes séances clés, ${ROLE[n.quality]}.`);
  // Une séance du club interdite par le médecin est signalée, mais pas comptée
  const week = inWeek.filter((s) => !(s.source === 'club' && s.status === 'planned' && isBanned(c.ctx.banned, s.sport, s.date)));
  const total = week.reduce((t, s) => t + s.durationMin, 0);
  // Fait à dire, pas une règle : l'app ne sait pas tout ce qui a été fait sans montre
  const recent = Math.max(...recentWeeks(c.data, c.ctx.monday));
  if (recent && total > recent * 1.5) notes.push(`${formatDuration(total)} cette semaine, contre ${formatDuration(recent)} au plus dans les 4 dernières semaines connues : grosse marche.`);
  const parts = [
    ticks.length ? `${ticks.length} créneau${ticks.length > 1 ? 'x' : ''} du club à cocher` : '',
    proposal.add.length ? `${proposal.add.length} séance${proposal.add.length > 1 ? 's' : ''} ajoutée${proposal.add.length > 1 ? 's' : ''}` : '',
    count.moved ? `${count.moved} déplacée${count.moved > 1 ? 's' : ''}` : '',
    count.changed ? `${count.changed} modifiée${count.changed > 1 ? 's' : ''}` : '',
    count.lighter ? `${count.lighter} allégée${count.lighter > 1 ? 's' : ''}` : '',
    proposal.remove.length ? `${proposal.remove.length} retirée${proposal.remove.length > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  proposal.summary = parts.length ? `${parts.join(', ')} (${formatDuration(total)} dans la semaine, club compris)` : 'Rien à changer cette semaine';
  return { proposal, ticks, reasons, notes, week, problems };
}

/**
 * Plusieurs semaines de suite (vacances, stage, deux semaines d'un coup) : chacune part du résultat de la précédente.
 * Après une semaine bien plus grosse que d'habitude, la suivante est allégée toute seule.
 */
export function planWeeks(data: AppData, orders: Order[]): WeekPlan {
  let now = data;
  let k = 0;
  const done: WeekPlan[] = [];
  const weeks = [...orders].sort((a, b) => a.monday.localeCompare(b.monday));
  for (const o of weeks) {
    const before = done.at(-1)?.week.reduce((t, s) => t + s.durationMin, 0) ?? 0;
    const usual = Math.max(...recentWeeks(data, weeks[0].monday));
    const heavy = before > usual * 1.4 && usual > 0;
    const plan = planWeek(now, heavy && !o.keep ? { ...o, keep: 0.65, easyDays: 4 } : o);
    if (heavy) plan.notes.unshift('La semaine d’après est légère : c’est là que ta grosse semaine se transforme en forme.');
    done.push(plan);
    const sunday = addDays(o.monday, 6);
    // Les nouvelles séances comptent pour la semaine suivante (veille du lundi, volume récent)
    const week = plan.week.map((s) => (/^(nouvelle|extra)-/.test(s.id) ? { ...s, id: `semaine-${++k}` } : s));
    now = { ...now, sessions: [...now.sessions.filter((s) => s.date < o.monday || s.date > sunday || s.status === 'missed'), ...week], activities: [...now.activities, ...week.filter((s) => s.date >= (o.today ?? todayISO())).map((s) => ({ id: `prevu-${s.id}`, date: s.date, startTime: s.startTime, sport: s.sport, name: s.title, durationMin: s.durationMin }))] };
  }
  const all = <T,>(f: (p: WeekPlan) => T[]) => done.flatMap(f);
  const summary = done.length === 1 ? done[0].proposal.summary : done.map((p, i) => `Semaine du ${formatShort(weeks[i].monday)} : ${p.proposal.summary}`).join('. ');
  return {
    proposal: { summary, add: all((p) => p.proposal.add), update: all((p) => p.proposal.update), remove: all((p) => p.proposal.remove), goals: all((p) => p.proposal.goals) },
    ticks: all((p) => p.ticks),
    reasons: all((p) => p.reasons),
    notes: [...new Set(all((p) => p.notes))],
    week: all((p) => p.week),
    problems: all((p) => p.problems),
  };
}
