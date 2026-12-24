// Le relief ne se dessine que s'il est exact : son total colle à la durée de la séance, sinon rien.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { bike } from '../../src/lib/moteur/disciplines/velo';
import { run } from '../../src/lib/moteur/disciplines/course';
import type { Quality } from '../../src/lib/moteur/regles';
import { effort, partLine } from '../../src/lib/relief';
import { completeData } from '../../src/lib/store';

const who = { ...DEFAULT_DATA.profile, vmaKmh: 16, ftpW: 240 };
const seuil = "Échauffement 20 min facile.\n3 x 8 min à 3'50/km, récup 2 min en trottinant.\nRetour au calme 10 min.";
const base = { sport: 'run' as const, description: seuil, durationMin: 58, intensity: 'hard' as const };

test('fractionné de course écrit à la main', () => {
  const segs = effort(base)!;
  assert.deepEqual(segs.map((s) => s.min), [20, 8, 2, 8, 2, 8, 10]);
  assert.deepEqual(segs.map((s) => s.hard), [false, true, false, true, false, true, false]);
});

test('rien plutôt que faux : durée qui ne colle pas, nage, texte libre, vélo sans blocs', () => {
  assert.equal(effort({ ...base, durationMin: 90 }), null);
  assert.equal(effort({ ...base, sport: 'swim' }), null);
  assert.equal(effort({ ...base, description: '' }), null);
  assert.equal(effort({ ...base, description: 'Footing 45 min tranquille.' }), null);
  assert.equal(effort({ ...base, sport: 'bike' }), null);
});

test('séances du moteur : le total du dessin colle à la durée annoncée', () => {
  let drawn = 0;
  for (const quality of ['endurance', 'long', 'vma', 'seuil', 'tempo', 'cotes'] as Quality[]) for (const min of [35, 45, 60, 75, 90]) for (let turn = 0; turn < 8; turn++) for (const week of [0, 5]) {
    const r = { min, week, turn, quality };
    const c = run({ sport: 'run', ...r }, who);
    const b = bike({ sport: 'bike', ...r }, who);
    for (const x of [{ ...c, sport: 'run' as const }, { ...b, sport: 'bike' as const }]) {
      const segs = effort({ ...x, durationMin: x.durationMin ?? min } as Parameters<typeof effort>[0]);
      if (!segs) continue;
      drawn++;
      const total = segs.reduce((t, s) => t + s.min, 0);
      const want = x.durationMin ?? min;
      assert.ok(Math.abs(total - want) <= Math.max(5, want * 0.12), `${x.title} : ${total} min dessinées pour ${want}`);
      assert.ok(segs.every((s) => s.min > 0 && s.level > 0 && s.level <= 1), x.title);
    }
  }
  assert.ok(drawn > 100, `trop peu de séances dessinées : ${drawn}`);
});

test('lignes de séance : la partie, le nombre en grand, le reste', () => {
  assert.deepEqual(partLine('Échauffement : 20 min facile'), { head: 'Échauffement', big: '20 min', text: 'Facile' });
  assert.deepEqual(partLine("3 x 8 min à 3'50/km, récup 2 min"), { head: undefined, big: '3 × 8 min', text: "À 3'50/km, récup 2 min" });
  assert.equal(partLine('Corps : 2 séries de 8 x 30 s').big, '2 × 8 × 30 s');
  assert.deepEqual(partLine('Reste souple.'), { head: undefined, big: undefined, text: 'Reste souple.' });
});

test('une muscu rangée en « Autre » redevient du renfo, une vraie autre séance non', () => {
  const s = (title: string) => ({ id: title, date: '2026-12-24', startTime: '', sport: 'other' as const, title, description: '', durationMin: 45, source: 'ai' as const, status: 'planned' as const });
  const d = completeData({ sessions: [s('Muscu haut du corps'), s('Randonnée')] });
  assert.deepEqual(d.sessions.map((x) => x.sport), ['strength', 'other']);
});
