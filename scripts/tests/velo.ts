import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Format } from '../../src/lib/moteur/besoins';
import { bike, followSteps } from '../../src/lib/moteur/disciplines/velo';
import type { Content, Level, Recipe } from '../../src/lib/moteur/recette';
import { Quality, readClub } from '../../src/lib/moteur/regles';
import { resizeSteps } from '../../src/lib/moteur/seances';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import type { Phase, Profile, Session, WorkoutStep } from '../../src/lib/types';
import { toZwo } from '../../src/lib/zwo';

const withFtp: Profile = { ...DEFAULT_DATA.profile, ftpW: 250, weightKg: 70 };
const noFtp: Profile = { ...withFtp, ftpW: 0 };
const make = (x: Partial<Recipe>, p = withFtp) => bike({ sport: 'bike', quality: 'endurance', min: 60, week: 0, level: 1, age: 30, phase: 'developpement', ...x }, p);

const QUALITIES: Quality[] = ['pma', 'vma', 'seuil', 'tempo', 'cotes', 'long', 'endurance', 'test'];
const MINS = [30, 35, 40, 45, 50, 60, 75, 95, 120, 180, 300];
const PHASES: Phase[] = ['calibrage', 'foncier', 'developpement', 'specifique', 'affutage', 'competition', 'transition'];
const EVENTS: (Format | undefined)[] = [undefined, 'S', 'M', 'XL', 'velo', 'duathlon'];
const MODES: Partial<Recipe>[] = [{}, { soft: true }, { second: true }, { indoor: true }, { second: true, indoor: true }];

const sum = (ss: WorkoutStep[]) => ss.reduce((t, x) => t + x.min, 0);
const minutes = (text: string, label: string) => ((m) => (m ? +m[1] + +(m[2] ?? 0) / 60 : 0))(new RegExp(`^${label} : (\\d+) min(?: (\\d\\d)\\b)?`, 'm').exec(text));
const labelled = (ss: WorkoutStep[], label: string) => sum(ss.filter((x) => x.label === label));
/** Minutes au-dessus de 78 % de FTP : le travail de la séance */
const work = (ss: WorkoutStep[]) => sum(ss.filter((x) => x.pct > 78 && x.label !== 'Mise en route' && x.label !== 'Ouverture'));
const key = (c: Content) => `${c.title}|${c.description}|${c.durationMin}|${c.intensity}`;

/** Toutes les séances différentes que le vélo sait écrire, avec une commande qui les produit */
function everything(): Map<string, { r: Recipe; c: Content }> {
  const out = new Map<string, { r: Recipe; c: Content }>();
  for (const quality of QUALITIES)
    for (const min of MINS)
      for (const level of [0, 1, 2] as Level[])
        for (const age of [16, 30, 52, 65])
          for (const phase of PHASES)
            for (const event of EVENTS)
              for (const week of [0, 3, 9])
                for (const turn of [0, 1, 2])
                  for (const mode of MODES) {
                    const r: Recipe = { sport: 'bike', quality, min, level, age, phase, event, week, turn, specific: phase === 'specifique', ...mode };
                    const c = bike(r, (min + week + turn) % 2 ? withFtp : noFtp);
                    assert.ok(c.durationMin <= min, `${c.title} : ${c.durationMin} > ${min}`);
                    if (level === 0) assert.ok(c.intensity !== 'hard' && Math.max(...c.steps!.map((x) => x.pct)) <= 80 && work(c.steps!) <= Math.max(24, min * 0.3), `débutant : ${c.title}`);
                    if (mode.soft) assert.notEqual(c.intensity, 'hard', c.title);
                    // Une qualité dure donne du dur, sauf force, douceur, débutant et créneau trop court pour un test
                    if (level && !mode.soft && ['pma', 'vma', 'seuil', 'cotes', 'test'].includes(quality) && !(quality === 'test' && min < 40)) assert.ok(c.intensity === 'hard' || /^Force/.test(c.title), `${quality} ${min} → ${c.title}`);
                    if (age < 18) assert.ok(!/30\/15|relances|^Force|20 minutes/.test(c.title), c.title);
                    if (mode.indoor) assert.ok(!/côte/.test(c.title) && c.distanceKm === undefined, c.title);
                    if (!out.has(key(c))) out.set(key(c), { r, c });
                  }
  return out;
}
const all = everything();

