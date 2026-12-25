// Parcours essentiels : ce qui ne doit jamais casser. Se lance avec npm test.
import AsyncStorage from '@react-native-async-storage/async-storage';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readBackup, restoreBackup } from '../../src/components/BackupCard';
import relais from '../../relay/index.js';
import { parlerDuCap } from '../../src/lib/cap';
import { clearChat, loadChat, saveChat } from '../../src/lib/chatStorage';
import { applyProposal, capContext, checkProposal, describeProposal, isStale, sendToCoach, supersedes, wantsDeepThinking, type CoachProgress, type Proposal } from '../../src/lib/coach';
import { RELAY_URL, saveApiKey } from '../../src/lib/coachAccess';
import { addDays, parseDateFr, todayISO } from '../../src/lib/dates';
import { parseKm, parseMin } from '../../src/lib/saisie';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import { mergeEpeak } from '../../src/lib/epeak';
import { cleanWellness, computeForme } from '../../src/lib/forme';
import { formeVerdict, infoFor } from '../../src/lib/formeInfo';
import { fatigueScore, freshScore, historyInfo } from '../../src/lib/formeState';
import { matchActivities, saveIcuKey, syncIntervals, toActivity, upcomingToPush } from '../../src/lib/intervals';
import { EXERCISES } from '../../src/lib/renfo/exercises';
import { seasonDrift } from '../../src/lib/season';
import { loadData, saveData, setAside, STORAGE_KEY, UNREADABLE_KEY, withoutSession } from '../../src/lib/store';
import type { Activity, AppData, Session } from '../../src/lib/types';

const today = todayISO();
const seance = (p: Partial<Session> = {}): Session => ({
  id: 's1', date: today, startTime: '18:00', sport: 'run', title: 'Footing', description: '', durationMin: 60, source: 'ai', status: 'planned', ...p,
});
const activite = (p: Partial<Activity> = {}): Activity => ({ id: 'a1', date: today, startTime: '18:05', sport: 'run', name: 'Course', durationMin: 58, load: 50, ...p });
const donnees = (p: Partial<AppData> = {}): AppData => ({ ...DEFAULT_DATA, onboarded: true, ...p });
const proposition = (p: Partial<Proposal> = {}): Proposal => ({ summary: 'Test', add: [], update: [], remove: [], goals: [], ...p }) as Proposal;
let n = 0;
const newId = (prefix: string) => `${prefix}-${++n}`;

test('serveur du club : l’app Android connaît son adresse (absente des APK 37 à 44)', () => {
  assert.match(RELAY_URL ?? '', /^https:\/\/[^/]+$/);
});

test('données : ce qui est enregistré se relit à l’identique', async () => {
  assert.equal(await loadData(), null); // première ouverture
  const d = donnees({ sessions: [seance()], coachRules: ['Pas de saut'], activities: [activite()] });
  await saveData(d);
  assert.deepEqual(await loadData(), JSON.parse(JSON.stringify(d)));
});

test('données : un enregistrement ancien et incomplet garde ses séances et prend les réglages par défaut', async () => {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions: [seance()], profile: { weightKg: 70 } }));
  const d = await loadData();
  assert.equal(d?.sessions.length, 1);
  assert.equal(d?.profile.weightKg, 70);
  assert.equal(d?.onboarded, true);
  assert.deepEqual(d?.sync, DEFAULT_DATA.sync);
});

test('données : un enregistrement illisible est signalé, pas pris pour une app vide', async () => {
  await AsyncStorage.setItem(STORAGE_KEY, '{"sessions":[');
  await assert.rejects(loadData());
});

test('données : le texte illisible est mis de côté, et on le sait quand c’est impossible', async () => {
  await AsyncStorage.setItem(STORAGE_KEY, '{"sessions":[');
  assert.equal(await setAside(), true);
  assert.equal(await AsyncStorage.getItem(UNREADABLE_KEY), '{"sessions":[');
  const poser = AsyncStorage.setItem;
  AsyncStorage.setItem = async () => Promise.reject(new Error('plein'));
  assert.equal(await setAside(), false);
  AsyncStorage.setItem = poser;
});

