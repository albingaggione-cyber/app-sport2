// Le plan de saison face au contrôleur : des profils tirés au hasard (PROFILS=5000 pour insister), et des plans
// abîmés exprès pour vérifier que le contrôleur les refuse. Sans réseau.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, formatShort, startOfWeek, todayISO } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { planSeason, SeasonOrder } from '../../src/lib/moteur/saison';
import { checkProposal, sendToCoach } from '../../src/lib/coach';
import { saveApiKey } from '../../src/lib/coachAccess';
import { formatOf } from '../../src/lib/moteur/besoins';
import { noteFaults, proposalFaults, seasonFaults } from '../../src/lib/moteur/controle';
import { hills, Reperage, scouted, worthSearch } from '../../src/lib/moteur/course';
import { askEngine, boasts, strays } from '../../src/lib/moteur/palier';
import type { AppData, Goal, Sport } from '../../src/lib/types';

const today = todayISO();

/** Hasard rejouable : le même numéro redonne le même athlète */
function dice(seed: number) {
  let a = seed * 2654435761;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (from: number, to: number) => from + Math.floor(next() * (to - from + 1)), pick: <T>(x: readonly T[]) => x[Math.floor(next() * x.length)], chance: (p: number) => next() < p };
}

const RACES = ['Class Tri', 'Triathlon S', 'Triathlon M de Saumur', 'Triathlon L', 'Half de Nantes', 'Ironman de Nice', 'Duathlon S', '10 km d’Angers', 'Semi-marathon', 'Marathon de Nantes', 'Cyclosportive', 'Trail du lac', 'Course mystère'];
const SPORTS: Sport[] = ['swim', 'bike', 'run', 'strength'];

export function athlete(seed: number): { data: AppData; order: SeasonOrder } {
  const r = dice(seed);
  // Pas seulement un lundi : le plan se demande n'importe quel jour
  const day = addDays(today, r.int(0, 6));
  const weekly = r.int(1, 14);
  const active = r.pick([0, 1, 3, 6, 10, 12]);
  const activities: AppData['activities'] = [];
  for (let w = 1; w <= active; w++) {
    if (r.chance(0.15)) continue;
    const hours = weekly * (0.5 + r.next()) * (w <= 2 && r.chance(0.1) ? 2 : 1);
    const n = Math.max(1, Math.round(hours / 1.2));
    for (let i = 0; i < n; i++) activities.push({ id: `a${w}-${i}`, date: addDays(startOfWeek(day), -7 * w + (i % 7)), sport: r.pick(['swim', 'bike', 'run', 'run'] as const), durationMin: Math.round((hours * 60) / n), name: 'x' } as AppData['activities'][number]);
  }
  const goals: Goal[] = Array.from({ length: r.pick([0, 1, 1, 1, 2, 2, 3, 5]) }, (_, i) => ({ id: `g${i}`, name: r.pick(RACES), date: addDays(day, r.int(3, 400)), priority: r.pick(['A', 'A', 'B', 'C'] as const), targets: '' }));
  const sessions = r.chance(0.5) ? [1, 3].map((x) => ({ id: `c${x}`, date: addDays(startOfWeek(day), 7 + x), startTime: '19:00', sport: r.pick(['swim', 'run'] as const), title: 'Club', description: '', durationMin: 75, source: 'club' as const, status: 'planned' as const })) : [];
  const data = {
    ...DEFAULT_DATA,
    profile: { ...DEFAULT_DATA.profile, birthYear: r.chance(0.1) ? 0 : +day.slice(0, 4) - r.int(13, 72), weeklyHoursMax: r.chance(0.1) ? 0 : r.int(2, 18), vmaKmh: r.chance(0.7) ? r.int(9, 20) : 0, ftpW: r.chance(0.6) ? r.int(120, 340) : 0, swim400: r.chance(0.6) ? `${r.int(5, 11)}:${r.int(10, 59)}` : '' },
    activities,
    goals,
    sessions,
  } as AppData;
  const order: SeasonOrder = {
    today: day,
    ...(r.chance(0.3) ? { weeks: r.int(3, 40) } : {}),
    ...(r.chance(0.2) ? { hours: r.int(2, 16) } : {}),
    ...(r.chance(0.15) ? { without: [r.pick(SPORTS)] } : {}),
    ...(r.chance(0.2) ? { banned: [{ sport: r.pick(SPORTS), until: addDays(day, r.int(14, 120)) }] } : {}),
    ...(r.chance(0.3) ? { pace: r.pick(['prudent', 'ambitieux'] as const) } : {}),
    ...(r.chance(0.3) ? { accent: r.pick(SPORTS) } : {}),
  };
  // Un cap du club, parfois à contre-pied de la course
  if (r.chance(0.4)) {
    const some = () => SPORTS.filter(() => r.chance(0.35));
    const debut = addDays(day, r.int(-20, 60));
    data.capClub = [{ id: 1, auteur: 'Coach', texte: 'cap', debut, fin: addDays(debut, r.int(6, 150)), publie: debut }];
    data.capReadings = { cap: { easy: r.chance(0.3) ? SPORTS : some(), more: some(), less: some(), work: [r.pick(['endurance', 'long', 'vma', 'cotes', 'technique', 'renfo'] as const)] } };
  }
  // Un plan refait en cours de route
  if (r.chance(0.3)) {
    const old = planSeason(data, { today: addDays(day, -7 * r.int(1, 10)) });
    data.season = { ...old.season, blocks: old.season.blocks.map((b, i) => ({ ...b, id: `b${i}` })), updatedAt: day } as AppData['season'];
  }
  return { data, order };
}

