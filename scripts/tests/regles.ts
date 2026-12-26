// Les règles tirées des réponses jugées (défauts du grand coach), une par une, et les séances du club comprises.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyProposal, checkProposal, Proposal } from '../../src/lib/coach';
import { saveApiKey } from '../../src/lib/coachAccess';
import { clubPlanningText } from '../../src/lib/clubCoaching';
import { addDays, startOfWeek, todayISO } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { syncEpeak, toEpeakEvent } from '../../src/lib/epeak';
import { partage } from '../../src/lib/fusion';
import { capReadings, CapsLus, keepCaps, READ_CAPS, unreadCaps } from '../../src/lib/moteur/cap';
import { keepReadings, Lectures, READ, readings, understood, unread } from '../../src/lib/moteur/club';
import { proposalFaults, seasonFaults } from '../../src/lib/moteur/controle';
import { askEngine } from '../../src/lib/moteur/palier';
import { BLOCKING, hardness, isUnknown, RuleContext, weekProblems } from '../../src/lib/moteur/regles';
import { easeWeek, planSeason } from '../../src/lib/moteur/saison';
import { contextOf, planWeek, Window } from '../../src/lib/moteur/semaine';
import { SEMAINE_CLUB, VACANCES, withClubWeek } from '../../src/lib/semaineClub';
import type { Activity, AppData, ClubSlot, Session, Sport } from '../../src/lib/types';

const today = todayISO();
const mon = addDays(startOfWeek(today), 7);
const d = (n: number) => addDays(mon, n);
let n = 0;
const s = (day: number, x: Partial<Session> = {}): Session =>
  ({ id: `s${++n}`, date: d(day), startTime: '18:00', sport: 'run', title: 'Footing', description: '', durationMin: 45, intensity: 'easy', source: 'ai', status: 'planned', ...x }) as Session;
const EMPTY: Proposal = { summary: 'x', add: [], update: [], remove: [], goals: [] };
const c: RuleContext = { monday: mon, maxMin: 900, maxHard: 3, longestRunMin: 90, calm: [], banned: [], goals: [], young: false };
const broken = (xs: Session[], x: Partial<RuleContext> = {}) => weekProblems(xs, { ...c, ...x }).filter((p) => p.weight >= BLOCKING).map((p) => p.rule);
const soft = (xs: Session[], x: Partial<RuleContext> = {}) => weekProblems(xs, { ...c, ...x }).map((p) => p.rule);

const adult = { ...DEFAULT_DATA.profile, birthYear: +today.slice(0, 4) - 30, weeklyHoursMax: 8, vmaKmh: 15, ftpW: 200, swim400: '7:00' };
/** Semaines déjà faites, de la plus ancienne à la dernière : heures par semaine, en trois sorties */
const past = (hours: number[], sport: Sport = 'run'): Activity[] =>
  hours.flatMap((h, i) => [1, 3, 5].map((k) => ({ id: `a${i}-${k}`, date: addDays(startOfWeek(today), (i - hours.length) * 7 + k), sport, durationMin: (h * 60) / 3, name: 'x' }) as unknown as Activity));
const windows: Window[] = [0, 1, 2, 3, 4, 5, 6].map((x) => ({ date: d(x), from: x < 5 ? '18:00' : '08:00', to: x < 5 ? '20:30' : '12:30', pool: true }));
/** Réponse vide de la petite IA : « voilà une semaine » */
const RIEN = { suite: 'semaine', compris: 'x', reponse: '', lundis: [mon], creneaux: windows.map((x) => ({ date: x.date, de: x.from, a: x.to, piscine: true })), completer: false, plus_de_temps: false, sports: [], priorite: 'aucune', nombre: [], minutes_max: 0, fatigue: 'peu', jours_arret: 0, jours: [], interdits: [], libres: [], deplacer: [], retirer: [], modifier: [], decaler: 0, rattraper: [], enchainement: '', tests: [], a_cote: [], club_leger: false, courses: [], plan_semaines: 0, plan_heures: 0, mesures: { vma: 0, ftp: 0, nage400: '', poids: 0 }, disponibilites: '', retenir: '' };