test('données : le motif d’une séance hors club enregistrée avant le changement de nom est gardé', async () => {
  const d = donnees({ sessions: [{ ...seance({ sport: 'swim', date: addDays(today, 1) }), replacesClub: 'lundi 19 h' } as Session] });
  await saveData(d);
  const lu = (await loadData())!;
  assert.equal(lu.sessions[0].whyNotClub, 'pas libre : lundi 19 h');
  assert.deepEqual(checkProposal(proposition({ update: [{ id: 's1', date: addDays(today, 2) }] } as Partial<Proposal>), lu), []);
});

test('synchro en arrière-plan : une note saisie pendant l’attente du réseau est gardée', async () => {
  await import('../../src/lib/background');
  const { task } = (await import('expo-task-manager')) as unknown as { task: () => Promise<unknown> };
  await saveIcuKey('cle');
  await saveData(donnees({ sessions: [seance()] }));
  fauxIntervals({ activites: [course] });
  const reseau = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    if (url.includes('/wellness')) await saveData(donnees({ sessions: [seance({ notes: 'mollet' })] }));
    return reseau(url);
  }) as typeof fetch;
  await task();
  const s = (await loadData())!.sessions[0];
  assert.deepEqual([s.notes, s.status], ['mollet', 'done']);
});

test('sauvegarde : un fichier de l’app est accepté, le reste est refusé', () => {
  const data = donnees({ sessions: [seance()] });
  const fichier = JSON.stringify({ kind: 'at-coach-sauvegarde', savedAt: '2026-12-22', data });
  assert.deepEqual(readBackup(fichier), JSON.parse(JSON.stringify(data)));
  for (const mauvais of ['', 'bonjour', '{}', 'null', JSON.stringify({ kind: 'autre', data }), JSON.stringify({ kind: 'at-coach-sauvegarde', data: { sessions: 1 } })])
    assert.equal(readBackup(mauvais), null);
});

test('sauvegarde : la restauration garde l’agenda de cet appareil et complète une vieille sauvegarde', () => {
  const agenda = (id: string) => ({ calendarId: 'c', calendarName: 'Perso', events: { s1: id } }) as AppData['phoneCalendar'];
  const vieille = readBackup(JSON.stringify({ kind: 'at-coach-sauvegarde', data: { sessions: [seance()], goals: [], profile: {}, phoneCalendar: agenda('ancien') } }))!;
  assert.deepEqual(vieille.activities, []);
  assert.equal(restoreBackup(donnees(), vieille).phoneCalendar, undefined);
  assert.equal(restoreBackup(donnees({ phoneCalendar: agenda('ici') }), vieille).phoneCalendar?.events.s1, 'ici');
  assert.equal(restoreBackup(donnees(), vieille).sessions.length, 1);
  // Un appareil relié à un compte le reste : la sauvegarde part ensuite dans son compte
  const compte = { id: 'c1', nom: 'Paul', version: 3 } as AppData['compte'];
  assert.deepEqual(restoreBackup(donnees({ compte }), vieille).compte, compte);
});

test('conversation : si le stockage du navigateur est plein, elle est gardée sans ses pièces jointes', async () => {
  const { Platform } = (await import('react-native')) as unknown as { Platform: { OS: string } };
  const poser = AsyncStorage.setItem;
  Platform.OS = 'web';
  AsyncStorage.setItem = async (k, v) => (v.length > 500 ? Promise.reject(new Error('plein')) : poser(k, v));
  try {
    const pdf = { type: 'document', title: 'plan.pdf', source: { type: 'base64', media_type: 'application/pdf', data: 'A'.repeat(1000) } };
    await saveChat({ history: [{ role: 'user', content: [pdf, { type: 'text', text: 'lis' }] }] });
    const c = await loadChat<{ history: { content: { type: string; text: string }[] }[] }>();
    assert.match(c!.history[0].content[0].text, /plan\.pdf : déjà lu/);
    assert.equal(c!.history[0].content[1].text, 'lis');
    await assert.rejects(saveChat({ texte: 'B'.repeat(1000) })); // encore trop gros : l'écran prévient
    await clearChat();
    assert.equal(await loadChat(), null);
    // Conversation coupée et copie refusée : l'erreur remonte, l'original n'est pas remplacé
    await poser('coach-chat-v1.json', 'C'.repeat(1000));
    await assert.rejects(loadChat());
    assert.equal((await AsyncStorage.getItem('coach-chat-v1.json'))?.length, 1000);
    await clearChat();
  } finally {
    AsyncStorage.setItem = poser;
    Platform.OS = 'android';
  }
});

