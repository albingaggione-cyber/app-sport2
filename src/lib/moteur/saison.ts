import type { Proposal } from '../coach';
import { CLUB_SPORTS, clubManages } from '../clubCoaching';
import { addDays, daysBetween, formatDuration, formatShort, startOfWeek, todayISO } from '../dates';
import { computeForme, manualActivities } from '../forme';
import { historyInfo } from '../formeState';
import { clock, parseClock, parseTargets } from '../goalGaps';
import { checkSeason, currentBlock, historyWeeks, seasonDrift } from '../season';
import { AppData, Goal, Phase, SeasonSplit, Sport } from '../types';
import { Format, FORMATS, formatOf, examsOf, gap, HARD, isNovice, levelOf, measuresOf, missingMark, Need, need, needsFor, openWaterText, overload, racePct, recentWeeks, swimMarkText, usualCount, usualMinutes } from './besoins';
import { capAccent, capNotes } from './cap';
import { hills } from './course';
import { buildSession } from './seances';

// Le plan de saison par le code : compté à rebours depuis chaque course (affûtage, spécifique, développement, foncier),
// avec une semaine légère toutes les 3 ou 4 semaines et un volume qui monte depuis ce que la personne fait déjà.
// Repères : semaine légère toutes les 3 à 4 semaines et affûtage de 1 à 2 semaines (Bosquet 2007, Mujika 2003) ;
// le reste est de l'usage d'entraîneurs. Les séances sont choisies ensuite, semaine par semaine (semaine.ts).

export interface SeasonOrder {
  today?: string;
  /** Sans course en vue : nombre de semaines à couvrir */
  weeks?: number;
  /** Heures par semaine possibles, si elles changent de celles du profil */
  hours?: number;
  banned?: { sport: Sport; until: string }[];
  /** Sports impossibles toute la saison (pas de vélo, pas de piscine) */
  without?: Sport[];
  /** Séances du club possibles par semaine, si le calendrier ne le montre pas */
  club?: Partial<Record<Sport, number>>;
  /** Ce que l'athlète a dit pour faire réviser le plan */
  change?: string;
  /** Parti pris choisi à un carrefour : montée plus douce ou plus franche, sport à renforcer */
  pace?: 'prudent' | 'ambitieux';
  accent?: Sport;
  /** Jours libres et séances qui y tiennent dans une semaine habituelle, hors club */
  places?: { days: number; sessions: number };
}

type Season = NonNullable<Proposal['season']>;
type Block = Season['blocks'][number];

export interface SeasonResult {
  season: Season;
  /** À dire à l'athlète */
  notes: string[];
  /** Raisons de laisser le grand coach décider ; vide = plan ordinaire */
  delicate: string[];
}

/**
 * Semaines légères d'une préparation de n semaines : jamais plus de `load` semaines de charge à la suite, réparties au plus égal.
 * Les semaines de course B en sont. `since` : semaines de charge déjà enchaînées juste avant.
 */
export function easyWeeks(n: number, load: number, races: { week: number; long: boolean }[] = [], since = 0): number[] {
  const out = new Set<number>();
  let from = 0;
  const fill = (a: number, b: number) => {
    // b = semaine légère, course ou affûtage
    const rests = Math.ceil((b - a - load) / (load + 1));
    if (rests <= 0) return;
    const loaded = b - a - rests;
    // Les séries les plus courtes d'abord ; une série d'une seule semaine va à la fin, contre la course ou l'affûtage :
    // entre deux semaines légères, elle ne ferait rien progresser
    const each = Math.floor(loaded / (rests + 1));
    const more = loaded % (rests + 1);
    for (let i = 0, w = a; i < rests; i++, w++) {
      w += each + ((each < 2 ? i < more : i >= rests + 1 - more) ? 1 : 0);
      out.add(w);
    }
  };
  const first = Math.min(n, ...races.map((r) => r.week));
  if (since && Math.max(0, load - since) < first) {
    from = Math.max(0, load - since) + 1;
    out.add(from - 1);
  }
  for (const r of [...races].sort((x, y) => x.week - y.week)) {
    if (r.week >= n || r.week < from - 1) continue;
    if (r.week >= from) {
      fill(from, r.week);
      out.add(r.week);
      from = r.week + 1;
    }
    // Une longue course B se récupère une semaine de plus
    if (r.long && from < n) out.add(from++);
  }
  fill(from, n);
  return [...out].sort((a, b) => a - b);
}

/** Blocs de 3 à 6 semaines qui finissent sur une semaine légère ; [début, fin exclue] */
function cut(n: number, easy: number[]): [number, number][] {
  const ends = [...new Set([...easy.filter((e) => e > 0).map((e) => e + 1), n])].filter((e) => e <= n);
  const out: [number, number][] = [];
  let a = 0;
  for (const b of ends) {
    const last = out[out.length - 1];
    if (last && b - a < 3 && b - last[0] <= 6) last[1] = b;
    else out.push([a, b]);
    a = b;
  }
  if (out.length > 1 && out[0][1] < 3 && out[1][1] <= 6) out.splice(0, 2, [0, out[1][1]]);
  return out;
}

/** Les phases des blocs, de la course vers le début : d'abord ce qui ressemble à la course, le fond avant */
function phasesFor(count: number, format: Format, base: boolean): Phase[] {
  if (count <= 0) return [];
  if (count === 1) return ['specifique'];
  if (count === 2) return [base ? 'developpement' : 'foncier', 'specifique'];
  const specific = Math.min(FORMATS[format].specific, count - 2);
  const dev = Math.max(1, Math.min(3, Math.ceil((count - specific) / 2)));
  return [...Array(count - specific - dev).fill('foncier'), ...Array(dev).fill('developpement'), ...Array(specific).fill('specifique')] as Phase[];
}

const LOADED: Phase[] = ['foncier', 'developpement', 'specifique'];
const to5 = (x: number) => Math.round(x / 5) * 5;
const half = (h: number) => Math.round(h * 2) / 2;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const SPORT_NAME: Record<Sport, string> = { swim: 'Natation', bike: 'Vélo', run: 'Course', strength: 'Renfo', other: 'Autre' };

