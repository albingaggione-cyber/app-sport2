import { applyProposal, type Proposal } from '../coach';
import { addDays, daysBetween, formatShort, isValidISO, startOfWeek, todayISO } from '../dates';
import { brokenTokens } from '../liveText';
import { checkSeason } from '../season';
import { sportInfo } from '../sports';
import type { AppData, Goal, Phase, Sport } from '../types';
import { FORMATS, formatOf, isNovice, recentWeeks } from './besoins';
import { understood } from './club';
import { BLOCKING, weekProblems } from './regles';
import { contextOf } from './semaine';

// Le contrôleur : relit un plan de saison fini, sans savoir comment il a été construit ni par qui (code ou grand coach).
// Il recompte tout depuis le plan et le dossier, et ne partage aucun calcul avec saison.ts : une erreur là-bas ne peut
// pas se cacher ici. Un seul défaut et le plan n'est pas affiché. Il vérifie des règles, pas que le plan soit le meilleur.

type Season = NonNullable<Proposal['season']>;

export interface SeasonLimits {
  today?: string;
  /** Heures par semaine possibles, si l'athlète vient d'en donner d'autres que celles du profil */
  hours?: number;
  /** Sports arrêtés par un soignant ou faute de matériel, jusqu'à cette date */
  banned?: { sport: Sport; until: string }[];
  without?: Sport[];
  /** Jours libres et séances qui y tiennent dans une semaine habituelle, hors club */
  /** « prudent » : deux semaines de charge à la suite au plus */
  pace?: 'prudent' | 'ambitieux';
  places?: { days: number; sessions: number };
}

/**
 * Les séances d'une proposition écrite par le grand coach, jugées avec les règles du moteur. Seul ce qu'elle casse elle-même
 * compte : ce qui clochait déjà dans la semaine n'empêche pas de la corriger un peu.
 */
export function weekFaults(p: Proposal, data: AppData, today = todayISO()): string[] {
  let k = 0;
  const old = understood(data);
  const next = understood(applyProposal(data, p, () => `propose-${++k}`));
  const mine = new Set([...p.update.map((u) => u.id), ...next.sessions.filter((s) => s.id.startsWith('propose-')).map((s) => s.id)]);
  const mondays = [...new Set(next.sessions.filter((s) => mine.has(s.id) && s.status === 'planned' && s.date >= today).map((s) => startOfWeek(s.date)))].sort();
  return mondays.flatMap((monday) => {
    const judge = (d: AppData) => weekProblems(d.sessions.filter((s) => s.date >= addDays(monday, -2) && s.date <= addDays(monday, 8)), contextOf(d, monday, today));
    const before = judge(old);
    return judge(next)
      .filter((x) => x.weight >= BLOCKING && x.ids.some((id) => mine.has(id)) && !before.some((y) => y.rule === x.rule && y.weight >= x.weight && x.ids.every((id) => y.ids.includes(id))))
      .map((x) => `semaine du ${formatShort(monday)}, ${x.text}`);
  });
}

/** Une proposition entière, d'où qu'elle vienne : ses séances, puis son plan de saison avec les objectifs qu'elle change */
export function proposalFaults(p: Proposal, data: AppData, limits: SeasonLimits = {}): string[] {
  const week = weekFaults(p, data, limits.today);
  if (week.length) return [...new Set(week)].concat('mets la version prudente sur la carte, et dis dans ton message ce que tu as réduit et pourquoi');
  if (!p.season) return [];
  const changed = data.goals.map((g) => ({ ...g, ...p.goals.find((x) => x.id === g.id) }) as Goal);
  const added = p.goals.filter((g) => !g.id).map((g, i) => ({ ...g, id: `nouveau-${i}` }) as Goal);
  return seasonFaults(p.season, { ...data, goals: [...changed, ...added], profile: { ...data.profile, ...p.profile } }, limits);
}

