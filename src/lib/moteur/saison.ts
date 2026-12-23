import type { Proposal } from '../coach';
import { CLUB_SPORTS, clubManages } from '../clubCoaching';
import { addDays, daysBetween, formatDuration, formatShort, startOfWeek, todayISO } from '../dates';
import { clock, parseClock } from '../goalGaps';
import { checkSeason, historyWeeks, seasonDrift } from '../season';
import { AppData, Goal, Phase, SeasonSplit, Sport } from '../types';
import { Format, FORMATS, formatOf, gap, HARD, isNovice, measuresOf, missingMark, Need, need, needsFor, overload, recentWeeks, usualCount, usualMinutes } from './besoins';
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

/** Semaines légères d'une préparation de n semaines, comptées depuis la fin ; les semaines de course B en sont */
export function easyWeeks(n: number, load: number, races: { week: number; long: boolean }[] = []): number[] {
  const out = new Set<number>();
  let from = 0;
  const fill = (a: number, b: number) => {
    // b = semaine légère, course ou affûtage : au plus `load` semaines de charge avant elle
    for (let e = b - load - 1; e >= a; e -= load + 1) {
      if (e === a) {
        // Toute la préparation tient en quatre semaines : la deuxième s'allège, c'est celle des tests
        if (a === 0 && b === n && !out.size) out.add(1);
        break;
      }
      out.add(e === a + 1 && b - e > 2 ? a + 2 : e);
    }
  };
  for (const r of [...races].sort((x, y) => x.week - y.week)) {
    if (r.week < from || r.week >= n) continue;
    fill(from, r.week);
    out.add(r.week);
    from = r.week + 1;
    // Une longue course B se récupère une semaine de plus
    if (r.long && from < n - 1) out.add(from++);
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
  const w = data.wellness[data.wellness.length - 1];
  const lastWeeks = recentWeeks(data, thisMonday, 2);
  const tired = !!jump || (usual > 0 && Math.min(...lastWeeks) > usual * 60 * 1.3) || (!!w && w.date >= addDays(today, -3) && w.ctl != null && w.atl != null && w.ctl - w.atl < -20);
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
  let hours = usual ? Math.min(max, Math.max(2, usual)) : max * 0.6;
  let peak = hours;
  let used = 0;
  let lastNeeds: Need[] = [];
  const longest = { run: Math.max(30, ...sizes(data, 'run', today)), bike: Math.max(60, ...sizes(data, 'bike', today)) };
  const push = (weeks: number, phase: Phase, goal: Goal | undefined, h: number, easy: number[] = [], extra: { index?: number; count?: number; steps?: Goal[] } = {}) => {
    if (weeks <= 0) return;
    const from = addDays(start, used * 7);
    const end = addDays(from, weeks * 7 - 1);
    const later = targets.slice(targets.indexOf(goal!) + 1).flatMap((g) => FORMATS[formatOf(g)].sports);
    const needs = pick(data, order, from, end, phase, goal, h, { runs, more: 1 + Math.floor(blocks.filter((b) => b.phase !== 'transition').length / 2), later, before: phase === 'affutage' ? lastNeeds : [] });
    lastNeeds = needs;
    // Les sorties longues montent semaine après semaine, jamais d'un coup
    const grows = weeks - easy.length;
    const rise = (sport: 'run' | 'bike') => {
      const n = needs.find((x) => x.sport === sport && x.quality === 'long');
      if (!n || phase === 'affutage' || phase === 'transition' || phase === 'calibrage') return undefined;
      const goalMin = longestUseful(data, goal, sport) ?? n.min;
      const a = Math.min(goalMin, longest[sport]);
      longest[sport] = Math.min(goalMin, Math.max(a, to5(longest[sport] * (sport === 'run' ? 1.08 : 1.1) ** grows)));
      return [to5(a), longest[sport]] as const;
    };
    const rises = { run: rise('run'), bike: rise('bike') };
    blocks.push({
      start: from,
      end,
      phase,
      title: backFrom(order, 'run', from, end) && phase !== 'foncier' ? 'Vélo et natation, reprise de la course' : title(phase, formatOf(goal), extra.index ?? 0, extra.count ?? 1, extra.steps ?? []),
      focus: focus(data, order, needs, phase, goal, from, end, rises),
      hours: half(h),
      ...(easy.length ? { easyWeeks: easy.map((e) => addDays(start, (used + e) * 7)) } : {}),
      split: split(data, order, needs),
      why: why(data, phase, goal, extra.steps ?? [], novice),
    });
    used += weeks;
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
    const easy = easyWeeks(n, load, inside.map((g) => ({ week: weekOf(g) - base, long: ['L', 'XL', 'marathon'].includes(formatOf(g)) })));
    // Il sort de deux grosses semaines, ou la montre le dit très fatigué : on souffle d'abord
    if (!previous && !calib && tired && n > 2) easy.splice(0, easy[0] <= 1 ? 1 : 0, 0);
    // Sans course : le dernier bloc finit aussi par une semaine légère, avec un test
    if (!goal && n > 2 && !easy.includes(n - 1)) easy.push(n - 1);
    const parts = cut(n, easy);
    const known = history >= 8 && !novice;
    const phases = goal ? phasesFor(parts.length, format, known) : parts.map((_, i) => (i % 2 ? 'developpement' : 'foncier') as Phase);
    parts.forEach(([a, b], i) => {
      // Par bloc de 3 à 4 semaines : 15 % de plus, ou une heure quand on part de peu
      if (parts.length === 1) hours = Math.min(max, hours * 1.1);
      if (blocks.length && blocks[blocks.length - 1].phase !== 'calibrage') hours = Math.min(max, hours * 1.4, Math.max(hours * (order.pace === 'ambitieux' ? 1.2 : order.pace === 'prudent' ? 1.1 : 1.15), hours + (order.pace === 'prudent' ? 0.5 : 1)));
      peak = hours;
      const same = phases.filter((x) => x === phases[i]).length;
      push(b - a, phases[i], goal, hours, easy.filter((e) => e >= a && e < b).map((e) => e - a), {
        index: phases.slice(0, i).filter((x) => x === phases[i]).length,
        count: same,
        steps: inside.filter((g) => weekOf(g) - base >= a && weekOf(g) - base < b),
      });
    });
    push(taper, 'affutage', goal, peak * (taper > 1 ? 0.55 : 0.6), [], { steps: steps.filter((g) => weekOf(g) >= used && weekOf(g) < used + taper) });
    if (goal) check(goal, format, total);
    previous = goal;
  }

  function check(goal: Goal, format: Format, total: number) {
    const info = FORMATS[format];
    if (total < info.weeks && usual < info.hours * 0.8) {
      notes.push(`${plural(total, 'semaine')} pour préparer ${goal.name} en partant de ${usual ? `${formatDuration(Math.round(usual * 60))} par semaine` : 'peu d’entraînement connu'}, c'est court : vise de finir, sans objectif de temps.`);
      if (['L', 'XL', 'marathon'].includes(format)) delicate.push('longue distance avec trop peu de temps');
    }
    if (max < info.hours) notes.push(`${goal.name} demande plutôt ${info.hours} h par semaine ou plus. Avec ${half(max)} h, on garde les séances qui comptent le plus et on vise de finir.`);
    if (age < 18 && ['L', 'XL', 'marathon'].includes(format)) {
      notes.push(`${goal.name} est très long pour ${age} ans : parles-en à tes coachs et vérifie l'âge minimum avant de t'inscrire.`);
      delicate.push('longue distance chez un mineur');
    }
  }

  const absent = (order.without ?? []).filter((s) => FORMATS[formatOf(first)].sports.includes(s));
  if (absent.length) notes.push(`${absent.map((s) => SPORT_NAME[s]).join(' et ')} impossible pour l'instant, alors que ta course en demande : c'est le premier point à régler.`);
  if (calibrate) {
    const tests = missing(first);
    notes.push(tests.length ? `Les deux premières semaines servent à mesurer ton niveau : ${tests.map((s) => TEST[s]).join(', ')}.` : 'Les deux premières semaines servent à voir ce que tu encaisses, sans forcer.');
  } else if (unknown) notes.push('Pas le temps d’un vrai calibrage avant la course : les allures se règlent au ressenti.');
  if (usual && max < usual * 0.85) notes.push(`Tu faisais environ ${formatDuration(Math.round(usual * 60))} par semaine : avec moins d'heures, on garde l'intensité et on coupe dans le facile.`);
  for (const g of targets.slice(1)) {
    const more = missing(g).filter((s) => !missing(first).includes(s));
    if (more.length) notes.push(`Avant de préparer ${g.name}, il faudra ${more.map((s) => TEST[s]).join(' et ')}.`);
  }
  if (!targets.length) notes.push('Sans course en vue, le plan alterne endurance et intensité, avec un test à la fin pour voir ce que tu as gagné. Ajoute une course et je le recale dessus.');

  for (const g of targets) {
    const f = formatOf(g);
    if (['06', '07', '08'].includes(g.date.slice(5, 7)) && ['M', 'L', 'XL'].includes(f)) notes.push(`${g.name} peut être très chaud : deux à trois semaines avant, fais quelques sorties faciles aux heures chaudes, et teste boisson et sel à l'entraînement.`);
    if (g.date.slice(5) < '05-20' && FORMATS[f].sports.includes('swim') && f !== 'classtri') notes.push(`L'eau sera froide pour ${g.name} : prévois une ou deux nages en combinaison avant.`);
  }
  const light = blocks.filter((b) => b.phase === 'developpement' || b.phase === 'foncier').flatMap((b) => b.easyWeeks ?? []).filter((w) => !data.goals.some((g) => g.date >= w && g.date <= addDays(w, 6)));
  const exams = targets.length ? light.filter((_, i) => i % 2 === 1).slice(0, 2) : light.slice(-1);
  if (exams.length && !unknown) notes.push(testsNote(data, exams, FORMATS[formatOf(first)].sports.filter((s) => !order.without?.includes(s) && !order.banned?.some((b) => b.sport === s)), novice));
  // Course tout près : le chemin complet, semaine par semaine
  if (first && firstWeeks <= 6) {
    const f = formatOf(first);
    const lines = blocks.flatMap((b) => Array.from({ length: Math.round((daysBetween(b.start, b.end) + 1) / 7) }, (_, i) => ({ b, monday: addDays(b.start, i * 7) })));
    const known = { run: Math.max(40, ...sizes(data, 'run', today)), bike: Math.max(60, ...sizes(data, 'bike', today)) };
    notes.push(
      `Semaine par semaine :\n${lines
        .filter((x) => x.monday <= first.date)
        .map(({ b, monday }, i) => {
          const easy = b.easyWeeks?.includes(monday);
          const taper = b.phase === 'affutage';
          const keys = needsFor(data, monday, b.phase, first)
            .filter((n) => (HARD.includes(n.quality) || (n.quality === 'long' && !taper && ['M', 'L', 'XL', 'marathon'].includes(f))) && FORMATS[f].sports.includes(n.sport) && !order.without?.includes(n.sport))
            .slice(0, easy ? 1 : 2)
            .map((n) => {
              const long = n.quality === 'long' && (n.sport === 'run' || n.sport === 'bike') ? known[n.sport] * 1.08 ** i : Infinity;
              const s = buildSession({ ...n, min: taper ? 40 : to5(Math.min(n.min, long)), week: taper ? 0 : i, specific: true, event: f }, p);
              return `${SPORT_NAME[n.sport].toLowerCase()} ${s.title}${n.quality === 'long' ? ` ${formatDuration(s.durationMin)}` : ''}`;
            });
          return `• ${formatShort(monday)} : ${formatDuration(to5(b.hours! * 60 * (easy ? 0.75 : 1)))}${easy ? (i ? ', légère, bon moment pour un test' : ', légère') : ''} (${keys.join(' ; ')})`;
        })
        .join('\n')}`,
    );
  }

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

const TEST: Partial<Record<Sport, string>> = { run: '6 minutes à fond en course pour la VMA', bike: '20 minutes à fond à vélo pour la FTP', swim: 'un 400 m chronométré en natation' };

/** Durées des sorties des 30 derniers jours */
const sizes = (data: AppData, sport: Sport, today: string) => data.activities.filter((a) => a.sport === sport && a.date >= addDays(today, -30)).map((a) => a.durationMin);

/** Sortie longue la plus longue utile pour cette course */
function longestUseful(data: AppData, goal: Goal | undefined, sport: Sport): number | undefined {
  const top: Partial<Record<Format, [number, number]>> = { M: [90, 180], L: [120, 240], XL: [150, 330], marathon: [150, 120], course: [100, 90], S: [70, 120], duathlon: [70, 120], velo: [60, 240], classtri: [50, 90], forme: [70, 120] };
  const x = top[formatOf(goal)];
  // Un débutant ou un petit volume n'a pas besoin du maximum
  const part = Math.min(1, Math.max(0.6, (data.profile.weeklyHoursMax || 6) / (FORMATS[formatOf(goal)].hours + 3)));
  return x && to5((sport === 'run' ? x[0] : x[1]) * part);
}

/** Les tests en semaine légère, avec une cible : 2 % par cycle pour un sportif régulier, 4 % pour un débutant */
function testsNote(data: AppData, weeks: string[], sports: Sport[], novice: boolean): string {
  const p = data.profile;
  const gain = novice ? 0.04 : 0.02;
  const marks = weeks.map((w, i) => {
    const k = 1 + gain * (i + 1);
    const t = parseClock(p.swim400 || '');
    const list = [
      sports.includes('run') && p.vmaKmh ? `VMA ${(Math.round(p.vmaKmh * k * 10) / 10).toString().replace('.', ',')}` : '',
      sports.includes('bike') && p.ftpW ? `FTP ${Math.round(p.ftpW * k)} W` : '',
      sports.includes('swim') && t ? `400 m en ${clock(t / k)}` : '',
    ].filter(Boolean);
    return `semaine du ${formatShort(w)} (cible : ${list.join(', ')})`;
  });
  return `Tests en semaine légère : ${marks.join(', puis ')}. En dessous, rien de grave : on garde les allures du jour et on vise un peu plus prudent.`;
}

/** Arrêt récent d'un sport : le premier mois, seulement des petites sorties faciles */
const backFrom = (order: SeasonOrder, sport: Sport, from: string, end: string) => order.banned?.find((b) => b.sport === sport && b.until >= addDays(from, -28) && b.until < addDays(end, -7));

/** Les séances d'une semaine type du bloc : un peu de chaque sport de la course, puis le reste par importance, jusqu'au volume visé */
function pick(data: AppData, order: SeasonOrder, from: string, end: string, phase: Phase, goal: Goal | undefined, hours: number, x: { runs: number; more: number; later: Sport[]; before: Need[] }): Need[] {
  const { sports } = FORMATS[formatOf(goal)];
  const maxRuns = Math.max(1, x.runs) + x.more;
  const list = needsFor(data, from, phase, goal)
    .filter((n) => !order.without?.includes(n.sport) && !order.banned?.some((b) => b.sport === n.sport && b.until >= addDays(end, -7)))
    .map((n) => {
      if (backFrom(order, n.sport, from, end)) return { ...n, quality: 'endurance' as const, min: 30, least: 20 };
      if (n.quality !== 'long') return n;
      // Une sortie longue reste une part raisonnable de la semaine
      const most = Math.round((hours * 60 * (sports.length === 1 ? 0.42 : n.sport === 'bike' ? 0.36 : 0.24)) / 5) * 5;
      const least = Math.min(n.least, Math.max(40, most));
      return { ...n, least, min: Math.max(least, Math.min(n.min, most)) };
    });
  const first = sports.flatMap((s) => list.find((n) => n.sport === s) ?? []);
  // Qui court déjà garde au moins deux courses par semaine
  const second = sports.includes('run') && x.runs >= 1 && hours >= 4 && list.find((n) => n.sport === 'run' && !first.includes(n));
  if (second) first.push(second);
  const more = order.accent && (hours >= 4 || order.accent === 'strength') && list.find((n) => n.sport === order.accent && !first.includes(n));
  if (more) first.push(more);
  // Priorité à la muscu : elle se place d'abord, même dans une petite semaine
  if (order.accent === 'strength') first.sort((a, b) => +(b.sport === 'strength') - +(a.sport === 'strength'));
  // Un triathlon vient après : la nage et le vélo s'entretiennent, une fois chacun
  if (hours >= 3.5) for (const s of new Set(x.later)) if (!sports.includes(s) && !order.without?.includes(s)) list.splice(Math.min(3, list.length), 0, need(s, s === 'swim' ? 'technique' : 'endurance', 45, 40, 25));
  const out: Need[] = [];
  let left = hours * 60;
  for (const n of [...first, ...list.filter((x) => !first.includes(x))]) {
    // Les impacts montent doucement : une course de plus par semaine que d'habitude, puis une autre plus tard
    if (n.sport === 'run' && out.filter((x) => x.sport === 'run').length >= (backFrom(order, 'run', from, end) ? Math.min(2, maxRuns) : maxRuns)) continue;
    if (left < n.least * 0.8 && out.length >= sports.length) continue;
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
  developpement: { all: 'Seuil à vélo et à pied', classtri: 'Vitesse : VMA et 400 m nage', S: 'Puissance : VMA, PMA et vitesse en nage', duathlon: 'Puissance : VMA et PMA', course: 'VMA et seuil', marathon: 'Seuil et sortie longue', velo: 'Seuil et puissance', forme: 'Un peu d’intensité' },
  specifique: { all: 'Allure de course et enchaînements', classtri: 'Allures du jour J', course: 'Allure de course', marathon: 'Allure marathon', velo: 'Longues sorties au rythme de l’épreuve' },
  affutage: { all: 'Affûtage et course' },
  competition: { all: 'Course' },
  transition: { all: 'Récupération et reprise en douceur' },
};
const title = (phase: Phase, f: Format, index: number, count: number, steps: Goal[]) => {
  // Une étape plus courte se prépare en passant : on y met son allure
  const step = phase === 'developpement' && steps.find((g) => ['M', 'L'].includes(formatOf(g)) && ['L', 'XL'].includes(f));
  return step ? `Seuil et allure ${formatOf(step) === 'L' ? '70.3' : 'triathlon M'}` : `${TITLES[phase][f] ?? TITLES[phase].all}${count > 1 ? ` (${index + 1})` : ''}`;
};

/** Ce qu'on travaille dans chaque sport, avec des repères vivants quand le profil les a */
function focus(data: AppData, order: SeasonOrder, needs: Need[], phase: Phase, goal: Goal | undefined, from: string, end: string, rises: { run?: readonly [number, number]; bike?: readonly [number, number] } = {}): string {
  const p = data.profile;
  const f = formatOf(goal);
  const { bikePct, runPct } = FORMATS[f];
  const race = phase === 'specifique' || phase === 'affutage';
  const at = (known: unknown, token: string) => (known ? ` à ${token}` : ' au ressenti');
  const text = (n: Need): string => {
    const run = n.sport === 'run';
    switch (n.quality) {
      case 'vma':
        return race && f === 'classtri' ? `allure du 3000 m${at(p.vmaKmh, '{allure:94}')}` : `VMA${at(p.vmaKmh, '{allure:100}')}`;
      case 'seuil':
        if (race && run && runPct) return `blocs à l’allure de course${at(p.vmaKmh, `{allure:${runPct}}`)}`;
        if (race && !run && bikePct) return `blocs à l’allure de course${at(p.ftpW, `{w:${bikePct}}`)}`;
        return `seuil${run ? at(p.vmaKmh, '{allure:86}') : at(p.ftpW, '{w:95}')}`;
      case 'pma':
        return `efforts courts et forts${at(p.ftpW, '{w:112}')}`;
      case 'allure400':
        return `allure du 400 m${p.swim400 ? ' ({nage})' : ''}`;
      case 'technique':
        return 'technique et aisance';
      case 'long':
      {
        const r = n.sport === 'run' ? rises.run : n.sport === 'bike' ? rises.bike : undefined;
        if (phase === 'affutage') return 'sortie facile raccourcie';
        return !r || r[0] === r[1] ? `sortie longue de ${formatDuration(r ? r[1] : n.min)}` : `sortie longue de ${formatDuration(r[0])} à ${formatDuration(r[1])}, un peu plus chaque semaine`;
      }
      case 'renfo':
        return order.accent === 'strength' ? 'muscu, jambes et haut du corps, un peu plus lourd à chaque bloc, toujours en gardant deux ou trois répétitions de marge' : 'gainage et prévention, court et régulier';
      case 'test':
        return TEST[n.sport] ?? 'test';
      default:
        return 'facile, en pouvant parler';
    }
  };
  const lines = (['swim', 'bike', 'run', 'strength'] as Sport[]).flatMap((sport) => {
    const mine = needs.filter((n) => n.sport === sport).sort((a, b) => +HARD.includes(b.quality) - +HARD.includes(a.quality));
    if (!mine.length) return [];
    const seen = [...new Set(mine.map(text))].slice(0, 3);
    const back = backFrom(order, sport, from, end);
    return [`${SPORT_NAME[sport]} : ${back ? `reprise en douceur ${sport === 'run' ? 'en alternant marche et course' : 'par petites séances faciles'}, seulement avec le feu vert du soignant` : seen.join(', ')}.`];
  });
  for (const b of order.banned ?? []) if (b.until >= addDays(end, -7)) lines.push(`${SPORT_NAME[b.sport]} : arrêtée pour l'instant, le reste entretient l'endurance.`);
  if (phase === 'affutage') lines.unshift('Moitié moins de volume, mais des rappels courts à l’allure de la course.');
  if (phase === 'specifique' && needs.some((n) => n.sport === 'bike') && needs.some((n) => n.sport === 'run') && bikePct) lines.push('Une fois par semaine : 15 à 30 min de course juste après le vélo.');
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
  return `${path[0].toUpperCase()}${path.slice(1)}${targets.length ? `, jusqu’à ${targets.map((g) => `{objectif:${g.id}}`).join(' puis ')}` : ''}. Une semaine plus légère après ${load} semaines de charge.`;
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