export function planSeason(data: AppData, order: SeasonOrder = {}): SeasonResult {
  const today = order.today ?? todayISO();
  const p = data.profile;
  const thisMonday = startOfWeek(today);
  // Un plan qui existe finit sa semaine ; sinon la semaine en cours compte si elle est à peine commencée
  const start = daysBetween(thisMonday, today) <= (data.season ? 0 : 2) ? thisMonday : addDays(thisMonday, 7);
  const age = p.birthYear ? +today.slice(0, 4) - p.birthYear : 30;
  const novice = isNovice(data, today);
  // 2 semaines de charge puis 1 légère quand on récupère moins vite
  const load = age >= 50 || age < 16 || novice || order.pace === 'prudent' ? 2 : 3;
  // Ce qu'il fait d'ordinaire une semaine normale : ni les semaines légères, ni un bond récent
  const jump = overload(data, start, thisMonday);
  const loaded = recentWeeks(data, thisMonday, 8).filter(Boolean).sort((x, y) => y - x);
  const usual = (jump ? jump.usual : loaded.length >= 4 ? loaded[Math.floor(loaded.length / 4)] : usualMinutes(data, start)) / 60;
  const runs = usualCount(data, 'run', start);
  const top = Math.min(order.hours || p.weeklyHoursMax || Math.max(4, half(usual * 1.2)), age < 18 ? age : 40);
  // Un plan au maximum toutes les semaines casse à la première semaine de travail chargée
  const max = top > 4 ? half(top * (order.pace === 'prudent' ? 0.85 : order.pace === 'ambitieux' ? 1 : 0.93)) : top;
  const history = historyWeeks(data, today);
  const lastWeeks = recentWeeks(data, thisMonday, 2);
  const tired = !!jump || (usual > 0 && Math.min(...lastWeeks) > usual * 60 * 1.3) || (computeForme(data.wellness, historyInfo(data, today), today, manualActivities(data))?.freshness ?? 0) < -20;
  const notes: string[] = [];
  const delicate: string[] = [];
  if (tired) notes.push('Tu sors d’une grosse période : la première semaine est légère pour repartir sur de bonnes bases.');

  // Les courses qui commandent : priorité A, et ce qui vient après la dernière A. Les autres sont des étapes.
  const goals = data.goals.filter((g) => g.date >= start).sort((a, b) => a.date.localeCompare(b.date));
  const lastA = goals.filter((g) => g.priority === 'A').at(-1);
  const after = goals.filter((g) => g.priority !== 'C' && (!lastA || g.date > lastA.date));
  const targets = [...goals.filter((g) => g.priority === 'A'), ...after.slice(-1)];
  const steps = goals.filter((g) => !targets.includes(g));
  const weekOf = (g: Goal) => Math.floor(daysBetween(start, g.date) / 7);

  const blocks: Block[] = [];
  const keepPast = data.season?.blocks.filter((b) => b.start < start).map(({ id: _id, ...b }) => ({ ...b, end: b.end < start ? b.end : addDays(start, -1), easyWeeks: b.easyWeeks?.filter((w) => w < start) })) ?? [];
  // Moins de trois semaines d'activité ne disent pas ce qu'il fait d'habitude
  const safe = Math.min(max, (order.hours || p.weeklyHoursMax || 6) * 0.7);
  const mean = loaded.reduce((t, x) => t + x, 0) / 60 / (loaded.length || 1);
  let hours = loaded.length >= 3 ? Math.min(max, Math.max(2, Math.min(usual, mean * (age < 18 ? 1.2 : 1.35)))) : usual ? Math.min(safe, Math.max(2, usual)) : max * 0.6;
  let peak = hours;
  let used = 0;
  let lastNeeds: Need[] = [];
  const climbs = new Map<string, Partial<Record<'run' | 'bike', readonly [number, number]>>>();
  const longest = { run: Math.max(30, ...sizes(data, 'run', today)), bike: Math.max(60, ...sizes(data, 'bike', today)) };
  const push = (weeks: number, phase: Phase, goal: Goal | undefined, h: number, easy: number[] = [], extra: { steps?: Goal[]; left?: number } = {}) => {
    if (weeks <= 0) return h;
    const from = addDays(start, used * 7);
    const end = addDays(from, weeks * 7 - 1);
    const later = targets.slice(targets.indexOf(goal!) + 1).flatMap((g) => FORMATS[formatOf(g)].sports);
    const needs = fitPlaces(data, order, goal, pick(practised(data, start, from, goal), order, from, end, phase, goal, h, { runs, more: 1 + Math.floor(blocks.filter((b) => b.phase !== 'transition').length / 2), later, before: phase === 'affutage' ? lastNeeds : [] }));
    lastNeeds = needs;
    // Les sorties longues montent semaine après semaine, jamais d'un coup
    const grows = weeks - easy.length;
    const rise = (sport: 'run' | 'bike') => {
      const n = needs.find((x) => x.sport === sport && x.quality === 'long');
      if (!n || phase === 'affutage' || phase === 'transition' || phase === 'calibrage') return undefined;
      const goalMin = Math.min(sport === 'run' && age < 18 ? 90 : Infinity, longestUseful(data, goal, sport) ?? n.min, Math.max(n.min, longShare(FORMATS[formatOf(goal)].sports, sport, h)));
      const a = Math.min(goalMin, longest[sport]);
      // Le plus long arrive juste avant l'affûtage, pas des mois avant
      const step = Math.min(1.1, Math.max(1, goalMin / longest[sport]) ** (1 / Math.max(1, extra.left ?? grows)));
      longest[sport] = Math.min(goalMin, Math.max(a, to5(longest[sport] * step ** grows)));
      return [to5(a), longest[sport]] as const;
    };
    const rises = { run: rise('run'), bike: rise('bike') };
    climbs.set(from, rises);
    const parts = split(data, order, needs);
    // Tout petit volume : au moins 20 minutes par séance, et de quoi faire l'essentiel de celles prévues
    const filled = needs.reduce((t, n) => t + n.min, 0) / 60;
    const club = parts.reduce((t, x) => t + Math.max(0, x.club - needs.filter((n) => n.sport === x.sport).length), 0) * 1.25;
    const before = blocks.filter((b) => LOADED.includes(b.phase)).at(-1)?.hours;
    const least = Math.min(before && LOADED.includes(phase) ? Math.min(top, before * 1.2 + 0.25) : top, Math.max(Math.ceil(parts.reduce((t, x) => t + x.club + x.coach, 0) / 1.5) / 2, phase === 'affutage' ? 0 : half(filled * 0.8)));
    // Un sport arrêté laisse peu de séances : pas plus d'heures qu'elles n'en remplissent
    const most = half((filled + club) * 1.4);
    const shown = half(Math.max(Math.min(h, most), least)) || 0.5;
    const work = focus(data, order, needs, phase, goal, from, end, rises);
    blocks.push({
      start: from,
      end,
      phase,
      title: backFrom(order, 'run', from, end) && phase !== 'foncier' && phase !== 'affutage' ? 'Reprise de la course en douceur' : title(phase, formatOf(goal), needs, work),
      focus: work,
      hours: shown,
      ...(easy.length ? { easyWeeks: easy.map((e) => addDays(start, (used + e) * 7)) } : {}),
      split: parts,
      why: why(data, phase, goal, extra.steps ?? [], novice),
    });
    used += weeks;
    return shown;
  };

  // Tests d'abord s'il manque un repère que la course demande, ou si on connaît mal la personne
  const missing = (g?: Goal) => FORMATS[formatOf(g)].sports.filter((s) => !order.without?.includes(s) && missingMark(data, s));
  const first = targets[0];
  const firstWeeks = first ? weekOf(first) + 1 : (order.weeks ?? 12);
  const unknown = missing(first).length > 0 || history < 4;
  const calibrate = unknown && firstWeeks >= 7;
  const calib = calibrate ? 2 : 0;

  let previous: Goal | undefined;
  for (const goal of targets.length ? targets : [undefined]) {
    const format = formatOf(goal);
    const info = FORMATS[format];
    const total = goal ? weekOf(goal) + 1 - used : (order.weeks ?? 12) - used;
    if (total <= 0) {
      if (goal) notes.push(`${goal.name} tombe la même semaine que ${previous?.name} : une seule des deux peut être préparée.`);
      delicate.push('deux courses principales trop proches');
      continue;
    }
    // Course en début de semaine : cette semaine-là ne compte pas comme un affûtage
    const early = goal && daysBetween(start, goal.date) % 7 < 3 ? 1 : 0;
    // Deux semaines d'affûtage dès que la préparation a été longue ou grosse
    const long = format === 'M' ? total >= 12 : format === 'S' && total >= 12 && usual >= 7;
    const taper = Math.min(total, goal ? Math.max(info.taper, long ? 2 : 1) + early : 0);
    const recover = previous ? Math.min(FORMATS[formatOf(previous)].recover, Math.max(0, total - taper)) : 0;
    if (previous && total < 4 && goal) delicate.push('deux courses principales trop proches');
    push(recover, 'transition', goal, peak * 0.5);
    let n = total - taper - recover;
    if (!previous && calib) {
      push(calib, 'calibrage', goal, hours * 0.9);
      n -= calib;
    }
    const base = used;
    // Un semi ou plus se prépare et se récupère, même en simple étape
    const inside = steps.filter((g) => (g.priority === 'B' || /semi|marathon/i.test(g.name)) && weekOf(g) >= base && weekOf(g) < base + n);
    const isLong = (g: Goal) => ['L', 'XL', 'marathon'].includes(formatOf(g));
    // Deux grosses semaines, une montre qui le dit très fatigué, une longue étape la semaine d'avant (pendant les tests) : on souffle d'abord.
    // Un plan refait en plein bloc compte aussi les semaines de charge déjà faites.
    const since = (!base && tired && n > 2) || steps.some((g) => g.priority === 'B' && isLong(g) && weekOf(g) === base - 1) ? load : base ? 0 : Math.min(load, loadedBefore(data, start));
    // Sans course : le dernier bloc finit aussi par une semaine légère, avec un test
    const closing = !goal && n > 2;
    const easy = easyWeeks(closing ? n - 1 : n, load, inside.map((g) => ({ week: weekOf(g) - base, long: isLong(g) })), since);
    if (closing) easy.push(n - 1);
    const parts = n > 0 ? cut(n, easy) : [];
    const known = history >= 8 && !novice;
    const phases = goal ? phasesFor(parts.length, format, known) : parts.map((_, i) => (i % 2 ? 'developpement' : 'foncier') as Phase);
    parts.forEach(([a, b], i) => {
      // Par bloc de 3 à 4 semaines : 15 % de plus, ou une heure quand on part de peu
      const known = loaded.length >= 3;
      if (parts.length === 1 && known && !previous) hours = Math.min(max, hours * 1.1);
      else if (blocks.some((b) => LOADED.includes(b.phase))) hours = Math.min(max, hours * (age < 18 ? 1.2 : 1.4), Math.max(hours * (order.pace === 'ambitieux' ? 1.2 : order.pace === 'prudent' ? 1.1 : 1.15), hours + (order.pace === 'prudent' ? 0.5 : 1)));
      peak = hours = Math.min(hours, push(b - a, phases[i], goal, hours, easy.filter((e) => e >= a && e < b).map((e) => e - a), {
        left: n - a - easy.filter((e) => e >= a).length,
        steps: inside.filter((g) => weekOf(g) - base >= a && weekOf(g) - base < b),
      }));
    });
    push(taper, 'affutage', goal, peak * (taper > 1 ? 0.55 : 0.6), [], { steps: steps.filter((g) => weekOf(g) >= used && weekOf(g) < used + taper) });
    for (const g of inside.filter(isLong)) check(g, formatOf(g), weekOf(g) + 1);
    if (goal) check(goal, format, total);
    previous = goal;
  }

  function check(goal: Goal, format: Format, total: number) {
    const info = FORMATS[format];
    if (total < info.weeks && usual < info.hours * 0.8) {
      notes.push(`${plural(total, 'semaine')} pour préparer ${goal.name} en partant de ${usual ? `${formatDuration(Math.round(usual * 60))} par semaine` : 'peu d’entraînement connu'}, c'est court : vise de finir, sans objectif de temps.`);
      if (['L', 'XL', 'marathon'].includes(format)) delicate.push('longue distance avec trop peu de temps');
    }
    if (max < info.hours * 0.6 && ['L', 'XL', 'marathon'].includes(format)) delicate.push('longue distance avec trop peu d’heures');
    if (max < info.hours) notes.push(`${goal.name} demande plutôt ${info.hours} h par semaine ou plus. Avec ${half(max)} h, on garde les séances qui comptent le plus et on vise de finir.`);
    if (age < 18 && ['L', 'XL', 'marathon'].includes(format)) {
      notes.push(`${goal.name} est très long pour ${age} ans : parles-en à tes coachs et vérifie l'âge minimum avant de t'inscrire.`);
      delicate.push('longue distance chez un mineur');
    }
  }

  // Reprendre un sport arrêté puis courir dessus tout de suite : pas une affaire de calcul
  if (first && order.banned?.some((b) => FORMATS[formatOf(first)].sports.includes(b.sport) && b.until > addDays(first.date, -42))) delicate.push('sport de la course arrêté jusque peu avant');
  const absent = (order.without ?? []).filter((s) => FORMATS[formatOf(first)].sports.includes(s));
  if (absent.length) notes.push(`${absent.map((s) => SPORT_NAME[s]).join(' et ')} impossible pour l'instant, alors que ta course en demande : c'est le premier point à régler.`);
  if (calibrate) {
    const tests = missing(first);
    notes.push(tests.length && !novice ? `Les deux premières semaines servent à mesurer ton niveau : ${tests.map((s) => TEST[s]).join(', ')}.` : 'Les deux premières semaines servent à voir ce que tu encaisses, sans forcer.');
  } else if (unknown) notes.push('Pas le temps d’un vrai calibrage avant la course : les allures se règlent au ressenti.');
  if (usual && max < usual * 0.85) notes.push(`Tu faisais environ ${formatDuration(Math.round(usual * 60))} par semaine : avec moins d'heures, on garde l'intensité et on coupe dans le facile.`);
  for (const g of targets.slice(1)) {
    const more = missing(g).filter((s) => !missing(first).includes(s));
    if (more.length) notes.push(`Avant de préparer ${g.name}, il faudra ${more.map((s) => TEST[s]).join(' et ')}.`);
  }
  const alone = Math.max(0, ...blocks.map((b) => (b.split ?? []).filter((x) => x.sport !== 'strength').reduce((t, x) => t + x.coach, 0)));
  if (order.places && alone > order.places.days) notes.push(`${alone} séances de ton côté pour ${plural(order.places.days, 'jour')} libre${order.places.days > 1 ? 's' : ''} : certains jours en ont deux. Mets ensemble une nage et une séance facile, ou un vélo puis une course courte, jamais deux séances dures.`);
  if (!targets.length) notes.push('Sans course en vue, le plan alterne endurance et intensité, avec un test à la fin pour voir ce que tu as gagné. Ajoute une course et je le recale dessus.');

  for (const g of targets) {
    const f = formatOf(g);
    if (['06', '07', '08'].includes(g.date.slice(5, 7)) && ['M', 'L', 'XL'].includes(f)) notes.push(`${g.name} peut être très chaud : deux à trois semaines avant, fais quelques sorties faciles aux heures chaudes, et teste boisson et sel à l'entraînement.`);
    if (['S', 'M', 'L', 'XL'].includes(f)) notes.push(openWaterText(g));
    if (['S', 'M', 'L', 'XL'].includes(f) && levelOf(data, 'swim', start) === 0) notes.push(swimMarkText(g));
    const short = f === 'classtri' && p.vmaKmh ? parseTargets(g.targets).find((x) => x.sport === 'run' && x.meters === 3000) : undefined;
    if (short && ((short.meters / short.sec) * 3.6) / p.vmaKmh > 0.985) notes.push('Ton 3000 m visé demande presque toute ta VMA d’aujourd’hui : on s’entraîne juste en dessous, et le prochain test dira s’il est à portée.');
  }
  // Les mêmes semaines et les mêmes sports que ceux que la semaine posera (examsOf est lu par semaine.ts)
  const exams = examsOf([...keepPast, ...blocks], data.goals, FORMATS[formatOf(first)].sports, { age, format: formatOf(first) })
    .filter((x) => x.monday >= start)
    .map((x) => ({ ...x, sports: x.sports.filter((s) => levelOf(data, s, start) && !order.without?.includes(s) && !order.banned?.some((b) => b.sport === s)) }))
    .filter((x) => x.sports.length);
  if (exams.length && !unknown) notes.push(testsNote(data, exams, novice));
  // Course tout près : le chemin complet, semaine par semaine
  if (first && firstWeeks <= 6) {
    const lines = blocks.flatMap((b) => Array.from({ length: Math.round((daysBetween(b.start, b.end) + 1) / 7) }, (_, i, all = Math.round((daysBetween(b.start, b.end) + 1) / 7)) => ({ b, monday: addDays(b.start, i * 7), part: all > 1 ? i / (all - 1) : 1 })));
    notes.push(
      `Semaine par semaine :\n${lines
        .filter((x) => x.monday <= first.date)
        .map(({ b, monday, part }, i) => {
          const easy = b.easyWeeks?.includes(monday);
          // Les mêmes sorties longues que le bloc, un quart plus courtes en semaine légère
          const long = (['bike', 'run'] as const).flatMap((sport) => {
            const r = climbs.get(b.start)?.[sport];
            return r && r[1] > (sport === 'run' ? 45 : 60) ? [`${sport === 'run' ? 'course longue' : 'vélo long'} ${formatDuration(to5((r[0] + (r[1] - r[0]) * part) * (easy ? 0.75 : 1)))}`] : [];
          });
          const what = b.phase === 'affutage' ? ['moins de volume, l’intensité reste'] : long;
          return `• ${formatShort(monday)} : ${formatDuration(to5(b.hours! * 60 * (easy ? 0.75 : 1)))}${easy ? (i ? ', légère, bon moment pour un test' : ', légère') : ''}${what.length ? ` (${what.join(', ')})` : ''}`;
        })
        .join('\n')}`,
    );
  }

  notes.push(...capNotes(data, blocks.map((b) => ({ from: b.start, end: b.end, phase: b.phase }))));

  // « Seuil à vélo (1) », « (2) » : seulement quand le même titre se suit
  const names = blocks.map((b) => b.title);
  let run = 0;
  blocks.forEach((b, i) => {
    run = names[i] === names[i - 1] ? run + 1 : 1;
    if (run > 1 || names[i] === names[i + 1]) b.title = `${names[i]} (${run})`;
  });
  const season: Season = {
    status: calibrate ? 'calibrage' : unknown ? 'provisoire' : 'calibre',
    ...(calibrate ? { calibrationStart: start } : {}),
    summary: summary(blocks, targets, load),
    why: whole(data, targets, steps, { usual, max, load, age, novice }),
    blocks: [...keepPast, ...blocks],
    ...(data.season ? { change: order.change?.trim() || seasonDrift(data).slice(0, 3).join(' ; ') || 'Plan refait à ta demande, à partir de ta forme du moment.' } : {}),
  };
  const broken = checkSeason(season as Parameters<typeof checkSeason>[0]);
  if (broken.length) delicate.push(...broken);
  return { season, notes, delicate };
}