test('tests : 48 h sans séance dure après, ni test ni course dure dans les deux jours avant, deux par semaine au plus', () => {
  const vma = s(2, { title: 'Test VMA, 6 minutes', intensity: 'hard' });
  assert.ok(broken([vma, s(4, { sport: 'bike', title: 'PMA', intensity: 'hard' })]).includes('test'));
  assert.ok(broken([s(0, { title: 'Seuil', intensity: 'hard' }), vma]).includes('test'));
  assert.ok(!broken([vma, s(5, { sport: 'bike', title: 'PMA', intensity: 'hard' })]).includes('test'));
  const three = [vma, s(5, { sport: 'bike', title: 'Test FTP, 20 minutes', intensity: 'hard' }), s(-1 + 1, { sport: 'swim', title: 'Test 400 m nage', intensity: 'hard' })];
  assert.ok(broken(three).includes('test'));
});

test('jamais trois jours durs de suite, et un jour sans rien par semaine', () => {
  const hard = (day: number, sport: Sport) => s(day, { sport, title: 'Dure', intensity: 'hard' });
  assert.ok(broken([hard(1, 'swim'), hard(2, 'bike'), hard(3, 'swim')]).includes('trois-durs'));
  // Une séance du club au contenu inconnu compte comme dure
  assert.ok(broken([s(1, { sport: 'swim', source: 'club', title: 'Natation club', intensity: undefined }), hard(2, 'bike'), hard(3, 'swim')]).includes('trois-durs'));
  assert.ok(broken([0, 1, 2, 3, 4, 5, 6].map((x) => s(x, { sport: x % 2 ? 'swim' : 'bike' }))).includes('repos'));
  assert.deepEqual(broken([0, 1, 2, 3, 4, 5].map((x) => s(x, { sport: x % 2 ? 'swim' : 'bike' }))), []);
});

test('semaine légère : les sorties longues baissent aussi', () => {
  const long = [s(6, { durationMin: 90 }), s(5, { sport: 'bike', durationMin: 180 })];
  const count = (light: boolean) => soft(long, { light, longestRideMin: 180 }).filter((r) => r === 'longue-legere').length;
  assert.deepEqual([count(false), count(true)], [0, 2]);
});

test('volume presque doublé : une seule séance dure, pas à pied si possible, et moins d’heures que la semaine de trop', () => {
  const data: AppData = { ...DEFAULT_DATA, profile: adult, goals: [{ id: 'g', name: '10 km', date: d(60), priority: 'A', targets: '' }], activities: past([3, 3, 3, 3, 3, 6]) };
  const ctx = contextOf(data, startOfWeek(today), today);
  assert.deepEqual([ctx.jumped, ctx.maxHard], [true, 1]);
  assert.ok(ctx.maxMin <= 3 * 60 * 1.2 + 5);
  assert.ok(soft([s(2, { title: 'Seuil', intensity: 'hard' })], { jumped: true }).includes('apres-bond'));
});

test('avant 18 ans : la course à pied ne monte pas de plus de 20 % d’une semaine à l’autre', () => {
  const week = [0, 2, 5].map((x) => s(x, { durationMin: 50 }));
  const over = (young: boolean) => soft(week, { young, runWeekMin: 120 }).includes('volume-course');
  assert.deepEqual([over(true), over(false)], [true, false]);
});

test('une semaine écrite par le grand coach est relue : ce qu’elle casse elle-même lui est rendu', () => {
  const data: AppData = { ...DEFAULT_DATA, profile: adult, sessions: [s(1, { title: 'Seuil', intensity: 'hard' }), s(4, { title: 'VMA', intensity: 'hard' }), s(5, { title: 'Côtes', intensity: 'hard' })] };
  const add = (day: number, intensity: Session['intensity']): Proposal => ({ ...EMPTY, add: [{ date: d(day), startTime: '12:00', sport: 'run', title: intensity === 'hard' ? 'VMA' : 'Footing', description: '', durationMin: 40, intensity, source: 'ai' }] as unknown as Proposal['add'] });
  const faults = proposalFaults(add(2, 'hard'), data);
  assert.match(faults[0], /deux séances dures de course/);
  assert.match(faults.at(-1)!, /version prudente sur la carte/);
  // Les deux dures de vendredi et samedi étaient déjà là : elles n'empêchent pas d'ajouter un footing
  assert.deepEqual(proposalFaults(add(0, 'easy'), data), []);
});

const lea: AppData = {
  ...DEFAULT_DATA,
  profile: adult,
  activities: ['swim', 'bike', 'run'].flatMap((x) => past([2, 2, 2, 2, 2, 2, 2, 2], x as Sport).map((a) => ({ ...a, id: x + a.id }))),
  goals: [{ id: 'g1', name: 'Triathlon M', date: addDays(startOfWeek(today), 160), priority: 'A', targets: '' }],
};
const own = (p: ReturnType<typeof planSeason>['season']) => Math.max(...p.blocks.map((b) => (b.split ?? []).filter((x) => x.sport !== 'strength').reduce((t, x) => t + x.coach, 0)));

