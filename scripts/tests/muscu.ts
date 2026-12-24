// La musculation : balayage de toutes les commandes possibles, puis ce qu'un préparateur physique vérifierait.
import assert from 'node:assert/strict';
import test from 'node:test';
import { freeSessions, freeZones, solicits, strength } from '../../src/lib/moteur/disciplines/muscu';
import type { Recipe, Zone } from '../../src/lib/moteur/recette';
import type { Equip } from '../../src/lib/renfo/exercises';
import { EQUIPS, exercise, EXERCISES } from '../../src/lib/renfo/exercises';
import { checkRenfo, DEFAULT_RENFO_SETTINGS, estimateMin, plioContacts, repsCount } from '../../src/lib/renfo/plan';
import type { Phase, RenfoFree, RenfoItem, RenfoPlan } from '../../src/lib/types';

const make = (x: Partial<Recipe> = {}) => strength({ sport: 'strength', quality: 'renfo', min: 30, week: 0, ...x });
const items = (p: RenfoPlan): RenfoItem[] => p.blocks.flatMap((b) => b.items);
const ids = (x: Partial<Recipe>) => items(make(x).renfo!).map((i) => i.ex);
const work = (p: RenfoPlan) => p.blocks.filter((b) => b.name !== 'Échauffement');

// Liste écrite à part du code : ce qu'on ne veut jamais voir quand la zone est à épargner
const LEGS = new Set(['ours', 'battements', 'planche_inversee', 'releve_jambes', 'marche_fermier', 'montees_genoux', 'mountain_climbers', 'superman', 'hollow', 'bird_dog', 'planche_laterale', 'rowing_table', 'balances_jambe', ...EXERCISES.filter((e) => e.group === 'jambes' || e.group === 'plio').map((e) => e.id)]);
const ARMS = new Set(['planche', 'planche_laterale', 'planche_dynamique', 'planche_inversee', 'ours', 'mountain_climbers', 'superman', 'bird_dog', 'rollout_ballon', 'pallof', 'marche_fermier', 'moulinets_bras', 'battements', 'squat_goblet', 'sdt_roumain', 'sdt_kettlebell', 'kb_swing', 'squat_barre', 'hip_thrust_barre', ...EXERCISES.filter((e) => e.fatigue.includes('haut')).map((e) => e.id)]);
const PUSH = new Set(['pompes', 'developpe_machine', 'developpe_epaules', 'dips_chaise', 'planche_dynamique']);
const PULL = new Set(['tirage_horizontal', 'tirage_vertical', 'rowing_haltere', 'rowing_table', 'tirage_elastique', 'tirage_bras_tendus', 'nage_elastique', 'tractions', 'pullover', 'y_raise']);
const heavyLoad = (i: RenfoItem) => !!i.load?.includes('réserve') || !!exercise(i.ex)!.gymOnly || exercise(i.ex)!.needs.some((n) => n === 'halteres' || n === 'kettlebell');

const PHASES: (Phase | undefined)[] = [undefined, 'calibrage', 'foncier', 'developpement', 'specifique', 'affutage', 'competition', 'transition'];
const TARGETS: (RenfoFree | undefined)[] = [undefined, 'haut', 'jambes', 'gainage', 'complet'];
const GEAR: Equip[][] = [[], ['elastique'], ['halteres', 'banc'], ['kettlebell'], ['barre_traction', 'swiss_ball'], EQUIPS];
const SPARE: Zone[][] = [[], ['jambes'], ['haut'], ['jambes', 'haut']];