/** Semaines de charge que le plan précédent a enchaînées juste avant cette date */
function loadedBefore(data: AppData, start: string): number {
  let n = 0;
  for (let w = addDays(start, -7); ; w = addDays(w, -7), n++) {
    const b = data.season?.blocks.find((x) => x.start <= addDays(w, 6) && x.end >= w);
    if (!b || !LOADED.includes(b.phase) || b.easyWeeks?.includes(w)) return n;
  }
}

const TEST: Partial<Record<Sport, string>> = { run: '6 minutes à fond en course pour la VMA', bike: '20 minutes à fond à vélo pour la FTP', swim: 'un 400 m chronométré en natation' };

/** Durées des sorties des 30 derniers jours */
const sizes = (data: AppData, sport: Sport, today: string) => data.activities.filter((a) => a.sport === sport && a.date >= addDays(today, -30)).map((a) => a.durationMin);

/** Sortie longue la plus longue utile pour cette course */
function longestUseful(data: AppData, goal: Goal | undefined, sport: Sport): number | undefined {
  const top: Partial<Record<Format, [number, number]>> = { M: [90, 180], L: [120, 240], XL: [150, 330], marathon: [165, 120], course: [100, 90], S: [70, 120], duathlon: [70, 120], velo: [60, 240], classtri: [50, 90], forme: [70, 120] };
  const x = top[formatOf(goal)];
  // Un débutant ou un petit volume n'a pas besoin du maximum
  const part = Math.min(1, Math.max(formatOf(goal) === 'marathon' ? 0.9 : 0.6, (data.profile.weeklyHoursMax || 6) / (FORMATS[formatOf(goal)].hours + 3)));
  return x && to5((sport === 'run' ? x[0] : x[1]) * part);
}