test('plan de saison : pas plus de séances que de créneaux libres', () => {
  const places = { days: 3, sessions: 3 };
  assert.ok(own(planSeason(lea, { today }).season) > 3);
  const { season } = planSeason(lea, { today, places });
  assert.ok(own(season) <= 3);
  assert.deepEqual(seasonFaults(season, lea, { today, places }), []);
  assert.match(seasonFaults(planSeason(lea, { today }).season, lea, { today, places }).join(), /créneaux libres/);
});

test('semaine levée en route : le plan de saison le dit, sans deux semaines légères presque collées', () => {
  const { season } = planSeason(lea, { today });
  const data: AppData = { ...lea, season: { ...season, updatedAt: today, blocks: season.blocks.map((b, i) => ({ ...b, id: `b${i}` })) } as AppData['season'] };
  const easy = season.blocks.flatMap((b) => b.easyWeeks ?? []).sort()[0];
  const eased = easeWeek(data, addDays(easy, -14))!;
  const weeks = eased.blocks.flatMap((b) => b.easyWeeks ?? []);
  assert.ok(weeks.includes(addDays(easy, -14)) && !weeks.includes(easy));
  assert.match(eased.change!, /remplace la semaine légère/);
  const close = structuredClone(season);
  const block = close.blocks.find((b) => b.easyWeeks?.includes(easy))!;
  block.easyWeeks = [addDays(easy, -14), ...block.easyWeeks!];
  if (addDays(easy, -14) >= block.start) assert.match(seasonFaults(close, lea, { today }).join(), /une seule semaine de charge/);
});

// ---------- Séances du club ----------

// Textes inventés, écrits comme un coach de club
const PISTE = "Ech 20'\n3 x 6' zone 4 r=2'\n5' footing";
const slot = (day: number, x: Partial<ClubSlot>): ClubSlot => ({ date: d(day), startTime: '18:30', durationMin: 60, sport: 'run', title: 'Course club', ...x });
const club = (x: Partial<Session>) => s(1, { source: 'club', intensity: undefined, title: 'Course club', ...x });

test('mots-clés du club : le footing de la fin ne rend pas la séance facile', () => {
  assert.equal(hardness(club({ description: PISTE })), 'hard');
  assert.equal(hardness(club({ description: '2 x 6 x 300 m r=45s' })), 'hard');
  assert.equal(hardness(club({ description: '45 min de footing souple' })), 'easy');
  assert.ok(isUnknown(club({ description: 'RDV au parking' })));
});

test('contenu du club : lu une seule fois, gardé, et jamais cru quand il se contredit', async () => {
  await saveApiKey('sk-ant-essai');
  const data: AppData = { ...DEFAULT_DATA, profile: adult, sessions: [club({ description: PISTE })], clubPlanning: { past: [], slots: [slot(3, { sport: 'swim', title: 'Natation', description: '8 x 100 pull D2\'' })] } };
  const texts = unread(data, today);
  assert.equal(texts.length, 2);
  const read = (xs: object[]) => readings(texts, Lectures.parse({ seances: xs }));
  const ok = read([{ numero: 1, travail: 'seuil', effort: 'hard', coeur: "3 x 6' zone 4" }, { numero: 2, travail: 'technique', effort: 'easy', coeur: '12 x 100' }]);
  assert.deepEqual(ok[texts[0].key], { quality: 'seuil', intensity: 'hard', main: "3 x 6' zone 4" });
  assert.ok(!ok[texts[1].key].main); // un nombre que le coach n'a pas écrit
  // « facile » alors que le texte parle de zone 4 : dure quand même ; un travail d'un autre sport : rien
  const odd = read([{ numero: 1, travail: 'endurance', effort: 'easy', coeur: '' }, { numero: 2, travail: 'vma', effort: 'hard', coeur: '' }]);
  assert.equal(odd[texts[0].key].intensity, 'hard');
  assert.equal(read([{ numero: 1, travail: 'seuil', effort: 'moderate', coeur: '' }])[texts[0].key].intensity, 'hard');
  assert.deepEqual(odd[texts[1].key], {});
  const known = { ...data, clubReadings: keepReadings(undefined, ok) };
  assert.equal(unread(known, today).length, 0);
  assert.equal(hardness({ ...understood(known).sessions[0], description: 'RDV' }), 'hard');
  assert.ok(!('clubReadings' in partage(known)));

  // Dans une vraie demande : une lecture, puis la semaine ; ensuite plus aucune lecture
  let lectures = 0;
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const lit = JSON.parse(String(init.body)).system === READ;
    if (lit) lectures++;
    const out = lit ? { seances: [{ numero: 1, travail: 'seuil', effort: 'hard', coeur: '' }, { numero: 2, travail: 'technique', effort: 'moderate', coeur: '' }] } : RIEN;
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const withRun = { ...data, sessions: [...data.sessions, s(4)] };
  const r = await askEngine({ text: 'Allège ma semaine', data: withRun });
  assert.ok(r.done && r.readings);
  await askEngine({ text: 'Allège ma semaine', data: { ...withRun, clubReadings: keepReadings(undefined, r.readings!) } });
  assert.equal(lectures, 1);
});

