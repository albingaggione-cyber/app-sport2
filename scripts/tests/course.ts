// La bibliothèque de course à pied : toutes les commandes possibles, relues comme un athlète lirait la fiche.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { brokenTokens, LiveData } from '../../src/lib/liveText';
import type { Format } from '../../src/lib/moteur/besoins';
import { run, shapeOf } from '../../src/lib/moteur/disciplines/course';
import type { Content, Level, Recipe } from '../../src/lib/moteur/recette';
import { Quality, readClub } from '../../src/lib/moteur/regles';
import type { Phase } from '../../src/lib/types';

const who = (vmaKmh: number) => ({ ...DEFAULT_DATA.profile, vmaKmh });
const live = (vma: number): LiveData => ({ profile: who(vma), sessions: [], goals: [] });
const go = (r: Partial<Recipe> & { quality: Quality }, vma = 15) => run({ sport: 'run', min: 60, week: 0, ...r }, who(vma));

const QUALITIES: Quality[] = ['endurance', 'long', 'vma', 'seuil', 'tempo', 'cotes', 'test'];
const HARD: Quality[] = ['vma', 'seuil', 'cotes', 'test'];
const PHASES: (Phase | undefined)[] = ['calibrage', 'foncier', 'developpement', 'specifique', 'affutage', 'competition', 'transition', undefined];
const EVENTS: Format[] = ['classtri', 'S', 'M', 'L', 'XL', 'duathlon', 'course', 'marathon', 'velo', 'forme'];
const MINS = [15, 20, 25, 27, 30, 35, 40, 45, 50, 55, 60, 75, 90, 120, 180];
const AGES = [15, 16, 30, 55, 68];
const LEVELS: Level[] = [0, 1, 2];

// ---------- Relire la fiche ----------

const seconds = (t: string) => {
  const m = /^(\d+) (?:min(?: (\d+))?|s)$/.exec(t);
  assert.ok(m, `durée illisible : ${t}`);
  return t.endsWith('s') ? +m[1] : +m[1] * 60 + +(m[2] ?? 0);
};
const T = '(\\d+ min \\d+|\\d+ min|\\d+ s)';

/** Secondes décrites par la ligne « Corps », recomptées depuis ses répétitions, et secondes d'effort */
function readBody(text: string): { total: number; work: number } {
  let t = text.replace(/\{allure:[^}]+\}/g, '');
  const pauses = /Entre les séries, (\d+) min/.exec(t);
  const sets = +(/(\d+) séries de/.exec(t)?.[1] ?? 1);
  const pyramid = /efforts de ([\d-]+) min/.exec(t);
  if (pyramid) {
    const xs = pyramid[1].split('-').map(Number);
    const sum = xs.reduce((a, b) => a + b, 0);
    return { total: (sum + (sum - xs.at(-1)!) / 2) * 60, work: sum * 60 };
  }
  t = t.replace(/\d+ m \(environ ([^)]+) chacun\)/, '$1');
  const strides = /puis (\d+) lignes droites de 20 s, récup 1 min/.exec(t);
  const lead = +(/^(?:\d+ séries de )?(\d+) min(?! \d)/.exec(t)?.[1] ?? 0);
  if (strides) return { total: lead * 60 + +strides[1] * 80, work: 0 };
  const reps = new RegExp(`(\\d+) × ${T}`).exec(t);
  if (!reps) return { total: (lead + +(/, puis (\d+) min/.exec(t)?.[1] ?? 0)) * 60, work: /d'un bloc/.test(t) ? lead * 60 : 0 };
  const [n, work] = [+reps[1], seconds(reps[2])];
  const rest = /sans récup/.test(t) ? 0 : seconds(new RegExp(`récup ${T}`).exec(t)![1]);
  // « 78 min facile, puis 2 × 12 min » : le facile compte aussi
  const before = reps.index > 0 && /^\d+ min/.test(t) ? lead * 60 : 0;
  return { total: before + sets * (n * work + (n - 1) * rest) + (sets - 1) * +(pauses?.[1] ?? 0) * 60, work: sets * n * work };
}

function read(x: Content) {
  const lines = x.description.split('\n');
  assert.equal(lines.length, 3);
  const [warm, body, cool] = lines;
  const start = /^Échauffement : (\d+) min/.exec(warm);
  const heart = /^Corps : (.+)$/.exec(body);
  const end = /^Retour au calme : (\d+) min/.exec(cool);
  assert.ok(start && heart && end, 'trois lignes attendues');
  const extra = /puis 4 accélérations de 15 s avec 45 s en trottinant, puis 3 min de marche/.test(warm) ? 7 : 0;
  const said = /\((\d+) min en tout\)/.exec(body);
  const { total, work } = readBody(heart[1]);
  const min = said ? +said[1] : total / 60;
  assert.ok(min * 60 >= total - 0.01 && min * 60 - total < 60, `corps annoncé ${min} min, décrit ${total / 60}`);
  return { min: +start[1] + extra + min + +end[1], work: work / 60, warm: +start[1] + extra, cool: +end[1] };
}