test('montre : une activité valide la séance prévue la plus proche, sans doublon au passage suivant', () => {
  const sessions = [seance({ id: 'matin', startTime: '07:00' }), seance({ id: 'soir' })];
  const un = matchActivities(sessions, [activite()]);
  assert.equal(un.validated, 1);
  assert.equal(un.sessions.length, 2);
  assert.equal(un.sessions.find((s) => s.id === 'soir')?.status, 'done');
  assert.equal(un.sessions.find((s) => s.id === 'matin')?.status, 'planned');
  const deux = matchActivities(un.sessions, [activite()]);
  assert.deepEqual([deux.validated, deux.added, deux.sessions.length], [0, 0, 2]);
});

test('montre : une activité imprévue est ajoutée, une séance validée à la main est rattachée', () => {
  const imprevue = matchActivities([seance({ sport: 'swim' })], [activite()]);
  assert.equal(imprevue.added, 1);
  assert.equal(imprevue.sessions[0].status, 'planned');
  const main = matchActivities([seance({ status: 'done', rpe: 7 })], [activite()]);
  assert.equal(main.sessions.length, 1);
  assert.equal(main.sessions[0].activityId, 'a1');
  assert.equal(main.sessions[0].rpe, 7);
});

test('montre : ni l’échauffement ni un trajet ne prend la place de la séance', () => {
  const echauffement = activite({ id: 'ech', startTime: '17:35', durationMin: 12 });
  const vma = activite({ id: 'vma', startTime: '18:02', durationMin: 55 });
  const r = matchActivities([seance()], [echauffement, vma]);
  assert.deepEqual([r.validated, r.added, r.sessions[0].activityId], [1, 1, 'vma']);
  const trajet = matchActivities([seance({ sport: 'bike' })], [activite({ sport: 'bike', startTime: '08:05', durationMin: 12 })]);
  assert.deepEqual([trajet.validated, trajet.added, trajet.sessions[0].status], [0, 1, 'planned']);
  // Séance écourtée à l'heure prévue, ou faite à un autre moment de la journée : toujours validée
  assert.equal(matchActivities([seance()], [activite({ durationMin: 15 })]).validated, 1);
  assert.equal(matchActivities([seance()], [activite({ startTime: '07:00' })]).validated, 1);
});

test('montre : lecture d’une activité Intervals.icu', () => {
  assert.equal(toActivity({ id: 1 }), null);
  const a = toActivity({ id: 9, start_date_local: '2026-12-20T09:30:00', type: 'Run', moving_time: 3000, distance: 10000, icu_training_load: 61.4 });
  assert.deepEqual([a?.id, a?.date, a?.startTime, a?.sport, a?.durationMin, a?.distanceKm, a?.paceSec, a?.load], ['9', '2026-12-20', '09:30', 'run', 50, 10, 300, 61]);
});

test('montre : seules les séances à faire des 14 prochains jours partent', () => {
  const sessions = [seance(), seance({ id: 'faite', status: 'done' }), seance({ id: 'hier', date: addDays(today, -1) }), seance({ id: 'loin', date: addDays(today, 15) })];
  assert.deepEqual(upcomingToPush(donnees({ sessions })).map((s) => s.id), ['s1']);
});

/** Répond à la place d'Intervals.icu ; renvoie les adresses demandées */
function fauxIntervals(o: { activites?: object[]; envoi?: number }): string[] {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(url);
    if (url.includes('/events/')) return new Response('[]', { status: o.envoi ?? 200 });
    return new Response(JSON.stringify(url.includes('/activities') ? (o.activites ?? []) : []), { status: 200 });
  }) as typeof fetch;
  return urls;
}
const course = { id: 'a1', start_date_local: `${today}T18:05:00`, type: 'Run', name: 'Course', moving_time: 3480 };

test('montre : si l’envoi des séances est refusé, les activités lues sont gardées et le refus se voit', async () => {
  await saveIcuKey('cle');
  fauxIntervals({ activites: [course], envoi: 422 });
  const d = donnees({ sessions: [seance(), seance({ id: 's2', date: addDays(today, 2) })] });
  const res = await syncIntervals(d);
  assert.match(res.summary, /non envoyées à la montre/);
  assert.equal(res.data(d).sessions.find((s) => s.id === 's1')?.status, 'done');
  assert.deepEqual(res.data(d).sync.pushed, []);
  fauxIntervals({ activites: [course] });
  assert.deepEqual((await syncIntervals(d)).data(d).sync.pushed, ['s1', 's2']);
});

