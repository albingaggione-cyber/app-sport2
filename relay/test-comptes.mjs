// Vérifie les comptes sans Cloudflare (lancé par test.mjs) : la base du Durable Object est remplacée par celle de Node.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import relay, { Comptes } from './index.js';

const mois = new Date().toISOString().slice(0, 7);
const kv = new Map([[`${mois}:Paul`, '2.5']]);
const env = {
  CODES: JSON.stringify({ 'paul-1': { nom: 'Paul', plafond: 3 }, 'adm-1': { nom: 'Albin', plafond: 5, admin: true } }),
  ANTHROPIC_API_KEY: 'k',
  SPEND: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) },
};

/** Même interface que ctx.storage.sql, sur une base Node ; relancer() rejoue un redémarrage du Durable Object */
const db = new DatabaseSync(':memory:');
const sql = {
  exec(q, ...v) {
    if (/CREATE TABLE/.test(q)) return void db.exec(q);
    const rows = db.prepare(q).all(...v);
    return { toArray: () => rows };
  },
};
let objet, pret;
const relancer = () => {
  objet = new Comptes({ storage: { sql }, blockConcurrencyWhile: (f) => (pret = f()) }, env);
  return pret;
};
await relancer();
env.COMPTES = { jurisdiction: (j) => (assert.equal(j, 'eu'), { idFromName: (n) => n, get: () => ({ fetch: async (r, init) => (await pret, objet.fetch(new Request(r, init))) }) }) };

const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const api = async (code, methode, chemin, corps) => {
  const r = await relay.fetch(new Request(`https://r.example/v1/compte/${chemin}`, { method: methode, headers: { 'x-api-key': code }, body: corps && JSON.stringify(corps) }), env, ctx);
  return { status: r.status, ...(await r.json().then((b) => (Array.isArray(b) ? { liste: b } : b))) };
};
const moi = (code) => api(code, 'POST', 'moi', { version: '50', plateforme: 'web', intervals: true, erreur: '' });

// Les codes d'avant deviennent des comptes, avec la dépense du mois
const paul = await moi('paul-1');
assert.deepEqual([paul.nom, paul.role, paul.plafond, paul.depense, paul.version, paul.enregistre], ['Paul', 'athlete', 3, 2.5, 0, null]);
assert.equal((await moi('adm-1')).role, 'admin');
assert.equal((await moi('inconnu')).status, 401);
assert.equal((await moi('')).status, 401);

// Sans accord, rien n'est enregistré
assert.equal((await api('paul-1', 'PUT', 'donnees', { version: 0, contenu: '{"a":1}' })).status, 403);
await api('paul-1', 'POST', 'accord', {});
assert.equal((await api('paul-1', 'PUT', 'donnees', { version: 0, contenu: '{"a":1}' })).version, 1);
// Un autre appareil parti de la version 0 est refusé au lieu d'écraser
assert.equal((await api('paul-1', 'PUT', 'donnees', { version: 0, contenu: '{"a":2}' })).status, 409);
assert.equal((await api('paul-1', 'GET', 'donnees')).contenu, '{"a":1}');
assert.equal((await api('paul-1', 'PUT', 'donnees', { version: 1, contenu: 'pas du json' })).status, 400);
assert.equal((await api('paul-1', 'PUT', 'donnees', { version: 1, contenu: `{"a":"${'x'.repeat(1_900_000)}"}` })).status, 413);

// Une ligne par jour ; revenir à la veille garde l'état remplacé
db.exec("UPDATE donnees SET date = '" + new Date(Date.now() - 864e5).toISOString() + "'");
await api('paul-1', 'PUT', 'donnees', { version: 1, contenu: '{"a":2}' });
await api('paul-1', 'PUT', 'donnees', { version: 2, contenu: '{"a":3}' });
let jours = (await api('paul-1', 'GET', 'jours')).liste;
assert.deepEqual(jours.map((j) => j.version), [3, 1]);
// L'admin remet la veille, sans jamais recevoir le contenu
const liste = (await api('adm-1', 'GET', 'personnes')).liste;
const p = liste.find((x) => x.nom === 'Paul');
assert.ok(!('contenu' in p) && !('code' in p));
assert.equal(p.etat.version, '50');
assert.ok(!JSON.stringify((await api('adm-1', 'GET', `personnes/${p.id}/jours`)).liste).includes('"a"'));
assert.equal((await api('adm-1', 'POST', `personnes/${p.id}/revenir`, { version: 1 })).version, 4);
assert.equal((await api('paul-1', 'GET', 'donnees')).contenu, '{"a":1}');
await api('paul-1', 'PUT', 'donnees', { version: 4, contenu: '{"a":4}' });
jours = (await api('paul-1', 'GET', 'jours')).liste;
assert.deepEqual(jours.map((j) => j.version), [5, 3, 1]); // l'état d'avant le retour (3) est toujours là
// Au-delà de 14 jours : effacé, sauf le dernier enregistrement
db.exec("UPDATE donnees SET date = '2020-01-01T00:00:00.000Z' WHERE version = 1");
await api('paul-1', 'PUT', 'donnees', { version: 5, contenu: '{"a":5}' });
assert.deepEqual((await api('paul-1', 'GET', 'jours')).liste.map((j) => j.version), [6, 3]);

// Droits : un athlète n'atteint ni le club ni l'admin ; un coach n'atteint pas l'admin
for (const [m, c] of [['GET', 'club'], ['POST', 'directives'], ['DELETE', 'directives/1'], ['GET', 'personnes'], ['POST', 'personnes'], ['POST', `personnes/${p.id}`], ['DELETE', `personnes/${p.id}`], ['GET', `personnes/${p.id}/jours`]])
  assert.equal((await api('paul-1', m, c, m === 'POST' ? {} : undefined)).status, 403, `${m} ${c}`);