test('balayage : séance valable, dans le créneau, sans la zone à épargner, adaptée à l’âge et au niveau', () => {
  let count = 0;
  const check = (r: Recipe) => {
    count++;
    const s = strength(r);
    const p = s.renfo!;
    const why = () => `${JSON.stringify(r)} → ${s.title} ${s.durationMin} min (estimé ${estimateMin(p)}) : ${items(p).map((i) => i.ex)}`;
    const errors = checkRenfo(p, s.durationMin, { ...DEFAULT_RENFO_SETTINGS, outsideGym: !!r.gym, homeEquip: r.equip ?? [] }, s.title);
    if (errors.length) assert.fail(`${errors} ${why()}`);
    if (s.durationMin > r.min || s.durationMin < 1 || estimateMin(p) > r.min) assert.fail(`durée ${why()}`);
    if (!p.blocks.every((b) => b.items.length && b.rounds >= 1)) assert.fail(`bloc vide ${why()}`);
    if (s.intensity === 'hard' || /—|undefined|NaN/.test(s.title + s.description + JSON.stringify(p))) assert.fail(`texte ${why()}`);
    const age = r.age!;
    for (const i of items(p)) {
      const e = exercise(i.ex)!;
      if (r.spare?.includes('jambes') && LEGS.has(i.ex)) assert.fail(`jambes : ${i.ex} ${why()}`);
      if (r.spare?.includes('haut') && ARMS.has(i.ex)) assert.fail(`haut : ${i.ex} ${why()}`);
      if (e.fatigue.includes('impacts') && (r.level !== 2 || age < 18 || age >= 50 || r.soft || r.newToStrength)) assert.fail(`saut ${why()}`);
      if (age < 18 && heavyLoad(i)) assert.fail(`charge pour un mineur : ${i.ex} ${why()}`);
      if (age >= 50 && i.load?.includes('réserve') && repsCount(i.reps) < 8) assert.fail(`trop lourd à 50 ans et plus ${why()}`);
      const left = /(\d) répétitions en réserve/.exec(i.load ?? '');
      if (left && i.rpe !== 10 - Number(left[1])) assert.fail(`effort et réserve ${why()}`);
      if (r.level === 0 && (i.rpe ?? 0) > 7) assert.fail(`trop dur pour débuter ${why()}`);
    }
    const strict = solicits(p, true);
    if (r.spare?.some((z) => strict.includes(z))) assert.fail(`solicits ${why()}`);
    const main = new Set(work(p).filter((b) => b.name.startsWith('Force')).flatMap((b) => b.items.map((i) => i.ex)));
    if (main.size !== work(p).filter((b) => b.name.startsWith('Force')).reduce((t, b) => t + b.items.length, 0)) assert.fail(`doublon ${why()}`);
    if (/^(Haut du corps(?!,)|Force [AB])/.test(s.title) && main.size >= 4 && ![PUSH, PULL].every((side) => [...main].some((x) => side.has(x)))) assert.fail(`poussée et tirage ${why()}`);
  };
  for (const min of [10, 11, 12, 15, 19, 20, 25, 30, 45, 60, 75])
    for (const level of [0, 1, 2] as const)
      for (const age of [15, 16, 30, 55, 70])
        for (const phase of PHASES)
          for (const target of TARGETS)
            for (const spare of SPARE)
              for (const place of [0, 1, 2, 3])
                for (const week of [0, 2, 5, 9]) {
                  // Les réglages secondaires tournent : toutes les paires passent sans multiplier les cas par 200
                  const k = count;
                  check({ sport: 'strength', quality: 'renfo', min, level, age, phase, target, spare, week, turn: (k * 7) % 5, gym: place === 0, equip: GEAR[(k + (k >> 3)) % GEAR.length], soft: k % 5 === 0, second: k % 3 === 0, newToStrength: k % 7 === 0, swims: k % 4 !== 0, event: k % 11 === 0 ? 'marathon' : undefined });
                }
  assert.ok(count > 100000);
});

test('créneaux de 1 à 9 minutes : jamais plus long que le créneau, jamais d’erreur', () => {
  for (let min = 1; min < 10; min++)
    for (const spare of SPARE) for (const target of TARGETS) {
      const s = make({ min, spare, target });
      assert.ok(s.durationMin <= min && s.durationMin > 0 && items(s.renfo!).length > 0);
    }
});

test('douze semaines : la forme change d’une semaine à l’autre, et les deux séances d’une semaine se complètent', () => {
  for (const target of TARGETS)
    for (const level of [0, 1, 2] as const)
      for (const gym of [false, true]) {
        const recent: string[] = [];
        for (let turn = 0; turn < 12; turn++) {
          const phase = turn < 6 ? 'foncier' : turn < 9 ? 'developpement' : 'specifique';
          const r = { target, level, gym, phase, turn, week: turn % 6, recent: [...recent], min: 45 } as Partial<Recipe>;
          const first = make(r).title;
          assert.notEqual(first, recent[0], `${target} ${level} ${turn}`);
          assert.notEqual(make({ ...r, second: true }).title, first);
          recent.unshift(first);
        }
      }
});

test('progression : les répétitions montent, puis l’exercice ou la charge devient plus dur', () => {
  const at = (week: number, x: Partial<Recipe> = {}) => work(make({ week, turn: 0, phase: 'foncier', level: 1, min: 45, target: 'complet', ...x }).renfo!)[0].items[0];
  // À la maison : 9 puis 13 fentes par jambe, puis le squat bulgare, puis la descente lente
  assert.deepEqual([0, 1, 2].map((w) => repsCount(at(w).reps)), [18, 22, 26]);
  assert.equal(at(3).ex, 'squat_bulgare');
  assert.ok(at(6).tempo);
  // En salle : 8, 10, 12, puis plus lourd et moins de répétitions
  assert.deepEqual([0, 1, 2, 3].map((w) => repsCount(at(w, { gym: true }).reps)), [8, 10, 12, 6]);
  assert.equal(at(4, { gym: true, level: 2, phase: 'developpement' }).rpe, 8);
  // Spécifique et affûtage : moins de séries ; semaine légère : moins que la semaine normale
  const sets = (x: Partial<Recipe>) => work(make({ turn: 0, level: 2, gym: true, min: 60, target: 'complet', ...x }).renfo!).reduce((t, b) => t + b.rounds * b.items.length, 0);
  const full = sets({ phase: 'developpement' });
  assert.ok(sets({ phase: 'specifique' }) < full && sets({ phase: 'affutage' }) < full && sets({ phase: 'developpement', soft: true }) <= full / 2);
});