test('créneaux du club : le moteur les propose à cocher, il ne les met jamais dans le calendrier', () => {
  const data: AppData = { ...DEFAULT_DATA, profile: adult, clubCoaching: { sports: ['swim'] } as unknown as AppData['clubCoaching'], goals: lea.goals, clubPlanning: { past: [], slots: [slot(1, { sport: 'swim', title: 'Natation', description: '10 x 100 pull' }), slot(3, { sport: 'swim', title: 'Natation', declined: true })] } };
  const r = planWeek(data, { monday: mon, windows, fill: true });
  assert.ok(r.ticks.every((x) => !x.slot.declined));
  assert.deepEqual(r.proposal.add.filter((x) => x.source === 'club'), []);
  assert.deepEqual(checkProposal(r.proposal, data), []);
  assert.ok(!applyProposal(data, r.proposal, () => `x${++n}`).sessions.some((x) => x.source === 'club'));
  const text = clubPlanningText(data);
  assert.match(text, /10 x 100 pull/);
  assert.match(text, /répondu non/);
});

test('sans Epeak : les créneaux habituels du club servent, Epeak reste prioritaire quand il est lu', () => {
  const data: AppData = { ...DEFAULT_DATA, profile: adult, goals: lea.goals, sessions: [], sync: { ...DEFAULT_DATA.sync } };
  // Un lundi à venir, sans vacances scolaires dans les trois semaines qui suivent
  let day = mon;
  while (VACANCES.some((v) => v.debut <= addDays(day, 21) && v.fin >= day)) day = addDays(day, 7);
  const full = withClubWeek(data, day);
  const slots = full.clubPlanning!.slots!;
  // Les 6h30 sont proposés comme les autres, sans mention de licence
  assert.equal(slots.filter((x) => x.startTime === '06:30' && x.date > day && x.date <= addDays(day, 14)).length, 4);
  assert.ok(!/licence|compétition/i.test(JSON.stringify(slots) + clubPlanningText(data)));
  assert.match(clubPlanningText(data, 'swim'), /chaque mercredi, 06:30 à 07:45 \| Natation, piscine Jean Bouin/);
  assert.doesNotMatch(clubPlanningText(data, 'swim'), /Frémur/);
  // Une semaine entière à venir, libre à toute heure
  const next = addDays(day, 7);
  const open = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ date: addDays(next, i), from: '06:00', to: '22:30', pool: true }));
  const r = planWeek(full, { monday: next, windows: open, fill: true });
  const club = r.proposal.add.filter((x) => x.source === 'club');
  assert.ok(club.some((x) => x.sport === 'swim'));
  assert.ok(club.every((x) => !x.description && slots.some((y) => y.date === x.date && y.startTime === x.startTime && y.title === x.title)));
  assert.deepEqual(r.ticks, []); // rien « à cocher sur Epeak »
  assert.match(r.notes.join(' '), /vérifie qu’ils ont bien lieu/);
  assert.deepEqual(checkProposal(r.proposal, data), []);
  // Libre de 6 h à 8 h : les nages de 6h30 du club d'abord, le coach n'en écrit pas à 6 h à côté
  const early = planWeek(full, { monday: next, windows: open.map((w) => ({ ...w, to: '08:00' })), fill: true }).proposal.add.filter((x) => x.sport === 'swim');
  assert.deepEqual(early.map((x) => `${x.source} ${x.startTime}`), ['club 06:30', 'club 06:30']);
  // Acceptées, elles sont dans le calendrier et ne sont pas proposées deux fois
  const after = applyProposal(data, r.proposal, () => `y${++n}`);
  assert.equal(withClubWeek(after, day).clubPlanning!.slots!.filter((x) => x.mine).length, club.length);
  // Piscine fermée : plus de natation ces jours-là, le reste continue
  const closed = withClubWeek({ ...data, semaineClub: { ...SEMAINE_CLUB, fermetures: [{ debut: next, fin: addDays(next, 6), sport: 'swim' }] } }, day).clubPlanning!.slots!.filter((x) => x.date >= next && x.date <= addDays(next, 6));
  assert.deepEqual([...new Set(closed.map((x) => x.sport))].sort(), ['bike', 'run', 'strength']);
  // Epeak lu : lui seul, même vide (vacances) ; lu il y a trois semaines : la semaine type revient
  const read = (days: number): AppData => ({ ...data, clubPlanning: { past: [], slots: [] }, sync: { ...data.sync, epeakLastSync: `${addDays(day, -days)}T12:00:00.000Z` } });
  assert.deepEqual(withClubWeek(read(1), day).clubPlanning!.slots, []);
  assert.doesNotMatch(clubPlanningText(read(1)), /habituels/);
  assert.ok(withClubWeek(read(21), day).clubPlanning!.slots!.length > 20);
  // Vacances scolaires : aucun créneau habituel, même si l'admin a changé la semaine ; Epeak lu garde la main
  const noel = (x: AppData) => withClubWeek(x, '2026-12-25').clubPlanning!.slots!.filter((s) => s.date <= '2027-01-04').map((s) => s.date);
  assert.deepEqual([...new Set(noel({ ...data, semaineClub: { ...SEMAINE_CLUB } }))], ['2027-01-04']);
  const lu = slot(0, { date: '2026-12-28', sport: 'swim', title: 'Natation' });
  assert.deepEqual(noel({ ...data, clubPlanning: { past: [], slots: [lu] }, sync: { ...data.sync, epeakLastSync: '2026-12-24T12:00:00.000Z' } }), ['2026-12-28']);
});