test('montre : après une longue absence, on relit depuis la dernière synchro', async () => {
  await saveIcuKey('cle');
  const depuis = async (sync: Partial<AppData['sync']>) => {
    const urls = fauxIntervals({});
    await syncIntervals(donnees({ sync: { ...DEFAULT_DATA.sync, ...sync } }));
    return urls[0].match(/oldest=([\d-]+)/)?.[1];
  };
  const il_y_a = (j: number) => `${addDays(today, -j)}T10:00:00.000Z`;
  assert.equal(await depuis({}), addDays(today, -182)); // première fois
  assert.equal(await depuis({ historyLoaded: true, lastSync: il_y_a(1) }), addDays(today, -42));
  assert.equal(await depuis({ historyLoaded: true, lastSync: il_y_a(90) }), addDays(today, -97));
  assert.equal(await depuis({ historyLoaded: true, lastSync: il_y_a(400) }), addDays(today, -182));
});

test('montre : une séance supprimée ne revient pas à la synchro suivante', async () => {
  await saveIcuKey('cle');
  fauxIntervals({ activites: [course] });
  const d = donnees();
  const avec = (await syncIntervals(d)).data(d);
  assert.equal(avec.sessions.length, 1);
  const sans = withoutSession(avec, avec.sessions[0].id);
  assert.equal((await syncIntervals(sans)).data(sans).sessions.length, 0);
});

test('coach : une proposition acceptée ajoute, déplace et retire, sans toucher au reste', () => {
  const demain = addDays(today, 1);
  const d = donnees({ sessions: [seance(), seance({ id: 's2', date: demain }), seance({ id: 's3', date: addDays(today, 3) })], coachRules: ['Pas de saut'] });
  const p = proposition({
    add: [{ date: addDays(today, 2), startTime: '12:00', sport: 'run', title: 'Côtes', description: '', durationMin: 45, source: 'ai' }],
    update: [{ id: 's2', startTime: '07:00' }],
    remove: [{ id: 's3' }],
  } as Partial<Proposal>);
  const avant = JSON.stringify(d);
  const r = applyProposal(d, p, newId);
  assert.equal(JSON.stringify(d), avant); // rien n'est modifié sur place
  assert.deepEqual(r.sessions.map((s) => s.id).sort(), ['ai-1', 's1', 's2']);
  assert.equal(r.sessions.find((s) => s.id === 's2')?.startTime, '07:00');
  assert.equal(r.sessions.find((s) => s.id === 's2')?.title, 'Footing');
  assert.equal(r.sessions.find((s) => s.id === 'ai-1')?.status, 'planned');
  assert.deepEqual(r.coachRules, ['Pas de saut']);
});

test('coach : une proposition impossible est refusée', () => {
  const d = donnees({ sessions: [seance()] });
  assert.ok(checkProposal(proposition(), d).length); // aucun changement
  assert.match(checkProposal(proposition({ update: [{ id: 'inconnue', title: 'x' }] } as Partial<Proposal>), d).join(), /introuvable/);
  assert.deepEqual(checkProposal(proposition({ update: [{ id: 's1', title: 'Footing doux' }] } as Partial<Proposal>), d), []);
});

test('coach : une séance déjà faite n’est ni supprimée, ni déplacée, ni écrasée', () => {
  const d = donnees({ sessions: [seance({ status: 'done', rpe: 8, notes: 'mollet' }), seance({ id: 's2', date: addDays(today, 1) })] });
  const ajout = (date: string) => proposition({ add: [{ date, startTime: '18:15', sport: 'bike', title: 'Vélo', description: '', durationMin: 45, source: 'club' }] } as Partial<Proposal>);
  for (const p of [proposition({ remove: [{ id: 's1' }] } as Partial<Proposal>), proposition({ update: [{ id: 's1', date: addDays(today, 2) }] } as Partial<Proposal>), proposition({ update: [{ id: 's1', description: '', durationMin: 10 }] } as Partial<Proposal>), ajout(today)])
    assert.match(checkProposal(p, d).join(), /déjà faite/);
  for (const p of [proposition({ update: [{ id: 's1', intensity: 'easy' }] } as Partial<Proposal>), ajout(addDays(today, 1)), proposition({ remove: [{ id: 's2' }] } as Partial<Proposal>)])
    assert.deepEqual(checkProposal(p, d), []);
});