test('plans de saison au hasard : le contrôleur ne trouve rien à redire', () => {
  const count = +(process.env.PROFILS ?? 500);
  const seen = new Map<string, { n: number; seeds: number[]; text: string }>();
  let shown = 0;
  for (let seed = 1; seed <= count; seed++) {
    const { data, order } = athlete(seed);
    const { season, delicate, notes } = planSeason(data, order);
    // Cas délicat : ce plan n'est jamais montré, le grand coach s'en charge
    if (delicate.length) continue;
    shown++;
    for (const f of [...seasonFaults(season, data, order), ...noteFaults(notes, season)]) {
      const key = f.replace(/« [^»]+ »/g, '«»').replace(/[\d-]+(?:\.\d+)?/g, '#');
      const x = seen.get(key) ?? { n: 0, seeds: [], text: f };
      seen.set(key, { ...x, n: x.n + 1, seeds: [...x.seeds, seed].slice(0, 5) });
    }
  }
  console.log(`${shown} plans montrés sur ${count}`);
  assert.deepEqual([...seen.values()].sort((a, b) => b.n - a.n), []);
});

const course = (name: string, days: number, x: Partial<Goal> = {}): Goal => ({ id: 'g1', name, date: addDays(startOfWeek(today), days), priority: 'A', targets: '', ...x });
const lea: AppData = {
  ...DEFAULT_DATA,
  profile: { ...DEFAULT_DATA.profile, birthYear: +today.slice(0, 4) - 34, weeklyHoursMax: 8, vmaKmh: 15, ftpW: 190, swim400: '7:40' },
  activities: Array.from({ length: 48 }, (_, i) => ({ id: `a${i}`, date: addDays(startOfWeek(today), -1 - Math.floor(i / 4) * 7 - (i % 4)), sport: (['swim', 'bike', 'run', 'run'] as const)[i % 4], durationMin: 75, name: 'x' })) as AppData['activities'],
  goals: [course('Triathlon M de Saumur', 160)],
};

