// Vérifie le relais sans Cloudflare : node relay/test.mjs
import assert from 'node:assert/strict';
import relay, { costUsd } from './index.js';

const kv = new Map();
const env = {
  CODES: JSON.stringify({ 'abc-123': { nom: 'Paul', plafond: 0.01 } }),
  ANTHROPIC_API_KEY: 'sk-ant-vraie',
  SPEND: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) },
};
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
let sent;
globalThis.fetch = async (url, init) => {
  sent = { url, init };
  return new Response(JSON.stringify({ model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000 } }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const ask = (code, model = 'claude-opus-5-5') =>
  relay.fetch(new Request('https://r.example/v1/messages?beta=true', { method: 'POST', headers: { 'x-api-key': code, 'anthropic-beta': 'b1' }, body: JSON.stringify({ model }) }), env, ctx);

for (const c of ['mauvais', 'constructor', '__proto__', 'toString']) assert.equal((await ask(c)).status, 401);
assert.equal((await ask('abc-123', 'constructor')).status, 400);
const bearer = await relay.fetch(new Request('https://r.example/v1/messages', { method: 'POST', headers: { authorization: 'Bearer abc-123' }, body: JSON.stringify({ model: 'claude-autre' }) }), env, ctx);
assert.equal(bearer.status, 400); // code reconnu en Bearer (refusé ensuite pour le modèle seulement)
assert.equal((await ask('abc-123', 'claude-autre')).status, 400);
const ok = await ask('abc-123');
assert.equal(ok.status, 200);
assert.equal(ok.headers.get('access-control-allow-origin'), '*');
assert.equal(sent.url, 'https://api.anthropic.com/v1/messages?beta=true');
assert.equal(sent.init.headers['x-api-key'], 'sk-ant-vraie');
assert.equal(sent.init.headers['anthropic-beta'], 'b1');
await Promise.all(waits);
const month = new Date().toISOString().slice(0, 7);
assert.equal(Number(kv.get(`${month}:Paul`)), 0.024); // 1000 × 4 $ + 1000 × 20 $ par million
assert.equal((await ask('abc-123')).status, 403); // plafond de 0,01 $ dépassé
const pre = await relay.fetch(new Request('https://r.example/v1/messages', { method: 'OPTIONS', headers: { 'access-control-request-headers': 'x-api-key,x-stainless-os' } }), env, ctx);
assert.equal(pre.headers.get('access-control-allow-headers'), 'x-api-key,x-stainless-os');
assert.equal(costUsd({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1e6 }, { input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0.2, output: 0 }), 0.2);
// Claude refuse la clé du club ou manque de crédit : message clair, pas « code inconnu »
const realFetch = globalThis.fetch;
globalThis.fetch = async () => new Response('{"error":{"type":"authentication_error"}}', { status: 401 });
env.CODES = JSON.stringify({ 'abc-123': { nom: 'Paul', plafond: 0.01 }, 'def-456': { nom: 'Lea' } });
const bad = await ask('def-456');
assert.equal(bad.status, 502);
assert.match((await bad.json()).error.message, /clé du club/);
globalThis.fetch = async () => new Response('{"error":{"message":"Your credit balance is too low"}}', { status: 400 });
assert.match((await (await ask('def-456')).json()).error.message, /crédit/);
globalThis.fetch = realFetch;
console.log('relais OK');

// Intervals.icu pour la version web : relayé tel quel, seulement vers l'API
const icu = await relay.fetch(new Request('https://r.example/icu/api/v1/athlete/0/wellness?oldest=2026-01-01', { headers: { authorization: 'Basic abc' } }), env, ctx);
assert.equal(icu.status, 200);
assert.equal(sent.url, 'https://intervals.icu/api/v1/athlete/0/wellness?oldest=2026-01-01');
assert.equal(sent.init.headers.authorization, 'Basic abc');
assert.equal((await relay.fetch(new Request('https://r.example/icu/login'), env, ctx)).status, 404);
console.log('intervals OK');

// Epeak pour la version web : jeton et connecteur seulement, en-têtes MCP compris
const ep = await relay.fetch(new Request('https://r.example/epeak-api/mcp', { method: 'POST', headers: { authorization: 'Bearer t', 'mcp-session-id': 's1', cookie: 'x' }, body: '{}' }), env, ctx);
assert.equal(ep.status, 200);
assert.equal(sent.url, 'https://api.epeak.co/mcp');
assert.equal(sent.init.headers.authorization, 'Bearer t');
assert.equal(sent.init.headers['mcp-session-id'], 's1');
assert.equal(sent.init.headers.cookie, undefined);
assert.equal((await relay.fetch(new Request('https://r.example/epeak-api/oauth/token', { method: 'POST', body: 'a=1' }), env, ctx)).status, 200);
assert.equal(sent.url, 'https://api.epeak.co/oauth/token');
assert.equal((await relay.fetch(new Request('https://r.example/epeak-api/api/v2/me'), env, ctx)).status, 404);
console.log('epeak OK');

// Remarques : chacun écrit, seul l'admin lit
env.CODES = JSON.stringify({ 'abc-123': { nom: 'Paul', plafond: 0.01 }, 'adm-1': { nom: 'Albin', plafond: 5, admin: true } });
kv.list = undefined;
env.SPEND.list = async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })) });
const remark = (code, init) => relay.fetch(new Request('https://r.example/v1/remarques', { headers: { 'x-api-key': code }, ...init }), env, ctx);
assert.equal((await remark('abc-123', { method: 'POST', body: JSON.stringify({ texte: '  ' }) })).status, 400);
assert.equal((await remark('abc-123', { method: 'POST', body: JSON.stringify({ texte: 'Fatigue pas claire', version: '35' }) })).status, 200);
assert.equal((await remark('abc-123')).status, 403);
assert.equal((await remark('inconnu')).status, 401);
const all = await (await remark('adm-1')).json();
assert.equal(all.length, 1);
assert.equal(all[0].nom, 'Paul');
assert.equal(all[0].texte, 'Fatigue pas claire');
console.log('remarques OK');

// Connexion Intervals.icu : le code repart vers l'app du téléphone
const back = await relay.fetch(new Request('https://r.example/intervals-app?code=c1&state=s1'), env, ctx);
assert.equal(back.status, 302);
assert.equal(back.headers.get('location'), 'coachtri://intervals?code=c1&state=s1');
console.log('retour Intervals OK');