test('carte du coach : une fois appliquée, elle ne retire pas ses propres séances et n’affiche jamais un code', () => {
  const d = donnees({ sessions: [seance({ id: 'ai-velo', date: addDays(today, 2) })] });
  const muscu = { date: addDays(today, 1), startTime: '11:00', sport: 'strength', title: 'Muscu bras', description: 'Sans les jambes.', durationMin: 40, source: 'ai', libre: 'haut' };
  const p = proposition({ add: [muscu], remove: [{ id: 'ai-velo', reason: 'repos' }] } as Partial<Proposal>);
  const avant = describeProposal(p, d);
  assert.deepEqual(avant.map((r) => r.kind), ['+', '−']);
  const apres = applyProposal(d, p, newId);
  assert.equal(apres.sessions.filter((s) => s.title === 'Muscu bras').length, 1);
  const relue = describeProposal(p, apres, true);
  assert.deepEqual(relue.map((r) => r.kind), ['+', '−']);
  assert.ok(!relue.some((r) => r.label.includes('ai-')));
  // La même carte n'est plus applicable, et une carte refaite éteint l'ancienne ; un autre jour ou un autre sport la laisse
  assert.ok(isStale(p, apres) && !isStale(p, d));
  assert.ok(supersedes(proposition({ remove: [{ id: 'ai-velo', reason: '' }] } as Partial<Proposal>), p));
  assert.ok(supersedes(proposition({ add: [{ ...muscu, title: 'Muscu dos' }] } as Partial<Proposal>), p));
  assert.ok(!supersedes(proposition({ add: [{ ...muscu, sport: 'swim' }] } as Partial<Proposal>), p));
});

test('coach : une séance de renfo libre se passe d’exercices, et redevient guidée si on le demande', () => {
  const d = donnees();
  const muscu = { date: addDays(today, 1), startTime: '', sport: 'strength', title: 'Haut du corps', description: 'Thème : tirage.', durationMin: 45, source: 'ai' };
  assert.match(checkProposal(proposition({ add: [muscu] } as Partial<Proposal>), d).join(), /sans renfo/);
  const p = proposition({ add: [{ ...muscu, libre: 'haut' }] } as Partial<Proposal>);
  assert.deepEqual(checkProposal(p, d), []);
  const avec = applyProposal(d, p, newId);
  const id = avec.sessions.find((s) => s.libre === 'haut')!.id;
  const renfo = { place: 'maison' as const, blocks: [{ name: 'Circuit', rounds: 2, restRoundSec: 60, items: [{ ex: 'pompes', reps: '10', restSec: 30 }] }] };
  const guidee = applyProposal(avec, proposition({ update: [{ id, renfo }] } as Partial<Proposal>), newId);
  assert.equal(guidee.sessions.find((s) => s.id === id)!.libre, undefined);
  const libre = proposition({ update: [{ id, libre: 'gainage' }] } as Partial<Proposal>);
  assert.deepEqual(checkProposal(libre, guidee), []);
  assert.equal(applyProposal(guidee, libre, newId).sessions.find((s) => s.id === id)!.renfo, undefined);
});

test('coach : un programme de muscu ne déclenche pas la réflexion à fond, un plan de saison si', () => {
  assert.ok(!wantsDeepThinking('Tu me conseilles quoi comme programme de musculation cette semaine ?'));
  assert.ok(wantsDeepThinking('Fais-moi un programme pour la prochaine course'));
  assert.ok(wantsDeepThinking('Refais mon plan de saison avec du renfo'));
});

/** Répond à la place de Claude, au fil de l'eau : une liste de blocs par appel ; renvoie les demandes reçues */
function fauxClaude(reponses: { blocs: object[]; fin?: string; coupe?: boolean }[]): { messages: unknown[]; stream?: boolean }[] {
  const demandes: { messages: unknown[]; stream?: boolean }[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const { blocs, fin = 'end_turn', coupe } = reponses[demandes.length];
    demandes.push(JSON.parse(String(init.body)));
    const ev: object[] = [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } }];
    blocs.forEach((b, index) => {
      const { text, input, ...vide } = b as { type: string; text?: string; input?: object };
      ev.push({ type: 'content_block_start', index, content_block: text !== undefined ? { ...vide, text: '' } : input ? { ...vide, input: {} } : b });
      for (const t of text?.match(/.{1,5}/gs) ?? []) ev.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: t } });
      if (input) ev.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } });
      ev.push({ type: 'content_block_stop', index });
    });
    if (!coupe) ev.push({ type: 'message_delta', delta: { stop_reason: fin, stop_sequence: null }, usage: { output_tokens: 200 } }, { type: 'message_stop' });
    return new Response(ev.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
  }) as typeof fetch;
  return demandes;
}
const reflexion = { type: 'thinking', thinking: '', signature: 'sig' };

