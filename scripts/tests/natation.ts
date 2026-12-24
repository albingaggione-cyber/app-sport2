// Les séances de nage : tout le catalogue balayé, et ce que chaque fiche promet est recalculé à partir de son texte.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { brokenTokens } from '../../src/lib/liveText';
import type { Format } from '../../src/lib/moteur/besoins';
import { swim } from '../../src/lib/moteur/disciplines/natation';
import type { Content, Level, Recipe } from '../../src/lib/moteur/recette';
import { Quality, readClub } from '../../src/lib/moteur/regles';
import type { Phase } from '../../src/lib/types';

const TIMES = ['', '5:00', '6:00', '8:00', '10:00', '12:00', '16:00'];
const who = (swim400: string) => ({ ...DEFAULT_DATA.profile, swim400 });
const sec = (t: string) => (t ? +t.split(':')[0] * 60 + +t.split(':')[1] : 0);
const go = (r: Partial<Recipe>, t = '8:00'): Content => swim({ sport: 'swim', quality: 'technique', min: 60, week: 0, level: 1, age: 30, phase: 'developpement', ...r }, who(t));

const QUALITIES: Quality[] = ['technique', 'endurance', 'long', 'seuil', 'allure400', 'tempo', 'test', 'vma', 'pma', 'cotes', 'renfo'];
const HARD: Quality[] = ['seuil', 'allure400', 'vma', 'pma', 'cotes', 'test'];
const PHASES: Phase[] = ['calibrage', 'foncier', 'developpement', 'specifique', 'affutage', 'competition', 'transition'];
const EVENTS: (Format | undefined)[] = [undefined, 'classtri', 'S', 'M', 'L', 'XL'];

/** Relit une fiche comme un nageur : mètres, mètres au pull-buoy, et secondes de nage et de récup */
function read(text: string, pace: number) {
  // Les parenthèses de cible deviennent un pourcentage ; « ton 400 m » est une allure, pas une distance
  const t = text
    .replace(/(?:un|du|ton|allure|un peu plus lent que ton allure) 400 m/g, '')
    .replace(/\(\{nage(?::\+(\d+))?\}\)/g, (_, n) => `<${n ?? 0}>`)
    .replace(/\(\d\/10 de ressenti\)/g, '<8>');
  const out = { m: 0, pull: 0, sec: 0 };
  const count = (part: string, times: number) => {
    for (const x of part.matchAll(/(?:(\d+) × )?(\d+) m\b([^+]*)/g)) {
      const m = +x[2] * (x[1] ? +x[1] : 1) * times;
      const delta = /<(\d+)>/.exec(x[3]);
      out.m += m;
      if (/^ au pull-buoy/.test(x[3])) out.pull += m;
      out.sec += (m / 100) * (pace + (delta ? +delta[1] : /^ vite/.test(x[3]) ? -pace * 0.06 : /^ de battements/.test(x[3]) ? pace * 0.8 : pace * 0.15));
      const rest = /récup (?:(\d+) min ?)?(?:(\d+)(?: s)?)?/.exec(x[3]);
      if (rest && x[1]) out.sec += (+(rest[1] ?? 0) * 60 + +(rest[2] ?? 0)) * +x[1] * times;
    }
  };
  for (const row of t.split('\n'))
    for (const s of row.split(/(?<=\.) (?=Puis )/)) {
      const g = /(\d+) × \((.*?)\)(.*)/.exec(s);
      if (g) {
        count(g[2], +g[1]);
        const after = /récup (?:(\d+) min ?)?(?:(\d+) s)? ensuite/.exec(g[3]);
        if (after) out.sec += (+(after[1] ?? 0) * 60 + +(after[2] ?? 0)) * +g[1];
      } else count(s, 1);
      const inner = /récup (\d+) s entre/.exec(s);
      if (inner) out.sec += +inner[1] * ((g ? g[2] : s).split(' + ').length - 1) * (g ? +g[1] : 1);
    }
  return out;
}