test('affûtage : un rappel de force, puis rien pour les jambes la semaine de la course', () => {
  for (const turn of [0, 1, 2, 3]) {
    assert.deepEqual([0, 1].map((week) => make({ phase: 'affutage', week, turn }).title), ['Rappel de force', 'Gainage, face et côtés']);
    assert.ok(!solicits(make({ phase: 'affutage', week: 1, turn }).renfo!).includes('jambes'));
  }
});

test('épaules du nageur : un vrai tirage, avec élastique, table ou salle', () => {
  for (const x of [{ equip: ['elastique'] as Equip[] }, { equip: [] }, { gym: true }]) {
    const s = make({ target: 'haut', turn: 1, min: 40, ...x });
    assert.match(s.title, /nageur/);
    assert.ok(items(s.renfo!).some((i) => ['tirage_elastique', 'rowing_table', 'tirage_horizontal'].includes(i.ex)), s.title);
  }
});

test('sauts : rares, courts, réservés aux confirmés', () => {
  const s = make({ target: 'jambes', level: 2, phase: 'developpement', turn: 3, week: 3, min: 45 });
  assert.match(s.title, /Puissance/);
  assert.ok(plioContacts(s.renfo!) > 20 && plioContacts(s.renfo!) <= 100, `${plioContacts(s.renfo!)}`);
  assert.ok(!ids({ target: 'jambes', level: 2, phase: 'developpement', turn: 3, week: 3, min: 45, age: 55 }).some((id) => exercise(id)!.fatigue.includes('impacts')));
});

test('zones : une séance du haut ne compte pas pour les jambes, même avec du gainage', () => {
  assert.deepEqual(solicits(make({ target: 'haut', min: 45 }).renfo!), ['haut']);
  assert.deepEqual(solicits(make({ target: 'jambes', min: 45 }).renfo!), ['jambes']);
  assert.deepEqual(solicits(make({ target: 'complet', level: 1, min: 45 }).renfo!), ['jambes', 'haut']);
  assert.deepEqual((['haut', 'jambes', 'gainage', 'complet'] as const).map(freeZones), [['haut'], ['jambes'], [], ['jambes', 'haut']]);
});

test('cas réel : gêne à la cuisse, trois séances libres du haut du corps, trois parties différentes', () => {
  for (const o of [{ target: 'haut' as const }, {}, { theme: 'haut du corps' }, { target: 'complet' as const }, { target: 'jambes' as const }]) {
    const xs = freeSessions(3, 60, { ...o, spare: ['jambes'] });
    assert.equal(xs.length, 3);
    assert.equal(new Set(xs.map((x) => x.title)).size, 3);
    assert.ok(xs.every((x) => x.libre === 'haut' || x.libre === 'gainage'));
    assert.ok(xs.every((x) => !x.renfo && x.durationMin === 60));
    // Un créneau et un thème, jamais une liste d'exercices
    assert.ok(xs.every((x) => !EXERCISES.some((e) => e.name.length > 7 && x.description.toLowerCase().includes(e.name.toLowerCase()))));
    assert.match(xs[0].title, /poussée/);
    assert.match(xs[1].title, /tirage/);
  }
});

test('séances libres : ses mots dans le titre, la bonne zone, et rien sur la zone à épargner', () => {
  const zones: [string, RenfoFree][] = [['pecs', 'haut'], ['Pectoraux', 'haut'], ['dos', 'haut'], ['bras', 'haut'], ['jambes', 'jambes'], ['bas du corps', 'jambes'], ['bas du dos', 'gainage'], ['abdos', 'gainage'], ['full body', 'complet'], ['pecs et jambes', 'complet'], ['haut du corps sans les jambes', 'haut'], ['épaules et gainage', 'haut'], ['Fessiers', 'jambes'], ['jambes et gainage', 'jambes']];
  for (const [theme, libre] of zones) {
    const [x] = freeSessions(1, 45, { theme });
    assert.equal(x.libre, libre, theme);
    assert.ok(x.title.includes(theme));
    for (const n of [1, 2, 3, 5]) for (const spare of SPARE) for (const y of freeSessions(n, 45, { theme, spare })) assert.ok(!freeZones(y.libre!).some((z) => spare.includes(z)));
  }
  assert.deepEqual(freeSessions(2, 45, { theme: 'pecs, dos' }).map((x) => x.title), ['Muscu libre : pecs', 'Muscu libre : dos']);
  assert.ok(freeSessions(3, 45, { theme: 'Pectoraux' }).every((x) => x.title.includes('Pectoraux')));
  assert.deepEqual(freeSessions(1, 45, { theme: 'jambes', spare: ['jambes'] }), []);
  assert.deepEqual(freeSessions(0, 45), []);
  // La dernière faite n'est pas resservie
  assert.notEqual(freeSessions(1, 45, { target: 'haut', recent: ['Muscu libre : haut du corps complet'] })[0].title, 'Muscu libre : haut du corps complet');
  for (const n of [1, 2, 3, 4, 7]) for (const target of TARGETS) for (const spare of SPARE) assert.equal(freeSessions(n, 45, { target, spare }).length, spare.length > 1 ? 0 : n);
});