test('coach : la réponse arrive au fil de l’eau, l’historique garde tout tel quel', async () => {
  await saveApiKey('sk-ant-essai');
  const proposer = { type: 'tool_use', id: 't1', name: 'propose_changes', input: { summary: 'Footing doux', update: [{ id: 's1', title: 'Footing doux' }] } };
  const demandes = fauxClaude([{ blocs: [reflexion, { type: 'text', text: 'Je regarde.' }, proposer], fin: 'tool_use' }, { blocs: [{ type: 'text', text: 'C’est prêt 👍' }] }]);
  const vu: CoachProgress[] = [];
  const res = await sendToCoach({ history: [], data: donnees({ sessions: [seance()] }), text: 'Allège ma séance', onProgress: (p) => vu.push(p) });
  assert.deepEqual(res.events.map((e) => e.type), ['text', 'proposal', 'text']);
  assert.ok(vu.some((p) => p.step === 'Le coach prépare ta proposition…' && p.text === 'Je regarde.'));
  assert.equal(vu.at(-1)?.text, 'Je regarde.\n\nC’est prêt 👍');
  assert.deepEqual(res.history.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.deepEqual(res.history[1].content, [reflexion, { type: 'text', text: 'Je regarde.' }, proposer]);
  assert.deepEqual(demandes[1].messages, res.history.slice(0, 3)); // seulement complété, jamais réécrit
  assert.equal(res.usage.calls, 2);
  assert.equal(res.usage.outputTokens, 400);
});

test('coach : une réponse trop longue est jetée puis redemandée, une réponse coupée donne un message clair', async () => {
  await saveApiKey('sk-ant-essai');
  fauxClaude([{ blocs: [{ type: 'text', text: 'Brouillon trop long' }], fin: 'max_tokens' }, { blocs: [{ type: 'text', text: 'Court.' }] }]);
  const vu: CoachProgress[] = [];
  const res = await sendToCoach({ history: [], data: donnees(), text: 'Bilan', onProgress: (p) => vu.push(p) });
  assert.equal(vu.at(-1)?.text, 'Court.');
  assert.deepEqual(res.events, [{ type: 'text', text: 'Court.' }]);
  fauxClaude([{ blocs: [{ type: 'text', text: 'Début' }], coupe: true }]);
  await assert.rejects(sendToCoach({ history: [], data: donnees(), text: 'Bilan' }), /coupée en route/);
});

test('une séance du club peut devenir la séance clé, et le reste après une synchro Epeak', () => {
  const ev = { eventId: 'e1', title: 'Natation', description: '10x100', sport: 'swim' as const, date: addDays(today, 2), startTime: '19:00', durationMin: 75 };
  const d = donnees({ sessions: mergeEpeak([], [ev], today, addDays(today, 21)).sessions });
  const p = proposition({ update: [{ id: 'epeak-e1', key: true, intensity: 'hard' }] } as Partial<Proposal>);
  assert.deepEqual(checkProposal(p, d), []);
  const apres = mergeEpeak(applyProposal(d, p, newId).sessions, [{ ...ev, title: 'Natation 25 m' }], today, addDays(today, 21)).sessions;
  assert.equal(apres[0].key, true);
  assert.equal(apres[0].title, 'Natation 25 m');
});

test('cap du club : la demande passe le relais, et la directive revient prête à publier', async () => {
  await saveApiKey('sk-ant-essai');
  const directive = { texte: 'Endurance en natation, pas de vitesse', debut: today, fin: addDays(today, 30) };
  let demande = '';
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    demande = String(init.body);
    const texte = JSON.stringify({ reponse: 'Jusqu’au mois prochain.', directive });
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [reflexion, { type: 'text', text: texte }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 1000 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const res = await parlerDuCap([], 'De l’endurance pendant un mois', []);
  assert.deepEqual(res.directive, directive);
  assert.deepEqual((res.historique[1].content as object[])[0], reflexion); // la réflexion repart telle quelle
  const kv = new Map<string, string>();
  const env = { CODES: '{"c-1":{"nom":"Léa"}}', ANTHROPIC_API_KEY: 'k', SPEND: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) } };
  const r = await relais.fetch(new Request('https://r.example/v1/messages', { method: 'POST', headers: { 'x-api-key': 'c-1' }, body: demande }), env, { waitUntil: () => {} });
  assert.equal(r.status, 200, await r.clone().text());
});