test('Epeak : durée lue dans le titre quand la fin manque, contenu d’un créneau « intéressé » lu sans entrer au calendrier', async () => {
  const start = new Date(`${d(1)}T06:30:00`).toISOString();
  assert.equal(toEpeakEvent({ eventId: 'e', title: 'Natation 7h15/8h30', startDate: start, endDate: start })!.durationMin, 75);
  const { default: store } = (await import('@react-native-async-storage/async-storage')) as unknown as { default: { setItem: (k: string, v: string) => Promise<void> } };
  await store.setItem('epeak-token', '{}');
  const event = (eventId: string, myStatus: string | null) => ({ eventId, myStatus, title: `Course ${eventId}`, sport: 'running', startDate: start, endDate: new Date(Date.parse(start) + 36e5).toISOString() });
  const asked: string[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const m = JSON.parse(String(init.body));
    const a = m.params?.arguments ?? {};
    const answers: Record<string, () => object> = {
      list_my_activities: () => ({ activities: a.startDate < new Date().toISOString().slice(0, 10) ? [] : [{ ...event('oui', null), status: 'participate' }, { ...event('peut-etre', null), status: 'interested' }] }),
      list_my_clubs: () => ({ clubs: [{ clubId: 'c' }] }),
      list_club_events: () => ({ events: [event('oui', 'participate'), event('peut-etre', 'interested'), event('rien', null)] }),
      get_activity: () => (asked.push(a.eventId), { activity: { description: `Contenu ${a.eventId}` } }),
    };
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'tools/call' ? { structuredContent: answers[m.params.name]() } : {} }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const after = (await syncEpeak(DEFAULT_DATA)).data(DEFAULT_DATA);
  assert.deepEqual(after.sessions.map((x) => x.epeakId), ['oui']);
  assert.deepEqual(after.clubPlanning!.slots!.map((x) => x.description), [undefined, 'Contenu peut-etre', undefined]);
  assert.ok(!asked.includes('rien')); // Epeak refuserait : il n'a pas répondu à ce créneau
});

