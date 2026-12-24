// L'harmonie entre les disciplines : séances libres, zones à épargner, débutants, plan de saison suivi, affûtage, enchaînements.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyProposal, checkProposal } from '../../src/lib/coach';
import { addDays, daysBetween, startOfWeek, todayISO } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { examsOf, hardLimit, levelOf, loadWeek, overload } from '../../src/lib/moteur/besoins';
import { BLOCKING, hardness, weekProblems } from '../../src/lib/moteur/regles';
import { planSeason } from '../../src/lib/moteur/saison';
import { contextOf, longFrom, Order, planWeek, WeekPlan, Window } from '../../src/lib/moteur/semaine';
import type { Activity, AppData, SeasonBlock, Session, Sport } from '../../src/lib/types';

const today = todayISO();
const mon = addDays(startOfWeek(today), 7);
const d = (n: number) => addDays(mon, n);
let n = 0;
const s = (day: number, x: Partial<Session> = {}): Session =>
  ({ id: `s${++n}`, date: d(day), startTime: '18:00', sport: 'run', title: 'Footing', description: '', durationMin: 45, intensity: 'easy', source: 'ai', status: 'planned', ...x }) as Session;
const windows: Window[] = [0, 1, 2, 3, 4, 5, 6].map((x) => ({ date: d(x), from: x < 5 ? '18:00' : '08:00', to: x < 5 ? '20:30' : '12:30', pool: true }));
const adult = { ...DEFAULT_DATA.profile, category: 'Pratique régulière', birthYear: +today.slice(0, 4) - 35, weeklyHoursMax: 8, vmaKmh: 14, ftpW: 220, swim400: '7:30' };
/** `weeks` semaines faites, ces séances-là chaque semaine : [jour, sport, minutes] */
const past = (weeks: number, plan: [number, Sport, number][], from = mon): Activity[] =>
  Array.from({ length: weeks }, (_, w) => plan.map(([day, sport, min], i) => ({ id: `a${w}-${i}`, date: addDays(from, day - 7 * (w + 1)), startTime: '18:00', sport, name: 'x', durationMin: min }) as Activity)).flat();
const regular = past(12, [[1, 'run', 50], [2, 'swim', 60], [3, 'bike', 60], [5, 'bike', 110], [6, 'run', 65]]);
const base: AppData = { ...DEFAULT_DATA, profile: adult, activities: regular, goals: [{ id: 'g', name: 'Triathlon M', date: d(80), priority: 'A', targets: '' }] };
const libre = (r: WeekPlan) => r.week.filter((x) => x.libre);
const sound = (r: WeekPlan, data: AppData) => {
  const p = r.proposal;
  if (p.add.length + p.update.length + p.remove.length) assert.deepEqual(checkProposal(p, data), []);
  assert.deepEqual(r.problems.filter((x) => x.weight >= BLOCKING && !x.known).map((x) => x.text), []);
};

const swim = s(1, { sport: 'swim', title: 'Technique', durationMin: 60 });
const run = s(2, { title: 'Seuil 3 × 8 min', durationMin: 55, intensity: 'hard', key: true });
const legs = s(3, { sport: 'strength', title: 'Muscu jambes', durationMin: 30, intensity: 'moderate', libre: 'jambes' });
const ride = s(6, { sport: 'bike', title: 'Sortie longue', startTime: '09:00', durationMin: 120, steps: [{ min: 120, pct: 65 }] as Session['steps'] });
const hurt: AppData = { ...base, sessions: [swim, run, legs, ride] };
const spare: Order['spare'] = [{ zone: 'jambes', until: d(6) }];

