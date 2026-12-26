import type { Proposal } from '../coach';
import { clubManages } from '../clubCoaching';
import { addDays, dayName, daysBetween, formatDuration, formatShort, startOfWeek, todayISO } from '../dates';
import { manualActivities } from '../forme';
import { parseClock } from '../goalGaps';
import { overlapping } from '../overlap';
import { renfoSettings } from '../renfo/plan';
import { currentBlock, isEasyWeek, weeksIn } from '../season';
import { sportInfo } from '../sports';
import { AppData, ClubSlot, RenfoFree, SeasonBlock, Session, Sport } from '../types';
import { activeWeeks, alike, examsOf, formatOf, FORMATS, gap, hardLimit, HARD, isFresh, isNovice, leadGoal, levelOf, loadWeek, Need, need, needsFor, overload, phaseOf, racePct, openWaterText, recentWeeks, SWIM_MARK, swimMarkText, usualCount } from './besoins';
import { followSteps } from './disciplines/velo';
import { freeSessions } from './disciplines/muscu';
import { Ban, BLOCKING, hardness, isBanned, isUnknown, Problem, Quality, readClub, RuleContext, TICK, weekProblems } from './regles';
import type { Zone } from './recette';
import { SWIM_STEPS } from './disciplines/natation';
import { buildSession, Content, Recipe, resizeSteps } from './seances';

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
  /** Jours de repos complet, pour récupérer */
  rest?: string[];
  /** Sports interdits (santé) ou impossibles (matériel, piscine fermée) */
  banned?: Ban[];
  /** Déplacements demandés par l'athlète : non discutés, le reste s'adapte autour. Une séance du club : retirée, et la même faite de son côté à ce moment-là */
  move?: { id: string; date: string; startTime: string }[];
  /** Séances à retirer à sa demande (une séance du club s'il ne peut pas y aller) */
  remove?: string[];
  /** Séances à changer à sa demande : durée, distance, dureté, contenu ou sport (une séance du club : remplacée par ce sport) */
  edit?: Edit[];
  /** Décaler toute la semaine de n jours */
  shift?: number;
  /** Séances manquées qu'il voudrait rattraper : replacées seulement si la semaine le permet */
  redo?: string[];
  /** Enchaînement vélo puis course voulu ce jour-là */
  brick?: string;
  /** Tests à prévoir dans ces sports */
  tests?: Sport[];
  /** Minutes possibles dans la semaine, si elles changent de d'habitude ; avec `only`, pour ces sports seulement */
  maxMin?: number;
  /** Il a plus de temps que d'habitude : le volume peut dépasser celui du profil, sans brûler les étapes */
  moreTime?: boolean;
  /** Reprise après ce nombre de jours sans entraînement */
  restart?: number;
  /** Ce qu'il fera de son côté : stage, sortie avec des amis, course… Compté, jamais modifié */
  extra?: Extra[];
  /** Sport à garder en premier quand tout ne rentre pas */
  accent?: Sport;
  /** Le club lève le pied en ce moment : l'intensité vient d'abord de ses séances */
  clubEasy?: boolean;
  /** Séances libres à écrire dans son calendrier : le créneau et le thème, le contenu est à lui. Sans date : le code choisit les jours */
  own?: Own[];
  /** Parties du corps à épargner : ni exercice, ni sport qui les charge */
  spare?: Spare[];
  /** Renfo de la semaine sans salle ni matériel de salle */
  home?: boolean;
  today?: string;
}

export interface Own {
  sport: Sport;
  /** Partie du corps voulue (renfo) ; absent : le code répartit */
  zone?: RenfoFree;
  /** Ses mots : « pecs », « dos »… */
  theme?: string;
  date?: string;
  startTime?: string;
  min?: number;
  intensity?: 'easy' | 'moderate' | 'hard';
  /** Le programme écrit le contenu : il a demandé une séance, pas un créneau à remplir */
  guided?: boolean;
}

export interface Spare {
  zone: Zone;
  /** Seulement au renfo : « pas de jambes à la muscu », il court et roule quand même */
  gymOnly?: boolean;
  from?: string;
  until: string;
}

export interface Edit {
  id: string;
  min?: number;
  km?: number;
  effort?: 'plus' | 'moins';
  quality?: Quality;
  sport?: Sport;
  /** Tapis de course ou home trainer ; renfo : à la maison */
  indoor?: boolean;
  /** Renfo : il choisit ses exercices, on garde le créneau et le thème */
  libre?: boolean;
  /** Même travail, autre forme (« encore du 1 min / 1 min ») */
  vary?: boolean;
  /** Plus ludique, au ressenti (fartlek) */
  play?: boolean;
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
/** Le club d'abord : laisser un créneau du club où il peut aller coûte cela. Moins qu'une règle importante : ses propres séances bougent, pas sa santé. */
const CLUB_FIRST = 45;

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

const SPARED: Record<Zone, Sport[]> = { jambes: ['run', 'bike'], haut: ['swim'] };

// ---------- Les options de chaque séance ----------

const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const to5 = (x: number) => Math.round(x / 5) * 5;
/** Durée d'une séance libre quand il n'en donne pas */
const OWN_MIN = 45;
const round15 = (x: number) => Math.round(x / 15) * 15;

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
  /** Minutes de la semaine */
  min: number;
  /** Score estimé une fois la semaine finie */
  rank: number;
  /** Ce qu'elle contient, sans les horaires */
  kind: string;
}

function qualityOf(s: Session): Quality {
  if (s.sport === 'strength') return 'renfo';
  if (s.source === 'club' && s.reading?.quality) return s.reading.quality;
  const read = readClub(`${s.title}\n${s.description}`, s.sport).quality;
  // « 3 × 8 min à 88 % VMA » contient VMA : le titre tranche
  const title = readClub(s.title, s.sport).quality;
  if (s.intensity === 'easy') return /longue/i.test(s.title) ? 'long' : s.sport === 'swim' ? 'technique' : 'endurance';
  if (/longue/i.test(s.title)) return 'long';
  if (/^tempo/i.test(s.title)) return 'tempo';
  return title ?? read ?? (s.sport === 'swim' ? 'technique' : 'endurance');
}

