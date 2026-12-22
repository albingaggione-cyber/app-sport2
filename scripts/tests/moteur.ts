// Le moteur d'entraînement : des cas réels du banc d'essai, puis des centaines de semaines tirées au hasard
// où aucune règle importante ne doit casser. Sans réseau : la petite IA est remplacée par une réponse écrite ici.
import assert from 'node:assert/strict';
import test from 'node:test';
import relais from '../../relay/index.js';
import { applyProposal, checkProposal } from '../../src/lib/coach';
import { saveApiKey } from '../../src/lib/coachAccess';
import { addDays, startOfWeek, todayISO } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { askEngine } from '../../src/lib/moteur/palier';
import { BLOCKING, hardness, weekProblems } from '../../src/lib/moteur/regles';
import { Order, planWeek, WeekPlan, Window } from '../../src/lib/moteur/semaine';
import type { AppData, ClubSlot, Goal, Session, Sport } from '../../src/lib/types';

const today = todayISO();
const mon = addDays(startOfWeek(today), 7);
const d = (n: number) => addDays(mon, n);
let n = 0;
const s = (day: number, x: Partial<Session>): Session =>
  ({ id: `s${++n}`, date: d(day), startTime: '18:00', sport: 'run', title: 'Séance', description: '', durationMin: 60, source: 'ai', status: 'planned', ...x }) as Session;
const w = (day: number, from: string, to: string, pool = false): Window => ({ date: d(day), from, to, pool });
const evenings = (pool = false) => [...[0, 1, 2, 3, 4].map((x) => w(x, '18:00', '20:30')), w(5, '08:00', '12:30', pool), w(6, '08:00', '12:30')];
const at = (r: WeekPlan, id: string) => r.week.find((x) => x.id === id);
const profile = { ...DEFAULT_DATA.profile, birthYear: +today.slice(0, 4) - 16, ftpW: 230, vmaKmh: 17.5, swim400: "5'45", weeklyHoursMax: 8 };
const goals: Goal[] = [{ id: 'g1', name: 'Class Tri', date: d(40), priority: 'A', targets: "400 m nage < 5'30, 3000 m < 10'30" }];

const club1 = s(1, { title: 'Course club', source: 'club', startTime: '18:30', durationMin: 75 });
const seuil = s(2, { title: 'Seuil', durationMin: 50, distanceKm: 9, intensity: 'hard', key: true, description: '3 × 8 min' });
const club2 = s(3, { sport: 'swim', title: 'Natation club', source: 'club', startTime: '19:00', durationMin: 75 });
const cotes = s(5, { title: 'Endurance + côtes', startTime: '10:00', durationMin: 50, intensity: 'moderate' });
const velo = s(6, { sport: 'bike', title: 'Sortie longue', startTime: '09:30', durationMin: 120, intensity: 'easy' });
const leo: AppData = { ...DEFAULT_DATA, profile, goals, sessions: [club1, seuil, club2, cotes, velo] };

const sound = (r: WeekPlan, data: AppData) => {
  const { add, update, remove } = r.proposal;
  if (add.length + update.length + remove.length) assert.deepEqual(checkProposal(r.proposal, data), []);
  for (const c of data.sessions.filter((x) => x.source !== 'ai')) assert.ok(!update.some((u) => u.id === c.id) && !remove.some((x) => x.id === c.id), 'séance du club ou perso modifiée');
};

test('fatigue et examens jeudi et vendredi : rien de dur la veille, la séance clé attend samedi', () => {
  const r = planWeek(leo, { monday: mon, windows: evenings(), keep: 0.8, calm: [d(3), d(4)] });
  sound(r, leo);
  assert.equal(at(r, seuil.id)?.date, d(5));
  assert.ok(r.week.filter((x) => x.source === 'ai' && x.date <= d(4)).every((x) => hardness(x) === 'easy'));
  assert.ok(r.week.reduce((t, x) => t + x.durationMin, 0) <= 320);
});