test('le contrôleur refuse chaque sorte de plan abîmé', () => {
  const good = planSeason(lea, { today }).season;
  assert.deepEqual(seasonFaults(good, lea, { today }), []);
  type Plan = typeof good;
  const load = (p: Plan) => p.blocks.filter((b) => ['foncier', 'developpement', 'specifique'].includes(b.phase));
  const cases: [string, RegExp, (p: Plan) => void][] = [
    ['trou', /trou ou chevauchement/, (p) => void (p.blocks[1].start = addDays(p.blocks[1].start, 7))],
    ['course hors du plan', /n’est pas dans le plan/, (p) => void p.blocks.pop()],
    ['course sans affûtage', /sans affûtage/, (p) => void (p.blocks.at(-1)!.phase = 'specifique')],
    ['trop d’heures', /8 h sont possibles/, (p) => void (load(p)[1].hours = 12)],
    ['volume qui bondit', /le volume saute/, (p) => void ((load(p)[0].hours = 3), (load(p)[1].hours = 7))],
    ['départ trop fort', /commence à 8 h/, (p) => void (load(p)[0].hours = 8)],
    ['aucune semaine légère', /sans semaine légère/, (p) => p.blocks.forEach((b) => void (b.easyWeeks = []))],
    ['affûtage sans baisse', /l’affûtage garde/, (p) => void (p.blocks.at(-1)!.hours = load(p).at(-1)!.hours)],
    ['sport oublié', /pas de natation/, (p) => void (load(p)[1].split = load(p)[1].split!.filter((x) => x.sport !== 'swim'))],
    ['ordre inversé', /sans course entre les deux/, (p) => void (load(p).at(-1)!.phase = 'foncier')],
    ['sortie démesurée', /sortie longue à pied/, (p) => void (load(p)[1].focus = 'Course : sortie longue de 3h.')],
    ['intensité après un arrêt', /juste après une reprise/, (p) => void ((load(p)[0].focus = 'Course : reprise en douceur.'), (load(p)[1].focus = 'Course : seuil à 4 min.'))],
    ['texte cassé', /texte illisible/, (p) => void (p.blocks[0].why = 'undefined')],
    ['repère perdu', /repère introuvable/, (p) => void (p.summary = 'Vers {objectif:zzz}')],
  ];
  for (const [name, expected, damage] of cases) {
    const p = structuredClone(good);
    damage(p);
    assert.match(seasonFaults(p, lea, { today }).join(' ; '), expected, name);
  }
  const monday = good.blocks[0].start;
  assert.match(noteFaults([`Semaine par semaine :\n• ${formatShort(monday)} : 5h40 (vélo long 5h30)`], good).join(), /ne suit pas le bloc/);
  // Interdit du médecin et sport impossible
  assert.match(seasonFaults(good, lea, { today, banned: [{ sport: 'run', until: addDays(today, 60) }] }).join(), /course prévu pendant l’arrêt/);
  assert.match(seasonFaults(good, lea, { today, without: ['bike'] }).join(), /vélo prévu alors que c’est impossible/);
  // Une course ajoutée par la même proposition compte aussi
  assert.match(proposalFaults({ summary: '', add: [], update: [], remove: [], goals: [{ name: 'Semi', date: addDays(startOfWeek(today), 60), priority: 'A', targets: '' }], season: good }, lea).join(), /Semi/);
});

const page = 'https://tri-exemple.fr/parcours';
const trouve = (parcours: object[], x: object = {}): Reperage => ({ trouvee: true, parcours: parcours.map((p) => ({ nage_m: 0, velo_km: 0, velo_montee_m: 0, course_km: 0, course_montee_m: 0, ...p })), date: '', source: page, ...x }) as Reperage;