test('toutes les séances : blocs, durées et texte disent la même chose', () => {
  assert.ok(all.size > 1000, String(all.size));
  for (const { r, c } of all.values()) {
    const ctx = `${c.title} (${JSON.stringify(r)})\n${c.description}`;
    const ss = c.steps!;
    assert.ok(Math.abs(sum(ss) - c.durationMin) < 0.001, ctx);
    assert.ok(ss.length <= 80 && ss.every((x) => Number.isFinite(x.min) && x.min > 0 && Number.isFinite(x.pct) && x.pct >= 45 && x.pct <= 160), ctx);
    assert.ok(!/NaN|undefined|null|—|–/.test(key(c)), ctx);
    assert.ok(c.distanceKm === undefined || (c.distanceKm > 0 && c.distanceKm / (c.durationMin / 60) < 36), ctx);
    // Avant du dur : 8 min d'échauffement au moins ; à la fin, 4 min de souple au moins
    if (work(ss)) assert.ok(ss[0].min >= 8 && ss[0].label === 'Échauffement' && ss.at(-1)!.min >= 4, ctx);
    for (const label of ['Échauffement', 'Endurance', 'Retour au calme']) assert.ok(Math.abs(minutes(c.description, label) - labelled(ss, label)) < 0.02, `${label} : ${ctx}`);
    // « 3 × 10 min » et « 2 × 8 × 30/30 » se retrouvent dans les blocs
    const top = Math.max(...ss.map((x) => x.pct));
    const dose = /(?:(\d+) × )?(\d+)( min| × 30\/30| × 30\/15)$/.exec(c.title);
    if (dose && !/^(Test|Repère)/.test(c.title)) {
      const [n, size] = [+(dose[1] ?? 1), +dose[2]];
      const tops = ss.filter((x) => x.pct === top);
      if (dose[3] === ' min') assert.ok(Math.abs(sum(ss.slice(ss.findIndex((x) => x.pct === top || /^Bloc|^Rappel/.test(x.label ?? '')))) - 0) > 0 && new RegExp(`(?:${n} × )?${size} min`).test(c.description), ctx);
      else assert.equal(tops.length, n * size, ctx);
      if (dose[3] === ' min' && !/progressif|vagues/.test(c.title)) assert.deepEqual([tops.length, tops[0].min], [n, size], ctx);
    }
    // Doses bornées (usage) : PMA 20 min, seuil 45, tempo 45, allure de course 45 % de la sortie
    const w = work(ss);
    if (/^PMA/.test(c.title)) assert.ok(w <= 20, ctx);
    if (/^(Seuil|Tempo|Force)/.test(c.title)) assert.ok(w <= 45, ctx);
    if (/^Sortie longue/.test(c.title)) assert.ok(sum(ss.filter((x) => /Allure|^Tempo/.test(x.label ?? ''))) <= c.durationMin * 0.45, ctx);
    // Ce que relisent les règles : le titre ne contredit pas l'intensité (force : modérée ; longue avec un bloc soutenu : dite facile)
    const read = readClub(c.title, 'bike').intensity;
    if (read && !/^Force|^Sortie longue, /.test(c.title)) assert.equal(read, c.intensity, ctx);
    if (c.intensity === 'moderate' && !/^Force/.test(c.title)) assert.notEqual(readClub(`${c.title}\n${c.description}`, 'bike').intensity, 'hard', ctx);
    if (c.intensity === 'easy') assert.ok(ss.every((x) => x.pct <= 78 || x.min <= 1), ctx);
    // FTP connue : des watts ; sinon le ressenti, jamais un mélange
    if (!/^Repère/.test(c.title)) assert.notEqual(/\{w:/.test(c.description), /de ressenti/.test(c.description), ctx);
  }
});

test('export home trainer : une balise par bloc, en secondes entières, et la durée tombe juste', () => {
  for (const { c } of all.values()) {
    const xml = toZwo({ id: 'x', date: '2027-01-01', source: 'ai', status: 'planned', ...c } as Session);
    const durations = [...xml.matchAll(/Duration="(\d+)"/g)].map((m) => +m[1]);
    assert.equal(durations.length, c.steps!.length, c.title);
    assert.ok(Math.abs(durations.reduce((t, x) => t + x, 0) - c.durationMin * 60) <= 3, c.title);
    assert.ok(!/NaN|undefined/.test(xml) && /<Warmup /.test(xml) && /<Cooldown /.test(xml), c.title);
  }
  const series = toZwo({ date: '2027-01-01', ...make({ quality: 'pma', turn: 0 }) } as Session);
  assert.equal([...series.matchAll(/Duration="30" Power="1\.180" Cadence="95"/g)].length, 16);
});

test('resizeSteps : durée exacte, corps intact ou régulier, et le texte peut suivre', () => {
  for (const { c } of all.values()) {
    const was = c.steps!;
    const top = Math.max(...was.map((x) => x.pct));
    const tops = (ss: WorkoutStep[]) => ss.filter((x) => x.pct === top);
    for (const min of [30, 45, c.durationMin - 10, c.durationMin, c.durationMin + 15, c.durationMin + 60]) {
      if (min < 25) continue;
      const now = resizeSteps(was, min);
      if (!now) continue;
      const ctx = `${c.title} ${c.durationMin} → ${min}\n${now.map((x) => `${x.min}@${x.pct} ${x.label}`).join(', ')}`;
      assert.ok(Math.abs(sum(now) - min) < 0.001 && now.every((x) => x.min > 0), ctx);
      if (work(was)) assert.ok(now[0].min >= 8, ctx);
      // Séries courtes, paliers, efforts uniques et tests : rien ne change dans le corps
      if (/30\/|progressif|vagues|^Test|accélérations|continu|fin à allure/.test(c.title)) assert.deepEqual(tops(now), tops(was), ctx);
      assert.ok(work(now) <= work(was) * 1.51 + 0.001, ctx);
      const text = followSteps(c.description, was, now);
      for (const label of ['Échauffement', 'Endurance', 'Retour au calme']) assert.ok(Math.abs(minutes(text, label) - labelled(now, label)) < 0.02, `${label} : ${ctx}\n${text}`);
    }
  }
  // Un long à allure XL n'est qu'un peu au-dessus de l'endurance : ses blocs restent des blocs
  const xl = make({ quality: 'long', min: 240, phase: 'specifique', event: 'XL', turn: 0, week: 3 });
  const short = resizeSteps(xl.steps!, 180)!;
  assert.ok(short.filter((x) => x.pct === 70).every((x) => x.min >= 25), JSON.stringify(short));
  // Blocs écrits par une IA, sans rien de spécial
  assert.equal(resizeSteps([], 60), null);
  assert.equal(sum(resizeSteps([{ min: 60, pct: 65 }], 45)!), 45);
});

/** Douze semaines d'affilée, comme les demande la semaine : titres récents fournis ou non */
function season(x: Partial<Recipe>, memory: boolean): Content[] {
  const out: Content[] = [];
  for (let i = 0; i < 12; i++) out.push(make({ week: i, turn: i + 7, recent: memory ? out.slice(-2).reverse().map((c) => c.title) : undefined, ...x }));
  return out;
}
const shape = (t: string) => t.replace(/ (?:\d+ × )?\d+( min| × 30\/30| × 30\/15)$/, '$1');

test('douze semaines : jamais deux fois la même forme de suite', () => {
  for (const quality of ['pma', 'seuil', 'tempo', 'cotes', 'long', 'endurance'] as Quality[])
    for (const level of [0, 1, 2] as Level[])
      for (const age of [16, 30, 55, 66])
        for (const phase of ['foncier', 'developpement', 'specifique'] as Phase[])
          for (const event of EVENTS)
            for (const memory of [true, false]) {
              const forms = season({ quality, level, age, phase, event, min: quality === 'long' ? 150 : 60 }, memory).map((c) => shape(c.title));
              // Le 30/15 s'ajoute à la rotation en troisième semaine : sans mémoire, le 30/30 peut revenir une fois à la jointure
              const same = forms.filter((f, i) => i && f === forms[i - 1] && !(!memory && quality === 'pma' && i === 2));
              // Le débutant passe de la vélocité au tempo doux en troisième semaine : une répétition possible à la jointure, sans plus
              assert.deepEqual(same, [], `${quality} niveau ${level}, ${age} ans, ${phase}, ${event}, mémoire ${memory} : ${forms.join(' / ')}`);
            }
});

test('progression : le travail monte semaine après semaine, puis se stabilise', () => {
  for (const [quality, name] of [['seuil', /^Seuil \d/], ['pma', /^PMA [\d ×]+ min$/], ['tempo', /^Tempo \d/]] as [Quality, RegExp][])
    for (const level of [1, 2] as Level[]) {
      const doses = [0, 1, 2, 3, 4, 5].map((week) => [0, 1, 2, 3].map((turn) => make({ quality, level, week, turn, min: 90 })).find((c) => name.test(c.title))!).map((c) => work(c.steps!));
      assert.ok(doses.every((d, i) => !i || d >= doses[i - 1]) && doses.at(-1)! >= doses[0] * 1.15, `${quality} ${level} : ${doses}`);
    }
  const race = [0, 2, 5].map((week) => make({ quality: 'long', event: 'M', phase: 'specifique', min: 150, week, turn: 0 })).map((c) => work(c.steps!));
  assert.ok(race[0] < race[1] && race[1] < race[2], String(race));
  // Les plus âgés et les plus jeunes montent moins haut
  const most = (age: number) => work([0, 1, 2, 3].map((turn) => make({ quality: 'seuil', age, week: 9, turn, min: 90 })).find((c) => /^Seuil \d/.test(c.title))!.steps!);
  assert.ok(most(62) < most(52) && most(52) < most(30) && most(16) < most(30));
});

test('les phases se voient : 30/30 en foncier, efforts longs ensuite, rappels courts à l’affûtage', () => {
  const forms = (x: Partial<Recipe>) => new Set([0, 1, 2, 3].map((turn) => shape(make({ turn, ...x }).title)));
  assert.ok(forms({ quality: 'pma', phase: 'foncier' }).has('PMA × 30/30') && !forms({ quality: 'pma', phase: 'foncier' }).has('PMA min'));
  assert.ok(!forms({ quality: 'pma', phase: 'specifique' }).has('PMA × 30/30') && forms({ quality: 'pma', phase: 'specifique' }).has('PMA min'));
  assert.ok(forms({ quality: 'pma', phase: 'specifique', event: 'velo', level: 2 }).has('PMA relances min'));
  for (const quality of ['pma', 'seuil'] as Quality[]) {
    const [build, taper] = (['specifique', 'affutage'] as Phase[]).map((phase) => make({ quality, phase, week: 4, turn: 0 }));
    assert.ok(/rappel/.test(taper.title) && taper.intensity === 'hard' && work(taper.steps!) <= work(build.steps!) * 0.6, `${build.title} → ${taper.title}`);
  }
  assert.equal(make({ phase: 'affutage', min: 45, event: 'M', raceWeek: true }).title, 'Activation 3 × 1 min');
  assert.notEqual(make({ phase: 'affutage', min: 45, event: 'M' }).title, 'Activation 3 × 1 min');
  assert.match(make({ quality: 'long', phase: 'specifique', event: 'L', min: 180, turn: 0 }).title, /^Sortie longue, allure de course \d × \d+ min$/);
});

test('test FTP : vrai échauffement, protocole adapté au temps, jamais pour un débutant', () => {
  for (const min of [40, 45, 49]) assert.match(make({ quality: 'test', min }).title, /^Test FTP, 2 × 8 minutes$/);
  for (const min of [50, 60, 120]) {
    const c = make({ quality: 'test', min });
    assert.equal(c.title, 'Test FTP, 20 minutes');
    assert.ok(c.steps![0].min >= 10 && c.durationMin <= 70 && /ERG/.test(c.description));
  }
  assert.ok(!/^Test/.test(make({ quality: 'test', min: 35 }).title));
  assert.match(make({ quality: 'test', min: 60, level: 0 }).title, /^Repère vélo/);
  assert.equal(resizeSteps(make({ quality: 'test', min: 60 }).steps!, 40), null);
});

test('deuxième séance de la semaine : une autre forme ; créneau minuscule : jamais de durée négative', () => {
  for (const quality of ['pma', 'seuil', 'tempo', 'endurance'] as Quality[]) for (let turn = 0; turn < 6; turn++) assert.notEqual(shape(make({ quality, turn }).title), shape(make({ quality, turn, second: true }).title));
  for (const quality of QUALITIES)
    for (const min of [5, 8, 10, 15, 20, 25]) {
      const c = make({ quality, min });
      assert.ok(c.durationMin <= min && c.steps!.every((x) => x.min > 0), `${quality} ${min} : ${c.title}`);
    }
});

test('jambes à épargner : que du souple, quelle que soit la demande', () => {
  for (const quality of QUALITIES) assert.ok(make({ quality, spare: ['jambes'] }).steps!.every((x) => x.pct <= 60) && make({ quality, spare: ['jambes'] }).intensity === 'easy', quality);
});

test('la distance suit la puissance de chacun', () => {
  const km = (level: Level, p: Profile) => make({ quality: 'long', min: 120, level }, p).distanceKm!;
  assert.ok(km(0, noFtp) >= 35 && km(0, noFtp) <= 48, String(km(0, noFtp)));
  assert.ok(km(2, { ...withFtp, ftpW: 300 }) > km(0, noFtp) + 8);
});
