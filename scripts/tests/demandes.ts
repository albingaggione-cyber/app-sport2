// Comprendre la demande et bien l'orienter : santé dans les deux sens, séances libres, zones à épargner, qui répond.
// Sans réseau : les IA sont remplacées par des réponses écrites ici.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkProposal } from '../../src/lib/coach';
import { saveApiKey } from '../../src/lib/coachAccess';
import { buildRecap } from '../../src/lib/coachSession';
import { addDays, startOfWeek, todayISO } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { fusion, partage } from '../../src/lib/fusion';
import { activeGenes, guardable, inventedNumbers, isHealth, isReading, noteGenes, withoutNumbers } from '../../src/lib/moteur/faits';
import { askEngine, Demande, EngineAnswer, EngineInput, sparing } from '../../src/lib/moteur/palier';
import type { AppData, Gene, Session } from '../../src/lib/types';

// Mercredi 10 mars 2027 à 9 h : la semaine a un avant et un après, quel que soit le jour où le test tourne
const Vrai = Date;
globalThis.Date = class extends Vrai {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(2027, 2, 10, 9, 0);
  }
  static now = () => new Vrai(2027, 2, 10, 9, 0).getTime();
} as DateConstructor;
const today = todayISO();
const mon = startOfWeek(today);
const d = (n: number) => addDays(mon, n);
assert.equal(today, d(2));

let n = 0;
const s = (day: number, x: Partial<Session>): Session => ({ id: `s${++n}`, date: d(day), startTime: '18:00', sport: 'run', title: 'Footing', description: 'Facile', durationMin: 45, intensity: 'easy', source: 'ai', status: 'planned', ...x }) as Session;
const pas = (min: number) => [{ min, pct: 65 }];
const vma = s(3, { title: 'VMA 10 × 1 min', durationMin: 50, intensity: 'hard', key: true, description: '10 × 1 min' });
const footing = s(5, { startTime: '10:00' });
const velo = s(6, { sport: 'bike', title: 'Sortie longue', startTime: '09:00', durationMin: 150, steps: pas(150) });
const profile = { ...DEFAULT_DATA.profile, birthYear: 1992, ftpW: 250, vmaKmh: 15, swim400: '7:00', weeklyHoursMax: 9, availability: 'tous les soirs, le week-end matin' };
const albin: AppData = { ...DEFAULT_DATA, onboarded: true, profile, sessions: [vma, footing, velo] };
const gene = (x: Partial<Gene> = {}): Gene => ({ id: 'cuisse', depuis: d(1), vu: d(1), ...x });
const blesse = (x: Partial<Gene> = {}): AppData => ({ ...albin, genes: [gene(x)] });