test('repérage : le parcours trouvé corrige le format, jamais contre ce que l’athlète a écrit', () => {
  const lire = (r: Reperage | null, g: Goal, pages = [page]) => scouted(r, pages, g, today);
  const longue = course('Embruns Man', 200);
  assert.equal(formatOf(longue), 'M');
  const dur = lire(trouve([{ nage_m: 3800, velo_km: 188, velo_montee_m: 5000, course_km: 42.2, course_montee_m: 400 }]), longue);
  assert.equal(formatOf(dur.goal), 'XL');
  assert.ok(hills(dur.goal).bike > 25 && hills(dur.goal).run < 10);
  assert.ok(!worthSearch(dur.goal!));
  assert.match(dur.notes.join(), /3800 m de nage, 188 km de vélo \(5000 m de montée\).*vérifier.*tri-exemple/);
  // Page jamais rendue par la recherche, chiffres absurdes, course introuvable : rien ne change
  for (const r of [trouve([{ nage_m: 1500, velo_km: 40, course_km: 10 }], { source: 'https://invente.fr' }), trouve([{ nage_m: 15, velo_km: 4000, course_km: 10 }]), trouve([{ course_km: 10, course_montee_m: 9000 }]), trouve([], { trouvee: false }), null]) assert.deepEqual(lire(r, longue), { notes: [] });
  // Plusieurs distances : on demande, on ne choisit pas
  const deux = lire(trouve([{ nage_m: 750, velo_km: 20, course_km: 5 }, { nage_m: 1500, velo_km: 40, course_km: 10 }]), longue);
  assert.ok(!deux.goal && /S, 750 m.*M, 1500 m.*Laquelle prépares-tu/.test(deux.ask ?? ''));
  // Il a écrit le format : la bonne distance est prise, l'autre ne le remplace pas
  const saumur = course('Triathlon M de Saumur', 160, { targets: 'finir' });
  assert.match(lire(trouve([{ nage_m: 750, velo_km: 20, course_km: 5 }, { nage_m: 1500, velo_km: 40, course_km: 10 }]), saumur).goal!.targets, /^finir ; Parcours : M, 1500 m/);
  assert.ok(!lire(trouve([{ nage_m: 1900, velo_km: 90, course_km: 21.1 }]), saumur).goal);
  assert.match(lire(trouve([{ course_km: 5 }, { course_km: 10 }, { course_km: 21.1 }]), course('10 km d’Angers', 90)).goal!.targets, /course à pied, 10 km à pied/);
  assert.match(lire(trouve([{ nage_m: 1500, velo_km: 40, course_km: 10 }], { date: addDays(saumur.date, 7) }), saumur).notes.join(), /vérifie la date/);
});