const seenText = new Map<string, ReturnType<typeof read>>();
/** Tout ce qui doit être vrai de n'importe quelle séance */
function check(r: Recipe, x: Content, vma: number) {
  const { min, quality, level = 1, age = 30, soft } = r;
  assert.ok(x.durationMin > 0 && x.durationMin <= min && Number.isInteger(x.durationMin), `durée ${x.durationMin} pour ${min}`);
  let got = seenText.get(x.title + x.description);
  if (!got) {
    got = read(x);
    seenText.set(x.title + x.description, got);
    assert.doesNotMatch(x.title + x.description, /NaN|undefined|null|Infinity|[—–]|\s-\d|\b0 (?:min|s|×)/);
    assert.ok(x.title.length <= 50, 'titre trop long');
    assert.deepEqual(brokenTokens(x.description, live(vma)), []);
    assert.doesNotMatch(x.description.replace(/\{allure:\d+(\.\d+)?(-\d+(\.\d+)?)?\}/g, ''), /[{}]/, 'repère mal écrit');
    if (!vma) assert.doesNotMatch(x.description, /\{/);
    // Le titre et la fiche racontent les mêmes répétitions
    const reps = /(\d+) × (\d+ m\b|\d+(?= min| s|\/))/.exec(x.title);
    if (reps) assert.ok(x.description.includes(`${reps[1]} × ${reps[2]}`), 'titre et fiche en désaccord');
  }
  assert.equal(got.min, x.durationMin, 'somme décrite et durée');
  assert.ok(got.warm >= 3 && got.cool >= 2);

  // Intensité, titre et lecture des règles d'accord
  const title = readClub(x.title, 'run');
  if (level === 0) assert.notEqual(x.intensity, 'hard');
  if (soft) assert.notEqual(x.intensity, 'hard');
  if (x.intensity === 'hard') {
    assert.ok(HARD.includes(quality), 'dur sans l’avoir demandé');
    assert.equal(title.intensity, 'hard');
    if (quality !== 'test') assert.equal(title.quality, quality);
    else assert.match(x.title, /^Test/);
    assert.ok(got.warm >= (age >= 50 && min >= 40 ? 15 : 10), 'échauffement trop court avant du dur');
  } else if (x.intensity === 'easy') {
    assert.notEqual(readClub(`${x.title}\n${x.description}`, 'run').intensity, 'hard', 'facile qui se lit dur');
    if (HARD.includes(quality) && level && !soft && !r.spare) assert.ok(min < 35 || (min < 45 && age >= 50), `repli facile alors qu’il y a ${min} min`);
  } else assert.ok(quality === 'tempo' || quality === 'long' || soft || level === 0, 'modéré inattendu');
  if (/^Test/.test(x.title)) assert.equal(quality, 'test');

  // Doses bornées
  const most = { vma: [6, 15, 22], seuil: [15, 28, 36], tempo: [15, 32, 42], cotes: [16, 19, 25], long: r.event === 'marathon' ? [0, 45, 60] : [0, 30, 45] }[quality as string];
  if (most && !/^(Marche|Footing)/.test(x.title)) assert.ok(got.work <= most[level] * (age < 18 || age >= 60 ? 0.9 : 1) + 0.01, `trop de travail : ${got.work} min`);
  if (level === 0) assert.ok(x.durationMin <= (quality === 'long' || r.week > 7 || r.recent ? min : 45));
  if (age < 18) assert.ok(quality !== 'long' || x.durationMin <= 75);

  // Distance plausible : entre la marche et la VMA
  if (!vma) assert.equal(x.distanceKm, undefined);
  else {
    const speed = x.distanceKm! / (x.durationMin / 60);
    assert.ok(Math.abs(speed / vma - (level === 0 ? 0.5 : 0.69)) < (level === 0 ? 0.3 : 0.12) + 0.3 / (vma * (x.durationMin / 60)), `distance ${x.distanceKm} km en ${x.durationMin} min à VMA ${vma}`);
  }
}

test('toutes les commandes : durée tenue, somme juste, intensité vraie, dose bornée, repères vivants', () => {
  let k = 0;
  const RECENT = [undefined, [], ['VMA 8 × 1 min', 'Footing'], ['Marche-course 4 × 3 min', 'Seuil 3 × 6 min'], ['Footing en continu 40 min', 'Footing en continu 40 min']];
  for (const quality of QUALITIES) for (const min of MINS) for (const level of LEVELS) for (const age of AGES) for (const phase of PHASES) for (const event of EVENTS) for (let week = 0; week <= 8; week++) {
    // Options et VMA tournent sur un cycle premier avec les boucles : toutes les paires finissent par se croiser
    k++;
    const r: Recipe = { sport: 'run', quality, min, level, age, phase, event, week, turn: k % 11, soft: k % 7 === 0, second: k % 13 < 4, indoor: k % 17 < 5, longHills: k % 19 < 6, specific: k % 23 < 9, recent: RECENT[k % 29 % 5], spare: k % 31 === 0 ? ['jambes'] : undefined };
    const vma = [0, 15, 9, 17.5, 12, 21][k % 37 % 6];
    try {
      check(r, run(r, who(vma)), vma);
    } catch (e) {
      const x = run(r, who(vma));
      throw new Error(`${(e as Error).message}\n${JSON.stringify(r)} VMA ${vma}\n${x.title} (${x.durationMin} min, ${x.distanceKm} km, ${x.intensity})\n${x.description}`);
    }
  }
});

test('toutes les options croisées entre elles, sur des créneaux courants', () => {
  for (const quality of QUALITIES) for (const min of [25, 45, 60]) for (const level of LEVELS) for (const age of AGES) for (const phase of PHASES) for (const event of ['classtri', 'S', 'marathon'] as Format[]) for (const turn of [0, 1, 2]) for (let flags = 0; flags < 32; flags++) {
    const r: Recipe = { sport: 'run', quality, min, level, age, phase, event, week: 3, turn, soft: !!(flags & 1), second: !!(flags & 2), indoor: !!(flags & 4), longHills: !!(flags & 8) };
    const vma = flags & 16 ? 14 : 0;
    try {
      check(r, run(r, who(vma)), vma);
    } catch (e) {
      throw new Error(`${(e as Error).message}\n${JSON.stringify(r)} VMA ${vma}`);
    }
  }
});

test('même commande, même séance', () => {
  const r = { quality: 'vma', min: 55, week: 2, turn: 5, recent: ['VMA 10 × 1 min'] } as const;
  assert.deepEqual(go({ ...r, recent: [...r.recent] }), go({ ...r, recent: [...r.recent] }));
});

test('douze semaines : jamais la même forme deux semaines de suite', () => {
  const plan: Phase[] = [...Array(4).fill('foncier'), ...Array(4).fill('developpement'), ...Array(3).fill('specifique'), 'affutage'];
  for (const quality of ['vma', 'seuil', 'tempo', 'cotes', 'endurance'] as Quality[]) for (const level of [1, 2] as Level[]) for (const age of AGES) for (const event of EVENTS) for (const vma of [0, 15]) for (const indoor of [false, true]) {
    const recent: string[] = [];
    const shapes = plan.map((phase, i) => {
      const x = go({ quality, level, age, event, phase, indoor, min: 55, week: i % 4, turn: i, recent: recent.slice(0, 2) }, vma);
      recent.unshift(x.title);
      return shapeOf(x.title);
    });
    shapes.forEach((s, i) => assert.ok(!i || s !== shapes[i - 1] || (event === 'classtri' && plan[i] === 'affutage'), `${quality} niveau ${level}, ${age} ans, ${event}, VMA ${vma}, tapis ${indoor} : ${shapes.join(' | ')}`));
    if (!indoor && quality !== 'endurance') assert.ok(new Set(shapes).size >= (age < 18 || quality === 'cotes' ? 3 : 4), shapes.join(' | '));
  }
});

test('deux séances du même type dans la semaine : deux formes', () => {
  for (const quality of ['vma', 'seuil', 'tempo', 'cotes'] as Quality[]) for (const phase of PHASES) for (const turn of [0, 1, 2, 3]) for (const recent of [undefined, ['VMA 8 × 1 min', 'Seuil 4 × 4 min', 'Côtes 8 × 45 s']]) {
    const r = { quality, phase, turn, recent, event: 'S' as Format };
    // Affûtage : l'allure du jour J et rien d'autre
    if ((quality === 'seuil' || quality === 'tempo') && ['affutage', 'competition'].includes(phase!)) continue;
    assert.notEqual(shapeOf(go(r).title), shapeOf(go({ ...r, second: true }).title));
  }
});

test('la dose monte sur trois à six semaines, puis se stabilise ; elle change peu d’une forme à l’autre', () => {
  const work = (r: Partial<Recipe> & { quality: Quality }) => read(go({ min: 75, ...r })).work;
  const average = (r: Partial<Recipe> & { quality: Quality }) => [0, 1, 2, 3, 4, 5, 6, 7].reduce((t, turn) => t + work({ ...r, turn }), 0) / 8;
  for (const quality of ['vma', 'seuil', 'tempo'] as Quality[]) for (const level of [1, 2] as Level[]) {
    const by = [0, 1, 2, 3, 4, 5, 8].map((week) => average({ quality, level, week, phase: 'foncier' }));
    assert.ok(by[3] > by[0] * 1.15 && by[5] >= by[3], `${quality} ${level} : ${by}`);
    by.forEach((x, i) => assert.ok(!i || x >= by[i - 1] * 0.95, `${quality} ${level} : ${by}`));
    const taper = average({ quality, level, week: 0, phase: 'affutage' });
    assert.ok(taper < by[5] * 0.7, `affûtage ${taper} contre ${by[5]}`);
    for (const week of [0, 3]) {
      const all = [0, 1, 2, 3, 4, 5, 6, 7].map((turn) => work({ quality, level, week, turn, phase: 'developpement' }));
      assert.ok(Math.max(...all) <= Math.min(...all) * 1.7, `${quality} ${level} semaine ${week} : ${all}`);
    }
  }
  // Jeunes et 50 ans et plus : moins de travail, à niveau égal
  for (const quality of ['vma', 'seuil', 'cotes'] as Quality[]) for (const age of [16, 55, 68]) assert.ok(average({ quality, age, week: 3 }) < average({ quality, age: 30, week: 3 }));
  const race = [0, 2, 5].map((week) => work({ quality: 'long', level: 2, min: 120, week, turn: 0, event: 'marathon', phase: 'specifique' }));
  assert.ok(race[0] < race[1] && race[1] < race[2], `allure marathon : ${race}`);
});

test('débutant : de 8 × 1 min à 30 min d’affilée, sans saut ni retour à zéro', () => {
  const titles = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((week) => go({ quality: 'endurance', level: 0, min: 45, week }, 0).title);
  assert.equal(titles[0], 'Marche-course 8 × 1 min');
  assert.equal(titles[9], 'Footing en continu 30 min');
  assert.equal(new Set(titles).size, 10);
  // Une nouvelle phase remet `week` à zéro : il garde son étape, et la suivante vient après deux séances
  const four = 'Marche-course 4 × 3 min';
  assert.equal(go({ quality: 'endurance', level: 0, min: 45, week: 0, recent: [four] }).title, four);
  assert.equal(go({ quality: 'endurance', level: 0, min: 45, week: 0, recent: [four, four] }).title, 'Marche-course 3 × 5 min');
  // En retard sur le plan : jamais deux étapes d'un coup. Rien couru depuis deux semaines : on redescend
  assert.equal(go({ quality: 'endurance', level: 0, min: 45, week: 8, recent: [four] }).title, 'Marche-course 3 × 5 min');
  assert.equal(go({ quality: 'endurance', level: 0, min: 45, week: 8, recent: [] }).title, 'Marche-course 5 × 2 min');
  // VMA, seuil, côtes : du marche-course tant qu'il ne court pas 30 min, puis du doux
  for (const quality of ['vma', 'seuil', 'cotes', 'tempo'] as Quality[]) {
    assert.match(go({ quality, level: 0, week: 0 }).title, /^Marche-course/);
    assert.match(go({ quality, level: 0, week: 12 }).title, /dou(x|ce)/);
  }
  assert.match(go({ quality: 'test', level: 0, min: 45 }).title, /^Test doux/);
  assert.match(go({ quality: 'test', level: 1, min: 45 }).title, /^Test VMA/);
});

test('chaque course laisse sa marque', () => {
  const titles = (r: Partial<Recipe> & { quality: Quality }) => [0, 1, 2, 3, 4, 5].map((turn) => go({ week: 2, min: 75, level: 2, ...r, turn }).title).join(' | ');
  assert.match(titles({ quality: 'vma', event: 'classtri', phase: 'specifique' }), /allure 3000 m/);
  assert.doesNotMatch(titles({ quality: 'vma', event: 'classtri', phase: 'foncier' }), /allure 3000 m/);
  for (const event of ['M', 'L', 'marathon', 'course'] as Format[]) assert.match(titles({ quality: 'long', event, phase: 'specifique' }), /allure de course/);
  for (const event of ['classtri', 'S', 'XL'] as Format[]) assert.doesNotMatch(titles({ quality: 'long', event, phase: 'specifique' }), /allure de course/);
  assert.doesNotMatch(titles({ quality: 'long', event: 'marathon', phase: 'foncier' }), /allure de course/);
  assert.doesNotMatch(titles({ quality: 'long', event: 'marathon', phase: 'specifique', age: 16 }), /allure de course/);
  assert.match(titles({ quality: 'seuil', event: 'S', phase: 'specifique' }), /allure de course/);
  assert.match(titles({ quality: 'vma', phase: 'affutage' }), /^Rappel/);
  // Le chrono visé passe avant l'allure d'usage
  assert.match(go({ quality: 'long', event: 'marathon', phase: 'specifique', turn: 0, min: 120, racePct: 79 }).description, /\{allure:79\}/);
});

test('tapis : pas de 30/30 ni de sprint en côte ; jambes à épargner : que du facile', () => {
  for (const quality of QUALITIES) for (const phase of PHASES) for (const turn of [0, 1, 2, 3, 4, 5]) for (const level of LEVELS) {
    const x = go({ quality, phase, turn, level, indoor: true, week: 12 });
    assert.doesNotMatch(`${x.title} ${x.description}`, /30\/30|30\/15|Côtes courtes|200 m|parcours|arbre|sur piste|tour de piste|bosses|en redescendant/);
    if (quality !== 'long') assert.equal(go({ quality, phase, turn, level: 1, spare: ['jambes'] }).intensity, 'easy');
  }
});

test('titres courts et stables, quel que soit le nombre de répétitions', () => {
  assert.equal(shapeOf('VMA 2 × 8 × 30/30'), shapeOf('Rappel : VMA 6 × 30/30'));
  assert.notEqual(shapeOf('VMA 2 × 8 × 30/30'), shapeOf('VMA 2 × 8 × 30/15'));
  assert.equal(shapeOf('Pyramide VMA 1-2-3-2-1 min'), shapeOf('Pyramide VMA 1-2-2-1 min'));
  assert.equal(shapeOf('Tempo continu 20 min'), shapeOf('Tempo continu 25 min'));
  assert.notEqual(shapeOf('Seuil 3 × 6 min'), shapeOf('Seuil 3 × 8 min'));
  assert.equal(shapeOf('Footing et 4 lignes droites'), shapeOf('Footing et 6 lignes droites'));
});

test('chaque forme du catalogue sert à quelqu’un', () => {
  const served = new Set<string>();
  for (const quality of QUALITIES) for (const phase of PHASES) for (const event of EVENTS) for (const level of LEVELS) for (const soft of [false, true]) for (const longHills of [false, true]) for (let turn = 0; turn < 8; turn++) for (const week of [0, 1, 5, 12]) served.add(shapeOf(go({ quality, phase, event, level, soft, longHills, turn, week, min: 75 }).title));
  for (const name of ['vma 30/30', 'vma 30/15', 'vma 45/45', 'vma 1 min', 'vma 200 m', 'vma 400 m', 'vma 2 min', 'vma 3 min', 'vma 4 min', 'vma 1000 m', 'pyramide vma', 'fartlek vma 1 min', 'vma, allure 3000 m, 3 min', 'vma, allure 3000 m, 2 min', 'seuil 3 min', 'seuil 4 min', 'seuil 6 min', 'seuil 8 min', 'seuil 10 min', 'seuil 12 min', 'seuil 1000 m', 'seuil, allure de course 5 min', 'tempo 4 min', 'tempo 5 min', 'tempo 8 min', 'tempo continu', 'tempo progressif', 'tempo, allure de course 8 min', 'côtes courtes 12 s', 'côtes 30 s', 'côtes 45 s', 'côtes 1 min', 'côtes longues 1 min 30', 'côtes longues 2 min', 'côtes longues 3 min', 'vma douce 30/30', 'vma douce 45 s', 'tempo doux 3 min', 'tempo doux 5 min', 'côtes douces 20 s', 'côtes douces 40 s', 'footing', 'footing et lignes droites', 'footing progressif', 'footing vallonné', 'footing de récupération', 'sortie longue', 'sortie longue vallonnée', 'sortie longue, fin progressive', 'sortie longue, allure de course', 'marche-course 1 min', 'allure de course 5 min', 'test vma, 6 minutes', 'test doux, 12 minutes'])
    assert.ok(served.has(name), `${name} jamais servie : ${[...served].join(' | ')}`);
});