const creneaux = [[2, '18:00', '20:30'], [3, '18:00', '20:30'], [4, '18:00', '20:30'], [5, '08:00', '12:30'], [6, '08:00', '12:30']].map(([x, de, a]) => ({ date: d(x as number), de, a, piscine: false }));
const RIEN = {
  suite: 'semaine', compris: 'Ta demande', reponse: '', lundis: [mon], creneaux, completer: false, plus_de_temps: false, sports: [], priorite: 'aucune', nombre: [], minutes_max: 0, fatigue: 'aucune', jours_arret: 0,
  jours: [], interdits: [], libres: [], deplacer: [], retirer: [], modifier: [], decaler: 0, rattraper: [], enchainement: '', tests: [], a_cote: [], club_leger: false, courses: [], plan_semaines: 0, plan_heures: 0,
  mesures: { vma: 0, ftp: 0, nage400: '', poids: 0 }, disponibilites: '', retenir: '',
};
const libre = (x: object) => ({ sport: 'strength', zone: 'haut', theme: 'pecs et épaules', date: '', heure: '', minutes: 0, effort: 'moderate', guidee: false, ...x });
const modif = (id: string, x: object) => ({ modifier: [{ id, minutes: 0, km: 0, effort: 'pareil', contenu: 'pareil', sport: 'pareil', interieur: false, ...x }] });
function ia(...reponses: object[]): { model: string; texte: string; format: string }[] {
  const recues: { model: string; texte: string; format: string }[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const text = JSON.stringify(reponses[Math.min(recues.length, reponses.length - 1)]);
    const body = JSON.parse(String(init.body)) as { model: string; messages: { content: { text: string }[] }[]; output_config: { format: { schema: object } } };
    recues.push({ model: body.model.split('-')[1], texte: body.messages[0].content.map((x) => x.text).join(''), format: JSON.stringify(body.output_config.format.schema) });
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return recues;
}
const cmd = (x: object) => ({ ...RIEN, ...x });
const eco = async (text: string, data = albin, x: Partial<EngineInput> = {}) => (await saveApiKey('sk-ant-essai'), askEngine({ text, data, ...x }));
const dit = (r: EngineAnswer) => r.events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('\n');
const carte = (r: EngineAnswer) => r.events.flatMap((e) => (e.type === 'proposal' ? [e.proposal] : []))[0];
const suite = (...textes: string[]) => ({ recap: buildRecap(textes.flatMap((text) => [{ role: 'user' as const, text }, { role: 'coach' as const, text: 'Bien noté.' }])) });

// ---------- Santé ----------

const SANTE = [
  'ca tire a lepaule quand je nage', 'épaule qui pique quand je nage', 'je me suis bloqué le dos', "j'arrive plus à marcher", 'jarrive plus a marcher ma cuisse a claqué', 'ma jambe a gonflé', 'mon mollé est gonflé et chaud', "la cuisse c'est pire qu'hier",
  'finalement ma cuisse ça va mieux tu remets tout', "j'ai un bleu sur la cuisse", 'ça lance quand je descends les escaliers', "j'ai plus de force dans la jambe", 'ça empire', 'je sens plus mon pied', 'sa tire dans le mollet', 'jai mal o mollet', 'le jenou me lance',
  'jai la cuise qui tire', 'epole qui coince', "je me suis claqué l'ischio", 'je peux plus plier la jambe', 'ma cuisse a craqué hier', 'la jambe toute dure', 'ça picote derrière', 'ma cuisse me gratte', "j'ai une pointe dans l'aine", 'une tension dans l’ischio',
  'ça me tire derrière la cuisse', 'mes jambes sont toutes gonflées', 'le tibia pique quand je cours', 'le bras est tout enflé', 'ca coince un peu a lepaule droite quand je tire', 'mon gros orteil est tout bleu', 'je sens plus rien a la cuisse on remet tout', 'j’ai de la fievr', 'le medcin veut pas que je cours', 'je me suis cassé le poignet', 'j’ai la nausée depuis ce matin', 'je boite un peu',
  "le kiné du club m'a dit d'arrêter", 'peur de me faire mal au genou depuis mon opération', 'fais ma semaine, au fait ça tire un peu au tendon', 'Je me lance dans un marathon mais mon genou coince', "j'ai mal au bas du dos", "J'ai une petite gêne à la cuisse", 'vire le vélo\nj’ai de la fièvre', 'renfo du mollet gauche qui tire', 'ça brûle sous le pied', 'mon epaul bloque', 'Je prends un ibuprofène avant', 'la cheville a enflé cette nuit',
];
const INNOCENT = [
  'séance de genoux hauts', 'renfo mollets jeudi', 'je peux faire du renfo chevilles ?', 'traitement de texte', 'le kiné du club organise un footing', "jamais fait de muscu, j'ai peur de me faire mal", 'je suis claqué, allège', 'je suis bloqué mercredi, mets le dos crawlé jeudi',
  'je suis bloqué au boulot jeudi, décale mon renfo dos', 'jambes cassées depuis la muscu', 'mes pneus sont gonflés à 7 bars', 'je me lance dans le dos crawlé', 'je peux pas bouger ma séance de jeudi', 'plus de force dans les séances de vélo stp', 'ça lance bien la semaine',
  'du mal à trouver un créneau', 'jambes molles après la séance', 'je suis dans le groupe bleu', 'jambes lourdes hier', 'pecs lundi dos mercredi', "j'ai mal compris la séance", 'mets du gainage et des épaules jeudi', 'la séance m’a brûlé des calories', "j'ai craqué je me suis inscrit au marathon",
  'j’ai mal dormi', "j'ai pas mal d'expérience en muscu", 'encore du 1 min / 1 min marre', 'jveux faire ma séance moi-même', 'je tire trop fort sur les bras en nage ?', 'le temps est pire que hier', 'ma séance de demain ?', 'la piscine est bloquée pour une compète', 'montées de genoux et talons fesses', 'que du haut du corps cette semaine',
];
test('santé : ce qui passait au travers est reconnu, les faux amis ne le sont plus', () => {
  assert.ok(SANTE.length >= 40 && INNOCENT.length >= 30);
  assert.deepEqual(SANTE.filter((t) => !isHealth(t)), []);
  assert.deepEqual(INNOCENT.filter(isHealth), []);
});

test('santé : si la petite IA la repère, l’étiquette santé suit et rien d’autre ne s’affiche', async () => {
  const recues = ia(cmd({ suite: 'sante', reponse: 'Repose-toi.' }));
  const r = await eco('mon corps dit stop là');
  assert.deepEqual([r.done, r.health, r.events.length, recues.length], [false, true, 0, 1]);
  ia(cmd({ suite: 'coach' }));
  assert.ok(!(await eco('un truc impossible')).health);
});

test('santé : elle suit la conversation, message entier, sauf pour un merci ou une lecture', async () => {
  const recap = suite('Salut\nj’ai mal au genou');
  assert.match(recap.recap, /Salut \/ j’ai mal au genou/);
  const recues = ia(cmd({ suite: 'reponse', reponse: 'Avec plaisir.' }));
  for (const t of ['Et demain ?', 'Mets mon footing à 12h30', 'non plus rien', 'je peux courir demain ?']) assert.ok((await eco(t, albin, recap)).health, t);
  assert.equal(recues.length, 0);
  for (const t of ['Merci', 'Quelle est ma séance de demain ?', "ok super merci !"]) assert.ok((await eco(t, albin, recap)).done, t);
  assert.ok(!isReading("merci, mais ma cuisse c'est pire"));
  // Une « lecture » que la petite IA prend pour un changement
  ia(cmd({ retirer: [velo.id] }));
  assert.ok((await eco('Merci', albin, recap)).health);
});

test('gênes suivies : zone, premier jour, signe grave ; oubliées après deux semaines, réunies entre appareils', () => {
  const [g] = noteGenes(undefined, "J'ai une petite gêne à la cuisse, le haut du corps va bien", d(1));
  assert.deepEqual(g, { id: 'cuisse', depuis: d(1), vu: d(1) });
  assert.deepEqual(noteGenes([g], 'ma cuisse tire encore', d(4)), [{ id: 'cuisse', depuis: d(1), vu: d(4) }]);
  assert.equal(noteGenes([g], "j'ai mal à la cuisse", d(30))[0].depuis, d(30));
  assert.ok(noteGenes(undefined, 'ma cuisse a claqué', d(1))[0].grave);
  assert.ok(noteGenes([{ ...g, grave: true }], 'ma cuisse me gêne', d(2))[0].grave);
  assert.deepEqual(noteGenes([g], 'j’ai de la fièvre', d(2)), [g]);
  assert.equal(activeGenes({ ...albin, genes: [g] }, d(9)).length, 0);
  const tel = partage({ ...albin, genes: [g] });
  assert.deepEqual(fusion(partage(albin), partage(albin), tel).genes, [g]);
});

// ---------- Les trois verrous ----------

const A = "Pendant mes jours de pause j'aurais bien fait de la musculation, le haut du corps tout va bien, ça me servira pour la natation, jusqu'à la fin de la semaine, qu'est-ce que tu me conseilles comme programme et comme jour";
const B = "T'inquiète pour le contenu je vais les faire moi-même, j'ai pas mal d'expérience en muscu, je veux juste que tu me cales des créneaux et que tu me donnes un thème";
const C = "J'ai envie de ne pas du tout toucher à mes jambes jusqu'à la fin de la semaine, c'est ce qu'on m'a recommandé pour que ça se répare, rajoute-moi des séances de muscu qui travaillent différentes parties du corps jusqu'à la fin de la semaine et vire le vélo du dimanche, je veux brûler des calories";
const HAUT = [libre({}), libre({ theme: 'dos et bras' })];

test('verrou 1 : le texte ne reste au code que pour une gêne connue, récente, chez un adulte, sans aucun signe', () => {
  const avant = suite("J'ai une petite gêne à la cuisse").recap;
  for (const t of [A, B, C, 'vire le vélo de dimanche', 'que du haut du corps, avec ma gêne', 'pecs vendredi dos dimanche']) assert.ok(guardable(t, avant, blesse(), today), t);
  for (const t of ["ma cuisse a claqué", "j'arrive plus a marcher", "la cuisse c'est pire qu'hier, vire le vélo", "j'ai un bleu, enlève la course", 'ça lance dans les escaliers, laisse que le haut', 'mon mollet tire aussi, enlève tout', 'vire le vélo, ma jambe a gonflé', "vire tout, j'ai de la fièvre", 'ma cuisse va mieux remets tout',
    'enlève la course, ça me réveille la nuit', 'ça tire encore plus, vire le vélo', "j'ai plus de sensation dans la jambe, vire le vélo", 'vire le vélo, la cuisse est chaude et rouge', 'vire la course, ma cuisse me gratte', "je veux du haut du corps, j'ai la jambe toute dure", 'enlève le vélo, ça picote derrière', 'vire la course, je sens encore ma cuisse après 3 semaines',
    'je peux courir demain ?', 'vire le vélo, mon épaule aussi', 'vire la course pour mon mollet', 'le kiné a dit repos, vire le vélo'])
    assert.ok(!guardable(t, avant, blesse(), today), t);
  const non = (data: AppData, before = avant) => assert.ok(!guardable('vire le vélo de dimanche', before, data, today));
  non(albin); // jamais déclarée
  non(blesse({ depuis: d(-6) })); // plus de 7 jours
  non(blesse({ grave: true }));
  non({ ...blesse(), profile: { ...profile, birthYear: 2009 } });
  non({ ...blesse(), profile: { ...profile, birthYear: undefined } }); // âge inconnu : doute
  non(blesse(), suite("J'ai de la fièvre").recap);
  non(blesse(), suite('mon genou me fait mal').recap);
});

test('verrou 2 : la carte ne fait que réduire ou épargner', () => {
  const vide = { summary: 'x', add: [], update: [], remove: [], goals: [] };
  const ok = (x: object, zone: 'jambes' | 'haut' = 'jambes') => sparing({ ...vide, ...x }, { ticks: [] }, albin, [zone]);
  const muscu = (libre: string) => ({ add: [{ date: d(4), startTime: '18:00', sport: 'strength', title: 'x', description: '', durationMin: 45, source: 'ai', libre }] });
  assert.ok(ok({ remove: [{ id: velo.id, reason: '' }] }));
  assert.ok(ok({ update: [{ id: vma.id, durationMin: 30 }] }));
  assert.ok(ok({ update: [{ id: footing.id, date: d(4) }] }));
  assert.ok(ok(muscu('haut')) && ok(muscu('gainage')) && ok(muscu('jambes'), 'haut'));
  assert.ok(!ok(muscu('jambes')) && !ok(muscu('complet')) && !ok(muscu('haut'), 'haut'));
  assert.ok(!ok({ update: [{ id: footing.id, durationMin: 60 }] }));
  assert.ok(!ok({ update: [{ id: footing.id, intensity: 'hard' }] }));
  assert.ok(!ok({ update: [{ id: vma.id, title: 'Côtes 10 × 1 min' }] }));
  assert.ok(!ok({ add: [{ ...muscu('haut').add[0], sport: 'run', libre: undefined }] }));
  assert.ok(!ok({ profile: { vmaKmh: 16 } }));
});

test('verrou 2, de bout en bout : « rajoute une VMA » passe le texte, pas la carte', async () => {
  ia(cmd({ nombre: [{ sport: 'run', seances: 1, en_plus: true }] }));
  const r = await eco('Rajoute une séance de course vendredi', blesse());
  assert.deepEqual([r.done, r.health, r.events.length], [false, true, 0]);
  ia(cmd({ suite: 'saison' }));
  assert.ok((await eco('Refais mon plan', blesse())).health);
});

test('verrou 3 : la question une fois par jour, et une autre réponse que les boutons n’ouvre rien', async () => {
  ia(cmd({ retirer: [velo.id] }));
  assert.equal((await eco('vire le vélo de dimanche', blesse())).check, true);
  assert.equal((await eco('vire le vélo de dimanche', blesse({ ok: d(1) }))).check, true);
  const r = await eco('vire le vélo de dimanche', blesse({ ok: today }));
  assert.ok(r.done && !r.check);
  assert.match(dit(r), /arrête-toi et dis-le-moi/);
  assert.ok((await eco('non', blesse(), { waiting: true })).health);
  assert.ok(!(await eco('vire le vélo de dimanche')).check, 'sans gêne, pas de question');
});

test('le cas réel a, b, c : traité par le code et la petite IA, sans grand coach', async () => {
  const debut = "J'ai une petite gêne à la cuisse";
  // La première fois, la gêne part au grand coach, et sa réponse la fait suivre
  assert.ok((await eco(debut)).health);
  const data = { ...albin, genes: noteGenes(undefined, debut) };
  const verifie = (r: EngineAnswer, recues: { model: string }[]) => {
    assert.ok(r.done && r.check && !r.health);
    assert.deepEqual(recues.map((x) => x.model), ['haiku']);
    const { add } = carte(r);
    assert.ok(add.length >= 1 && add.every((x) => x.sport === 'strength' && ['haut', 'gainage'].includes(x.libre!) && !x.renfo && x.date >= today && x.date <= d(6)), JSON.stringify(add));
    assert.deepEqual(checkProposal(carte(r), data), []);
  };
  let recues = ia(cmd({ libres: HAUT }));
  verifie(await eco(A, data, suite(debut)), recues);
  recues = ia(cmd({ libres: HAUT }));
  verifie(await eco(B, data, suite(debut, A)), recues);
  recues = ia(cmd({ libres: [...HAUT, libre({ zone: 'gainage', theme: 'gainage' })], retirer: [velo.id], interdits: [{ quoi: 'jambes', du: today, jusquau: d(13), materiel: false }] }));
  const r = await eco(C, data, suite(debut, A, B));
  verifie(r, recues);
  assert.ok(carte(r).remove.some((x) => x.id === velo.id));
  // Plus rien pour les jambes jusqu'à dimanche : course et vélo du coach partent
  assert.ok(!r.plan!.week.some((x) => x.source === 'ai' && x.date >= today && (x.sport === 'run' || x.sport === 'bike')));
});

test('muscu du haut du corps sans gêne déclarée : directement, sans question', async () => {
  ia(cmd({ libres: HAUT }));
  const r = await eco(A);
  assert.ok(r.done && !r.check && !r.health);
  assert.equal(carte(r).add.length, 2);
  assert.match(dit(r), /Ne change pas : VMA 10 × 1 min \(jeudi\)/);
});

// ---------- La commande ----------

test('la commande reste petite et ses mots permis n’ont ni espace ni piège de casse', async () => {
  const champs = Object.entries(Demande.shape);
  const listes = champs.filter(([, x]) => x.type === 'array');
  assert.ok(champs.length <= 32 && listes.length <= 16, `${champs.length} champs, ${listes.length} listes`);
  const lu = Demande.parse(cmd({ suite: 'Hors Sujet', fatigue: 'Un Peu', priorite: 'BIKE', interdits: [{ quoi: 'Jambes', du: '', jusquau: '', materiel: false }] }));
  assert.deepEqual([lu.suite, lu.fatigue, lu.priorite, lu.interdits[0].quoi], ['hors_sujet', 'peu', 'bike', 'jambes']);
  assert.ok(!Demande.safeParse(cmd({ fatigue: 'moyenne' })).success);
  const recues = ia(cmd({ suite: 'coach' }));
  await eco('x');
  assert.doesNotMatch(recues[0].format, /\$ref|\$defs/);
  assert.match(recues[0].format, /"peu","beaucoup"/);
});

test('« pecs lundi, dos mercredi » : deux séances libres, aux jours dits', async () => {
  ia(cmd({ lundis: [d(7)], libres: [libre({ theme: 'pecs', date: d(7) }), libre({ theme: 'dos', date: d(9) })] }));
  const { add } = carte(await eco('met moi juste pecs lundi dos mercredi'));
  assert.deepEqual(add.map((x) => [x.date, x.libre]), [[d(7), 'haut'], [d(9), 'haut']]);
  assert.match(add.map((x) => x.title + x.description).join(' '), /pecs[^]*dos/i);
});

test('« jusqu’à la fin de la semaine » s’arrête dimanche ; sans date de fin, quatre semaines et on le dit', async () => {
  const sans = (jusquau: string) => cmd({ interdits: [{ quoi: 'bike', du: today, jusquau, materiel: true }] });
  ia(sans(d(20)));
  const court = await eco("pas de vélo jusqu'à la fin de la semaine");
  assert.match(JSON.stringify(court.plan), /pas possible/);
  assert.doesNotMatch(dit(court), /quand ça finit/);
  assert.doesNotMatch(JSON.stringify(court.plan), /au 30 mars/);
  ia(sans(''));
  assert.match(dit(await eco('on m’a volé mon vélo')), /Tu ne m'as pas dit quand ça finit/);
});

test('séance prévue faite à sa façon : le créneau reste ; « marre du 1 min / 1 min » : autre forme, même jour', async () => {
  ia(cmd(modif(velo.id, { contenu: 'libre' })));
  const v = carte(await eco('dimanche je fais mon vélo moi-même'));
  assert.deepEqual([v.remove.map((x) => x.id), v.add.map((x) => [x.sport, x.date])], [[velo.id], [['bike', d(6)]]]);
  ia(cmd(modif(vma.id, { contenu: 'varier' })));
  const u = carte(await eco('encore du 1 min 1 min jen ai marre')).update.find((x) => x.id === vma.id);
  assert.ok(u?.title && u.title !== vma.title && (u.durationMin ?? 50) <= 55, JSON.stringify(u));
});

test('sortie déjà faite hier : comptée, pas refusée ; il y a une semaine : refusée', async () => {
  const fait = (date: string) => cmd({ a_cote: [{ date, heure: '', sport: 'run', minutes: 90, titre: '15 km', effort: 'moderate' }] });
  ia(fait(d(1)));
  assert.ok((await eco('jai couru 15 hier dhabitude c 8')).done);
  const recues = ia(fait(d(-5)));
  assert.ok(!(await eco('jai couru 15 la semaine dernière')).done);
  assert.equal(recues.length, 3);
});

test('un goût dit en passant va dans les notes, jamais une douleur', async () => {
  ia(cmd({ suite: 'reponse', reponse: 'Noté.', retenir: 'Déteste les intervalles longs' }));
  assert.equal(carte(await eco('je déteste les intervalles longs'))?.profile?.notes, 'Déteste les intervalles longs');
  ia(cmd({ suite: 'reponse', reponse: 'Noté.', retenir: 'Genou fragile' }));
  assert.equal(carte(await eco('note un truc')), undefined);
});

// ---------- Qui répond, et avec quels chiffres ----------

test('deux refus de la petite IA : l’IA moyenne remplit la commande avant le grand coach', async () => {
  const faux = cmd({ retirer: ['inconnu'] });
  let recues = ia(faux, faux, cmd({ retirer: [velo.id] }));
  const r = await eco('vire le vélo');
  assert.deepEqual([r.done, recues.map((x) => x.model)], [true, ['haiku', 'haiku', 'sonnet']]);
  assert.match(recues[2].texte, /l'a refusée : « retirer »/);
  // « coach » après un refus n'arrête pas la montée ; du premier coup, si
  recues = ia(faux, cmd({ suite: 'coach' }), cmd({ retirer: [velo.id] }));
  assert.ok((await eco('vire le vélo')).done);
  recues = ia(cmd({ suite: 'coach' }));
  assert.ok(!(await eco('vire le vélo')).done);
  assert.equal(recues.length, 1);
  // La santé, elle, ne monte pas : elle part tout de suite
  recues = ia(faux, cmd({ suite: 'sante' }));
  assert.ok((await eco('vire le vélo')).health);
  assert.equal(recues.length, 2);
});

test('chiffres : le nombre et son unité doivent être dans le dossier', () => {
  const dossier = 'FTP : 250 W. Sortie de 1h30, 30 à 60 g de glucides, 12,5 km, à 18:30';
  assert.deepEqual(inventedNumbers('Tu tiens 250 W pendant 90 min, avec 30 g par heure, sur 12,5 km, à 18h30. Fais-le 2 fois, 5 min facile.', dossier), []);
  assert.deepEqual(inventedNumbers('Mange 250 g de pâtes', dossier), ['250']);
  assert.deepEqual(inventedNumbers('Cours 10 km, monte de 8 %', dossier), ['10', '8']);
  assert.equal(withoutNumbers('Dors bien. Mange 250 g de pâtes. Bois.', ['250']), 'Dors bien. Bois.');
});

test('discussion : un chiffre inventé est réécrit une fois, puis retiré, et on le dit', async () => {
  const talk = (reponse: string) => ({ reponse });
  let recues = ia(cmd({ suite: 'discussion' }), talk('Vise 47 km. Repose-toi.'), talk('Vise un peu plus long. Repose-toi.'));
  assert.equal(dit(await eco('tu en penses quoi')), 'Vise un peu plus long. Repose-toi.');
  assert.deepEqual(recues.map((x) => x.model), ['haiku', 'sonnet', 'sonnet']);
  recues = ia(cmd({ suite: 'discussion' }), talk('Vise 47 km. Repose-toi.'));
  const r = dit(await eco('tu en penses quoi'));
  assert.match(r, /^Repose-toi\.\n\nJe n'ai pas de chiffre sûr/);
  assert.equal(recues.length, 3);
});

test('le code dit ce qu’il sait : marathon trop court, sortie bien plus longue que d’habitude', async () => {
  const debutant: AppData = { ...albin, sessions: [], profile: { ...profile, weeklyHoursMax: 4 } };
  const plan = cmd({ suite: 'saison', courses: [{ id: '', nom: 'Marathon', date: d(41), priorite: 'A', vise: '' }] });
  ia(plan, { trouvee: false, parcours: [], date: '', source: '' });
  const r = await eco('marathon dans 6 semaines jai jamais couru plus de 12', debutant);
  assert.ok(r.done && !carte(r));
  assert.match(dit(r), /c'est court[^]*Deux choix plus sûrs/);
  // Il y tient : le grand coach, avec la raison déjà dite
  assert.ok(!(await eco('je le fais quand même', debutant)).done);
  const roules = [3, 10, 17].map((x) => ({ id: `a${x}`, date: addDays(today, -x), startTime: '09:00', sport: 'bike' as const, name: 'Vélo', durationMin: 180 }));
  ia(cmd({ a_cote: [{ date: d(6), heure: '09:00', sport: 'bike', minutes: 300, titre: 'Vélo entre amis', effort: 'moderate' }], retirer: [velo.id] }));
  assert.match(dit(await eco('je pars faire 5 heures avec les copains dimanche', { ...albin, activities: roules })), /À savoir : 5h de vélo, c'est bien plus[^]*3h/);
});

test('lot « disciplines » : un test par défaut trouvé', async () => {
  const seuil = s(3, { title: 'Seuil 3 × 8 min', durationMin: 55, intensity: 'hard', description: '3 × 8 min' });
  const ht = s(4, { sport: 'bike', title: 'Home trainer force', durationMin: 60, steps: pas(60) });
  const data: AppData = { ...albin, sessions: [seuil, ht, velo] };
  const non = (quoi: string) => cmd({ interdits: [{ quoi, du: today, jusquau: d(6), materiel: quoi === 'home_trainer' }] });
  // « Pas de jambes à la muscu » : il court et roule quand même
  ia(non('renfo_jambes'));
  let r = await eco('pas de jambes a la muscu cette semaine', data);
  assert.ok(r.done && !carte(r));
  assert.match(dit(r), /le reste ne change pas[\s\S]*Rien à changer/);
  // Home trainer cassé : la sortie dehors reste
  ia(non('home_trainer'));
  r = await eco('mon home trainer est cassé', data);
  assert.ok(carte(r)!.update.concat(carte(r)!.remove as never[]).every((x) => x.id !== velo.id) && carte(r)!.update.concat(carte(r)!.remove as never[]).length > 0);
  // Grande sortie avec des amis : elle remplace la longue du même jour
  ia(cmd({ a_cote: [{ date: d(6), heure: '', sport: 'bike', minutes: 300, titre: 'Sortie avec des amis', effort: 'moderate' }] }));
  r = await eco('5 h de vélo dimanche avec des potes', data);
  assert.deepEqual(carte(r)!.remove.map((x) => x.id), [velo.id]);
  assert.match(dit(r), /la remplace/);
  // « Plus joueur » : un fartlek, au ressenti
  ia(cmd(modif(seuil.id, { contenu: 'joueur' })));
  r = await eco('un truc plus joueur que le seuil', data);
  assert.match(carte(r)!.update[0].title!, /Fartlek/);
  // Il ne dit pas qu'il compose : les exercices sont écrits, et les trois séances diffèrent
  const g = libre({ zone: 'gainage', theme: 'gainage', minutes: 15, effort: 'easy', guidee: true });
  ia(cmd({ libres: [g, g, g] }));
  r = await eco('15 min de gainage 3 fois', data);
  assert.ok(carte(r)!.add.every((x) => x.renfo && /gainage/i.test(x.title!)));
  assert.equal(new Set(carte(r)!.add.map((x) => x.title)).size, 3);
  ia(cmd({ libres: [libre({ theme: 'dos', guidee: true })] }));
  assert.match(carte(await eco('une séance de dos', data))!.add[0].title!, /tirage|dos/i);
  // Il parle de samedi, la séance est dimanche ; il prend le contenu à son compte : une seule ligne
  ia(cmd(modif(velo.id, { contenu: 'libre' })));
  r = await eco('samedi je fais ma sortie vélo à ma façon', data);
  assert.match(dit(r), /Tu me parles de samedi/);
  assert.equal(dit(r).match(/• /g)!.length, 1);
  assert.match(dit(r), /le contenu est à toi/);
});

test('lot 2 : un test par défaut trouvé', async () => {
  const lundi = s(3, { title: 'Footing' });
  const data: AppData = { ...albin, sessions: [lundi, velo] };
  // « Avance » veut dire plus tôt, même si la petite IA compte dans l'autre sens
  ia(cmd({ decaler: 1 }));
  let r = await eco('avance tout dun jour je pars dimanche', data);
  const moved = carte(r)!.update.filter((x) => x.date);
  assert.ok(moved.length > 0 && moved.every((x) => x.date! < data.sessions.find((y) => y.id === x.id)!.date), JSON.stringify(moved));
  // « Dimanche en huit » : pas celui qui vient
  ia(cmd({ lundis: [mon], courses: [{ id: '', nom: 'Relais 7 km', date: d(6), priorite: 'C', vise: '' }] }));
  r = await eco('je cours un relais de 7 km dimanche en huit', data);
  assert.ok(carte(r) && !carte(r)!.remove.some((x) => x.id === velo.id));
  assert.equal(carte(r)!.goals[0].date, d(13));
  // Un matériel dit en passant : retenu, et où le cocher
  ia(cmd({ retenir: 'Possède une kettlebell de 16 kg' }));
  r = await eco('jai une kettlebell de 16 maintenant', data);
  assert.match(dit(r), /À retenir : [\s\S]*Coche aussi « Kettlebell »/);
  // Beaucoup plus long d'un coup : la séance garde sa durée, elle ne raccourcit pas
  ia(cmd(modif(lundi.id, { minutes: 150 })));
  r = await eco('je veux courir 2h30 jeudi', data);
  assert.ok(!carte(r)?.update.some((x) => x.id === lundi.id && (x.durationMin ?? 45) < 45));
});