test('mode Éco : recherche, plan contrôlé et présentation sans un chiffre', async () => {
  await saveApiKey('sk-ant-essai');
  const reponse = (texte: object, avant: object[] = [], usage = {}) => ({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [...avant, { type: 'text', text: JSON.stringify(texte) }], stop_reason: 'end_turn', usage: { input_tokens: 5000, output_tokens: 500, ...usage } });
  const RIEN = { suite: 'saison', compris: 'Ton plan', reponse: '', lundis: [], creneaux: [], completer: false, plus_de_temps: false, sports: [], priorite: 'aucune', nombre: [], minutes_max: 0, fatigue: 'aucune', jours_arret: 0, calmes: [], impossibles: [], repos: [], interdits: [], deplacer: [], retirer: [], modifier: [], decaler: 0, rattraper: [], enchainement: '', tests: [], a_cote: [], club_leger: false, courses: [], plan_semaines: 0, plan_heures: 0, plan_sans: [], mesures: { vma: 0, ftp: 0, nage400: '', poids: 0 }, disponibilites: '' };
  const essai = async (presentation: object, cherche: object | null = reponse(trouve([{ nage_m: 1500, velo_km: 40, velo_montee_m: 700, course_km: 10 }]), [{ type: 'server_tool_use', id: 's', name: 'web_search', input: {} }, { type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url: page, title: 'x', encrypted_content: 'x' }] }], { server_tool_use: { web_search_requests: 1 } })) => {
    const corps: { system: string; tools?: object[]; messages: { content: unknown }[] }[] = [];
    globalThis.fetch = (async (_: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      corps.push(b);
      const out = b.tools ? cherche : /présentes/.test(b.system) ? reponse(presentation) : /plusieurs versions/.test(b.system) ? reponse({ version: 1, pourquoi: 'Tu reprends bien.' }) : reponse(RIEN);
      return new Response(JSON.stringify(out ?? {}), { status: out ? 200 : 400, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const r = await askEngine({ text: 'Fais-moi mon plan pour Saumur', data: lea });
    const p = r.events.flatMap((e) => (e.type === 'proposal' ? [e.proposal] : []))[0];
    return { r, p, corps, dit: r.events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('\n') };
  };
  const bon = await essai({ accueil: 'On part doucement vers Triathlon M de Saumur.', etapes: [{ numero: 1, phrase: 'Tu poses tes bases pendant trois mois.' }, { numero: 2, phrase: 'Le seuil arrive à vélo.' }, { numero: 3, phrase: 'Tu travailles ta VMA.' }], surveiller: 'Garde tes footings faciles.', pourquoi: 'Ta natation est ton point faible.' });
  assert.ok(bon.r.done);
  assert.match(bon.dit, /^On part doucement/);
  // « trois » et la VMA absente de l'étape : la phrase du code à la place. Une étape oubliée est dite quand même.
  assert.match(bon.dit, /On commence par : endurance et technique\. Le seuil arrive à vélo\. Ensuite : allure de course et enchaînements\. Ensuite : affûtage et course\./);
  assert.deepEqual(strays('Tu nages au seuil.', 'Vélo : seuil.'), ['nages']);
  assert.match(bon.dit, /700 m de montée.*tri-exemple/);
  assert.match(bon.p.goals[0].targets, /Parcours : M/);
  assert.match(bon.p.season!.why!, /^Ta natation/);
  assert.match(JSON.stringify(bon.p.season), /des côtes à vélo/);
  assert.deepEqual(checkProposal(bon.p, lea), []);
  assert.ok(bon.r.usage.costUsd > 0.01 && bon.r.usage.costUsd < 0.015, String(bon.r.usage.costUsd));
  // Seuls le nom et la date de la course partent vers la recherche
  const recherche = bon.corps.find((b) => b.tools)!;
  assert.equal(JSON.stringify(recherche.messages), JSON.stringify([{ role: 'user', content: `Course : Triathlon M de Saumur\nDate prévue : ${lea.goals[0].date}` }]));
  // Un chiffre dans la présentation : le texte du code reste. Recherche en panne : le plan se fait sans.
  const triche = await essai({ accueil: 'Tu feras 6 h par semaine.', etapes: [], surveiller: '', pourquoi: '' }, null);
  assert.ok(triche.r.done && /^Ton plan/.test(triche.dit) && !triche.p.goals.length);
  assert.deepEqual(boasts('Ironman 70.3 de Nice : une semaine sur trois, garanti.', [course('Ironman 70.3 de Nice', 160)]), ['trois', 'garanti']);
  const nice = { ...course('Ironman 70.3 de Nice', 0), date: '2027-06-27' };
  assert.deepEqual(boasts('Bravo, rendez-vous en juin. En mai, tu arrives frais mardi.', [nice], 'F'), ['Bravo', 'mai', 'frais', 'mardi']);
  assert.deepEqual(boasts('En juin tu arrives frais.', [nice], 'M'), []);
});

test('mode Éco : un plan du grand coach qui casse une règle lui est rendu, il ne s’affiche pas', async () => {
  const bon = planSeason(lea, { today }).season;
  const faux = { ...bon, blocks: bon.blocks.map((b) => ({ ...b, easyWeeks: [] })) };
  const envoi = async (control?: (p: Parameters<typeof proposalFaults>[0]) => string[]) => {
    let n = 0;
    const rendus: string[] = [];
    globalThis.fetch = (async (_: string, init: RequestInit) => {
      const body = String(init.body);
      const last = JSON.parse(body).messages.at(-1).content;
      for (const b of Array.isArray(last) ? last : []) if (b.type === 'tool_result') rendus.push(String(b.content));
      const tool = n < 2;
      const input = JSON.stringify({ summary: 'Plan', add: [], update: [], remove: [], goals: [], season: n++ ? bon : faux });
      const events = [
        { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: tool ? { type: 'tool_use', id: `t${n}`, name: 'propose_changes', input: {} } : { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: tool ? { type: 'input_json_delta', partial_json: input } : { type: 'text_delta', text: 'Voilà.' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
        { type: 'message_stop' },
      ];
      return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
    }) as typeof fetch;
    const r = await sendToCoach({ history: [], data: lea, text: 'Mon plan', model: 'opus', control });
    return { rendus, plans: r.events.filter((e) => e.type === 'proposal').length };
  };
  const eco = await envoi((p) => proposalFaults(p, lea));
  assert.match(eco.rendus[0], /non affichée.*sans semaine légère/);
  assert.equal(eco.plans, 1);
  // Sans le mode Éco, rien ne change
  assert.equal((await envoi()).plans, 2);
});