/** Les tests en semaine légère, avec une cible : 2 % par cycle pour un sportif régulier, 4 % pour un débutant */
function testsNote(data: AppData, weeks: { monday: string; sports: Sport[] }[], novice: boolean): string {
  const p = data.profile;
  const gain = novice ? 0.04 : 0.02;
  const marks = weeks.map(({ monday, sports }, i) => {
    const k = 1 + gain * (i + 1);
    const t = parseClock(p.swim400 || '');
    const list = [
      sports.includes('run') && p.vmaKmh ? `VMA ${(Math.round(p.vmaKmh * k * 10) / 10).toString().replace('.', ',')}` : '',
      sports.includes('bike') && p.ftpW ? `FTP ${Math.round(p.ftpW * k)} W` : '',
      sports.includes('swim') && t ? `400 m en ${clock(t / k)}` : '',
    ].filter(Boolean);
    return `semaine du ${formatShort(monday)} (cible : ${list.join(', ')})`;
  });
  return `Tests en semaine légère : ${marks.join(', puis ')}. En dessous, rien de grave : on garde les allures du jour et on vise un peu plus prudent.`;
}

/** Arrêt récent d'un sport : le premier mois, seulement des petites sorties faciles */
const backFrom = (order: SeasonOrder, sport: Sport, from: string, end: string) => order.banned?.find((b) => b.sport === sport && b.until >= addDays(from, -28) && b.until < addDays(end, -7));