test('séance de mercredi mise samedi : déplacée comme demandé, la course du matin laisse la place', () => {
  const r = planWeek(leo, { monday: mon, windows: evenings(), off: [d(2)], move: [{ id: seuil.id, date: d(5), startTime: '15:00' }] });
  sound(r, leo);
  assert.deepEqual([at(r, seuil.id)?.date, at(r, seuil.id)?.startTime], [d(5), '15:00']);
  assert.notEqual(at(r, cotes.id)?.date, d(5));
});

test('déplacement impossible (créneau du club) : la séance ne bouge pas et l’athlète le sait', () => {
  const r = planWeek(leo, { monday: mon, windows: evenings(), move: [{ id: seuil.id, date: d(1), startTime: '18:45' }] });
  sound(r, leo);
  assert.equal(at(r, seuil.id)?.date, d(2));
  assert.match(r.notes.join(' '), /créneau est déjà pris/);
});

test('course interdite par le médecin : plus aucune course du coach, le club est prévenu, pas modifié', () => {
  const r = planWeek(leo, { monday: mon, windows: evenings(), banned: [{ sport: 'run', until: d(8) }] });
  sound(r, leo);
  assert.ok(!r.week.some((x) => x.source === 'ai' && x.sport === 'run'));
  assert.ok(r.week.filter((x) => x.source === 'ai').every((x) => x.id === velo.id || x.steps?.length));
  // La distance de la course ne reste pas sur le vélo qui la remplace
  assert.ok(r.proposal.update.every((u) => u.distanceKm! >= 20));
  assert.ok(!r.week.some((x) => x.id === club1.id));
  assert.match(r.notes.join(' '), /Course club.*préviens ton coach/);
});

test('le club lève le pied avant la course : le créneau du club qui convient passe avant une séance seul', () => {
  const slot: ClubSlot = { date: d(5), startTime: '08:00', durationMin: 90, sport: 'swim', title: 'Natation 8h' };
  const data: AppData = {
    ...leo,
    sessions: [{ ...club1, description: 'Corps : 2 x (6 x 300 m à 100 % VMA)' }, { ...club2, description: '12x50 éducatifs' }],
    clubPlanning: { slots: [slot], past: [{ eventId: 'e', date: d(-9), sport: 'swim', title: 'Natation 8h', description: '10x100 à allure 400 m' }] },
  };
  const r = planWeek(data, { monday: mon, windows: evenings(true), fill: true, clubEasy: true });
  sound(r, data);
  assert.deepEqual(r.ticks.map((x) => x.slot), [slot]);
  assert.ok(r.proposal.add.every((a) => a.sport !== 'swim' && a.intensity !== 'hard'));
});

test('cinq nages voulues, trois au club : deux en plus, faciles, avec la raison', () => {
  const swims = [2, 4, 5].map((x) => s(x, { sport: 'swim', source: 'club', startTime: '06:30', title: 'Natation club', durationMin: 75 }));
  const data: AppData = { ...leo, sessions: swims };
  const r = planWeek(data, { monday: mon, windows: [w(0, '13:00', '15:00', true), w(1, '13:00', '15:00', true)], only: ['swim'], want: { swim: 5 } });
  sound(r, data);
  assert.equal(r.proposal.add.length, 2);
  assert.ok(r.proposal.add.every((a) => a.sport === 'swim' && a.whyNotClub));
  assert.notEqual(r.proposal.add[0].title, r.proposal.add[1].title);
});