test('cap du club : le coach IA le reçoit tant qu’il dure, le plan d’avant est signalé à revoir', () => {
  const cap = { id: 1, auteur: 'Léa', texte: 'Endurance en natation', debut: today, fin: addDays(today, 30), publie: '2026-12-20T10:00:00.000Z' };
  const fini = { ...cap, id: 2, texte: 'Vieux cap', fin: addDays(today, -1) };
  assert.match(capContext(donnees({ capClub: [cap, fini] })).join('\n'), /Endurance en natation/);
  assert.doesNotMatch(capContext(donnees({ capClub: [cap, fini] })).join('\n'), /Vieux cap/);
  assert.deepEqual(capContext(donnees({ capClub: [fini] })), []); // rien à payer sans cap en cours
  const plan = (updatedAt: string) => ({ goalId: 'g', summary: '', why: '', blocks: [], updatedAt, basis: { goals: {}, clubSports: [] } }) as unknown as NonNullable<AppData['season']>;
  const avis = (updatedAt: string) => seasonDrift(donnees({ capClub: [cap, fini], season: plan(updatedAt) })).filter((x) => x.includes('cap du club'));
  assert.equal(avis('2026-12-19T10:00:00.000Z').length, 1);
  assert.equal(avis('2026-12-21T10:00:00.000Z').length, 0);
});

test('Forme : condition, fatigue et fraîcheur', () => {
  const ancien = { since: addDays(today, -365), reliable: true };
  const wellness = Array.from({ length: 40 }, (_, i) => ({ date: addDays(today, i - 39), ctl: 50, atl: i === 39 ? 85 : 50, hrv: i > 32 ? 40 : 60, sleepH: i === 39 ? 2 : 8 }));
  assert.equal(computeForme([], ancien), null);
  const f = computeForme(wellness, ancien);
  assert.deepEqual([f?.ctl, f?.atl, f?.tsb, f?.freshLabel, Math.abs(f!.ctlDelta28!), f?.hrvTrend], [50, 85, -35, 'surcharge', 0, -33]);
  assert.equal(f?.alerts.length, 2);
  // Nuit trop courte (montre mal portée) : sa VFC ne compte pas
  const propre = cleanWellness({ wellness, ignoredNights: [addDays(today, -1)], sync: DEFAULT_DATA.sync });
  assert.deepEqual([propre[39].hrv, propre[38].hrv, propre[37].hrv], [undefined, undefined, 40]);
});