/** Le dossier tel qu'il sera à cette date si le plan est suivi : un débutant ne le reste pas toute la saison */
function practised(data: AppData, start: string, from: string, goal?: Goal): AppData {
  const weeks = Math.max(0, Math.round(daysBetween(start, from) / 7));
  const done = Array.from({ length: weeks }, (_, i) => addDays(start, i * 7)).flatMap((w) =>
    [...FORMATS[formatOf(goal)].sports, 'strength' as Sport].flatMap((sport) => [1, 4].map((d) => ({ id: `prevu-${w}-${sport}-${d}`, date: addDays(w, d), startTime: '', sport, name: '', durationMin: 0 }))),
  );
  return done.length ? { ...data, activities: [...data.activities, ...done] } : data;
}

/** Une sortie longue reste une part raisonnable de la semaine */
const longShare = (sports: Sport[], sport: Sport, hours: number) => to5(hours * 60 * (sports.length === 1 ? 0.48 : sport === 'bike' ? 0.36 : 0.24));

/** Les séances d'une semaine type du bloc : un peu de chaque sport de la course, puis le reste par importance, jusqu'au volume visé */
function pick(data: AppData, order: SeasonOrder, from: string, end: string, phase: Phase, goal: Goal | undefined, hours: number, x: { runs: number; more: number; later: Sport[]; before: Need[] }): Need[] {
  const { sports } = FORMATS[formatOf(goal)];
  const maxRuns = Math.max(1, x.runs) + x.more;
  const list = needsFor(data, from, phase, goal, end)
    .filter((n) => !order.without?.includes(n.sport) && !order.banned?.some((b) => b.sport === n.sport && b.until >= addDays(end, -7)))
    .map((n) => {
      if (backFrom(order, n.sport, from, end)) return { ...n, quality: 'endurance' as const, min: 30, least: 20 };
      // Puis un bloc facile en continu, avant de remettre de l'intensité ; et jamais une première à l'affûtage
      if (HARD.includes(n.quality) && order.banned?.some((b) => b.sport === n.sport && (b.until >= addDays(from, -63) || (phase === 'affutage' && x.before.length && !x.before.some((y) => y.sport === n.sport && HARD.includes(y.quality)))))) return { ...n, quality: 'endurance' as const };
      if (n.quality !== 'long') return n;
      const most = longShare(sports, n.sport, hours);
      const least = Math.min(n.least, Math.max(40, most));
      return { ...n, least, min: Math.max(least, Math.min(n.min, most)) };
    });
  const first = sports.flatMap((s) => list.find((n) => n.sport === s) ?? []);
  // Qui court déjà garde au moins deux courses par semaine
  const second = sports.includes('run') && x.runs >= 1 && hours >= 4 && list.find((n) => n.sport === 'run' && !first.includes(n));
  if (second) first.push(second);
  const more = order.accent && (hours >= 4 || order.accent === 'strength') && list.find((n) => n.sport === order.accent && !first.includes(n));
  if (more) first.push(more);
  for (const s of capAccent(data, from, end, phase)) {
    const one = hours >= 4 && list.find((n) => n.sport === s && !first.includes(n));
    if (one) first.push(one);
  }
  // Priorité à la muscu : elle se place d'abord, même dans une petite semaine
  if (order.accent === 'strength') first.sort((a, b) => +(b.sport === 'strength') - +(a.sport === 'strength'));
  // Un triathlon vient après : la nage et le vélo s'entretiennent, une fois chacun
  if (hours >= 3.5) for (const s of new Set(x.later)) if (!sports.includes(s) && !order.without?.includes(s) && !order.banned?.some((b) => b.sport === s && b.until >= addDays(end, -7))) list.splice(Math.min(3, list.length), 0, need(s, s === 'swim' ? 'technique' : 'endurance', 45, 40, 25));
  const out: Need[] = [];
  let left = hours * 60;
  for (const n of [...first, ...list.filter((x) => !first.includes(x))]) {
    // Les impacts montent doucement : une course de plus par semaine que d'habitude, puis une autre plus tard
    if (n.sport === 'run' && out.filter((x) => x.sport === 'run').length >= (backFrom(order, 'run', from, end) ? Math.min(2, maxRuns) : maxRuns)) continue;
    if (left < n.least * 0.8 && (out.some((x) => x.sport === n.sport) || !sports.includes(n.sport))) continue;
    // À l'affûtage, jamais plus de séances que le bloc d'avant : on garde les mêmes, plus courtes
    if (x.before.length && out.filter((y) => y.sport === n.sport).length >= x.before.filter((y) => y.sport === n.sport).length) continue;
    // Une séance raccourcie vaut mieux qu'un sport oublié
    const min = Math.round(Math.min(n.min, Math.max(n.least, left)) / 5) * 5;
    out.push({ ...n, min });
    left -= min;
    if (left <= 0 && out.length >= first.length) break;
  }
  return out;
}