// SEMAINES=300 pour un contrôle plus long après avoir changé une règle ou un coût
const WEEKS = +(process.env.SEMAINES ?? 80);
test('semaines au hasard : construites puis bousculées, aucune règle importante ne casse', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const chance = (p: number) => rnd() < p;
  const CLUB: Partial<Session>[] = [
    { sport: 'swim', durationMin: 75, description: '' },
    { sport: 'swim', durationMin: 90, description: '10x100 à allure 400 m' },
    { sport: 'swim', durationMin: 90, description: '12x50 éducatifs' },
    { sport: 'run', durationMin: 75, description: '12 x 300 m VMA' },
    { sport: 'run', durationMin: 60, description: '' },
    { sport: 'bike', durationMin: 120, description: 'endurance souple' },
  ];
  const GOALS = ['Class Tri', 'Triathlon S', 'Triathlon M', 'Half de Vendée', 'Semi-marathon', 'Course du village'];
  for (let i = 0; i < WEEKS; i++) {
    const windows: Window[] = [0, 1, 2, 3, 4, 5, 6].filter(() => chance(0.7)).map((x) => (x < 5 ? pick([w(x, '12:00', '13:30', chance(0.5)), w(x, '18:00', '20:30', chance(0.3)), w(x, '06:00', '07:30')]) : w(x, '08:00', pick(['10:00', '12:30']), chance(0.5))));
    const data: AppData = {
      ...DEFAULT_DATA,
      profile: { ...profile, birthYear: +today.slice(0, 4) - pick([15, 17, 25, 40, 58]), vmaKmh: pick([0, 9.5, 12, 15, 18.5]), ftpW: pick([0, 120, 200, 310]), swim400: pick(['', '11:30', '8:00', '5:10']), weeklyHoursMax: pick([3, 5, 7, 9, 13]) },
      goals: [{ id: 'g', name: pick(GOALS), date: d(pick([3, 9, 20, 50, 120, 200])), priority: 'A', targets: '' }],
      sessions: [0, 1, 2, 3, 4, 5].filter(() => chance(0.4)).map((x) => s(x, { ...pick(CLUB), title: 'Club', source: 'club', startTime: pick(['06:30', '12:15', '19:00']) })),
    };
    const ctx = `semaine ${i}`;
    const free = (r: WeekPlan) => r.problems.filter((x) => x.weight >= BLOCKING).map((x) => x.text);
    const built = planWeek(data, { monday: mon, windows, fill: true });
    sound(built, data);
    assert.deepEqual(free(built), [], ctx);
    for (const a of built.proposal.add) {
      assert.ok(windows.some((x) => x.date === a.date && x.from <= a.startTime), `${ctx} : hors des disponibilités`);
      if (a.sport === 'bike') assert.ok(a.steps?.length, ctx);
    }
    if (!built.proposal.add.length) continue;

    let k = 0;
    const next = applyProposal(data, built.proposal, (p) => `${p}-${i}-${++k}`);
    const order: Order = { monday: mon, windows, ...pick<Partial<Order>>([{ keep: 0.8 }, { keep: 0.6 }, { calm: [d(3)] }, { off: [pick([0, 1, 2, 3, 4, 5, 6].map(d))] }, { banned: [{ sport: pick<Sport>(['run', 'bike']), until: d(9) }] }]) };
    const again = planWeek(next, order);
    sound(again, next);
    assert.deepEqual(free(again), [], `${ctx}, bousculée ${JSON.stringify({ ...order, windows: 0 })}`);
    if (order.off) assert.ok(!again.week.some((x) => x.source === 'ai' && x.date === order.off![0]), ctx);
  }
});

test('les règles jugent aussi une semaine écrite par une IA', () => {
  // Réponse de Haiku au banc d'essai du 20/12 : le seuil mis le même jour que les côtes
  const week = leo.sessions.map((x) => (x.id === seuil.id ? { ...x, date: d(5), startTime: '15:00' } : x));
  const bad = weekProblems(week, { monday: mon, maxMin: 480, maxHard: 3, longestRunMin: 0, calm: [], banned: [], goals: [], young: true });
  assert.ok(bad.some((x) => x.weight >= BLOCKING && /même jour/.test(x.text)));
});

/** Répond à la place de la petite IA ; renvoie les demandes reçues */
function petiteIA(commande: object, stop_reason = 'end_turn'): string[] {
  const recues: string[] = [];
  const texte = JSON.stringify({ suite: 'semaine', compris: 'Tu veux alléger la semaine.', lundi: mon, creneaux: evenings().map((x) => ({ date: x.date, de: x.from, a: x.to, piscine: false })), completer: false, sports: [], nombre: [], fatigue: 'aucune', calmes: [], impossibles: [], interdits: [], deplacer: [], club_leger: false, ...commande });
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    recues.push(String(init.body));
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: texte }], stop_reason, usage: { input_tokens: 2500, output_tokens: 900 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return recues;
}