test('Forme : aucun verdict sans assez de recul, et tous les écrans disent la même chose', () => {
  // Première activité il y a `days` jours, 100 de charge par jour, puis `last` les 7 derniers jours ; synchro arrêtée depuis `retard` jours
  const lecture = (days: number, last = 100, retard = 0) => {
    let ctl = 0;
    let atl = 0;
    const ctls: number[] = [];
    const wellness = Array.from({ length: days }, (_, i) => {
      const load = i >= days - 7 ? last : 100;
      ctl += (load - ctl) * (1 - Math.exp(-1 / 42));
      atl += (load - atl) * (1 - Math.exp(-1 / 7));
      ctls.push(ctl);
      return { date: addDays(today, i + 1 - days), ctl, atl, rampRate: ctl - (ctls[i - 7] ?? 0) };
    }).slice(0, days - retard);
    const history = historyInfo({ activities: [{ id: 'a', date: addDays(today, -days), startTime: '', sport: 'run', name: '', durationMin: 60 }] }, today);
    const forme = computeForme(wellness, history)!;
    return { forme, titre: formeVerdict(forme), fiche: (k: 'condition' | 'fatigue' | 'fraicheur') => infoFor(k, { forme, history }).now! };
  };
  const court = lecture(35);
  assert.deepEqual([court.forme.fatigueLabel, court.forme.freshLabel, court.forme.ctlDelta28, court.forme.rampRate], ['recul < 6 sem.', 'recul < 6 sem.', undefined, undefined]);
  assert.deepEqual([fatigueScore(court.forme.fatigueRatio), freshScore(court.forme.freshness), court.forme.alerts], [undefined, undefined, []]);
  assert.match(court.titre, /^Trop tôt/);
  for (const k of ['condition', 'fatigue', 'fraicheur'] as const) assert.match(court.fiche(k), /Trop tôt pour juger : verdict vers le/);
  // Charge constante : jamais une fatigue ni une progression, dès le premier jour où l'on juge
  for (const days of [42, 50, 70, 100, 180]) {
    const { forme, titre } = lecture(days);
    assert.deepEqual([forme.fatigueLabel, forme.freshLabel, forme.alerts, titre.split(' : ')[0]], ['normale', 'équilibré', [], 'Bon équilibre'], `${days} jours`);
    assert.ok(Math.abs(forme.rampRate!) < 1, `${days} jours : ${forme.rampRate}`);
    if (days >= 70) assert.ok(Math.abs(forme.ctlDelta28!) <= 1, `${days} jours : ${forme.ctlDelta28}`);
    else assert.equal(forme.ctlDelta28, undefined);
  }
  // Vraie hausse : signalée partout, même juste après 6 semaines
  for (const days of [42, 180]) {
    const hausse = lecture(days, 300);
    assert.equal(hausse.forme.fatigueLabel, 'très élevée', `${days} jours`);
    assert.ok(hausse.forme.alerts.length > 0);
    assert.match(hausse.titre, /^(À surveiller|Fatigue très haute)/);
    assert.match(hausse.fiche('fatigue'), /très élevée/);
  }
  // Petite condition : le rapport seul suffit à changer le titre
  assert.match(formeVerdict({ freshness: -14, alerts: [], fatigueRatio: 1.7 }), /^À surveiller/);
  // Montre pas synchronisée depuis 5 jours : on le dit au lieu de juger
  const vieux = lecture(180, 100, 5);
  assert.match(vieux.titre, /^Pas à jour/);
  assert.match(vieux.fiche('fatigue'), /synchronise/);
});

test('Récupération : une nuit isolée n’est pas une tendance', () => {
  const ancien = { since: addDays(today, -365), reliable: true };
  const nuits = (recent: number, avant: number) =>
    computeForme(Array.from({ length: 40 }, (_, i) => ({ date: addDays(today, i - 39), ctl: 50, atl: 50, hrv: i > 39 - recent ? 40 : i <= 32 && i > 32 - avant ? 60 : undefined })), ancien)?.hrvTrend;
  assert.deepEqual([nuits(3, 27), nuits(4, 13), nuits(4, 14)], [undefined, undefined, -33]);
});

test('renfo : chaque exercice a son mannequin, femme et homme', () => {
  const carte = readFileSync('src/lib/renfo/mannequins.ts', 'utf8');
  const fichiers = EXERCISES.flatMap((e) => ['f.mp4', 'f_0.jpg', 'f_1.jpg', 'h.mp4', 'h_0.jpg', 'h_1.jpg'].map((x) => `${e.id}_${x}`));
  assert.deepEqual(fichiers.filter((f) => !carte.includes(`/${f}'`) || !existsSync(`assets/renfo/${f}`)), []);
});

test('Saisie : durées, distances et dates comme on les écrit', () => {
  for (const [t, min] of [['45', 45], ['45 min', 45], ['1h30', 90], ['1 h 30', 90], ['1:30', 90], ['1h', 60], ['1h30min', 90], ['2 heures', 120], ['1,5 h', 90]] as const) assert.equal(parseMin(t), min, t);
  for (const t of ['', 'une heure', '1h3x', '-5']) assert.equal(parseMin(t), null, t);
  assert.equal(parseKm('8,5', 'run'), 8.5);
  assert.equal(parseKm('2 500 m', 'swim'), 2.5);
  assert.equal(parseKm('2500', 'swim'), 2.5);
  assert.equal(parseKm('30 km', 'bike'), 30);
  assert.equal(parseKm('loin', 'run'), null);
  assert.equal(parseDateFr('7/2/27'), '2027-02-07');
  assert.equal(parseDateFr('07 02 2027'), '2027-02-07');
  assert.equal(parseDateFr('31/02/27'), null);
});