/** Séances du club par semaine dans ce sport : ce que montre le calendrier autour d'aujourd'hui */
function clubPerWeek(data: AppData, sport: Sport): number {
  const count = new Map<string, number>();
  for (const s of data.sessions) if (s.source === 'club' && s.sport === sport) count.set(startOfWeek(s.date), (count.get(startOfWeek(s.date)) ?? 0) + 1);
  return Math.max(0, ...count.values());
}

/** Pas plus de séances que de créneaux libres : les moins utiles sortent, chaque sport de la course en garde une */
function fitPlaces(data: AppData, order: SeasonOrder, goal: Goal | undefined, needs: Need[]): Need[] {
  if (!order.places) return needs;
  const out = [...needs];
  const count = (sport: Sport) => out.filter((n) => n.sport === sport).length;
  const alone = (sport: Sport) => Math.max(0, count(sport) - (order.club?.[sport] ?? clubPerWeek(data, sport)));
  while ((['swim', 'bike', 'run'] as const).reduce((t, s) => t + alone(s), 0) > order.places.sessions) {
    const i = out.map((n) => n.sport !== 'strength' && alone(n.sport) > 0 && (count(n.sport) > 1 || !FORMATS[formatOf(goal)].sports.includes(n.sport))).lastIndexOf(true);
    if (i < 0) break;
    out.splice(i, 1);
  }
  return out;
}

/** Semaine levée en route (fatigue, reprise) : le plan de saison le dit aussi. La semaine légère suivante, trop proche, est avancée. */
export function easeWeek(data: AppData, monday: string, move = true): Season | undefined {
  const plan = data.season;
  const b = currentBlock(plan, monday);
  if (!plan || !b || !LOADED.includes(b.phase) || b.easyWeeks?.includes(monday)) return undefined;
  const race = (w: string) => data.goals.some((g) => g.priority !== 'C' && g.date >= w && g.date <= addDays(w, 6));
  const next = move ? [7, 14].map((n) => addDays(monday, n)).find((w) => !race(w) && plan.blocks.some((x) => x.easyWeeks?.includes(w))) : undefined;
  return {
    status: plan.status,
    ...(plan.calibrationStart ? { calibrationStart: plan.calibrationStart } : {}),
    summary: plan.summary,
    why: plan.why,
    change: `Semaine du ${formatShort(monday)} allégée${next ? ` : elle remplace la semaine légère du ${formatShort(next)}` : ''}.`,
    blocks: plan.blocks.map(({ id: _id, ...x }) => ({ ...x, easyWeeks: [...(x.easyWeeks ?? []).filter((w) => w !== next), ...(x.start === b.start ? [monday] : [])].sort() })),
  };
}

function split(data: AppData, order: SeasonOrder, needs: Need[]): SeasonSplit[] {
  return ([...CLUB_SPORTS] as Sport[]).flatMap((sport) => {
    const wanted = needs.filter((n) => n.sport === sport).length;
    const club = order.without?.includes(sport) ? 0 : (order.club?.[sport] ?? clubPerWeek(data, sport));
    const coach = Math.max(0, wanted - club);
    if (!club && !coach) return [];
    const why = clubManages(data, sport) && coach ? (club ? `${wanted} par semaine utiles, ${club} au club : coche d’abord un autre créneau si tu peux` : 'aucun créneau du club dans ton calendrier : s’il y en a un qui te va, il passe avant') : '';
    return [{ sport, club, coach, ...(why ? { whyNotClub: why.slice(0, 100) } : {}) }];
  });
}