test('petite IA : elle remplit la commande, le moteur fait la même semaine qu’avec une commande écrite à la main', async () => {
  await saveApiKey('sk-ant-essai');
  const recues = petiteIA({ fatigue: 'un peu', calmes: [d(3), d(4)] });
  const r = await askEngine('Je suis crevé, examens jeudi et vendredi, allège un peu', leo);
  assert.deepEqual(r.plan?.proposal, planWeek(leo, { monday: mon, windows: evenings(), keep: 0.8, calm: [d(3), d(4)] }).proposal);
  assert.ok(r.usage.costUsd > 0 && r.usage.costUsd < 0.001);
  assert.ok(recues[0].includes(`id=${seuil.id}`) && !recues[0].includes(`id=${club1.id}`)); // elle ne peut pas désigner une séance du club
  const kv = new Map<string, string>();
  const env = { CODES: '{"c-1":{"nom":"Léa"}}', ANTHROPIC_API_KEY: 'k', SPEND: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) } };
  const relayee = await relais.fetch(new Request('https://r.example/v1/messages', { method: 'POST', headers: { 'x-api-key': 'c-1' }, body: recues[0] }), env, { waitUntil: () => {} });
  assert.equal(relayee.status, 200, await relayee.clone().text());
});

test('petite IA : « ajoute une nage » compte les séances déjà prévues', async () => {
  petiteIA({ nombre: [{ sport: 'swim', seances: 1, en_plus: true }], sports: ['swim'], creneaux: [{ date: d(0), de: '13h', a: '15h', piscine: true }] });
  const r = await askEngine('Ajoute-moi une natation lundi entre 13 h et 15 h', leo);
  assert.deepEqual(r.plan?.proposal.add.map((x) => [x.sport, x.date]), [['swim', d(0)]]);
});

test('petite IA : la santé part au grand coach sans appel, avec ou sans accents', async () => {
  const recues = petiteIA({ fatigue: 'un peu' });
  for (const t of ["J'ai mal au genou", 'Le médecin m’interdit de courir', 'le medecin a dit repos', 'Je suis malade, allège', 'ma cheville me fait mal']) assert.equal((await askEngine(t, leo)).plan, null, t);
  assert.equal(recues.length, 0);
  assert.ok((await askEngine("J'ai mal dormi, allège un peu", leo)).plan);
});

test('petite IA : une commande impossible ou douteuse part au grand coach, jamais corrigée au hasard', async () => {
  const move = (x: object) => ({ deplacer: [{ id: seuil.id, date: d(5), heure: '15:00', ...x }] });
  petiteIA(move({}));
  assert.ok((await askEngine('Mets mon seuil samedi à 15 h', leo)).plan);
  for (const [cas, commande] of Object.entries({
    'passe la main': { suite: 'coach', fatigue: 'un peu' },
    'rien de demandé': {},
    'séance du club déplacée': move({ id: club1.id }),
    'séance inventée': move({ id: 'x' }),
    'hors de la semaine': move({ date: d(9) }),
    'date inventée': { calmes: ['2027-02-30'] },
    'pas un lundi': { lundi: d(1), fatigue: 'un peu' },
    'heure illisible': { ...move({}), creneaux: [{ date: d(0), de: 'soir', a: '20:00', piscine: false }] },
    'compléter sans disponibilités': { completer: true, creneaux: [] },
    '40 séances': { nombre: [{ sport: 'run', seances: 40, en_plus: false }] },
    'créneau déjà pris par le club': move({ date: d(1), heure: '18:45' }),
  })) {
    petiteIA(commande);
    const r = await askEngine('Change ma semaine', leo);
    assert.equal(r.plan, null, cas);
    assert.ok(r.usage.costUsd > 0, cas); // payé, donc compté
  }
  petiteIA({ fatigue: 'un peu' }, 'refusal');
  assert.equal((await askEngine('Allège', leo)).plan, null);
  globalThis.fetch = (async () => new Response('{}', { status: 400 })) as typeof fetch;
  assert.equal((await askEngine('Allège', leo)).plan, null);
});