const LEVEL = { easy: 0, moderate: 1, hard: 2 };
const LEAST: Record<Sport, number> = { run: 25, bike: 40, swim: 30, strength: 11, other: 30 };
/** Par quoi remplacer une séance quand son sport est impossible, du plus proche au plus lointain */
function swaps(sport: Sport, q: Quality): [Sport, Quality][] {
  if (sport === 'run') return [['bike', q === 'vma' || q === 'cotes' || q === 'test' ? 'pma' : q === 'technique' ? 'endurance' : q], ...(HARD.includes(q) ? [['swim', 'allure400'] as [Sport, Quality]] : [['swim', 'technique'] as [Sport, Quality]])];
  // La force à vélo se remplace par du renfo des jambes, le reste d'abord sans impact
  if (sport === 'bike' && q === 'cotes') return [['strength', 'renfo'], ['swim', 'technique'], ['run', 'endurance']];
  if (sport === 'bike' && !HARD.includes(q)) return [['swim', 'technique'], ['run', 'endurance'], ['strength', 'renfo']];
  if (sport === 'bike') return [['run', q === 'pma' ? 'vma' : q === 'test' ? 'seuil' : q], ['swim', 'technique'], ['run', 'endurance'], ['strength', 'renfo']];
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
  /** Séances déjà envisagées par sport, pour fillOptions */
  const nthOf = new Map<Sport, number>();
  const races = (order.extra ?? []).filter((x) => x.race);
  const data: AppData = races.length ? { ...input, goals: [...input.goals, ...races.map((x, i) => ({ id: `course-${i}`, name: x.title, date: x.date, priority: 'C' as const, targets: '' }))] } : input;
  const p = data.profile;
  const goal = leadGoal(input, monday);
  const phase = phaseOf(data, monday, goal);
  const block = currentBlock(data.season, monday);
  const easyWeek = !!block && isEasyWeek(block, monday);
  const age = p.birthYear ? +monday.slice(0, 4) - p.birthYear : 30;
  const novice = isNovice(data, monday);
  // Une partie du corps à épargner écarte les sports qui la chargent ; les autres s'adaptent (exercices, pull-buoy)
  const spares = (order.spare ?? []).filter((z) => z.until >= monday && (z.from ?? monday) <= sunday);
  const bans: Ban[] = [...(order.banned ?? []), ...spares.filter((z) => !z.gymOnly).flatMap((z) => SPARED[z.zone].map((sport) => ({ sport, zone: z.zone, from: z.from, until: z.until })))];
  const tender = [...new Set(spares.map((z) => z.zone))];
  /** Les zones à épargner hors du renfo : « pas de jambes à la muscu » ne change ni la nage ni la course */
  const sore = [...new Set(spares.filter((z) => !z.gymOnly).map((z) => z.zone))];
  const off = new Set([...(order.off ?? []), ...(order.rest ?? [])]);
  const windows = order.windows.filter((w) => inWeek(w.date) && w.date >= today && !off.has(w.date));

  const extra: Session[] = (order.extra ?? []).map((x, i) => ({ id: `extra-${i}`, date: x.date, startTime: x.startTime ?? (x.race ? '10:00' : '12:00'), sport: x.sport, title: x.title, description: '', durationMin: x.min, source: 'perso', status: 'planned', intensity: x.race ? 'hard' : (x.intensity ?? 'moderate') }));
  // Une séance prévue le même jour dans le même sport qu'un stage ou une course laisse la place
  const near = [...data.sessions.filter((s) => s.date >= addDays(monday, -2) && s.date <= addDays(sunday, 2) && s.status !== 'missed'), ...extra];
  const cancelled = (s: Session) => s.source === 'club' && (!!order.remove?.includes(s.id) || !!order.move?.some((m) => m.id === s.id) || !!order.edit?.some((e) => e.id === s.id) || (s.status === 'planned' && !!isBanned(bans, s.sport, s.date)?.gear));
  const asked = new Set([...(order.edit ?? []).map((e) => e.id), ...(order.move ?? []).map((m) => m.id), ...(order.remove ?? [])]);
  // Demande limitée à un sport : les séances des autres sports ne bougent pas
  const mine = near.filter((s) => inWeek(s.date) && s.source === 'ai' && s.status === 'planned' && s.date >= today && (!order.only || order.only.includes(s.sport) || asked.has(s.id)));
  const lost = near.filter((s) => inWeek(s.date) && cancelled(s));
  const fixed = near.filter((s) => !mine.includes(s) && !lost.includes(s));
  const planned = near.filter((s) => inWeek(s.date) && !lost.includes(s)).reduce((t, s) => t + s.durationMin, 0);

  const camp = extra.filter((x) => x.durationMin >= 120 && order.extra!.length >= 2).map((x) => x.date);

  const jump = overload(data, monday);
  const known = recentWeeks(data, monday).filter(Boolean).length >= 3;
  // Plus de temps que d'habitude : son maximum du profil ne compte plus, ce que son corps connaît si
  const usualCtx = contextOf(order.moreTime && p.weeklyHoursMax ? { ...data, profile: { ...p, weeklyHoursMax: known ? 40 : p.weeklyHoursMax * 1.2 } } : data, monday, today, !!order.moreTime);
  let cap = usualCtx.maxMin;
  // « 3 h en dehors de la natation » : les autres sports s'ajoutent à ce maximum
  if (order.maxMin) cap = Math.min(cap || Infinity, order.maxMin + fixed.filter((s) => inWeek(s.date) && order.only && !order.only.includes(s.sport)).reduce((t, s) => t + s.durationMin, 0));
  // Les séances du club ne bougent pas : la cible ne descend pas en dessous
  const clubMin = fixed.filter((s) => inWeek(s.date)).reduce((t, s) => t + s.durationMin, 0);
  // Reprise : une semaine d'arrêt ne fait presque rien perdre, un mois demande deux semaines faciles
  const n = order.restart ?? 0;
  const [back, soft] = n >= 28 ? [0.5, 14] : n >= 14 ? [0.65, 7] : n >= 7 ? [0.85, 2] : [0.9, 1];
  const keep = order.keep ?? (n ? back : undefined);
  const easyDays = Math.max(order.easyDays ?? 0, n ? soft : 0);
  const target = keep ? Math.min(cap || Infinity, (planned || cap) * keep * 1.05) : cap;
  // Une durée demandée est acceptée même si elle dépasse un peu le volume habituel
  const more = (order.edit ?? []).reduce((t, e) => t + Math.max(0, (e.min ?? 0) - (near.find((s) => s.id === e.id)?.durationMin ?? 0)), 0) + (order.want?.strength ?? 0) * 25 + (order.own ?? []).reduce((t, x) => t + (x.min ?? OWN_MIN), 0);
  const weekly = (['swim', 'bike', 'run'] as const).reduce((t, x) => t + usualCount(data, x, monday), 0);
  const ctx: RuleContext = {
    ...usualCtx,
    maxMin: target && to5(Math.max(clubMin, target) + more),
    maxHard: Math.min(usualCtx.maxHard, keep || order.clubEasy ? 2 : 3),
    // La veille d'un stage reste calme aussi
    calm: [...(order.calm ?? []), ...camp.filter((x) => !camp.includes(addDays(x, -1))).map((x) => addDays(x, -1))],
    banned: bans,
    spare: spares,
    easyUntil: easyDays ? addDays(today > monday ? today : monday, easyDays) : undefined,
    tired: !n,
  };
  // Sans plan de saison : cycles de 4 semaines comptés à rebours depuis la course
  const week = block ? (easyWeek ? 0 : loadWeek(data, monday)) : goal ? (400 - Math.floor(daysBetween(monday, goal.date) / 7)) % 4 : 0;
  const drills = clubDrills(data);
  const swims = [...data.activities, ...data.sessions].some((x) => x.sport === 'swim') || (!!goal && FORMATS[formatOf(goal)].sports.includes('swim'));
  const settings = renfoSettings(data);
  const gym = settings.outsideGym && !order.home ? settings.outsideGymDays : [];
  const turn = Math.floor(daysBetween('2020-01-06', monday) / 7);
  const level = Object.fromEntries((['swim', 'bike', 'run', 'strength', 'other'] as const).map((x) => [x, levelOf(data, x, monday)])) as Record<Sport, ReturnType<typeof levelOf>>;
  /** Titres des séances de ce sport ces deux dernières semaines, la plus récente d'abord */
  const recent = (sport: Sport) =>
    [...data.sessions.filter((x) => x.status !== 'missed'), ...data.activities.map((a) => ({ sport: a.sport, date: a.date, title: a.name }))]
      .filter((x) => x.sport === sport && x.date >= addDays(monday, -14) && x.date < monday)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((x) => x.title);
  // Sans aucun passé dans ce sport, « rien depuis deux semaines » ne veut rien dire
  const titles = Object.fromEntries((['swim', 'bike', 'run', 'strength', 'other'] as const).map((x) => [x, data.activities.some((a) => a.sport === x) || recent(x).length ? recent(x) : undefined])) as Record<Sport, string[] | undefined>;
  const newToStrength = ![...data.activities, ...manualActivities(data)].some((x) => x.sport === 'strength' && x.date >= addDays(monday, -28));
  const swim400 = parseClock(p.swim400 || '');
  const swimAim = swim400 && formatOf(goal) === 'classtri' ? Math.round(Math.min(gap(data, 'swim', goal), 0.07) * (swim400 / 4)) : 0;
  const raceWeek = data.goals.some((g) => g.priority !== 'C' && inWeek(g.date));
  // Débutant : ce sont ses semaines de pratique qui le font avancer, pas la place de la semaine dans le bloc
  const practice = Object.fromEntries((['swim', 'bike', 'run'] as const).map((x) => [x, activeWeeks(data, monday, x)])) as Partial<Record<Sport, number>>;
  const gentle = (sport: Sport, quality: Quality) => (sport === 'strength' ? easyWeek && !isNovice(data, monday) : isFresh(data, sport, monday) && (HARD.includes(quality) || quality === 'tempo'));
  // Ce qu'il a fait dans ce sport ces deux derniers mois, par le titre : première PMA, nages longues, plus longue nage d'une traite
  const past = (sport: Sport, of: RegExp) => [...data.sessions.filter((x) => x.status === 'done'), ...data.activities.map((a) => ({ sport: a.sport, date: a.date, title: a.name }))].filter((x) => x.sport === sport && x.date < monday && x.date >= addDays(monday, -63) && of.test(x.title));
  const longSwims = new Set(past('swim', /^Nage longue/).map((x) => x.date)).size;
  const swum = longestSwim(data, monday);
  // Semaine légère : on refait l'étape acquise
  const swimNext = SWIM_STEPS.find((m) => (easyWeek || raceWeek ? m >= swum : m > swum)) ?? SWIM_STEPS[SWIM_STEPS.length - 1];
  const firstPma = level.bike < 2 && !past('bike', /^PMA/).length && !data.sessions.some((x) => x.sport === 'bike' && /^PMA/.test(x.title));
  const fewRuns = usualCount(data, 'run', monday) < 4;
  const make = (sport: Sport, quality: Quality, min: number, more: Partial<Recipe> = {}): Content =>
    buildSession({ sport, quality, min, week: level[sport] === 0 ? (practice[sport] ?? week) : week, swimAim, raceWeek, ...(sport === 'swim' ? { longs: longSwims, ...(swum ? { swimNext } : {}) } : {}), ...(quality === 'pma' && firstPma ? { first: true } : {}), ...(sport === 'run' && fewRuns ? { fewRuns } : {}), turn, level: level[sport], age, phase, recent: titles[sport], spare: sport === 'strength' ? tender : sore, equip: settings.homeEquip as Recipe['equip'], specific: phase === 'specifique' || phase === 'affutage', event: formatOf(goal), racePct: racePct(p, goal), drills, swims, newToStrength, ...(gentle(sport, quality) ? { soft: true } : {}), ...more }, p);
  const beginner = level.run === 0 || isFresh(data, 'run', monday);
  // Un débutant essaie l'enchaînement deux ou trois fois, dans le mois qui précède la course
  const bricks = phase === 'specifique' && !easyWeek && (!beginner || (!!goal && daysBetween(monday, goal.date) <= 35)) && !!FORMATS[formatOf(goal)].bikePct && !!FORMATS[formatOf(goal)].runPct;
  /** Course courte dès la fin du vélo ; sans date ni heure, posées ensuite */
  const brickRun = (after: 'dur' | 'facile' = 'facile', asked = false): Content => {
    const pct = racePct(p, goal);
    if (beginner) {
      const min = level.run === 0 ? 10 : 15;
      return { ...make('run', 'endurance', min), title: 'Course après le vélo', durationMin: min, ...(p.vmaKmh ? { distanceKm: Math.round(((p.vmaKmh * 0.6 * min) / 60) * 2) / 2 } : {}), intensity: 'easy', description: `Pars dans les 5 minutes après le vélo : ${min} min très faciles, ${level.run === 0 ? '1 min de course, 1 min de marche' : 'en marchant une minute dès que tu en as besoin'}. Les jambes seront lourdes, c’est normal : le jour J, tu sauras ce que ça fait.` };
    }
    // L'allure de course se pose derrière un vélo facile ; derrière un vélo dur, trottiner suffit
    const race = phase === 'specifique' && !!pct && formatOf(goal) !== 'classtri' && (asked || (after === 'facile' && week > 0));
    const long = ['L', 'XL'].includes(formatOf(goal));
    const c = make('run', 'endurance', age < 16 ? 15 : race && (asked || formatOf(goal) !== 'S') ? (long ? 40 : 30) : 20);
    const text = !p.vmaKmh ? (race ? 'à ton allure de course' : 'à l’aise') : race ? `à ton allure de course ({allure:${pct}})` : 'à {allure:70-80}';
    // Au-delà de 25 minutes, l'allure de course n'en prend qu'une partie : la séance reste facile à récupérer
    const fast = Math.min(c.durationMin - 5, asked ? 15 : 5 + 5 * Math.min(week, 2));
    return { ...c, ...(race && fast >= 10 ? { intensity: 'moderate' as const } : {}), title: 'Course après le vélo', description: `Pars dans les 5 minutes après le vélo : 5 min faciles, puis ${race ? fast : c.durationMin - 5} min ${text}${race && c.durationMin - 5 > fast ? `, puis ${c.durationMin - 5 - fast} min faciles` : ''}. Cherche une foulée courte et rapide, les jambes lourdes passent après 10 minutes.` };
  };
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
    ...(order.shift ? mine.filter((s) => !order.move?.some((m) => m.id === s.id) && inWeek(addDays(s.date, order.shift!)) && addDays(s.date, order.shift!) >= today).map((s) => shifted(s, addDays(s.date, order.shift!))) : []),
  ];

  /** La séance raccourcie sans changer sa nature : ses propres blocs si elle en a, sinon une séance équivalente */
  const resize = (s: Session, q: Quality, min: number): Content => {
    // Renfo libre : l'athlète choisit ses exercices, seule la durée change
    if (s.libre) return { sport: s.sport, title: s.title, description: s.description, durationMin: min, intensity: s.intensity, libre: s.libre };
    const steps = s.steps?.length ? resizeSteps(s.steps, min) : null;
    if (!steps) {
      const like = (t: string) => t.replace(/\d+/g, '');
      const at = (more: Partial<Recipe>) => make(s.sport, q, min, { ...(s.intensity === 'easy' ? { specific: false } : {}), ...more });
      let c = at({});
      // La même forme en plus court, si une des rotations la donne : raccourcir ne change pas le contenu
      for (let i = 0; i < 6 && like(c.title) !== like(s.title); i++) {
        const other = at({ turn: i, recent: undefined });
        if (like(other.title) === like(s.title)) c = other;
      }
      // Raccourcir ne durcit jamais : « Endurance + côtes » ne devient pas une séance de côtes
      return LEVEL[c.intensity ?? 'moderate'] > LEVEL[hardness(s)] ? make(s.sport, s.sport === 'swim' ? 'technique' : s.sport === 'strength' ? 'renfo' : 'endurance', min, { specific: false }) : c;
    }
    const top = Math.max(...steps.map((x) => x.pct));
    const works = (x: Session['steps']) => x!.filter((y) => y.pct === top);
    const [was, now] = [works(s.steps), works(steps)];
    // « 4 × 6 min » suit les blocs, dans le titre comme dans le texte
    const swap = (t: string) => followSteps(was.length > 1 ? t.replace(new RegExp(`\\b${was.length}\\s*([×x*])\\s*${was[0].min}\\b`, 'g'), `${now.length} $1 ${now[0].min}`) : t, s.steps!, steps);
    return { sport: s.sport, title: swap(s.title), description: swap(s.description), durationMin: min, distanceKm: s.distanceKm && Math.round(((s.distanceKm * min) / s.durationMin) * 2) / 2, intensity: s.intensity, steps };
  };

  /** Vitesse à afficher sur le tapis */
  const belt = (text: string) => {
    // L'allure la plus rapide écrite dans la séance, celle des efforts
    const pct = Math.max(0, ...[...text.matchAll(/\{allure:(?:\d+-)?(\d+)\}/g)].map((m) => +m[1]).filter((x) => x > 80));
    const at = (x: number) => ((p.vmaKmh * x) / 100).toFixed(1).replace('.', ',');
    return p.vmaKmh ? `, ${pct ? `${at(pct)} km/h pour les efforts, ` : ''}${at(68)} km/h en facile` : '';
  };

  /** La séance telle qu'il la demande */
  const edited = (s: Session, e: Edit): Content => {
    const q = e.quality ?? qualityOf(s);
    const sport = e.sport ?? s.sport;
    const free = e.libre && sport === 'strength' && freeSessions(1, to5(e.min ?? s.durationMin), { target: s.libre ?? (tender.includes('jambes') ? 'haut' : tender.includes('haut') ? 'jambes' : 'complet'), spare: tender, level: level.strength, swims, recent: titles.strength })[0];
    if (free) return free;
    if (e.play && sport === 'run') return make(sport, hardness(s) === 'easy' ? 'endurance' : 'vma', to5(e.min ?? s.durationMin), { play: true, ...(hardness(s) === 'moderate' ? { soft: true } : {}) });
    if (e.vary) return make(sport, q, to5(e.min ?? s.durationMin), { turn: turn + 1, recent: [s.title, ...(titles[sport] ?? [])] });
    if (e.indoor && sport === 'strength' && !s.libre) return make(sport, q, to5(e.min ?? s.durationMin), { gym: false });
    const speed = { run: p.vmaKmh ? p.vmaKmh * 0.68 : 9, bike: 28, swim: 2.2, strength: 0, other: 0 }[sport];
    // Une heure à pied fatigue à peu près comme deux heures de vélo
    const swap = s.sport === 'bike' && sport === 'run' ? 0.5 : 1;
    let min = to5(e.min ?? (e.km && speed ? (e.km / speed) * 60 : Math.max(LEAST[sport], s.durationMin * swap)));
    let c: Content;
    // Sans roue libre ni descente, une longue sortie dedans compte bien plus que sa durée
    if (e.indoor && sport === 'bike' && !e.min && !e.km && min > 120) min = Math.max(120, to5(min * 0.65));
    if (e.effort === 'moins') {
      if (!e.min) min = Math.max(LEAST[sport], to5(min * 0.85));
      c = hardness(s) === 'hard' ? make(sport, q, min, { soft: true, indoor: e.indoor }) : resize(s, 'endurance', min);
    } else if (e.effort === 'plus') {
      const easy = hardness(s) === 'easy';
      if (!e.min && !easy) min = to5(min * 1.12);
      c = easy ? make(sport, sport === 'swim' ? 'allure400' : 'tempo', min, { indoor: e.indoor }) : s.steps?.length && !e.quality ? resize(s, q, min) : make(sport, q, min, { week: week + 2, indoor: e.indoor });
      c = { ...c, intensity: easy ? 'moderate' : 'hard' };
      if (!easy) c = { ...c, description: `${c.description}\nTu as le droit de t'arrêter avant : si ${sport === 'bike' ? 'la puissance' : 'l’allure'} baisse sur deux efforts de suite, finis en facile.`.trim() };
    } else if (sport !== s.sport || e.quality) c = make(sport, sport !== s.sport && !e.quality ? (swaps(s.sport, q).find(([x]) => x === sport)?.[1] ?? 'endurance') : q, min, { longHills: qualityOf(s) === 'seuil', indoor: e.indoor });
    else if (e.indoor && sport === 'run' && q === 'cotes') c = make(sport, q, min, { indoor: true });
    else if (min !== s.durationMin) c = resize(s, q, min);
    else c = { sport: s.sport, title: s.title, description: s.description, durationMin: s.durationMin, distanceKm: s.distanceKm, intensity: s.intensity, steps: s.steps, renfo: s.renfo, libre: s.libre };
    if (e.km) c = { ...c, distanceKm: e.km };
    if (e.indoor && sport !== 'strength') c = { ...c, description: `${c.description}\n${sport === 'run' ? `Sur tapis : ${q === 'cotes' ? 'pente de 5 à 8 % pour les montées, à plat entre' : `pente à 1 %${belt(c.description)}`}, et bois plus que d’habitude. Sans affichage fiable, fie-toi au ressenti.` : 'Sur home trainer : ventilateur, serviette, et bois un bidon par heure.'}`.trim() };
    return c;
  };

  // Un sport qu'il ne pratique pas n'est qu'un remplacement de dernier recours
  const practiced = (sport: Sport) => sport === 'strength' || usualCount(data, sport, monday) > 0 || data.sessions.some((x) => x.sport === sport && x.date >= addDays(monday, -14));

  /** Une sortie décidée de son côté, le même jour et dans le même sport, au moins aussi longue : elle prend la place de la séance prévue */
  const replaced = (s: Session) => !order.edit?.some((e) => e.id === s.id) && !order.move?.some((m) => m.id === s.id) && extra.some((x) => x.date === s.date && x.sport === s.sport && x.durationMin >= s.durationMin * 0.8);

  // 1. Séances déjà prévues par le coach
  const wanted = new Map<string, number>();
  const adapt = (s: Session): Option[] => {
    if (order.remove?.includes(s.id) || replaced(s)) return [{ cost: 0 }];
    const q = qualityOf(s);
    const intensity = hardness(s);
    const loads = s.sport === 'strength' && tender.length > 0;
    // Moins d'heures : le facile saute avant de raboter les séances qui comptent. En stage, la séance du jour ne se rattrape pas.
    const main = s.key || intensity === 'hard';
    // Seule séance de son sport cette semaine-là : un renfo en plus ne prend pas sa place
    const alone = s.sport !== 'strength' && !near.some((x) => x.id !== s.id && x.sport === s.sport && inWeek(x.date) && !off.has(x.date) && !lost.includes(x));
    // Moins d'heures : la plus longue de chaque sport reste, un sport de la course ne disparaît pas
    const last = !!order.maxMin && s.sport !== 'strength' && !near.some((x) => x.id !== s.id && x.sport === s.sport && inWeek(x.date) && !off.has(x.date) && !lost.includes(x) && (x.durationMin > s.durationMin || (x.durationMin === s.durationMin && x.id < s.id)));
    // Une course dans la semaine tient lieu de sortie longue
    const value = camp.includes(s.date) ? 2 : q === 'long' && races.some((x) => inWeek(x.date) && x.sport === s.sport) ? 8 : main ? 34 : q === 'long' && alone ? 24 : intensity === 'moderate' || q === 'long' ? 20 : last && order.fill ? 40 : alone || last ? 24 : order.maxMin ? 8 : 16;
    const trim = order.maxMin && (main || q === 'long') ? 2 : 1;
    const pinned = move.find((m) => m.id === s.id);
    const edit = order.edit?.find((e) => e.id === s.id);
    const variants: { cost: number; content?: Content }[] = [{ cost: edit ? 45 : 0 }];
    const shorter = (sport: Sport, quality: Quality, cost: number) => {
      for (const [f, extra] of [[0.9, 1.5], [0.75, 3], [0.6, 6], [0.45, 10]] as const) {
        const min = to5(s.durationMin * f);
        if (min >= LEAST[sport]) variants.push({ cost: cost + extra * trim, content: sport === s.sport && quality === q ? resize(s, quality, min) : make(sport, quality, min) });
      }
    };
    if (edit) {
      const as = edited(s, edit);
      // Il demandait plus long et la séance écrite l'est moins (marche-course du débutant) : la sienne reste
      const want: Content = (edit.min ?? 0) > s.durationMin && as.durationMin <= s.durationMin ? { ...s } : as;
      wanted.set(s.id, want.durationMin);
      variants.push({ cost: 0, content: want });
      // Demande déraisonnable : ce qui s'en approche le plus sans casser de règle
      if (want.sport !== s.sport) for (const f of [0.8, 0.65, 0.5]) if (to5(want.durationMin * f) >= LEAST[want.sport]) variants.push({ cost: 30 - f * 20, content: make(want.sport, qualityOf({ ...s, ...want }), to5(want.durationMin * f)) });
      // La séance d'origine plutôt qu'une version plus courte que ce qu'il avait déjà
      if (want.durationMin > s.durationMin) variants.push({ cost: 44, content: { ...s } });
      if (want.durationMin > s.durationMin) for (const f of [0.25, 0.5, 0.75]) {
        const content = resize({ ...s, ...want }, q, to5(s.durationMin + (want.durationMin - s.durationMin) * f));
        if (content.durationMin > s.durationMin) variants.push({ cost: 40 - f * 20, content });
      }
    } else if (loads) {
      // Zone à épargner : la règle « zone » écarte la version d'origine si elle la charge
      variants.push({ cost: 3, content: (s.libre && freeSessions(1, s.durationMin, { target: tender.includes('jambes') ? 'haut' : 'jambes', spare: tender, level: level.strength, swims, recent: [] })[0]) || make('strength', 'renfo', s.durationMin) });
    } else if (isBanned(bans, s.sport, s.date)) {
      swaps(s.sport, q).forEach(([sport, quality], i) => {
        for (const f of [1, 0.75, 0.6]) {
          const min = sport === 'strength' ? 25 : sport === 'run' ? Math.min(to5(s.durationMin * f), quality === 'endurance' ? 40 : 60) : Math.max(LEAST[sport], to5(s.durationMin * f));
          if (min >= LEAST[sport]) variants.push({ cost: 4 + i * 3 + (1 - f) * 10 + (practiced(sport) ? 0 : 15) + (order.own?.length ? 30 : 0), content: make(sport, quality, min, s.sport === 'bike' ? { swims: false } : {}) });
        }
      });
    } else {
      // Pas de battements appuyés quand les jambes se reposent : même travail, bras seulement
      if (s.sport === 'swim' && sore.includes('jambes') && /battement|palmes|jambes|plongé|virage/i.test(s.description)) {
        variants[0].cost = 60;
        variants.push({ cost: 0, content: make('swim', q, s.durationMin) });
      }
      shorter(s.sport, q, intensity === 'hard' ? 2 : 0);
      if (intensity === 'hard' && (s.sport === 'run' || s.sport === 'bike')) variants.push({ cost: 12, content: make(s.sport, q, Math.min(60, to5(s.durationMin)), { soft: true }) });
      if (intensity !== 'easy' && s.sport !== 'strength') {
        const easy: Quality = s.sport === 'swim' ? 'technique' : 'endurance';
        const cost = s.key ? 28 : intensity === 'hard' ? 20 : 3;
        variants.push({ cost, content: make(s.sport, easy, Math.max(LEAST[s.sport], Math.min(intensity === 'hard' ? 60 : 999, to5(s.durationMin)))) });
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
        next.libre = v.content.libre;
        next.key = s.key && v.content.intensity !== 'easy' && next.sport !== 'strength' ? true : undefined;
        if (next.sport !== s.sport && clubManages(data, next.sport)) next.whyNotClub = `remplace la séance de ${sportInfo(s.sport).label.toLowerCase()}, impossible en ce moment`;
      }
      if (isBanned(bans, next.sport, s.date) && next.sport !== s.sport) continue;
      if (pinned) {
        out.push({ cost: v.cost, session: { ...next, date: pinned.date, startTime: pinned.startTime } });
        continue;
      }
      // Dans l'eau à la place d'un autre sport : seulement là où il a une piscine
      const stays = !off.has(s.date) && (next.sport !== 'swim' || s.sport === 'swim' || inside(next, pools('swim')));
      if (stays) out.push({ cost: v.cost, session: next });
      for (const w of places(pools(next.sport), next.durationMin))
        if (w.date === s.date && w.startTime !== s.startTime && !off.has(s.date)) out.push({ cost: v.cost + 2 + late(w), session: { ...next, ...w } });
        else if (w.date !== s.date && !isBanned(bans, next.sport, w.date)) out.push({ cost: v.cost + 4 + late(w) + (edit ? 12 : 0) + (q === 'long' && w.date < addDays(monday, 5) ? 9 : 0) + Math.abs(daysBetween(s.date, w.date)) / 2, session: { ...next, ...w } });
    }
    // Créneau demandé déjà pris par le club : elle reste où elle est, et on le dit
    return pinned ? [...out.slice(1), { cost: 500, session: s }] : out;
  };
  const items: Option[][] = [...mine].sort((a, b) => +asked.has(b.id) - +asked.has(a.id)).map(adapt);

  const seen = new Set<string>();
  let k = 0;
  const newId = (): string => {
    do k++;
    while (data.sessions.some((x) => x.id === `nouvelle-${k}`));
    return `nouvelle-${k}`;
  };

  // Séance du club qui n'aura pas lieu pour lui (piscine fermée, créneau impossible) : un remplacement utile, si la place existe
  for (const s of lost.filter((x) => x.status === 'planned')) {
    const q = qualityOf(s);
    const instead = order.edit?.find((e) => e.id === s.id)?.sport;
    const same: [Sport, Quality][] = instead ? [[instead, swaps(s.sport, q).find(([x]) => x === instead)?.[1] ?? 'endurance']] : isBanned(bans, s.sport, s.date) ? [] : [[s.sport, isUnknown(s) ? 'technique' : q]];
    const id = newId();
    const at = order.move?.find((m) => m.id === s.id);
    if (at) {
      const c = make(s.sport, isUnknown(s) && s.sport === 'swim' ? 'technique' : q, Math.min(60, s.durationMin));
      items.push([{ cost: 500 }, { cost: 0, session: { ...c, date: at.date, startTime: at.startTime, id, source: 'ai', status: 'planned', ...(clubManages(data, s.sport) ? { whyNotClub: 'séance du club impossible pour toi ce jour-là' } : {}) }, why: `prend la place de ${s.title}` }]);
      continue;
    }
    items.push([
      { cost: 14 },
      ...[...same, ...(instead ? [] : swaps(s.sport, q))].flatMap(([sport, quality], i) => {
        const c = make(sport, quality, sport === 'strength' ? 25 : Math.min(60, s.durationMin));
        const put = (w: { date: string; startTime: string }, cost: number): Option => ({ cost: cost + i * 4 + (practiced(sport) ? 0 : 6), session: { ...c, ...w, id, source: 'ai', status: 'planned', ...(clubManages(data, sport) ? { whyNotClub: instead ? 'à ta demande, à la place du club' : 'séance du club impossible pour toi ce jour-là' } : {}) }, why: `prend la place de ${s.title}` });
        return [...(sport !== 'swim' && !off.has(s.date) && !isBanned(bans, sport, s.date) ? [put({ date: s.date, startTime: s.startTime }, 0)] : []), ...places(pools(sport), c.durationMin).filter((w) => !isBanned(bans, sport, w.date)).map((w) => put(w, 3 + Math.abs(daysBetween(s.date, w.date)) / 2))];
      }),
    ]);
  }

  // Séance manquée à rattraper : elle doit gagner sa place, sinon on la laisse passer
  for (const s of data.sessions.filter((x) => order.redo?.includes(x.id))) {
    const { id: _id, status: _status, rpe: _rpe, ...rest } = s;
    const id = newId();
    items.push([{ cost: s.key ? 16 : 6 }, ...places(pools(s.sport), s.durationMin).filter((w) => !isBanned(bans, s.sport, w.date)).map((w) => ({ cost: Math.abs(daysBetween(s.date, w.date)) / 2, session: { ...rest, ...w, id, source: 'ai' as const, status: 'planned' as const, ...(clubManages(data, s.sport) ? { whyNotClub: s.whyNotClub ?? 'séance du club manquée' } : {}) }, why: 'séance manquée replacée, la semaine a la place' }))]);
  }

  // Enchaînement demandé : une course courte dès la fin du vélo de ce jour-là
  if (order.brick) {
    const c = brickRun('facile', true);
    const there = near.filter((x) => x.sport === 'bike' && x.date === order.brick && !order.remove?.includes(x.id));
    const rides = there.length ? there : items.flat().flatMap((o) => (o.session?.sport === 'bike' && o.session.date === order.brick ? [o.session] : []));
    const starts = [...new Set(rides.map((x) => hhmm(Math.min(23 * 60 + 30, minutes(x.startTime || '10:00') + x.durationMin + 5))))];
    const id = newId();
    items.push([{ cost: 120 }, ...starts.map((startTime) => ({ cost: 0, session: { ...c, date: order.brick!, startTime, id, source: 'ai' as const, status: 'planned' as const, ...(clubManages(data, 'run') ? { whyNotClub: 'à courir juste après le vélo' } : {}) }, brick: true, why: 'l’enchaînement que tu voulais : les jambes apprennent à courir après le vélo' }))]);
  }

  // Séances libres : son créneau et son thème, le contenu est à lui
  const libres = (order.own ?? []).filter((x) => !x.date || (inWeek(x.date) && x.date >= today));
  const blank = libres.filter((x) => x.sport === 'strength' && !x.zone && !x.guided);
  const themes = blank.length ? freeSessions(blank.length, blank[0].min ?? OWN_MIN, { spare: tender, level: level.strength, swims, recent: titles.strength }) : [];
  const written: string[] = [];
  for (const x of libres) {
    const min = x.min ?? (x.guided ? 30 : OWN_MIN);
    const strong = x.sport === 'strength';
    const c: Content | undefined = x.guided
      ? strong
        ? tender.length > 1 || (x.zone && x.zone !== 'gainage' && tender.includes(x.zone as Zone)) ? undefined : make('strength', 'renfo', min, { target: x.zone, theme: x.theme, recent: [...written, ...(titles.strength ?? [])] })
        : make(x.sport, x.intensity === 'hard' ? (x.sport === 'swim' ? 'allure400' : x.sport === 'bike' ? 'seuil' : 'vma') : x.intensity === 'moderate' && x.sport !== 'swim' ? 'tempo' : x.sport === 'swim' ? 'technique' : 'endurance', min)
      : !strong
      ? { sport: x.sport, title: (x.theme && x.theme[0].toUpperCase() + x.theme.slice(1)) || `${sportInfo(x.sport).label} libre`, description: 'Séance à toi : le créneau est réservé, tu choisis le contenu.', durationMin: min, intensity: x.intensity ?? 'moderate' }
      : x.zone
        ? freeSessions(1, min, { target: x.zone, theme: x.theme, spare: tender, level: level.strength, swims, recent: [] })[0]
        : themes[blank.indexOf(x)] && { ...themes[blank.indexOf(x)], durationMin: min };
    // Le thème demandé charge la partie à épargner : pas de séance, et c'est dit plus bas
    if (!c) continue;
    if (x.guided) written.unshift(c.title);
    // Un jour donné se respecte même hors des disponibilités connues : c'est lui qui le dit
    const there = x.date && x.startTime ? [{ date: x.date, startTime: x.startTime }] : places(x.date ? pools(x.sport).filter((w) => w.date === x.date) : pools(x.sport), min);
    // Le week-end, une séance sans heure se met en matinée, pas à l'aube, quand il y a de la place
    const inMorning = (w: { startTime: string }) => w.startTime >= '08:00' && w.startTime < '12:00';
    if (x.date && !x.startTime && /samedi|dimanche/.test(dayName(x.date)) && !there.some(inMorning) && inside({ date: x.date, startTime: '09:00', durationMin: min }, pools(x.sport))) there.unshift({ date: x.date, startTime: '09:00' });
    else if (x.date && !x.startTime && /samedi|dimanche/.test(dayName(x.date))) there.sort((a, b) => +!inMorning(a) - +!inMorning(b));
    const spots = there.length || !x.date ? there : ['18:00', '12:15', '07:00', '20:00'].map((startTime) => ({ date: x.date!, startTime }));
    const id = newId();
    items.push([
      { cost: 300 },
      ...spots
        .filter((w) => !isBanned(bans, x.sport, w.date))
        .map((w, i) => ({ cost: x.date ? i * 0.5 : late(w), session: { ...c, ...(x.intensity === 'easy' && !x.guided ? { intensity: x.intensity } : {}), ...w, id, source: strong || x.guided ? ('ai' as const) : ('perso' as const), status: 'planned' as const, ...(x.guided && clubManages(data, x.sport) ? { whyNotClub: 'à ta demande' } : {}) }, why: x.guided ? 'séance demandée, contenu écrit pour toi' : 'séance libre, à ta demande : tu choisis le contenu' })),
    ]);
  }

  // 2. Ce qui manque : les séances du club comptent d'abord, puis celles déjà prévues
  const roles: { s: Session; n: Need }[] = [];
  // Tests annoncés par le plan de saison en semaine légère : posés sans qu'il ait à les redemander
  const exam = order.fill && !order.tests && !keep && !easyDays && !order.only && data.season ? examsOf(data.season.blocks, data.goals, FORMATS[formatOf(goal)].sports, { age, format: formatOf(goal) }).find((x) => x.monday === monday) : undefined;
  const tests = order.tests ?? exam?.sports.filter((x) => level[x] > 0 && !isBanned(bans, x, monday)) ?? [];
  if (order.fill || order.want || order.tests) {
    // Semaine allégée : les sorties longues raccourcissent aussi. Huit séances par semaine et plus : le facile en plus a sa place.
    const big = weekly >= 8 && !jump && !keep && !easyWeek;
    const lighter = Math.min(1, keep ?? 1, easyWeek ? 0.75 : 1);
    let open = needsFor(data, monday, phase, goal, undefined, turn)
      .map((n) => {
        // Sortie longue écrite dans le plan de saison : la semaine la suit, la semaine légère la raccourcit plus bas
        const long = n.quality === 'long' && block && (n.sport === 'run' || n.sport === 'bike') && !order.moreTime ? longFrom(block, n.sport, monday) : undefined;
        return long ? { ...n, min: long, least: Math.min(n.least, long) } : n;
      })
      .map((n) => (n.sport === order.accent ? { ...n, value: n.value * 1.4 } : n))
      .filter((n) => !order.only || order.only.includes(n.sport))
      .map((n) => {
        const size = n.quality === 'long' ? lighter * (big && !block ? 1.25 : 1) : big && !HARD.includes(n.quality) && n.sport !== 'strength' ? 1.2 : 1;
        return { ...n, min: Math.max(n.least, to5(n.min * size)), value: big ? Math.max(n.value, 24) : n.value };
      });
    /** Séance dure qui est aussi la seule de son sport : faute de place pour du dur, une version facile vaut mieux que rien */
    const must = new Set<Need>();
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
      const list = open.filter((n) => n.sport === sport).slice(0, Math.max(0, missing)).map((n) => ({ ...n, value: WANTED, ...(sport === 'strength' && phase !== 'affutage' && !easyWeek ? { min: Math.max(30, n.min), least: Math.max(20, n.least) } : {}) }));
      while (list.length < missing) list.push(need(sport, sport === 'swim' ? 'technique' : sport === 'strength' ? 'renfo' : 'endurance', 50, 35, WANTED));
      open = [...open.filter((n) => n.sport !== sport && (order.fill || n.value === WANTED)), ...list];
    }
    if (tests.length) {
      open = [...open.filter((n) => order.fill && !(tests.includes(n.sport) && HARD.includes(n.quality))), ...tests.map((sport) => need(sport, 'test', sport === 'bike' ? 60 : novice ? 40 : 45, 40, WANTED))];
    }
    // Chaque sport de la course au moins une fois dans la semaine
    for (const sport of FORMATS[formatOf(goal)].sports)
      if (order.fill && !present.some((s) => s.sport === sport)) {
        const i = open.findIndex((x) => x.sport === sport);
        open = open.map((n, j) => (i === j ? { ...n, value: n.value + 15 } : n));
        if (open[i] && HARD.includes(open[i].quality)) must.add(open[i]);
      }
    for (const n of open.sort((a, b) => b.value - a.value)) {
      const kind = n.sport + n.quality;
      items.push(fillOptions(n, newId(), seen.has(kind), must.has(n)));
      seen.add(kind);
    }
  }

  // Enchaînement annoncé par le plan : une petite course en plus, derrière un vélo de la semaine, jamais à la place du footing
  if (order.fill && bricks && !order.brick && !order.only && !isBanned(bans, 'run', monday) && !near.some((s) => /après le vélo/i.test(s.title) && inWeek(s.date))) {
    const rides = [...near.filter((x) => inWeek(x.date) && x.date >= today && !lost.includes(x) && !mine.includes(x)), ...items.flat().flatMap((o) => o.session ?? [])].filter((x) => x.sport === 'bike' && inWeek(x.date) && !!x.startTime);
    const at = new Map<string, Option>();
    const id = newId();
    const spot = (w: { date: string; startTime: string; durationMin: number }) => inside(w, windows);
    for (const ride of rides) {
      const c = brickRun(hardness(ride) === 'hard' ? 'dur' : 'facile');
      const startTime = hhmm(minutes(ride.startTime) + ride.durationMin + 5);
      const put = { date: ride.date, startTime, durationMin: c.durationMin };
      if (beginner && ride.durationMin > 60) continue;
      if (spot(put) && !isBanned(bans, 'run', ride.date)) at.set(`${ride.date} ${startTime} ${c.intensity}`, { cost: hardness(ride) === 'hard' ? 5 : 0, session: { ...c, date: ride.date, startTime, id, source: 'ai', status: 'planned', ...(clubManages(data, 'run') ? { whyNotClub: 'à courir juste après le vélo' } : {}) }, brick: true, why: 'enchaîner : les jambes apprennent à courir après le vélo' });
    }
    // Du M au XL, il se met derrière la sortie longue : c'est cette fatigue-là qu'on rencontre le jour J
    const far = ['M', 'L', 'XL'].includes(formatOf(goal));
    const top = Math.max(0, ...rides.map((x) => x.durationMin));
    if (far) for (const o of at.values()) if (!rides.some((x) => x.date === o.session!.date && x.durationMin >= top * 0.75)) o.cost += 10;
    if (at.size) items.push([{ cost: far ? 36 : 26 }, ...at.values()]);
  }


  function fillOptions(n: Need, id: string, second: boolean, must = false): Option[] {
    // Séance en plus du club : freinée seulement s'il reste un créneau du club où il peut aller
    const club = clubManages(data, n.sport);
    const slots = (data.clubPlanning?.slots ?? []).filter((x) => !x.mine && !x.declined && x.sport === n.sport && inWeek(x.date)).flatMap((x): ClubSlot[] => (x.free ? (places(pools(x.sport).filter((w) => w.date === x.date), x.durationMin)[0] ? [{ ...x, ...places(pools(x.sport).filter((w) => w.date === x.date), x.durationMin)[0] }] : []) : inside(x, windows) ? [x] : []));
    const free = slots.length > 0;
    // Autant de séances que de jours où le club l'attend ; au-delà, celles du coach complètent sans pénalité
    const nth = nthOf.get(n.sport) ?? 0;
    nthOf.set(n.sport, nth + 1);
    const skip = club && nth < new Set(slots.map((x) => x.date)).size ? CLUB_FIRST : 0;
    const out: Option[] = [{ cost: n.value + skip }];
    const why = ROLE[n.quality];
    for (const slot of slots) {
      if (n.quality === 'test' || isBanned(bans, slot.sport, slot.date)) continue;
      // Contenu inconnu avant de répondre sur Epeak : on se fie à la dernière séance du même créneau, le même jour de la semaine si possible
      const same = slot.usual ? undefined : data.clubPlanning!.past.filter((x) => x.title === slot.title && x.sport === slot.sport).sort((a, b) => +(dayName(b.date) === dayName(slot.date)) - +(dayName(a.date) === dayName(slot.date)) || b.date.localeCompare(a.date))[0];
      const from = slot.description ? slot : same;
      const s: Session = { id: `${TICK}${slot.date} ${slot.startTime} ${slot.title}`, date: slot.date, startTime: slot.startTime, sport: slot.sport, title: slot.title, description: from?.description ?? '', reading: from?.reading, durationMin: slot.durationMin, source: 'club', status: 'planned' };
      const q = from && !isUnknown(s) && qualityOf(s);
      const what = slot.description && slot.reading?.main ? `au programme, ${slot.reading.main} : ` : '';
      out.push({ cost: q === n.quality ? 0 : 6, session: s, why: `${what}${q === n.quality ? (slot.description ? why : `ce créneau travaille d'habitude ${why}`) : slot.free ? 'une séance écrite par tes coachs, à faire quand tu veux ce jour-là' : 'une séance encadrée par tes coachs avant une séance seul'}` });
    }
    // Pas de vélo depuis un mois : la première sortie fait une heure, comme dans le plan de saison
    const first = n.sport === 'bike' && n.quality === 'long' && known && !ctx.longestRideMin;
    const sizes = first ? [Math.min(60, to5(n.min))] : [1, 0.8, 0.65].map((f) => to5(n.min * f)).filter((x, i) => !i || x >= n.least);
    // La sortie longue monte jusqu'à la limite sûre, pas seulement par gros paliers
    const safe = Math.floor(Math.max(40, ctx.longestRunMin * 1.1 + 2) / 5) * 5;
    if (n.sport === 'run' && n.quality === 'long' && ctx.longestRunMin && safe < n.min && safe >= n.least && !sizes.includes(safe)) sizes.push(safe);
    for (const min of sizes) {
      const f = Math.min(1, min / n.min);
      const plain = make(n.sport, n.quality, min, { second });
      const inGym = n.sport === 'strength' && gym.length ? make(n.sport, n.quality, min, { second, gym: true }) : undefined;
      const spots = places(pools(n.sport), plain.durationMin);
      for (const w of spots) {
        if (isBanned(bans, n.sport, w.date)) continue;
        const content = inGym && gym.includes(daysBetween(monday, w.date) + 1) ? inGym : plain;
        if (content === inGym && !inside({ ...content, ...w }, windows)) w.startTime = hhmm(minutes(w.startTime) - content.durationMin + plain.durationMin);
        // Une sortie longue se fait mieux le week-end, et garde la durée promise par le plan avant le facile en plus
        const cost = (1 - f) * Math.max(12, n.value * (n.quality === 'long' && block ? 2 : 0.6)) + late(w) + (club ? (free ? 10 : 2) : 0) + skip + (inGym && content !== inGym ? 6 : 0) + (n.quality === 'long' && n.sport !== 'swim' && w.date < addDays(monday, 5) ? 6 : 0);
        out.push({ cost, session: { ...content, ...w, id, source: 'ai', status: 'planned', ...(HARD.includes(n.quality) || (n.quality === 'long' && n.value >= 30) ? { key: true } : {}), ...(club ? { whyNotClub: whyNotClub(data, n.sport, w.date, windows) } : {}) }, why });
      }
    }
    // Veille d'une séance qui compte : du gainage, qui ne fatigue pas les jambes
    if (n.sport === 'strength' && !tender.length && !order.want?.strength) {
      const calm = make('strength', 'renfo', Math.min(15, n.min), { second, target: 'gainage' });
      for (const w of places(windows, calm.durationMin)) out.push({ cost: n.value * 0.55 + late(w), session: { ...calm, ...w, id, source: 'ai', status: 'planned' }, why });
    }
    if (must) {
      const easy: Quality = n.sport === 'swim' ? 'technique' : 'endurance';
      const c = make(n.sport, easy, Math.max(n.least, Math.min(n.min, 45)));
      for (const w of places(pools(n.sport), c.durationMin)) if (!isBanned(bans, n.sport, w.date)) out.push({ cost: 14 + late(w) + (club ? (free ? 10 : 2) : 0) + skip, session: { ...c, ...w, id, source: 'ai', status: 'planned', ...(club ? { whyNotClub: whyNotClub(data, n.sport, w.date, windows) } : {}) }, why: ROLE[easy] });
    }
    return out;
  }

  // Demande ponctuelle : ce qui clochait déjà avant ne donne pas le droit de toucher au reste de la semaine
  const local = !(order.fill || keep || easyDays || order.maxMin || order.moreTime || order.clubEasy);
  const key = (x: Problem) => (['volume', 'trop-de-dur', 'repos', 'volume-course', 'volume-swim', 'volume-bike'].includes(x.rule) ? x.rule : `${x.rule} ${[...x.ids].sort().join(' ')}`);
  const before = new Map(local ? weekProblems(near.filter((s) => !lost.includes(s) && !s.id.startsWith('extra-')), { ...ctx, banned: [], spare: [], calm: [], maxMin: cap && to5(cap), goals: input.goals }).map((x) => [key(x), x.weight]) : []);
  if (local) for (const [i, s] of [...mine].sort((a, b) => +asked.has(b.id) - +asked.has(a.id)).entries()) if (!asked.has(s.id)) for (const o of items[i]) if (!o.session || FIELDS.some((f) => JSON.stringify(s[f]) !== JSON.stringify(o.session![f]))) o.cost += 8;

  // 3. Recherche : on garde les meilleures semaines partielles à chaque étape
  // shortcut: recherche approchée, assez pour une semaine de ~12 séances ; élargir si on planifie plusieurs semaines d'un coup
  const score = (ss: Session[], cost: number) => cost + weekProblems(ss, ctx).reduce((t, x) => t + Math.max(0, x.weight - (before.get(key(x)) ?? 0)), 0);
  const fits = (o: Option, ss: Session[]) => !ss.some((x) => x.id === o.session!.id) && !overlapping(ss, o.session!).length && (!o.brick || ss.some((x) => x.sport === 'bike' && x.date === o.session!.date));
  const length = (o: Option) => (o.session && inWeek(o.session.date) ? o.session.durationMin : 0);
  // Ce que les séances pas encore placées ajouteront : sinon la recherche ne voit la semaine trop pleine qu'à la fin
  const ahead = items.map((_, i) => items.slice(i + 1).reduce((t, os) => t + length(os.reduce((a, b) => (b.cost < a.cost ? b : a))), 0));
  const rank = (score: number, min: number) => score + (ctx.maxMin ? Math.max(0, min - ctx.maxMin) * 0.12 : 0);
  // Peu de séances à placer : on peut en garder bien plus, et trouver la meilleure à coup sûr ou presque
  const WIDTH = items.length <= 6 ? 300 : 80;
  let beam: State[] = [{ sessions: fixed, cost: 0, score: 0, picks: [], min: fixed.filter((s) => inWeek(s.date)).reduce((t, s) => t + s.durationMin, 0), rank: 0, kind: '' }];
  for (const [i, options] of items.entries()) {
    // Les plus prometteuses d'abord : une séance de plus ne répare jamais une règle cassée, le reste n'est donc pas calculé
    const tries = beam.flatMap((st) => options.map((o) => ({ st, o, low: rank(st.score + o.cost, st.min + length(o) + ahead[i]) }))).sort((x, y) => x.low - y.low);
    let next: State[] = [];
    let limit = Infinity;
    // Les mêmes séances à d'autres heures prendraient toute la place : cinq variantes au plus de chaque semaine
    const keepBest = () => {
      const kinds = new Map<string, number>();
      next = next
        .sort((x, y) => x.rank - y.rank)
        .filter((st) => kinds.set(st.kind, (kinds.get(st.kind) ?? 0) + 1).get(st.kind)! <= 5)
        .slice(0, WIDTH);
      if (next.length === WIDTH) limit = next[WIDTH - 1].rank;
    };
    for (const { st, o, low } of tries) {
      if (low >= limit) break;
      if (o.session && !fits(o, st.sessions)) continue;
      const sessions = o.session ? [...st.sessions, o.session] : st.sessions;
      const cost = st.cost + o.cost;
      const min = st.min + length(o);
      const total = score(sessions, cost);
      next.push({ sessions, cost, score: total, picks: [...st.picks, o], min, rank: rank(total, min + ahead[i]), kind: `${st.kind}${o.session ? o.session.sport[0] + o.session.durationMin : '-'},` });
      if (next.length >= WIDTH * 2) keepBest();
    }
    keepBest();
    beam = next;
  }
  let best: Pick<State, 'sessions' | 'cost' | 'score' | 'picks'> = beam[0] ?? { sessions: near, cost: 0, score: 0, picks: [] };
  // Puis on retouche une séance à la fois tant que ça améliore : rattrape ce que la recherche a élagué trop tôt
  for (let better = best.picks.length > 0; better; ) {
    better = false;
    items.forEach((options, i) => {
      for (const o of options) {
        const picks = best.picks.map((x, j) => (j === i ? o : x));
        const cost = picks.reduce((t, x) => t + x.cost, 0);
        if (cost >= best.score) continue;
        const chosen = picks.flatMap((x) => x.session ?? []);
        if (picks.some((x) => x.session && (x === o || x.brick) && !fits(x, [...fixed, ...chosen.filter((y) => y !== x.session)]))) continue;
        const sessions = [...fixed, ...chosen];
        const total = score(sessions, cost);
        if (total < best.score - 0.01) {
          best = { sessions, cost, score: total, picks };
          better = true;
        }
      }
    });
  }
  // Deux remplacements pareils dans la semaine : le deuxième renfo prend l'autre forme
  const names = new Set<string>();
  for (const x of [...best.sessions].filter((y) => y.sport === 'strength' && inWeek(y.date)).sort((a, b) => a.date.localeCompare(b.date))) {
    const old = near.find((y) => y.id === x.id);
    if (names.has(x.title) && x.renfo && x.source === 'ai' && x.status === 'planned' && old?.title !== x.title && !best.picks.some((o) => o.session === x && o.why?.startsWith('séance demandée'))) {
      const other = make('strength', 'renfo', x.durationMin, { second: true, gym: gym.includes(daysBetween(monday, x.date) + 1) });
      if (!names.has(other.title) && !weekProblems([...best.sessions.filter((y) => y !== x), { ...x, ...other }], ctx).some((y) => y.weight >= BLOCKING && y.ids.includes(x.id))) Object.assign(x, other);
    }
    names.add(x.title);
  }
  // Vélo raccourci ou déplacé en route : la course de l'enchaînement part toujours juste derrière
  for (const o of best.picks) {
    const ride = o.brick && best.sessions.find((x) => x.sport === 'bike' && x.date === o.session!.date);
    if (!ride) continue;
    const startTime = hhmm(Math.min(23 * 60 + 30, minutes(ride.startTime || '10:00') + ride.durationMin + 5));
    if (order.brick) {
      o.session!.startTime = startTime;
      continue;
    }
    // La plus longue version qui tient encore dans son créneau ; aucune : pas d'enchaînement cette semaine
    const others = best.sessions.filter((x) => x !== o.session);
    const c = (hardness(ride) === 'hard' ? (['dur'] as const) : (['facile', 'dur'] as const)).map((x) => brickRun(x)).find((x) => inside({ ...x, date: ride.date, startTime }, windows) && !overlapping(others, { ...o.session!, ...x, startTime }).length);
    if (c) Object.assign(o.session!, c, { startTime });
    else {
      best = { ...best, sessions: others };
      delete o.session;
    }
  }
  // Un renfo posé le même soir qu'une autre séance la suit de près, sans une heure d'attente
  for (const o of best.picks) {
    const s = o.session;
    if (!s || s.sport !== 'strength' || s.source !== 'ai' || near.some((x) => x.id === s.id) || order.own?.some((x) => x.startTime)) continue;
    const start = minutes(s.startTime);
    const before = best.sessions.filter((x) => x.date === s.date && x.id !== s.id && !!x.startTime && minutes(x.startTime) + x.durationMin <= start).map((x) => minutes(x.startTime) + x.durationMin);
    const end = Math.max(-1, ...before);
    const startTime = hhmm(to5(end + 12));
    if (end >= 0 && start - end > 20 && start - end <= 150 && inside({ ...s, startTime }, windows) && !overlapping(best.sessions.filter((x) => x.id !== s.id), { ...s, startTime }).length) s.startTime = startTime;
  }
  // Séance retirée à sa demande : la place où elle irait sans rien casser
  const spare = new Map<string, string>();
  for (const s of mine.filter((x) => order.remove?.includes(x.id)))
    for (const w of places(pools(s.sport), s.durationMin)) {
      const again = { ...s, ...w };
      if (w.date === s.date || spare.has(s.id) || overlapping(best.sessions, again).length) continue;
      if (score([...best.sessions, again], best.cost) <= best.score + 1) spare.set(s.id, `${dayName(w.date)} à ${w.startTime}`);
    }
  return toPlan(best, { spare, jump, data, order: { ...order, move }, ctx, mine, near, roles, lost, races, before: new Set(before.keys()), key, wanted, libres });
}

/** La plus longue nage d'une traite des deux derniers mois, d'après les titres écrits par l'app */
const longestSwim = (data: AppData, monday: string) =>
  Math.max(0, ...[...data.sessions.filter((x) => x.status === 'done'), ...data.activities.map((a) => ({ sport: a.sport, date: a.date, title: a.name }))]
    .filter((x) => x.sport === 'swim' && x.date < monday && x.date >= addDays(monday, -63) && !/échelle/.test(x.title))
    .map((x) => +(/^(?:Nage|Endurance nage|Technique|Test).* (\d+) m(?: tranquille)?$/.exec(x.title)?.[1] ?? 0)));

/** Ce que les règles doivent savoir de lui cette semaine-là, avant toute demande ; sert aussi à relire une semaine écrite par une IA */
export function contextOf(data: AppData, monday: string, today = todayISO(), free = false): RuleContext {
  const p = data.profile;
  const month = addDays(today, -30);
  const longest = (sport: Sport) => Math.max(0, ...[...data.activities, ...manualActivities(data)].filter((a) => a.sport === sport && a.date >= month).map((a) => a.durationMin));
  const block = currentBlock(data.season, monday);
  const age = p.birthYear ? +monday.slice(0, 4) - p.birthYear : 30;
  const novice = isNovice(data, monday);
  const light = !!block && isEasyWeek(block, monday);
  const recent = recentWeeks(data, monday);
  const known = recent.filter(Boolean).length >= 3;
  let max = Math.min(p.weeklyHoursMax || (age < 18 ? age : 0), age < 18 ? age : 99) * 60 * (light ? 0.7 : 1);
  // Historique connu : pas plus d'un tiers au-dessus de la plus grosse semaine récente, 20 % chez un jeune
  if (max && known) max = Math.min(max, Math.max(novice ? 105 : 150, Math.max(...recent) * (age < 18 ? 1.2 : 1.33)));
  // Rien de connu et il débute : une première semaine courte, quel que soit son temps libre
  if (max && !known && novice) max = Math.min(max, Math.max(90, max * 0.6));
  const phase = phaseOf(data, monday, leadGoal(data, monday));
  const race = data.goals.some((g) => g.priority !== 'C' && g.date >= monday && g.date <= addDays(monday, 6));
  // Affûtage de deux semaines ou plus : un tiers de moins d'abord, puis nettement moins la semaine de la course
  const blockWeeks = block ? weeksIn(block) : 0;
  // Le volume écrit dans le plan de saison commande, avec un dixième de marge ; à l'affûtage, la semaine de course est la plus légère
  if (block?.hours && !free) {
    max = Math.min(max || Infinity, block.hours * 60 * (light ? 0.75 : phase === 'affutage' ? (blockWeeks < 2 ? (race ? 0.9 : 1.1) : race ? 0.72 : 1.3) : 1.1));
  } else if (phase === 'affutage' && known && !free) {
    const top = [...recentWeeks(data, monday)].sort((a, b) => b - a);
    max = Math.min(max || Infinity, ((top[0] + top[1]) / 2) * 0.55);
  }
  // Il vient de presque doubler son volume : on revient vers ce que le corps connaît avant de repartir
  // Semaine légère : un cinquième de moins que ce qu'il vient vraiment de faire. Semaine de course : jamais plus que la précédente
  const before = Math.max(recent[0], recent[1]);
  if (max && known && !free && light) max = Math.min(max, Math.max(novice ? 75 : 90, before * 0.8));
  if (max && known && !free && race && recent[0]) max = Math.min(max, Math.max(75, recent[0]));
  const jump = overload(data, monday);
  if (jump && max) max = Math.min(max, jump.usual * 1.2);
  const weekly = (['swim', 'bike', 'run'] as const).reduce((t, x) => t + usualCount(data, x, monday), 0);
  const running = recentWeeks(data, monday, 4, 'run');
  // Aucune séance connue dans ce sport : la première reste courte, plus encore pour quelqu'un qui le découvre
  const first = Object.fromEntries(
    (['run', 'bike', 'swim'] as const).flatMap((x) => (longest(x) ? [] : [[x, (levelOf(data, x, monday) ? { run: 75, bike: 150, swim: 90 } : { run: 35, bike: 60, swim: 45 })[x]]])),
  );
  return {
    monday,
    maxMin: to5(max),
    maxHard: hardLimit(data, monday, { light, jump: !!jump, phase, weekly }),
    longestRunMin: longest('run'),
    longestRideMin: longest('bike'),
    runWeekMin: Math.max(0, ...running),
    ...(levelOf(data, 'run', monday) ? {} : { runMax: Math.max(75, Math.max(...running) * 1.25) }),
    first,
    ...(known && !free ? { sportMax: Object.fromEntries((['swim', 'bike', 'run'] as const).flatMap((x) => {
      const weeks = recentWeeks(data, monday, 4, x);
      const peak = Math.max(...weeks);
      if (!peak || (x === 'run' && !light)) return [];
      // Semaine légère : chaque sport baisse d'un quart, un vélo retiré n'est pas remplacé par une course
      return [[x, to5(race ? Math.max(40, peak * 0.65) : light ? Math.max(x === 'bike' ? 60 : 45, Math.max(weeks[0], weeks[1]) * 0.75) : Math.max(peak + 30, peak * 1.25))]];
    })) } : {}),
    older: age >= 60,
    calm: [],
    banned: [],
    few: weekly < 5,
    goals: data.goals,
    young: age < 18,
    light,
    jumped: !!jump,
  };
}

const inside = (s: { date: string; startTime: string; durationMin: number }, ws: Window[]) =>
  ws.some((w) => w.date === s.date && !!s.startTime && minutes(w.from) <= minutes(s.startTime) && minutes(s.startTime) + s.durationMin <= minutes(w.to));

/** Les éducatifs vus dans les séances du club récentes, pour écrire dans le même style */
function clubDrills(data: AppData): string[] {
  const text = (data.clubPlanning?.past ?? []).filter((x) => x.sport === 'swim').map((x) => x.description).join(' ').toLowerCase();
  return ['rattrapé', 'manchot', 'poings fermés', 'godille', '6 temps', 'water-polo'].filter((d) => text.includes(d));
}

/** Sortie longue annoncée par le bloc du plan (« sortie longue de 2 h 30 à 3 h »), au point où en est la semaine */
export function longFrom(block: SeasonBlock, sport: 'run' | 'bike', monday: string): number | undefined {
  const m = block.focus?.match(new RegExp(`${sport === 'run' ? 'Course' : 'Vélo'} : (?:(?!\\. ).)*?sortie (?:longue|facile) de ([^,.]+)`));
  const min = [...(m?.[1] ?? '').matchAll(/(\d+) ?h ?(\d+)?|(\d+) min/g)].map((x) => (x[3] ? +x[3] : +x[1] * 60 + +(x[2] ?? 0)));
  if (!min.length) return undefined;
  const loaded = Array.from({ length: weeksIn(block) }, (_, i) => addDays(startOfWeek(block.start), i * 7)).filter((w) => !isEasyWeek(block, w));
  const done = loaded.filter((w) => w < monday).length;
  const [from, to] = [min[0], min[min.length - 1]];
  return to5(from + (to - from) * Math.min(1, loaded.length > 1 ? done / (loaded.length - 1) : 1));
}

function whyNotClub(data: AppData, sport: Sport, date: string, windows: Window[]): string {
  const slots = (data.clubPlanning?.slots ?? []).filter((s) => s.sport === sport && s.date === date && !s.mine && !s.declined && !s.free);
  if (!data.clubPlanning?.slots) return 'planning du club pas encore lu dans l’app';
  if (slots.some((s) => inside(s, windows))) return 'en plus du club, pour garder une semaine équilibrée';
  return slots.length ? `créneau du club du ${dayName(date)} (${slots.map((s) => s.startTime).join(', ')}) hors de tes disponibilités` : `pas de créneau du club possible le ${dayName(date)}`;
}

// ---------- Du résultat à la proposition de l'app ----------

const FIELDS = ['date', 'startTime', 'sport', 'title', 'description', 'durationMin', 'distanceKm', 'intensity', 'steps', 'renfo', 'libre', 'key', 'whyNotClub'] as const;

function toPlan(st: Pick<State, 'sessions' | 'picks'>, c: { data: AppData; order: Order; ctx: RuleContext; mine: Session[]; near: Session[]; roles: { s: Session; n: Need }[]; lost: Session[]; races: Extra[]; before: Set<string>; key: (x: Problem) => string; wanted: Map<string, number>; libres: Own[]; spare: Map<string, string>; jump: ReturnType<typeof overload> }): WeekPlan {
  const problems = weekProblems(st.sessions, c.ctx).map((x) => (c.before.has(c.key(x)) ? { ...x, known: true } : x));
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
    if (c.order.rest?.includes(s.date)) why.splice(0, why.length, 'repos complet pour récupérer');
    const edit = c.order.edit?.find((e) => e.id === s.id);
    if (c.order.move?.some((m) => m.id === s.id)) why.splice(0, why.length, c.order.shift ? 'décalée avec toute la semaine' : 'déplacée à ta demande');
    if (edit) why.splice(0, why.length, 'changée à ta demande');
    const instead = !now && c.near.find((x) => x.id.startsWith('extra-') && x.date === s.date && x.sport === s.sport);
    if (instead) why.splice(0, why.length, `« ${instead.title} » la remplace`);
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
    const what = [
      now.title !== s.title ? `devient ${now.title}` : now.durationMin < s.durationMin ? `passe de ${formatDuration(s.durationMin)} à ${formatDuration(now.durationMin)}` : '',
      now.date !== s.date ? `passe à ${dayName(now.date)}` : '',
    ].filter(Boolean);
    reasons.push({ name: `${s.title} (${dayName(s.date)}) ${what.join(' et ')}`.trim(), why });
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
    const slot = s.id.startsWith(TICK) && c.data.clubPlanning!.slots!.find((x) => x.date === s.date && x.sport === s.sport && x.title === s.title && (x.free || x.startTime === s.startTime))!;
    if (slot && !slot.usual) ticks.push({ slot, why: o.why ?? '' });
    else if (o.why && !c.mine.some((m) => m.id === s.id)) {
      const { id: _id, status: _status, ...add } = s;
      proposal.add.push(add as Proposal['add'][number]);
      // Même jour, même titre : c'est sa séance dont il reprend le contenu, pas une retirée et une ajoutée
      const kept = c.mine.find((x) => c.order.remove?.includes(x.id) && x.date === s.date && x.title === s.title);
      const line = kept ? reasons.findIndex((x) => x.name === `${kept.title} (${dayName(kept.date)}) retirée`) : -1;
      if (kept && line >= 0) {
        c.spare.delete(kept.id);
        reasons.splice(line, 1, { name: `${s.title} (${dayName(s.date)})`, why: ['le créneau reste, le contenu est à toi'] });
      } else reasons.push({ name: `${s.title} (${dayName(s.date)})`, why: [o.why] });
    }
  }

  const notes: string[] = [];
  if (proposal.add.some((x) => x.source === 'club')) notes.push('Séances du club : ce sont ses créneaux habituels, vérifie qu’ils ont bien lieu.');
  // Ce qu'il demandait a été changé en route : on dit ce qui aurait coincé
  for (const e of c.order.edit ?? []) {
    const [was, now] = [c.mine.find((s) => s.id === e.id), byId.get(e.id)];
    const asked = e.min ?? (e.km && c.wanted.get(e.id));
    if (!was || !now || !asked || now.durationMin === to5(asked)) continue;
    // Plus court demandé : rien à voir avec un « trop d'un coup »
    if (asked <= was.durationMin || now.durationMin > asked) {
      notes.push(`${now.title} : ${formatDuration(now.durationMin)} au lieu de ${formatDuration(asked)} demandées, le plus proche qui tienne dans ta semaine.`);
      continue;
    }
    const forced = weekProblems([...st.sessions.filter((x) => x.id !== e.id), { ...now, durationMin: asked }], c.ctx).filter((x) => x.ids.includes(e.id) && x.weight >= BLOCKING);
    // Déjà à la limite : sa séance ne bouge pas, et surtout ne raccourcit pas
    if (now.durationMin <= was.durationMin) {
      notes.push(`${formatDuration(asked)}, c'est trop d'un coup${forced[0] ? ` : ${forced[0].text}` : ''}. Garde ${formatDuration(was.durationMin)} cette semaine, puis ajoute environ 10 % à chaque fois.`);
      continue;
    }
    notes.push(`${e.min ? formatDuration(asked) : `${e.km} km (${formatDuration(asked)})`}, c'est trop d'un coup${forced[0] ? ` : ${forced[0].text}` : ''}. Je m'arrête à ${formatDuration(now.durationMin)}${now.sport === 'run' && now.distanceKm ? ` (environ ${String(now.distanceKm).replace('.', ',')} km)` : ''}.`);
    if (now.sport !== 'run') continue;
    // 10 % de plus par semaine au plus : le temps qu'il faut pour y arriver
    const steps = Math.ceil(Math.log(asked / now.durationMin) / Math.log(1.1));
    notes.push(`Avec 10 % de plus à chaque fois, tu y es dans ${steps} semaine${steps > 1 ? 's' : ''}. Si tu as couru plus long ce mois-ci sans la montre, dis-le-moi et je refais le calcul.`);
  }
  // Tout décalé : une longue sortie peut tomber un jour de travail
  if (c.order.shift) for (const m of c.order.move ?? []) {
    const s = byId.get(m.id);
    if (s && s.durationMin >= 120 && !/samedi|dimanche/.test(dayName(s.date)) && /samedi|dimanche/.test(dayName(c.mine.find((x) => x.id === s.id)?.date ?? s.date))) notes.push(`${s.title} (${formatDuration(s.durationMin)}) tombe ${dayName(s.date)} : si tu n'as pas ce temps, dis-le-moi et je la raccourcis.`);
  }
  // Jour impossible : les séances du club ne sont pas à nous, il prévient ses coachs
  for (const day of c.order.off ?? []) {
    const club = c.near.filter((s) => s.date === day && s.source === 'club' && s.status === 'planned');
    if (club.length) notes.push(`${club.map((s) => s.title).join(' et ')} (${dayName(day)}) : préviens tes coachs que tu n'y seras pas, sur Epeak. Je laisse la séance dans ton calendrier.`);
    else if (!c.mine.some((s) => s.date === day)) notes.push(`Rien n'est prévu ${dayName(day)} : rien à changer.`);
  }
  for (const e of c.order.edit ?? []) if (e.sport === 'run' && c.mine.some((s) => s.id === e.id && s.sport === 'bike')) notes.push('Une heure à pied fatigue à peu près comme deux heures de vélo, et tape bien plus dans les jambes : la course est donc plus courte.');
  for (const id of c.order.redo ?? []) {
    const s = c.data.sessions.find((x) => x.id === id);
    if (!s || st.picks.some((o) => o.why?.startsWith('séance manquée'))) continue;
    const twin = st.sessions.filter((x) => x.sport === s.sport && x.date >= c.ctx.monday && x.status === 'planned' && qualityOf(x) === qualityOf(s)).sort((a, b) => a.date.localeCompare(b.date))[0];
    notes.push(`${s.title} manquée : on la laisse passer. ${twin ? `Tu as déjà la même ${dayName(twin.date)} : fais-la telle quelle, sans la rallonger.` : 'La recaser empilerait trop de travail.'} Une séance de moins ne change rien à ta préparation.`);
  }
  // Déjà trop de volume : on ne lui propose pas de la remettre
  if (!c.jump) for (const [id, when] of c.spare) notes.push(`Si tu veux quand même faire ${c.mine.find((x) => x.id === id)!.title.toLowerCase()}, ${when} irait bien.`);
  if (c.jump) notes.push(`Tu es passé d'environ ${formatDuration(round15(c.jump.usual))} à plus de ${formatDuration(round15(c.jump.now))} par semaine${c.jump.weeks > 1 ? ` depuis ${c.jump.weeks} semaines` : ''} : c'est là qu'on se blesse. Je redescends le volume avant de repartir.`);
  if (c.order.banned?.some((x) => x.sport === 'bike' && x.gear && daysBetween(x.from ?? c.order.today ?? todayISO(), x.until) >= 4)) notes.push('Si tu peux emprunter un vélo ou prendre un cours de spinning, dis-le-moi : je remets tes séances de vélo.');
  for (const m of c.order.move ?? []) {
    const gone = c.lost.find((x) => x.id === m.id);
    if (gone && !st.picks.some((o) => o.session && o.why === `prend la place de ${gone.title}`)) notes.push(`${gone.title} : je n’ai pas pu la remettre ${dayName(m.date)} à ${m.startTime}, le créneau est déjà pris.`);
    const s = byId.get(m.id);
    if (s && s.date + s.startTime !== m.date + m.startTime) notes.push(`${s.title} : impossible de la mettre ${dayName(m.date)} à ${m.startTime}, le créneau est déjà pris.`);
  }
  // Ce qu'il fait de son côté : l'app ne l'ajoute pas toute seule
  const own = (c.order.extra ?? []).filter((x) => !x.race);
  if (own.length) {
    for (const x of problems.filter((y) => y.weight >= 8 && y.weight < BLOCKING && y.ids.some((id) => id.startsWith('extra-'))).slice(0, 2)) notes.push(`À savoir : ${x.text}.`);
    notes.push(`Ajoute ${own.length > 1 ? 'ces séances' : `« ${own[0].title} »`} à ton calendrier : j'en tiendrai compte pour la suite.`);
  }
  // Déjà là avant sa demande, et pas seulement sur une séance dont on vient de parler
  for (const x of problems.filter((y) => y.weight >= BLOCKING && y.known && !(y.ids.length && y.ids.every((id) => c.order.edit?.some((e) => e.id === id)))).slice(0, 2)) {
    const s = x.ids.length === 1 && st.sessions.find((y) => y.id === x.ids[0]);
    notes.push(`À surveiller${s ? `, ${s.title.toLowerCase()} de ${dayName(s.date)}` : ''} : ${x.text}. Dis-moi si tu veux que je corrige.`);
  }
  for (const [sport, n] of Object.entries(c.order.want ?? {})) {
    const got = st.sessions.filter((s) => s.sport === sport && s.date >= c.ctx.monday && s.date <= addDays(c.ctx.monday, 6)).length;
    if (got < n) notes.push(`${sportInfo(sport as Sport).label} : ${n} séances voulues, ${got} possibles avec tes disponibilités.`);
  }
  const posed = [...st.picks].filter((o) => o.why?.startsWith('séance libre') || o.why?.startsWith('séance demandée')).map((o) => o.session!);
  for (const x of c.libres) {
    const i = posed.findIndex((y) => y.sport === x.sport && (!x.date || y.date === x.date) && (!x.zone || !x.date || x.guided || y.libre === x.zone));
    if (i >= 0) posed.splice(i, 1);
    else notes.push(`${x.theme || 'Séance libre'}${x.date ? ` (${dayName(x.date)})` : ''} : pas de place sans casser le repos de la semaine, un autre créneau ou une partie du corps à épargner.`);
  }
  for (const z of c.ctx.spare ?? []) {
    const what = z.zone === 'jambes' ? 'jambes' : 'haut du corps';
    if (z.gymOnly) notes.push(`Renfo sans ${z.zone === 'jambes' ? 'les jambes' : 'le haut du corps'} jusqu'au ${formatShort(z.until)}, le reste ne change pas.`);
    else notes.push(`Rien qui charge ${z.zone === 'jambes' ? 'les' : 'le'} ${what} jusqu'au ${formatShort(z.until)} : ${z.zone === 'jambes' ? 'ni course, ni vélo, ni renfo des jambes, et en nage les jambes flottent avec le pull-buoy' : 'ni nage, ni renfo du haut du corps'}.`);
  }
  const absent = (c.order.tests ?? []).filter((sport) => !st.picks.some((o) => o.session?.sport === sport && /^test\b/i.test(o.session.title)));
  if (absent.length) notes.push(`Test ${absent.map((x) => sportInfo(x).label.toLowerCase()).join(' et ')} : pas de place cette semaine. Deux tests au plus, à deux jours d’écart et sans séance dure juste avant ni juste après : sinon le résultat ne dit rien. Redemande-le-moi pour la semaine suivante.`);
  const inWeek = st.sessions.filter((s) => s.date >= c.ctx.monday && s.date <= addDays(c.ctx.monday, 6)).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  for (const s of inWeek.filter((x) => x.source === 'club' && x.status === 'planned')) {
    const ban = isBanned(c.ctx.banned, s.sport, s.date);
    if (ban) notes.push(`${s.title} (${dayName(s.date)}) : n'y va pas, et préviens ton coach.`);
    else if (c.data.goals.some((g) => g.priority === 'A' && daysBetween(s.date, g.date) >= 0 && daysBetween(s.date, g.date) <= 2) && hardness(s) === 'hard') notes.push(`${s.title} (${dayName(s.date)}) : trop près de ta course pour la faire en entier, demande à ton coach une version courte.`);
    else if (s.source === 'club' && isUnknown(s) && !s.id.startsWith(TICK)) notes.push(`${s.title} (${dayName(s.date)}) : contenu pas encore connu, comptée comme dure.`);
  }
  if (c.ctx.easyUntil) for (const s of inWeek.filter((x) => x.source === 'club' && x.status === 'planned' && x.date < c.ctx.easyUntil! && hardness(x) === 'hard')) notes.push(`${s.title} (${dayName(s.date)}) : fais-la en souplesse, sans suivre les séries rapides, et dis-le à ton coach. Si tu te sens encore ${c.ctx.tired ? 'vidé' : 'lourd'}, saute-la.`);
  if (inWeek.filter((s) => s.id.startsWith('extra-') && s.durationMin >= 120).length >= 5) notes.push('Garde une demi-journée facile au milieu : une sortie courte et souple ce jour-là fait plus de bien qu’une grosse journée de plus.');
  for (const { s, n } of c.roles.filter((x) => x.s.source === 'club' && !isUnknown(x.s) && HARD.includes(x.n.quality))) notes.push(`${s.title} (${dayName(s.date)}) : ${s.reading?.main ? `${s.reading.main}. C` : 'c'}'est une de tes séances clés, ${ROLE[n.quality]}.`);
  // Une séance du club interdite par le médecin est signalée, mais pas comptée
  const week = inWeek.filter((s) => !(s.source === 'club' && s.status === 'planned' && isBanned(c.ctx.banned, s.sport, s.date)));
  const total = week.reduce((t, s) => t + s.durationMin, 0);
  if (c.order.want?.strength && /^Gainage|Express : gainage/m.test(inWeek.filter((s) => s.sport === 'strength' && !c.mine.some((x) => x.id === s.id)).map((s) => s.title).join('\n'))) notes.unshift('Renfo : du gainage là où une séance dure ou longue suit de trop près, la force sur les jours qui laissent les jambes récupérer.');
  // Sans plan de saison, personne d'autre ne lui parlera du lac
  if (c.order.fill && !c.data.season) for (const g of c.data.goals.filter((x) => x.priority === 'A' && SWIM_MARK[formatOf(x)])) {
    const left = daysBetween(c.ctx.monday, g.date);
    const mark = SWIM_MARK[formatOf(g)]!;
    if (left > 27 && left <= 34) notes.push(openWaterText(g));
    if (left > 13 && left <= 27 && levelOf(c.data, 'swim', c.ctx.monday) === 0 && longestSwim(c.data, c.ctx.monday) < mark) notes.push(swimMarkText(g));
  }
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
  const still = !done.some((p) => p.ticks.length || p.proposal.add.length + p.proposal.update.length + p.proposal.remove.length + p.proposal.goals.length);
  if (still && orders.some((o) => o.extra?.length)) done[0].notes.unshift('Rien à changer dans le reste de ta semaine.');
  else if (still && orders.some((o) => o.banned?.some((b) => b.gear))) done[0].notes.unshift('Rien à changer : aucune séance prévue n’est touchée.');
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