const TITLES: Record<Phase, Partial<Record<Format, string>> & { all: string }> = {
  calibrage: { all: 'Tests et repères' },
  foncier: { all: 'Endurance et technique', course: 'Endurance et foulée', marathon: 'Endurance et régularité', velo: 'Endurance à vélo', forme: 'Endurance et renfo', duathlon: 'Endurance course et vélo' },
  developpement: { all: 'Endurance qui s’allonge' },
  specifique: { all: 'Allure de course et enchaînements', classtri: 'Allures du jour J', course: 'Allure de course', marathon: 'Allure marathon', velo: 'Longues sorties au rythme de l’épreuve' },
  affutage: { all: 'Affûtage et course' },
  competition: { all: 'Course' },
  transition: { all: 'Récupération et reprise en douceur' },
};
/** Un titre n'annonce que ce que le bloc contient */
const title = (phase: Phase, f: Format, needs: Need[], text: string) => {
  const has = (sport: Sport, quality?: Need['quality']) => needs.some((n) => n.sport === sport && (!quality || n.quality === quality));
  if (phase === 'developpement') {
    const [bike, run] = [has('bike', 'seuil'), has('run', 'seuil')];
    const work = [has('run', 'vma') && 'VMA', bike && run ? 'seuil à vélo et à pied' : bike ? 'seuil à vélo' : run && 'seuil à pied', has('bike', 'pma') && 'PMA', has('swim', 'allure400') && 'vitesse en nage'].filter((x): x is string => !!x);
    if (work.length) return `${work.slice(0, -1).join(', ')}${work.length < 2 ? '' : / et /.test(work.join()) ? ', ' : ' et '}${work.at(-1)}`.replace(/^./, (c) => c.toUpperCase());
  }
  if (phase === 'specifique' && f === 'velo' && !/sortie longue/.test(text)) return 'Rythme de l’épreuve';
  if (phase === 'specifique' && !TITLES.specifique[f] && !(has('bike') && has('run'))) return 'Allure de course';
  return TITLES[phase][f] ?? TITLES[phase].all;
};

const EASY = 'facile, en pouvant parler';
/** Ce qu'on travaille dans chaque sport, avec des repères vivants quand le profil les a */
function focus(data: AppData, order: SeasonOrder, needs: Need[], phase: Phase, goal: Goal | undefined, from: string, end: string, rises: { run?: readonly [number, number]; bike?: readonly [number, number] } = {}): string {
  const p = data.profile;
  const f = formatOf(goal);
  const { bikePct } = FORMATS[f];
  // La même allure que celle des séances : le chrono visé passe avant celle d'usage
  const runPct = racePct(p, goal);
  const race = phase === 'specifique' || phase === 'affutage';
  const age = p.birthYear ? +from.slice(0, 4) - p.birthYear : 30;
  // Comme besoins.ts : la VMA laisse sa place une semaine sur trois (S), deux sur trois (marathon tout près)
  const third = age < 60 && ((f === 'S' && (phase === 'developpement' || phase === 'specifique')) || (f === 'marathon' && phase === 'specifique'));
  const at = (known: unknown, token: string) => (known ? ` à ${token}` : ' au ressenti');
  const text = (n: Need): string => {
    const run = n.sport === 'run';
    switch (n.quality) {
      case 'vma':
        return race && f === 'classtri' ? `allure du 3000 m${at(p.vmaKmh, `{allure:${racePct(p, goal)}}`)}` : `${phase === 'foncier' ? 'VMA courte ou côtes' : 'VMA'}${at(p.vmaKmh, '{allure:100}')}${third ? (f === 'S' ? ', remplacée par du seuil une semaine sur trois' : ' une semaine sur trois, de l’allure de course les autres') : ''}`;
      case 'seuil':
        if (n.sport === 'swim') return 'seuil en nage';
        if (race && run && runPct) return `blocs à l’allure de course${at(p.vmaKmh, `{allure:${runPct}}`)}`;
        if (race && !run && bikePct) return `blocs à l’allure de course${at(p.ftpW, `{w:${bikePct}}`)}`;
        return `seuil${run ? at(p.vmaKmh, '{allure:86}') : at(p.ftpW, '{w:95}')}`;
      case 'cotes':
        return run ? 'côtes, à l’effort' : `force en côte, gros braquet${at(p.ftpW, '{w:85}')}`;
      case 'tempo':
        return `tempo, soutenu sans forcer${at(run ? p.vmaKmh : p.ftpW, run ? '{allure:80}' : '{w:85}')}`;
      case 'pma':
        return `efforts courts et forts${at(p.ftpW, '{w:112}')}`;
      case 'allure400':
        return `allure du 400 m${p.swim400 ? ' ({nage})' : ''}`;
      case 'technique':
        return 'technique et aisance';
      case 'long':
      {
        const r = n.sport === 'run' ? rises.run : n.sport === 'bike' ? rises.bike : undefined;
        if (phase === 'affutage' || phase === 'transition') return 'sortie facile raccourcie';
        if (phase === 'calibrage') return 'sortie facile, la plus longue de la semaine';
        // 40 minutes ne font pas une sortie longue
        if ((r ? r[1] : n.min) <= (run ? 45 : 60)) return `sortie facile de ${formatDuration(r ? r[1] : n.min)}`;
        return !r || r[0] === r[1] ? `sortie longue de ${formatDuration(r ? r[1] : n.min)}` : `sortie longue de ${formatDuration(r[0])} à ${formatDuration(r[1])}, en montant petit à petit`;
      }
      case 'renfo':
        return order.accent === 'strength' ? 'muscu, jambes et haut du corps, un peu plus lourd à chaque bloc, toujours en gardant deux ou trois répétitions de marge' : 'force courte ou gainage, 10 à 30 min, court et régulier';
      case 'test':
        return TEST[n.sport] ?? 'test';
      default:
        return n.sport === 'swim' ? 'endurance en continu' : EASY;
    }
  };
  // Le dur, puis la sortie longue, puis le facile
  const weight = (n: Need) => (HARD.includes(n.quality) ? 2 : n.quality === 'long' ? 1 : 0);
  const lines = (['swim', 'bike', 'run', 'strength'] as Sport[]).flatMap((sport) => {
    // Un sport ni dans la course ni dans ses habitudes n'arrive pas dans les semaines : le plan n'en parle pas
    if (sport !== 'strength' && !FORMATS[f].sports.includes(sport) && !usualCount(data, sport, startOfWeek(todayISO() < from ? todayISO() : from)) && !needs.some((n) => n.sport === sport && order.accent === sport) && !clubPerWeek(data, sport)) return [];
    const mine = needs.filter((n) => n.sport === sport && !(third && f === 'S' && sport === 'run' && n.quality === 'seuil')).sort((a, b) => weight(b) - weight(a));
    if (!mine.length) return [];
    const seen = [...new Set(mine.map(text))].slice(0, 4).map((t, i) => (i && t === EASY ? `le reste ${t}` : t));
    const back = backFrom(order, sport, from, end);
    return [`${SPORT_NAME[sport]} : ${back ? `reprise en douceur ${sport === 'run' ? 'en alternant marche et course' : 'par petites séances faciles'}, seulement avec le feu vert du soignant` : seen.join(', ')}.`];
  });
  // Le petit renfo est le premier oublié : sans séance à lui, il se glisse après une séance facile
  if (['foncier', 'developpement', 'specifique'].includes(phase) && !needs.some((n) => n.sport === 'strength') && !order.without?.includes('strength') && !order.banned?.some((b) => b.sport === 'strength' && b.until >= from)) lines.push('Renfo : 10 à 25 minutes de force ou de gainage après une séance facile, une ou deux fois par semaine.');
  for (const b of order.banned ?? []) if (b.until >= addDays(end, -7)) lines.push(`${SPORT_NAME[b.sport]} : ${b.sport === 'swim' || b.sport === 'run' ? 'arrêtée' : 'arrêté'} pour l'instant, le reste entretient l'endurance.`);
  if (phase === 'affutage') lines.unshift('Moitié moins de volume, mais des rappels courts à l’allure de la course.');
  if (phase === 'specifique' && needs.some((n) => n.sport === 'bike') && needs.some((n) => n.sport === 'run') && bikePct) lines.push(isNovice(data, from) || levelOf(data, 'run', from) === 0 ? 'Deux ou trois fois dans le dernier mois : 10 à 15 min de course très facile juste après le vélo.' : 'Une fois par semaine : 15 à 40 min de course juste après le vélo.');
  if (phase === 'specifique' || phase === 'developpement') {
    // À partir de 10 m de montée par km le parcours se prépare en côte (repère d'usage)
    const { bike, run } = hills(goal);
    const where = [bike >= 10 && needs.some((n) => n.sport === 'bike') ? 'à vélo' : '', run >= 10 && needs.some((n) => n.sport === 'run') ? 'à pied' : ''].filter(Boolean);
    if (where.length) lines.push(`Le parcours monte : choisis des sorties avec des côtes ${where.join(' et ')}.`);
  }
  return lines.join(' ');
}