const seen = { n: 0, titles: new Set<string>() };
function check(r: Partial<Recipe>, t: string) {
  const level = r.level ?? 1;
  const c = go(r, t);
  const say = () => `${JSON.stringify(r)} 400=${t || '?'}\n${c.title} | ${c.durationMin} min | ${c.distanceKm} km | ${c.intensity}\n${c.description}`;
  const ok = (x: unknown, why: string) => x || assert.fail(`${why}\n${say()}`);
  seen.n++;
  seen.titles.add(c.title.replace(/\d+ × (?=[(\d])/, ''));
  const all = `${c.title}\n${c.description}`;
  ok(c.sport === 'swim' && !/undefined|NaN|Infinity|null|—|–/.test(all), 'texte cassé');
  ok(Number.isInteger(c.durationMin) && c.durationMin > 0 && c.durationMin <= r.min!, 'durée hors créneau');
  ok(c.title.length <= 48, 'titre trop long');
  ok(!/plaquettes|apnée/i.test(all), 'matériel ou apnée');
  ok(!brokenTokens(c.description, { profile: who(t), sessions: [], goals: [] }).length && (t || !c.description.includes('{')), 'repère mort');
  if (c.distanceKm === undefined) return ok(r.spare?.length === 2, 'distance absente');
  const m = Math.round(c.distanceKm * 1000);
  const pace = t ? sec(t) / 4 : [200, 150, 120][level];
  const back = read(c.description, pace);
  ok(m > 0 && m % 25 === 0, 'mètres non nageables');
  ok(back.m === m, `mètres du texte ${back.m}, annoncés ${m}`);
  ok(back.sec <= c.durationMin * 60 + 1, `durée relue ${Math.round(back.sec / 60)} min`);
  // Un test tranquille compte des pauses au bord que le texte laisse libres
  if (!/^Test/.test(c.title)) ok(back.sec >= c.durationMin * 60 * 0.6 - 120, `durée gonflée : ${Math.round(back.sec / 60)} min relues`);
  // Volume
  ok(m <= (level ? (level > 1 ? 3500 : 2200) : t || (r.week ?? 0) >= 6 ? 1000 : 600), 'trop de mètres pour ce niveau');
  if (!r.spare?.length) ok(back.pull <= 0.3 * m, 'trop de pull-buoy');
  // Aisance et seuil à leur place
  for (const x of c.description.matchAll(/(en aisance|rythme soutenu|au seuil) \(\{nage:\+(\d+)\}\)/g)) {
    const share = +x[2] / pace;
    const [lo, hi] = x[1] === 'en aisance' ? [0.12, 0.18] : x[1] === 'au seuil' ? [0.04, 0.06] : [0.07, 0.1];
    ok(share >= lo - 0.004 && share <= hi + 0.004, `${x[1]} à +${Math.round(share * 100)} %`);
  }
  // Intensité dite, titre et texte
  const heard = readClub(all, 'swim').intensity;
  if (c.intensity !== 'hard') ok(heard !== 'hard' && !/à fond|vite|sprint/i.test(all), 'annoncé tranquille, mais le texte dit dur');
  else ok(heard === 'hard' || /^Test/.test(c.title), 'dur, mais relu comme facile');
  if (level === 0) ok(c.intensity !== 'hard' && !/allure de ton|au seuil/.test(all), 'trop dur pour un débutant');
  if (r.soft) ok(c.intensity !== 'hard', 'version douce encore dure');
  if (!HARD.includes(r.quality!)) ok(c.intensity !== 'hard', 'dur sans l’avoir demandé');
  if (r.quality === 'long' && !r.spare?.length && /longue/.test(c.title)) ok(c.intensity === 'easy', 'longue pas facile');
  if (r.spare?.length) ok(c.intensity === 'easy' && /aucune gêne/.test(c.description), 'zone à épargner');
  if (r.spare?.includes('jambes')) ok(!/battements (souples|réguliers)|de battements/.test(all) && /[Ss]ans battements/.test(all), 'jambes sollicitées');
  if (r.spare?.includes('haut')) ok(!/pull|crawl|nage complète/.test(all) && /bras le long du corps/.test(all) && m <= 400, 'haut du corps sollicité');
  if (seen.n % 50 === 0) assert.deepEqual(go(r, t), c);
}

test('balayage : durée, mètres, volume, allures, intensité', () => {
  for (const t of TIMES)
    for (const quality of QUALITIES)
      for (const level of [0, 1, 2] as Level[])
        for (const min of [20, 30, 45, 60, 120])
          for (const age of [16, 30, 65])
            for (const phase of PHASES)
              for (const event of phase === 'specifique' || phase === 'affutage' ? EVENTS : [undefined, 'M' as Format])
              {
                // Toutes les combinaisons, et les semaines passées à tour de rôle : sinon 600 000 fiches pour rien de plus
                const [week, turn] = [[0, 0], [1, 5], [3, 2], [6, 7], [12, 101]][seen.n % 5];
                check({ quality, level, min, age, phase, event, week, turn, specific: phase === 'specifique' || phase === 'affutage' }, t);
              }
});

test('balayage : douce, deuxième, zones à épargner, éducatifs du club, toutes les minutes', () => {
  for (const t of TIMES)
    for (const quality of QUALITIES)
      for (const level of [0, 1, 2] as Level[])
        for (const min of [10, 15, 25, 35, 40, 47, 50, 75, 105])
          for (const more of [{ soft: true }, { second: true }, { soft: true, second: true, age: 16 }, { spare: ['jambes'] }, { spare: ['haut'] }, { spare: ['jambes', 'haut'] }, { spare: ['jambes'], age: 65, soft: true }, { drills: ['rattrapé'] }, { drills: ['godille', 'water-polo', 'inconnu'] }] as Partial<Recipe>[])
            for (let turn = seen.n % 2; turn < 8; turn += 2) check({ quality, level, min, week: turn, turn, ...more }, t);
  assert.ok(seen.titles.size > 60, `${seen.titles.size} formes`);
});

test('une qualité dure reste dure quand le créneau le permet, et le dit quand elle ne l’est plus', () => {
  for (const quality of HARD)
    for (const t of TIMES)
      for (const level of [1, 2] as Level[])
        for (let turn = 0; turn < 6; turn++)
          for (const phase of PHASES.filter((x) => x !== 'transition')) assert.equal(go({ quality, level, min: 60, turn, week: turn, phase }, t).intensity, 'hard', `${quality} ${t} ${level} ${phase}`);
  assert.equal(go({ quality: 'allure400', min: 15 }, '16:00').intensity, 'easy');
  assert.match(go({ quality: 'allure400', min: 30 }).title, /^Allure 400 m/);
  assert.match(go({ quality: 'seuil' }).title, /^Seuil nage/);
});

/** Les titres d'un cycle, avec la mémoire que la semaine transmet (deux semaines) */
function cycle(r: Partial<Recipe>, t: string, weeks = 12): Content[] {
  const done: Content[] = [];
  for (let turn = 0; turn < weeks; turn++) done.push(go({ ...r, turn, week: turn, recent: done.slice(-2).reverse().map((x) => x.title) }, t));
  return done;
}
const shape = (c: Content) => c.title.replace(/\d+ × (?=[(\d])/, '');

test('douze semaines : jamais deux fois la même forme de suite', () => {
  for (const quality of ['technique', 'endurance', 'long', 'seuil', 'allure400', 'tempo'] as Quality[])
    for (const t of TIMES)
      for (const level of [0, 1, 2] as Level[])
        for (const age of [16, 30, 65])
          for (const phase of ['foncier', 'developpement', 'specifique'] as Phase[]) {
            // Un débutant allonge sa nage par étapes : le même titre revient, avec une répétition de plus
            if (quality === 'long' && !level) continue;
            const xs = cycle({ quality, level, age, phase, event: 'M', specific: phase === 'specifique' }, t);
            for (let i = 1; i < xs.length; i++) assert.notEqual(shape(xs[i]), shape(xs[i - 1]), `${quality} niveau ${level} ${t || '?'} ${age} ans ${phase}, semaine ${i} : ${xs.map((x) => x.title).join(' | ')}`);
          }
});

test('sans mémoire des titres, la rotation change quand même, et la deuxième séance diffère de la première', () => {
  for (const quality of ['technique', 'endurance'] as Quality[])
    for (const level of [0, 1, 2] as Level[])
      for (let turn = 0; turn < 12; turn++) {
        const r = { quality, level, turn, week: 3 };
        assert.notEqual(shape(go(r)), shape(go({ ...r, turn: turn + 1 })));
        assert.notEqual(shape(go(r)), shape(go({ ...r, second: true })));
      }
});

/** Mètres du cœur de la séance */
const core = (c: Content) => +/(\d+) × /.exec(c.title)![1] * +/× (\d+) m/.exec(c.title)![1];

test('la même forme grossit, puis la récup raccourcit, sans dépasser un plafond', () => {
  const same = (quality: Quality, turn: number, week: number, level: Level = 2) => go({ quality, level, turn, week, min: 75, phase: 'developpement' }, '6:00');
  for (const quality of ['seuil', 'allure400', 'endurance'] as Quality[]) {
    const ds = [0, 1, 2, 3, 4, 5, 6].map((week) => same(quality, 0, week));
    assert.equal(new Set(ds.map(shape)).size, 1, ds.map((x) => x.title).join(' | '));
    for (let i = 1; i < ds.length; i++) assert.ok(core(ds[i]) >= core(ds[i - 1]));
    assert.ok(core(ds[4]) > core(ds[0]) * 1.2, `${quality} : ${ds.map((x) => x.title).join(' | ')}`);
    assert.equal(core(same(quality, 0, 30)), core(same(quality, 0, 12)));
  }
  const rest = (c: Content) => +/Corps : .*?récup (\d+) s/.exec(c.description)![1];
  assert.ok(rest(same('seuil', 0, 12)) < rest(same('seuil', 0, 0)));
  assert.ok(go({ level: 0, week: 5 }, '').distanceKm! > go({ level: 0, week: 0 }, '').distanceKm!);
});

test('phases, âge et niveau changent la dose', () => {
  const a = (x: Partial<Recipe>) => core(go({ quality: 'allure400', turn: 0, week: 3, min: 75, ...x }, '6:00'));
  assert.ok(a({ phase: 'affutage' }) < a({}));
  assert.ok(a({ age: 65 }) < a({}) && a({ age: 16 }) < a({}));
  assert.ok(a({ level: 2 }) > a({}));
  assert.ok(go({ phase: 'affutage' }).distanceKm! < go({}).distanceKm! * 0.7);
  const titles = (x: Partial<Recipe>) => Array.from({ length: 12 }, (_, turn) => go({ turn, week: 3, ...x }).title).join(' | ');
  assert.match(titles({ phase: 'specifique', specific: true, event: 'M' }), /eau libre/);
  assert.doesNotMatch(titles({ phase: 'specifique', specific: true, event: 'classtri' }), /eau libre/);
  assert.match(titles({ phase: 'specifique', specific: true, event: 'S', quality: 'allure400' }), /Départ de course.*cassé|cassé.*Départ de course/);
  assert.match(titles({ phase: 'foncier', quality: 'allure400' }), /vitesse/);
});

test('éducatifs : ceux du club d’abord, un seul thème pendant deux semaines', () => {
  const theme = (turn: number, drills?: string[], level: Level = 1) => /Consigne : ([^.]*)/.exec(Array.from({ length: 7 }, (_, i) => go({ turn, level, drills, recent: [], week: 0, quality: i ? 'allure400' : 'technique' }).description).find((x) => x.includes('Consigne')) ?? '')?.[1];
  for (const drills of [undefined, ['manchot', 'godille']]) for (const k of [0, 2, 4]) assert.equal(theme(k, drills), theme(k + 1, drills));
  assert.notEqual(theme(1), theme(2));
  assert.match(theme(0, ['godille'])!, /petits huit/);
  assert.doesNotMatch(theme(2, ['godille'])!, /petits huit/);
});

test('test : un vrai 400 au chrono pour les réguliers, rien de poussé au niveau 0, repli facile si le créneau est trop court', () => {
  const t = go({ quality: 'test', min: 45 }, '');
  assert.equal(t.title, 'Test 400 m nage');
  assert.equal(t.intensity, 'hard');
  const soft = go({ quality: 'test', min: 45, level: 0 }, '');
  assert.match(soft.title, /^Test 200 m tranquille/);
  assert.equal(soft.intensity, 'moderate');
  assert.doesNotMatch(go({ quality: 'test', min: 20 }, '16:00').title, /^Test/);
});

test('sans niveau, âge, phase ni numéro de semaine : une séance normale quand même', () => {
  const c = swim({ sport: 'swim', quality: 'technique', min: 60, week: 0 }, who('8:00'));
  assert.ok(c.distanceKm! >= 1200 / 1000 && c.durationMin <= 60);
});