/** Phases dont les semaines fatiguent ; les autres reposent */
const LOAD: Phase[] = ['foncier', 'developpement', 'specifique'];
const LONG = ['L', 'XL', 'marathon'];

/** « Semaine par semaine » dit la même chose que les blocs */
export function noteFaults(notes: string[], season: Season): string[] {
  const minutes = (t: string) => Math.max(0, ...[...t.matchAll(/(\d+) ?h ?(\d+)?|(\d+) min/g)].map((m) => (m[3] ? +m[3] : +m[1] * 60 + +(m[2] ?? 0))));
  const lines = notes.flatMap((n) => n.split('\n')).filter((l) => l.startsWith('• '));
  return season.blocks.flatMap((b) =>
    Array.from({ length: Math.round((daysBetween(b.start, b.end) + 1) / 7) }, (_, i) => addDays(b.start, i * 7)).flatMap((monday) => {
      const m = lines.find((l) => l.startsWith(`• ${formatShort(monday)} : `))?.match(/ : ([^,(]+)[^(]*(?:\((.*)\))?$/);
      if (!m) return [];
      const week = minutes(m[1]);
      const longs = [...(m[2] ?? '').matchAll(/(vélo long|course longue) ([^,]+)/g)];
      const over = longs.filter(([, name, time]) => minutes(time) > minutes(b.focus?.match(new RegExp(`${name === 'vélo long' ? 'Vélo' : 'Course'} : (?:(?!\\. ).)*?sortie longue de ([^,.]+)`))?.[1] ?? ''));
      return week > (b.hours ?? 0) * 60 + 5 || over.length || longs.reduce((t, x) => t + minutes(x[2]), 0) > Math.max(week * 0.8, 60) ? [`semaine du ${formatShort(monday)} : la note ne suit pas le bloc`] : [];
    }),
  );
}

/** Défauts d'un plan de saison, en clair ; vide = il peut être affiché */
export function seasonFaults(season: Season, data: AppData, limits: SeasonLimits = {}): string[] {
  const today = limits.today ?? todayISO();
  const out: string[] = checkSeason(season as Parameters<typeof checkSeason>[0]);
  const age = data.profile.birthYear ? +today.slice(0, 4) - data.profile.birthYear : 30;
  const all = [...season.blocks].sort((a, b) => a.start.localeCompare(b.start));
  // Les blocs passés, et celui en cours quand il reste tel quel, sont de l'histoire : seule la suite se contrôle
  const kept = (b: Season['blocks'][number]) => b.end < today || (b.start < today && !!data.season?.blocks.some((o) => o.start === b.start && o.phase === b.phase && o.hours === b.hours));
  const blocks = all.filter((b) => !kept(b));
  const say = (b: { title: string }, text: string) => out.push(`bloc « ${b.title} » : ${text}`);
  if (!blocks.length) return [...out, 'aucun bloc à venir'];

  // ---- Dates : des semaines entières, sans trou, jusqu'à la dernière course ----
  if (all.some((b) => !isValidISO(b.start) || !isValidISO(b.end))) return [...out, 'date illisible'];
  blocks.forEach((b, i) => {
    if (i && b.start !== addDays(blocks[i - 1].end, 1)) say(b, 'trou ou chevauchement avec le bloc d’avant');
    if (b.start > today && b.start !== startOfWeek(b.start)) say(b, 'ne commence pas un lundi');
    if (daysBetween(b.start, b.end) > 7 * 9) say(b, 'plus de neuf semaines d’affilée');
    for (const w of b.easyWeeks ?? []) if (w !== startOfWeek(w)) say(b, `la semaine légère du ${w} ne commence pas un lundi`);
  });
  const last = all.filter(kept).at(-1);
  if (last && last.end >= today && blocks[0].start !== addDays(last.end, 1)) say(blocks[0], 'trou ou chevauchement avec le bloc en cours');
  if (blocks[0].start > addDays(startOfWeek(today), 7)) out.push('le plan ne commence pas tout de suite');
  const end = blocks[blocks.length - 1].end;
  const goals = data.goals.filter((g) => g.date >= blocks[0].start).sort((a, b) => a.date.localeCompare(b.date));
  const main = goals.filter((g) => g.priority === 'A');
  const blockOf = (day: string) => blocks.find((b) => b.start <= day && day <= b.end);
  for (const g of main) {
    const b = blockOf(g.date);
    if (!b) out.push(`« ${g.name} » n’est pas dans le plan, qui s’arrête le ${end}`);
    else if (!['affutage', 'competition'].includes(b.phase)) say(b, `« ${g.name} » arrive sans affûtage`);
  }

  // ---- Ce qui est possible : heures, sports interdits ----
  const top = Math.min(limits.hours || data.profile.weeklyHoursMax || 40, age < 18 ? age : 40);
  const club = (s: Sport) => data.sessions.some((x) => x.source === 'club' && x.sport === s);
  for (const b of blocks) {
    const h = b.hours;
    const split = b.split ?? [];
    if (h === undefined || !(h > 0)) {
      say(b, 'volume par semaine absent');
      continue;
    }
    if (h > top) say(b, `${h} h par semaine alors que ${top} h sont possibles`);
    if (!split.length) say(b, 'aucune séance prévue');
    const n = split.reduce((t, x) => t + x.club + x.coach, 0);
    const alone = split.filter((x) => x.sport !== 'strength').reduce((t, x) => t + x.coach, 0);
    if (limits.places && alone > limits.places.sessions) say(b, `${alone} séances hors club pour ${limits.places.sessions} créneaux libres`);
    if (split.some((x) => !Number.isInteger(x.club) || !Number.isInteger(x.coach) || x.club < 0 || x.coach < 0)) say(b, 'nombre de séances impossible');
    if (new Set(split.map((x) => x.sport)).size !== split.length) say(b, 'un sport compté deux fois');
    // 20 minutes par séance au moins, trois heures au plus en moyenne
    if (n * 20 > h * 60 || h > n * 3) say(b, `${n} séances ne vont pas avec ${h} h par semaine`);
    for (const x of split) {
      const name = sportInfo(x.sport).label.toLowerCase();
      if (x.coach && limits.without?.includes(x.sport)) say(b, `${name} prévu alors que c’est impossible`);
      if (x.coach && limits.banned?.some((s) => s.sport === x.sport && s.until >= b.end)) say(b, `${name} prévu pendant l’arrêt`);
    }
    // Chaque sport de la course se travaille avant la course
    const next = main.find((g) => g.date >= b.start) ?? goals.filter((g) => g.priority !== 'C').at(-1);
    if (next && next.date >= b.start && LOAD.includes(b.phase))
      for (const s of FORMATS[formatOf(next)].sports)
        if (!split.some((x) => x.sport === s && x.club + x.coach) && !limits.without?.includes(s) && !limits.banned?.some((x) => x.sport === s && x.until >= addDays(b.start, 0)) && !club(s)) say(b, `pas de ${sportInfo(s).label.toLowerCase()} alors que « ${next.name} » en demande`);
  }

  for (const g of main) if (LONG.includes(formatOf(g)) && top < FORMATS[formatOf(g)].hours * 0.5) out.push(`« ${g.name} » ne se prépare pas avec ${top} h par semaine`);

  // ---- Progression : on part de ce qu'il fait, on monte par marches ----
  const done = recentWeeks(data, startOfWeek(today), 8).filter(Boolean).map((m) => m / 60);
  let before = 0;
  for (const b of blocks.filter((x) => LOAD.includes(x.phase) && x.hours)) {
    const h = b.hours!;
    if (before) {
      // Avant 18 ans, un bloc ne dépasse pas le précédent de plus de 20 %, à la demi-heure près
      if (h > (age < 18 ? before * 1.2 : Math.min(before * 1.4, Math.max(before + 1, before * 1.2))) + 0.5) say(b, `le volume saute de ${before} h à ${h} h par semaine`);
    } else if (done.length >= 3) {
      const mean = done.reduce((t, x) => t + x, 0) / done.length;
      const most = Math.max(2.5, Math.min(mean * 1.5, Math.max(...done) * 1.1) + 0.5);
      if (h > most) say(b, `commence à ${h} h par semaine alors qu’il en fait ${Math.round(mean * 10) / 10} en moyenne`);
    } else if (h > Math.max(2.5, (limits.hours || data.profile.weeklyHoursMax || 6) * 0.75)) say(b, `commence à ${h} h par semaine sans rien savoir de son entraînement`);
    before = Math.max(before, h);
  }

  // ---- Repos : jamais plus de trois semaines de charge à la suite, deux pour ceux qui récupèrent moins vite ----
  const most = age >= 50 || age < 16 || isNovice(data, today) || limits.pace === 'prudent' ? 2 : 3;
  let run = 0;
  for (const b of all)
    for (let w = startOfWeek(b.start); w <= b.end; w = addDays(w, 7)) {
      run = LOAD.includes(b.phase) && !b.easyWeeks?.includes(w) ? run + 1 : 0;
      if (run === most + 1 && blocks.includes(b)) say(b, `plus de ${most} semaines de charge sans semaine légère, le ${w}`);
    }

  // Deux semaines légères séparées par une seule de charge : le corps n'a plus rien à absorber. Une course au milieu l'explique.
  // À deux semaines de charge au plus, le calendrier l'impose parfois juste avant l'affûtage ; un plan sans course finit toujours léger.
  const light = blocks.filter((b) => LOAD.includes(b.phase)).flatMap((b) => (b.easyWeeks ?? []).filter((w) => w >= b.start && w <= b.end)).sort();
  if (most > 2) for (const w of light) {
    const again = addDays(w, 14);
    if (light.includes(again) && addDays(again, 6) < end && !data.goals.some((g) => (g.priority !== 'C' || /semi|marathon/i.test(g.name)) && g.date >= w && g.date <= addDays(again, 6))) out.push(`une seule semaine de charge entre deux semaines légères, le ${w} et le ${again}`);
  }

  // ---- Autour des courses : affûtage avant, récupération après ----
  blocks.forEach((b, i) => {
    if (b.phase !== 'affutage' || !b.hours) return;
    const peak = Math.max(0, ...blocks.slice(0, i).filter((x) => LOAD.includes(x.phase)).slice(-2).map((x) => x.hours ?? 0));
    if (peak && b.hours > Math.max(peak * 0.75, (b.split ?? []).reduce((t, x) => t + x.club + x.coach, 0) * 0.4, 1.5)) say(b, `l’affûtage garde ${b.hours} h sur ${peak} h`);
    if (daysBetween(b.start, b.end) > 21) say(b, 'affûtage de plus de trois semaines');
    if (!goals.some((g) => g.date >= b.start && g.date <= addDays(b.end, 7))) say(b, 'affûtage sans course');
  });
  const rests = (g: Goal, days: number) => {
    const b = blockOf(addDays(startOfWeek(g.date), days));
    return !b || !LOAD.includes(b.phase) || !!b.easyWeeks?.includes(addDays(startOfWeek(g.date), days));
  };
  for (const g of goals) {
    if (g.priority !== 'C' && !rests(g, 0)) out.push(`« ${g.name} » tombe dans une semaine de charge`);
    if (g.priority === 'A' && !rests(g, 7)) out.push(`pas de récupération après « ${g.name} »`);
    if (g.priority !== 'C' && LONG.includes(formatOf(g)) && !rests(g, 7)) out.push(`pas de récupération après « ${g.name} »`);
  }

  // ---- L'ordre du travail entre deux courses ----
  const rank: Partial<Record<Phase, number>> = { calibrage: 0, foncier: 1, developpement: 2, specifique: 3, affutage: 4, competition: 5 };
  if (main.length)
    blocks.forEach((b, i) => {
      const prev = blocks[i - 1];
      if (prev && !['affutage', 'competition', 'transition'].includes(prev.phase) && b.phase !== 'transition' && rank[b.phase]! < rank[prev.phase]!) say(b, `${b.phase} après ${prev.phase}, sans course entre les deux`);
    });
  if (season.status === 'calibrage' && !blocks.some((b) => b.phase === 'calibrage')) out.push('calibrage annoncé mais absent du plan');

  // ---- Les textes : rien d'illisible, et des sorties longues qui tiennent dans la semaine ----
  for (const text of [season.summary, season.why, season.change, ...blocks.flatMap((b) => [b.title, b.focus, b.why])]) {
    if (/undefined|NaN|null|Infinity|\[object/.test(text ?? '')) out.push('texte illisible');
    const lost = brokenTokens(text, data);
    if (lost.length) out.push(`repère introuvable : ${lost.join(', ')}`);
  }
  // Un titre n'annonce que du travail écrit dans le bloc
  const CLAIMS: [RegExp, RegExp][] = [
    [/seuil (?:à vélo|et puissance)/i, /Vélo : (?:(?!\. ).)*(?:seuil|allure de course|efforts courts)/],
    [/seuil (?:à vélo et )?à pied|VMA et seuil|seuil et sortie longue/i, /Course : (?:(?!\. ).)*(?:seuil|VMA|allure de course)/],
    [/VMA/, /Course : (?:(?!\. ).)*(?:VMA|3000 m)/],
    [/PMA/, /Vélo : (?:(?!\. ).)*efforts courts/],
    [/vitesse en nage|400 m nage/i, /Natation : (?:(?!\. ).)*400 m/],
    [/sorties? longues?|longues sorties/i, /sortie longue/],
    [/enchaînements/i, /juste après le vélo/],
  ];
  for (const b of blocks) if (b.split) for (const [claim, proof] of CLAIMS) if (claim.test(b.title) && !proof.test(b.focus ?? '')) say(b, `annonce « ${b.title.match(claim)![0]} » sans le prévoir`);
  // Après un arrêt : du facile en continu avant de remettre de l'intensité dans ce sport
  blocks.forEach((b, i) => {
    for (const [, sport] of (blocks[i - 1]?.focus ?? '').matchAll(/(Natation|Vélo|Course) : reprise en douceur/g)) {
      const now = b.focus?.match(new RegExp(`${sport} : (.*?)(?=\\. |\\.$|$)`))?.[1] ?? '';
      if (/seuil|VMA|allure d|efforts courts/.test(now)) say(b, `intensité (${sport}) juste après une reprise en douceur`);
    }
  });
  for (const b of blocks) {
    let total = 0;
    for (const [, sport, part] of (b.focus ?? '').matchAll(/(Natation|Vélo|Course) : ([^:]*?)(?=\. |\.$|$)/g)) {
      const long = part.match(/sortie longue de ([^,.]+)/)?.[1];
      if (!long) continue;
      const min = Math.max(...[...long.matchAll(/(\d+) ?h ?(\d+)?|(\d+) min/g)].map((m) => (m[3] ? +m[3] : +m[1] * 60 + +(m[2] ?? 0))));
      total += min;
      if (sport === 'Course' && min > (age < 18 ? 90 : 165)) say(b, `sortie longue à pied de ${min} min`);
      if (b.hours && min > Math.max(b.hours * 60 * 0.6, 45)) say(b, `sortie longue de ${min} min sur ${b.hours} h par semaine`);
    }
    if (b.hours && total > Math.max(b.hours * 60 * 0.8, 60)) say(b, `sorties longues de ${total} min au total sur ${b.hours} h`);
  }
  return [...new Set(out)];
}