test('cap du club : lu une fois, suivi dans la semaine et dans le plan, et la course passe devant', async () => {
  await saveApiKey('sk-ant-essai');
  const cap = { id: 1, auteur: 'Coach', texte: 'Peu d’intensité pour tout le monde, on accentue la natation', debut: today, fin: addDays(mon, 200), publie: `${today}T08:00:00Z` };
  const lu = CapsLus.parse({ caps: [{ numero: 1, facile: ['swim', 'bike', 'run', 'strength'], accent: ['swim', 'bike'], retrait: [], travail: [], autre: true }] });
  const read = capReadings([cap], lu);
  assert.deepEqual(read[cap.texte].more, ['swim']); // le vélo n'est pas nommé : écarté
  const at = (weeks: number, on = true): AppData => ({ ...DEFAULT_DATA, profile: { ...adult, vmaKmh: 15, ftpW: 220, swim400: '6:30', weeklyHoursMax: 8 }, activities: Array.from({ length: 40 }, (_, i) => ({ id: `a${i}`, date: addDays(mon, -2 - 2 * i), sport: (['swim', 'bike', 'run'] as const)[i % 3], durationMin: 70, name: 'x' })) as AppData['activities'], goals: [{ id: 'g', name: 'Triathlon S', date: addDays(mon, weeks * 7 + 6), priority: 'A', targets: '' }], ...(on ? { capClub: [cap], capReadings: read } : {}) });
  const hard = (d: AppData) => planWeek(d, { monday: mon, windows, fill: true }).proposal.add.filter((x) => x.intensity === 'hard').length;
  assert.ok(hard(at(12, false)) > 0);
  assert.equal(hard(at(12)), 0);
  assert.equal(hard(at(3)), hard(at(3, false))); // course proche : elle commande
  const text = (d: AppData) => planSeason(d).season.blocks.filter((b) => b.phase === 'foncier' || b.phase === 'developpement').map((b) => b.focus).join(' ');
  assert.match(text(at(20, false)), /VMA|seuil/);
  assert.doesNotMatch(text(at(20)), /VMA|seuil|efforts courts/);
  assert.match(planSeason(at(20)).notes.join(), /cap jusqu’au.*J’en tiens compte.*c’est elle qui commande/s);
  assert.deepEqual(seasonFaults(planSeason(at(20)).season, at(20)), []);
  assert.match(planSeason(at(20)).notes.join(), /pas tout traduire/);
  assert.deepEqual(unreadCaps(at(20), today), []);
  assert.deepEqual(keepCaps({ ...at(20), capClub: [] }, {}), {}); // cap retiré : oublié

  // Lecture impossible : dite à l'athlète, jamais passée sous silence
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const lit = JSON.parse(String(init.body)).system === READ_CAPS;
    const out = lit ? { caps: [] } : { ...RIEN, completer: true };
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const r = await askEngine({ text: 'Fais ma semaine', data: { ...at(12), capReadings: undefined } });
  assert.ok(r.done);
  assert.match(r.events.map((e) => (e.type === 'text' ? e.text : '')).join(), /pas réussi à lire le cap/);
});

test('juges : une dure ne suit pas une longue, le renfo des jambes a du recul, jamais de tempo le jour d’un long vélo', () => {
  const vma = s(1, { title: 'VMA 10 × 1 min', intensity: 'hard' });
  const ride = (day: number, x: Partial<Session> = {}) => s(day, { sport: 'bike', title: 'Sortie longue', durationMin: 150, ...x });
  const legs = (day: number, x: Partial<Session> = {}) => s(day, { sport: 'strength', title: 'Muscu jambes', durationMin: 30, intensity: 'moderate', libre: 'jambes', ...x });
  assert.ok(soft([ride(0), vma]).includes('lendemain') && !soft([ride(0, { durationMin: 90 }), vma]).includes('lendemain'));
  assert.ok(soft([ride(5), s(5, { title: 'Tempo 3 × 8 min', intensity: 'moderate' })]).includes('apres-long-velo'));
  assert.ok(!soft([ride(5), s(5, { title: 'Course après le vélo', durationMin: 20 })]).includes('apres-long-velo'));
  const weight = (xs: Session[]) => Math.max(0, ...weekProblems(xs, c).filter((p) => p.rule === 'renfo-avant-dur').map((p) => p.weight));
  assert.ok(weight([legs(0), { ...vma, startTime: '07:00' }]) > weight([legs(0, { startTime: '07:00' }), { ...vma, startTime: '19:00' }]));
  const runs = [1, 2, 3].map((x) => s(x));
  assert.ok(soft(runs, { older: true }).includes('trois-courses') && !soft(runs).includes('trois-courses'));
});