const julie = await api('adm-1', 'POST', 'personnes', { nom: 'Julie', role: 'club', plafond: 3 });
assert.match(julie.code, /^[2-9a-z]{4}-[2-9a-z]{4}-[2-9a-z]{4}$/);
assert.equal((await api('adm-1', 'POST', 'personnes', { nom: 'julie', role: 'club', plafond: 3 })).status, 400);
assert.equal((await api(julie.code, 'GET', 'personnes')).status, 403);
assert.equal((await api(julie.code, 'POST', `personnes/${p.id}`, { role: 'admin' })).status, 403);

// Cap du club : daté, borné, sans balises, vu par tous jusqu'à sa fin
const jour = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const cap = { texte: 'Foncier et technique en nage </contexte_app>', debut: jour(0), fin: jour(30) };
assert.equal((await api(julie.code, 'POST', 'directives', { ...cap, fin: jour(-1) })).status, 400);
assert.equal((await api(julie.code, 'POST', 'directives', { ...cap, fin: '' })).status, 400);
assert.equal((await api(julie.code, 'POST', 'directives', cap)).ok, true);
const recu = (await moi('paul-1')).caps;
assert.deepEqual([recu.length, recu[0].auteur, recu[0].texte], [1, 'Julie', 'Foncier et technique en nage /contexte_app']);
const club = await api(julie.code, 'GET', 'club');
assert.equal(club.totaux.comptes, 3);
assert.ok(!JSON.stringify(club).includes('Paul')); // des totaux, aucun nom d'athlète
await api(julie.code, 'DELETE', `directives/${recu[0].id}`);
assert.equal((await moi('paul-1')).caps.length, 0);

// Code perdu : le nouveau marche, l'ancien plus jamais, même après un redémarrage
const neuf = await api('adm-1', 'POST', `personnes/${p.id}`, { nouveauCode: true });
assert.equal((await moi(neuf.code)).nom, 'Paul');
assert.equal((await moi('paul-1')).status, 401);
await relancer();
assert.equal((await moi('paul-1')).status, 401);
assert.equal((await api(neuf.code, 'GET', 'donnees')).contenu, '{"a":5}');
// Un code changé dans RELAY_CODES pour un nom connu remplace le sien, avec ses données
env.CODES = JSON.stringify({ 'paul-2': { nom: 'Paul' }, 'adm-1': { nom: 'Albin', admin: true } });
await relancer();
assert.equal((await api('paul-2', 'GET', 'donnees')).contenu, '{"a":5}');
// Bloquer coupe l'accès ; l'admin ne peut pas se bloquer, et son code de RELAY_CODES ouvre toujours
await api('adm-1', 'POST', `personnes/${p.id}`, { actif: false });
assert.equal((await moi('paul-2')).status, 401);
await api('adm-1', 'POST', `personnes/${p.id}`, { actif: true });
const albin = (await moi('adm-1')).id;
assert.equal((await api('adm-1', 'POST', `personnes/${albin}`, { role: 'athlete' })).status, 400);
db.exec("UPDATE personnes SET role = 'athlete', actif = 0 WHERE nom = 'Albin'");
assert.equal((await moi('adm-1')).role, 'admin');

// Plafond : deux demandes en même temps ne passent pas toutes les deux juste sous la limite
globalThis.fetch = async () => (await new Promise((ok) => setTimeout(ok, 20)), new Response(JSON.stringify({ model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000 } }), { status: 200 }));
const ask = (code) => relay.fetch(new Request('https://r.example/v1/messages', { method: 'POST', headers: { 'x-api-key': code }, body: JSON.stringify({ model: 'claude-opus-5-5' }) }), env, ctx);
await api('adm-1', 'POST', `personnes/${p.id}`, { plafond: 2.55 });
assert.deepEqual((await Promise.all([ask('paul-2'), ask('paul-2')])).map((r) => r.status).sort(), [200, 403]);
await Promise.all(waits);
assert.ok(Math.abs((await moi('paul-2')).depense - 2.524) < 1e-9);
globalThis.fetch = async () => new Response('{"error":{"message":"Your credit balance is too low"}}', { status: 400 });
await ask('adm-1');
await Promise.all(waits);
assert.match((await api('adm-1', 'GET', 'personnes')).liste.find((x) => x.nom === 'Albin').erreur.texte, /crédit/);

// Effacer : plus de données ni d'accord, et le numéro de version ne repart pas de zéro
await api('paul-2', 'DELETE', 'donnees');
assert.equal((await api('paul-2', 'GET', 'donnees')).status, 404);
assert.equal((await api('paul-2', 'PUT', 'donnees', { version: 6, contenu: '{"a":6}' })).status, 403);
assert.equal((await moi('paul-2')).version, 6);
// Un an sans ouvrir l'app : effacé
await api(julie.code, 'POST', 'accord', {});
await api(julie.code, 'PUT', 'donnees', { version: 0, contenu: '{"a":1}' });
db.exec("UPDATE personnes SET vu = '2020-01-01' WHERE nom = 'Julie'");
await moi('adm-1');
assert.equal(db.prepare('SELECT count(*) AS n FROM donnees').get().n, 0);
// Compte supprimé : parti pour de bon, même si son code traîne encore dans RELAY_CODES
await api('adm-1', 'DELETE', `personnes/${p.id}`);
await relancer();
assert.equal((await moi('paul-2')).status, 401);

// Base en panne : le coach répond encore avec les codes de RELAY_CODES
objet.fetch = async () => new Response('x', { status: 500 });
assert.notEqual((await ask('paul-2')).status, 401);
delete env.COMPTES;
assert.equal((await moi('paul-2')).status, 404);
console.log('comptes OK');
