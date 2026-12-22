// Deux appareils sur un même compte : npx -y esbuild@0.25.0 scripts/test-fusion.ts --bundle --platform=node | node
import assert from 'node:assert/strict';
import { DEFAULT_DATA } from '../src/lib/defaults';
import { appliquer, fusion, partage, Partage, texte } from '../src/lib/fusion';
import type { AppData, Session } from '../src/lib/types';

const seance = (id: string, x: Partial<Session> = {}): Session => ({ id, date: '2027-01-05', startTime: '', sport: 'run', title: id, description: '', durationMin: 60, source: 'ai', status: 'planned', ...x });
const ids = (p: Partage) => (p.sessions as Session[]).map((s) => s.id);
const avec = (x: Partial<AppData>): Partage => partage({ ...DEFAULT_DATA, ...x });

// Ajouts des deux côtés, suppression réelle, suppression contre modification
const base = avec({ sessions: [seance('a'), seance('b'), seance('c')] });
const moi = avec({ sessions: [seance('a', { status: 'done', rpe: 6 }), seance('c'), seance('d')] }); // b supprimée, d ajoutée
const autre = avec({ sessions: [seance('a', { date: '2027-01-06' }), seance('b'), seance('e')] }); // a déplacée, c supprimée, e ajoutée
const f = fusion(base, moi, autre);
assert.deepEqual(ids(f), ['a', 'e', 'd']);
assert.deepEqual([(f.sessions as Session[])[0].status, (f.sessions as Session[])[0].date], ['done', '2027-01-06']); // les deux changements de « a »
assert.deepEqual(ids(fusion(base, avec({ sessions: [] }), avec({ sessions: [seance('a', { notes: 'dur' }), seance('b'), seance('c')] }))), ['a']); // modifiée ailleurs : gardée
// Base perdue ou premier branchement : rien n'est supprimé, le compte l'emporte, une valeur vide ne remplace jamais une vraie
const u = fusion(null, avec({ sessions: [seance('d')], profile: { ...DEFAULT_DATA.profile, name: 'Léa', ftpW: 0, vmaKmh: 14 } }), avec({ sessions: [seance('a')], profile: { ...DEFAULT_DATA.profile, name: 'Lea', ftpW: 210, vmaKmh: 0 } }));
assert.deepEqual(ids(u), ['a', 'd']);
const { name, ftpW, vmaKmh } = u.profile as AppData['profile'];
assert.deepEqual([name, ftpW, vmaKmh], ['Lea', 210, 14]);
// Vieux téléphone réuni au compte, ou l'inverse : une séance faite ne redevient pas prévue
const faite = avec({ sessions: [seance('a', { status: 'done', rpe: 7, title: 'Corrigé' })] });
const vieille = avec({ sessions: [seance('a')] });
for (const x of [fusion(null, vieille, faite), fusion(null, faite, vieille)]) assert.deepEqual(x.sessions, faite.sessions);
// Notes du coach : ajouts des deux, moins ce qui a été retiré
assert.deepEqual(fusion(avec({ coachMemory: ['x', 'y'] }), avec({ coachMemory: ['x', 'y', 'moi'] }), avec({ coachMemory: ['y', 'lui'] })).coachMemory, ['y', 'lui', 'moi']);
// Même activité reliée à la séance prévue ici, ajoutée à part là-bas : une seule reste, avec le ressenti
const act = { activityId: '9', status: 'done' as const };
const g = fusion(avec({ sessions: [seance('a')] }), avec({ sessions: [seance('a', act)] }), avec({ sessions: [seance('a'), seance('act-9', { ...act, rpe: 8 })] }));
assert.deepEqual([ids(g), (g.sessions as Session[])[0].rpe], [['a'], 8]);
// Montre, Epeak et course saisis des deux côtés avant de réunir : une seule fois chacun
const course = (id: string) => ({ id, name: 'Class Tri', date: '2027-02-05', priority: 'A' }) as AppData['goals'][number];
const h = fusion(null, avec({ sessions: [seance('ici', act), seance('club1', { epeakId: 'e1', rpe: 5, status: 'done' })], goals: [course('g1')] }), avec({ sessions: [seance('la', act), seance('epeak-e1', { epeakId: 'e1' })], goals: [course('g2')] }));
assert.deepEqual([ids(h), (h.goals as unknown[]).length], [['la', 'club1'], 1]);
// « Manquée » ici, reliée à la montre là-bas : faite
const m = fusion(avec({ sessions: [seance('a')] }), avec({ sessions: [seance('a', { status: 'missed' })] }), avec({ sessions: [seance('a', act)] }));
assert.equal((m.sessions as Session[])[0].status, 'done');
// Une app plus ancienne garde et renvoie ce qu'elle ne connaît pas ; ce qui est propre à l'appareil ne part pas
const vieux = appliquer(DEFAULT_DATA, { ...avec({}), futur: { a: 1 } });
assert.deepEqual(partage(vieux).futur, { a: 1 });
assert.equal((partage(appliquer(DEFAULT_DATA, { ...avec({}), reglages: { nouveau: 1 } })).reglages as { nouveau: number }).nouveau, 1);
const d = appliquer({ ...DEFAULT_DATA, compte: { id: 'p', version: 3 }, sync: { ...DEFAULT_DATA.sync, pushed: ['z'] } }, avec({ sync: { ...DEFAULT_DATA.sync, useWatchSleep: true, pushed: ['autre'] } }));
assert.deepEqual([d.compte?.version, d.sync.pushed, d.sync.useWatchSleep], [3, ['z'], true]);
for (const k of ['activities', 'wellness', 'sync', 'compte', 'capClub', 'phoneCalendar']) assert.ok(!(k in partage(d)), k);