test('cas réel : cuisse à épargner, muscu du haut faite par lui, vélo de dimanche retiré', () => {
  const r = planWeek(hurt, { monday: mon, windows, spare, remove: [ride.id], own: [{ sport: 'strength', theme: undefined }, { sport: 'strength' }, { sport: 'strength' }] });
  sound(r, hurt);
  assert.ok(!r.week.some((x) => x.sport === 'run' || x.sport === 'bike'));
  assert.equal(libre(r).filter((x) => x.id.startsWith('nouvelle')).length, 3);
  assert.ok(libre(r).every((x) => x.libre === 'haut' || x.libre === 'gainage'));
  assert.ok(r.week.some((x) => x.id === swim.id));
  // Jamais le haut deux jours de suite, et un jour sans rien
  const up = libre(r).filter((x) => x.libre === 'haut').map((x) => x.date).sort();
  assert.ok(up.every((x, i) => !i || daysBetween(up[i - 1], x) >= 2), up.join());
  assert.ok(new Set(r.week.map((x) => x.date)).size < 7);
  assert.match(r.notes.join(' '), /jambes jusqu'au/);
});

test('séances libres : le jour, l’heure et le thème donnés sont respectés, même hors des créneaux connus', () => {
  const r = planWeek(base, { monday: mon, windows: [], own: [{ sport: 'strength', zone: 'haut', theme: 'Pectoraux', date: d(0), min: 60 }, { sport: 'strength', zone: 'haut', theme: 'Dos', date: d(2), startTime: '12:15' }, { sport: 'other', theme: 'Escalade', date: d(4), startTime: '19:00', min: 90 }] });
  sound(r, base);
  assert.deepEqual(r.proposal.add.map((x) => [x.date, x.title.includes('Pectoraux') || x.title.includes('Dos') || x.title === 'Escalade', x.source]).sort(), [[d(0), true, 'ai'], [d(2), true, 'ai'], [d(4), true, 'perso']]);
  assert.equal(r.proposal.add.find((x) => x.date === d(2))!.startTime, '12:15');
  assert.ok(r.proposal.add.filter((x) => x.sport === 'strength').every((x) => x.libre === 'haut' && !x.renfo));
  // Elle reste dans le calendrier avec son champ libre
  let k = 0;
  assert.equal(applyProposal(base, r.proposal, () => `n${++k}`).sessions.filter((x) => x.libre === 'haut').length, 2);
});

test('une séance libre posée sur la zone à épargner n’est pas écrite, et on le dit', () => {
  const r = planWeek(base, { monday: mon, windows, spare, own: [{ sport: 'bike', theme: 'Vélo libre', date: d(2) }] });
  assert.equal(r.proposal.add.length, 0);
  assert.match(r.notes.join(' '), /Vélo libre.*pas de place/);
});

test('renfo guidé rendu libre, puis autre forme, puis à la maison', () => {
  const guided = planWeek({ ...base, renfoSettings: { clubGym: false, clubGymDay: 1, clubGymFrom: '18:00', clubGymTo: '20:00', outsideGym: true, outsideGymDays: [1, 2, 3, 4, 5], homeEquip: [], clubCrossfit: false } }, { monday: mon, windows, only: ['strength'], want: { strength: 1 } });
  const one = { ...guided.week.find((x) => x.sport === 'strength')!, id: 'renfo' };
  const data: AppData = { ...base, sessions: [one] };
  const free = planWeek(data, { monday: mon, windows, edit: [{ id: 'renfo', libre: true }] });
  sound(free, data);
  assert.ok(free.week[0].libre && !free.week[0].renfo);
  assert.ok(free.proposal.update[0].libre);
  const home = planWeek(data, { monday: mon, windows, edit: [{ id: 'renfo', indoor: true }] });
  assert.ok(!/ventilateur/.test(home.week[0].description));
  const vma = s(1, { title: 'VMA 10 × 1 min', durationMin: 55, intensity: 'hard' });
  const other = planWeek({ ...base, sessions: [vma] }, { monday: mon, windows, edit: [{ id: vma.id, vary: true }] });
  assert.notEqual(other.week[0].title, vma.title);
  assert.equal(hardness(other.week[0]), 'hard');
});

test('débutant sans aucun passé : rien de dur, rien de long, et un niveau qui monte par sport', () => {
  const rookie: AppData = { ...DEFAULT_DATA, profile: { ...adult, category: 'Je découvre le triathlon', vmaKmh: 0, ftpW: 0, swim400: '', weeklyHoursMax: 4 }, goals: [{ id: 'g', name: 'Triathlon S', date: d(100), priority: 'A', targets: '' }] };
  const r = planWeek(rookie, { monday: mon, windows, fill: true });
  sound(r, rookie);
  assert.ok(r.week.length >= 2);
  assert.ok(r.week.every((x) => hardness(x) !== 'hard'), r.week.map((x) => x.title).join());
  assert.ok(r.week.filter((x) => x.sport === 'run').every((x) => x.durationMin <= 40));
  assert.ok(r.week.reduce((t, x) => t + x.durationMin, 0) <= 150);
  assert.equal(levelOf(rookie, 'run', mon), 0);
  const later = { ...rookie, activities: past(10, [[1, 'run', 40], [4, 'run', 40]]) };
  assert.deepEqual([levelOf(later, 'run', mon), levelOf(later, 'swim', mon)], [1, 0]);
  assert.equal(hardLimit(later, mon, { light: false, jump: false, phase: 'developpement', weekly: 3 }), 1);
  // Un coureur confirmé qui découvre la nage
  const runner: AppData = { ...base, profile: { ...adult, swim400: '' }, activities: past(12, [[1, 'run', 50], [3, 'run', 50], [6, 'run', 80]]) };
  assert.deepEqual([levelOf(runner, 'run', mon), levelOf(runner, 'swim', mon)], [2, 0]);
});

test('16 ans : deux séances dures au plus ; petit volume qui grandit : pas d’alerte de surcharge', () => {
  const teen = { ...base, profile: { ...adult, birthYear: +today.slice(0, 4) - 16 } };
  assert.equal(contextOf(teen, mon, today).maxHard, 2);
  const small: AppData = { ...base, activities: [...past(1, [[1, 'run', 40], [4, 'run', 35]]), ...past(5, [[6, 'run', 20]], addDays(mon, -7)).map((a) => ({ ...a, id: `b${a.id}` }))] };
  assert.equal(overload(small, mon), null);
});

const season = (data: AppData): AppData => {
  const plan = planSeason(data, { today: mon }).season;
  return { ...data, season: { ...plan, updatedAt: today, blocks: plan.blocks.map((b, i) => ({ ...b, id: `b${i}` })) } as AppData['season'] };
};
const week = (data: AppData, monday: string) => planWeek(data, { monday, today: monday, fill: true, windows: windows.map((w) => ({ ...w, date: addDays(w.date, daysBetween(mon, monday)) })) });
const total = (r: WeekPlan) => r.week.reduce((t, x) => t + x.durationMin, 0);

test('la semaine suit le plan de saison : heures, sortie longue, tests, enchaînement, affûtage', () => {
  const data = season(base);
  const blocks = data.season!.blocks;
  // Chaque semaine est construite comme si les précédentes avaient été suivies
  const then = (monday: string): AppData => ({ ...data, activities: past(12, [[1, 'run', 55], [2, 'swim', 60], [3, 'bike', 60], [4, 'swim', 60], [5, 'bike', 140], [6, 'run', 75]], monday) });
  for (const b of blocks) {
    const r = week(then(b.start), b.start);
    sound(r, then(b.start));
    // Affûtage de deux semaines : la première est au-dessus de la moyenne écrite, la seconde bien en dessous
    assert.ok(total(r) <= b.hours! * 60 * (b.phase === 'affutage' ? 1.35 : 1.1) + 5, `${b.title} : ${total(r)} min pour ${b.hours} h`);
  }
  const dev = blocks.find((b) => b.phase === 'developpement')!;
  const long = longFrom(dev, 'bike', dev.start)!;
  assert.ok(long >= 90);
  assert.ok(Math.max(...week(then(dev.start), dev.start).week.filter((x) => x.sport === 'bike').map((x) => x.durationMin)) >= long * 0.8);
  const exam = examsOf(blocks, data.goals, ['swim', 'bike', 'run'])[0];
  if (exam) assert.equal(week(then(exam.monday), exam.monday).week.filter((x) => /^Test/.test(x.title)).length, exam.sports.length);
  const race = blocks.find((b) => b.phase === 'specifique')!;
  const brick = week(then(race.start), race.start).week;
  const after = brick.find((x) => x.title === 'Course après le vélo');
  assert.ok(after && brick.some((x) => x.sport === 'bike' && x.date === after.date && x.startTime < after.startTime));
  const last = startOfWeek(data.goals[0].date);
  const peak = Math.max(...blocks.map((b) => b.hours!)) * 60;
  const taper = week(then(last), last);
  assert.ok(total(taper) <= peak * 0.6 && total(taper) >= peak * 0.3, `${total(taper)} sur ${peak}`);
  assert.ok(taper.week.some((x) => hardness(x) === 'hard'), 'l’intensité reste');
  assert.ok(taper.week.filter((x) => daysBetween(x.date, data.goals[0].date) === 1).every((x) => x.durationMin <= 45 && hardness(x) !== 'hard'));
});

test('la progression ne repart pas à zéro entre deux blocs de même phase', () => {
  const b = (i: number, phase: SeasonBlock['phase'], easy?: number): SeasonBlock => ({ id: `${i}`, start: d(i * 7), end: d(i * 7 + 20), phase, title: 'x', focus: '', ...(easy !== undefined ? { easyWeeks: [d(easy * 7)] } : {}) });
  const data = { season: { blocks: [b(0, 'foncier', 2), b(3, 'foncier'), b(6, 'developpement')] } as AppData['season'] };
  assert.deepEqual([0, 1, 3, 4, 6].map((w) => loadWeek(data, d(w * 7))), [0, 1, 2, 3, 0]);
});

test('le club dur du lendemain, un vélo de cinq heures, la veille d’une course : les règles le voient', () => {
  const c = { ...contextOf(base, mon, today), maxMin: 0 };
  const rules = (xs: Session[]) => weekProblems(xs, c).filter((x) => x.weight >= 30).map((x) => x.rule);
  assert.ok(rules([s(2, { sport: 'bike', title: 'PMA', intensity: 'hard' }), s(3, { source: 'club', title: 'VMA club', intensity: 'hard' })]).includes('jambes'));
  assert.ok(rules([s(5, { sport: 'bike', title: 'Sortie longue', durationMin: 300 })]).includes('long-velo'));
  const race = { ...c, goals: [{ id: 'g', name: 'Course', date: d(6), priority: 'A' as const, targets: '' }] };
  assert.ok(weekProblems([s(5, { durationMin: 45 })], race).some((x) => x.rule === 'avant-course' && x.weight >= BLOCKING));
});

test('une durée raccourcie qui ne tient pas n’est pas appelée « trop d’un coup »', () => {
  const v = s(5, { sport: 'bike', title: 'Sortie longue', startTime: '09:00', durationMin: 120, steps: [{ min: 120, pct: 65 }] as Session['steps'] });
  const r = planWeek({ ...base, sessions: [v] }, { monday: mon, windows, edit: [{ id: v.id, min: 20 }] });
  assert.ok(!/trop d'un coup|dans -/.test(r.notes.join(' ')), r.notes.join(' '));
});

/** Semaines enchaînées, chacune faite telle qu'écrite */
const live = (data: AppData, weeks: number, start = mon) => {
  const out: Session[][] = [];
  for (let i = 0; i < weeks; i++) {
    const monday = addDays(start, 7 * i);
    const r = planWeek(data, { monday, windows: windows.map((w) => ({ ...w, date: addDays(monday, daysBetween(mon, w.date)) })), fill: true, today: monday });
    out.push(r.week);
    data = { ...data, sessions: [...data.sessions, ...r.proposal.add.map((x, j) => ({ ...x, id: `live${i}-${j}`, status: 'done' as const }))] as Session[] };
  }
  return { out, data };
};

test('juges : le débutant allonge vraiment sa nage, sans doubler son volume', () => {
  const start: AppData = { ...base, activities: [], profile: { ...adult, category: 'Je découvre le triathlon', swim400: '', vmaKmh: 0, ftpW: 0, weeklyHoursMax: 4 }, goals: [{ id: 'g', name: 'Triathlon S', date: addDays(mon, 82), priority: 'A', targets: '' }] };
  const { out } = live(start, 9);
  const nages = out.map((w) => w.filter((x) => x.sport === 'swim'));
  const longs = nages.flat().filter((x) => /^Nage longue/.test(x.title)).map((x) => +/(\d+) m/.exec(x.title)![1]);
  assert.ok(longs.length >= 3 && longs[longs.length - 1] >= 150 && longs.every((m, i) => !i || m >= longs[i - 1] && m <= longs[i - 1] * 2), longs.join());
  const min = nages.map((w) => w.reduce((t, x) => t + x.durationMin, 0));
  assert.ok(min.every((m, i) => i < 3 || m <= Math.max(...min.slice(0, i)) + 45), min.join());
});

test('juges : affûtage de deux semaines, d’abord un peu moins, puis nettement moins', () => {
  const data = season(base);
  const taper = data.season!.blocks.find((b) => b.phase === 'affutage')!;
  assert.equal(daysBetween(taper.start, taper.end) + 1, 14);
  const at = (monday: string) => total(week({ ...data, activities: past(12, [[1, 'run', 55], [2, 'swim', 60], [3, 'bike', 60], [4, 'swim', 60], [5, 'bike', 140], [6, 'run', 75]], monday) }, monday));
  const [peak, first, last] = [450, at(taper.start), at(addDays(taper.start, 7))];
  assert.ok(first < peak * 0.8 && first > peak * 0.5 && last < first * 0.75, `${first}, ${last}`);
});