function why(data: AppData, phase: Phase, goal: Goal | undefined, steps: Goal[], novice: boolean): string {
  const f = formatOf(goal);
  const lead: Record<Phase, string> = {
    calibrage: 'Sans repères fiables, toutes les allures seraient devinées. On mesure d’abord, sans charger.',
    foncier: novice ? 'Le corps s’habitue à la régularité avant l’intensité : c’est là que les débutants se blessent.' : 'L’endurance d’abord : elle permet d’encaisser les séances dures des blocs suivants.',
    developpement: 'La base est là : on monte le niveau que tu pourras tenir le jour de la course.',
    specifique: `Le corps progresse sur ce qu’on lui demande : on s’entraîne à ce que la course mesure, ${measuresOf(goal)}.`,
    affutage: 'La forme est faite : on enlève la fatigue sans perdre les sensations.',
    competition: 'Le jour J.',
    transition: 'Le corps finit de récupérer de la course précédente avant de recharger.',
  };
  const parts = [lead[phase]];
  if (phase === 'developpement' || (phase === 'specifique' && f === 'classtri')) {
    const [swim, run] = [gap(data, 'swim', goal), gap(data, 'run', goal)];
    if (Math.abs(swim - run) >= 0.01) parts.push(`Ton plus gros retard sur la cible est en ${swim > run ? 'natation' : 'course'} : ${swim > run ? 'elle' : 'c’est elle qui'} passe en premier.`);
  }
  for (const g of steps) parts.push(`Étape : {objectif:${g.id}}, dans une semaine allégée, pour s’en servir de répétition.`);
  return parts.join(' ');
}

const PHASE_WORDS: Record<Phase, string> = { calibrage: 'des tests', foncier: 'de l’endurance', developpement: 'de l’intensité', specifique: 'l’allure de course', affutage: 'un affûtage', competition: 'la course', transition: 'une récupération' };

function summary(blocks: Block[], targets: Goal[], load: number): string {
  const seen: string[] = [];
  for (const b of blocks) if (seen.at(-1) !== PHASE_WORDS[b.phase]) seen.push(PHASE_WORDS[b.phase]);
  const path = targets.length > 1 ? 'un cycle complet pour chaque course' : seen.join(', puis ');
  return `${path[0].toUpperCase()}${path.slice(1)}${targets.length ? `, jusqu’à ${targets.map((g) => `{objectif:${g.id}}`).join(' puis ')}` : ''}. Une semaine plus légère après ${load} semaines de charge au plus.`;
}

/** Le raisonnement complet, pour qui veut comprendre */
function whole(data: AppData, targets: Goal[], steps: Goal[], x: { usual: number; max: number; load: number; age: number; novice: boolean }): string {
  const out: string[] = [];
  for (const g of targets) {
    out.push(`{objectif:${g.id}} mesure ${measuresOf(g)}.`);
    const [swim, run] = [gap(data, 'swim', g), gap(data, 'run', g)];
    const late = [swim > 0.005 ? `${Math.round(swim * 100) || 1} % en natation` : '', run > 0.005 ? `${Math.round(run * 100) || 1} % en course` : ''].filter(Boolean);
    if (late.length) out.push(`Retard estimé sur ton chrono visé : ${late.join(' et ')}.`);
  }
  if (x.usual) out.push(`Le volume part de ce que tu fais déjà, environ ${formatDuration(Math.round((x.usual * 60) / 15) * 15)} par semaine, et monte par paliers sans dépasser ${half(x.max)} h.`);
  else out.push(`Ton volume actuel n'est pas connu : on part prudemment, sous ${half(x.max)} h.`);
  out.push(x.load === 2 ? `Une semaine légère toutes les 3 semaines : ${x.novice ? 'tu débutes, la régularité compte plus que le volume' : x.age < 18 ? 'tu grandis encore, la récupération fait partie du travail' : x.age >= 50 ? 'la récupération prend plus de temps avec l’âge' : 'on garde de la marge pour les imprévus'}.` : 'Une semaine légère toutes les 4 semaines environ : c’est là que le travail se transforme en forme.');
  const b = steps.filter((g) => g.priority === 'B');
  if (b.length) out.push(`${b.map((g) => `{objectif:${g.id}}`).join(' et ')} : ${b.length > 1 ? 'des étapes' : 'une étape'}, on y arrive reposé sans casser la préparation.`);
  out.push('Un jour sans rien chaque semaine, même les grosses. Semaine trop pleine : saute d’abord le renfo, puis un footing, jamais la séance clé.');
  out.push('Il manquera des séances, c’est prévu : le plan tient si les séances clés sont faites.');
  return out.join(' ');
}