// Deux appareils au hasard, avec coupures : ils finissent identiques, et aucune séance ajoutée puis jamais supprimée ne manque
let graine = 7;
const alea = (n: number) => (graine = (graine * 48271) % 2147483647) % n;
for (let essai = 0; essai < 300; essai++) {
  const serveur = { version: 0, contenu: '' };
  const app = [0, 1].map(() => ({ data: { ...DEFAULT_DATA } as AppData, version: 0, bases: {} as Record<number, string> }));
  const ajoutees = new Set<string>();
  const supprimees = new Set<string>();
  // Le protocole de compte.tsx, sans réseau
  const synchro = (a: (typeof app)[number]) => {
    if (serveur.version !== a.version) {
      const distant = JSON.parse(serveur.contenu);
      a.data = appliquer(a.data, fusion(a.bases[a.version] ? JSON.parse(a.bases[a.version]) : null, partage(a.data), distant));
      a.bases[serveur.version] = serveur.contenu;
      a.version = serveur.version;
    }
    const contenu = texte(partage(a.data));
    if (contenu === a.bases[a.version]) return false;
    serveur.version++;
    serveur.contenu = contenu;
    a.bases[serveur.version] = contenu;
    a.version = serveur.version;
    return true;
  };
  for (let i = 0; i < 30; i++) {
    const a = app[alea(2)];
    const s = a.data.sessions;
    const cible = s[alea(Math.max(1, s.length))];
    const quoi = alea(5);
    if (quoi < 2) {
      const id = `s${i}`;
      ajoutees.add(id);
      a.data = { ...a.data, sessions: [...s, seance(id)] };
    } else if (quoi === 2 && cible) {
      supprimees.add(cible.id);
      a.data = { ...a.data, sessions: s.filter((x) => x !== cible) };
    } else if (quoi === 3 && cible) a.data = { ...a.data, sessions: s.map((x) => (x === cible ? { ...x, notes: `n${i}` } : x)) };
    else a.data = { ...a.data, profile: { ...a.data.profile, ftpW: 200 + i } };
    if (alea(3) === 0) synchro(a);
  }
  for (let i = 0; i < 4; i++) app.forEach(synchro);
  assert.ok(!app.some(synchro), 'les deux appareils se renvoient la balle');
  assert.equal(texte(partage(app[0].data)), texte(partage(app[1].data)));
  const finales = new Set(app[0].data.sessions.map((x) => x.id));
  for (const id of ajoutees) assert.ok(finales.has(id) || supprimees.has(id), `séance ${id} perdue`);
}
console.log('fusion OK');
