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
  relay.fetch(new Request('https://r.example/v1/messages?beta=true', { method: 'POST', headers: { 'x-api-key': code, 'anthropic-beta': 'server-side-fallback-2026-07-01,fast-mode-2026-02-01' }, body: JSON.stringify({ model }) }), env, ctx);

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
assert.equal(sent.init.headers['anthropic-beta'], 'server-side-fallback-2026-07-01'); // seulement les options de l'app
await Promise.all(waits);
const month = new Date().toISOString().slice(0, 7);
/** Dépense notée, au dix-millionième près : l'estimation retirée ensuite laisse un arrondi */
const noted = (usd) => assert.ok(Math.abs(Number(kv.get(`${month}:Paul`)) - usd) < 1e-7, `${kv.get(`${month}:Paul`)} au lieu de ${usd}`);
noted(0.024); // 1000 × 4 $ + 1000 × 20 $ par million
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
// Demandes qui ne viennent pas de l'app : refusées avant d'arriver chez Claude
env.CODES = JSON.stringify({ 'abc-123': { nom: 'Paul' } });
const post = (body, headers = {}) => relay.fetch(new Request('https://r.example/v1/messages', { method: 'POST', headers: { 'x-api-key': 'abc-123', ...headers }, body: JSON.stringify(body) }), env, ctx);
const opus = { model: 'claude-opus-5-5', max_tokens: 32000, messages: [] };
sent = null;
for (const bad of [{ speed: 'fast' }, { mcp_servers: [] }, { max_tokens: 64000 }, { max_tokens: 'x' }, { fallbacks: [{ model: 'claude-opus-5' }] }, ...[{}, { max_uses: 5, allowed_callers: ['direct'] }, { max_uses: 2 }, { max_uses: 1, allowed_callers: ['direct'], defer_loading: true }].map((x) => ({ tools: [{ type: 'web_search_20260318', name: 'web_search', ...x }] })), { tools: [{ type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 1, allowed_callers: ['direct'] }] }])
  assert.equal((await post({ ...opus, ...bad })).status, 400, JSON.stringify(bad));
assert.equal((await post(null)).status, 400);
assert.equal(sent, null);
// Une vraie demande de l'app passe entière
const appAsk = { ...opus, fallbacks: 'default', thinking: { type: 'adaptive' }, output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral', ttl: '1h' }, system: [], tools: [{ name: 'add_rule', input_schema: {} }], stream: true };
// Réponse au fil de l'eau : rendue telle quelle, et comptée
kv.clear();
const sse = [
  { type: 'message_start', message: { model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1 } } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'é "usage" 😀' } },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: null, output_tokens: 1000 } },
].map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
globalThis.fetch = async (url, init) => {
  sent = { url, init };
  const bytes = new TextEncoder().encode(sse);
  // Coupé en petits morceaux, au milieu des lignes et des caractères
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
};
const flow = await post(appAsk);
assert.equal(await flow.text(), sse);
await Promise.all(waits);
assert.deepEqual(JSON.parse(sent.init.body), appAsk);
noted(0.024);
// Recherche web du plan de saison : deux au plus, un centime chacune dans le compte
kv.clear();
const search = { type: 'web_search_20260318', name: 'web_search', max_uses: 2, allowed_callers: ['direct'] };
const flowing = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000, server_tool_use: { web_search_requests: 2 } } }), { headers: { 'content-type': 'application/json' } });
assert.equal((await post({ ...opus, tools: [search] })).status, 200);
await Promise.all(waits);
noted(0.044);
globalThis.fetch = flowing;
// Flux coupé en route : l'entrée est comptée quand même
kv.clear();
globalThis.fetch = async () => {
  let n = 0;
  return new Response(new ReadableStream({ async pull(c) { if (n++) { await new Promise((r) => setTimeout(r, 5)); c.error(new Error('coupé')); } else c.enqueue(new TextEncoder().encode(sse.split('\n\n')[0] + '\n\n')); } }), { headers: { 'content-type': 'text/event-stream' } });
};
await (await post(appAsk)).text().catch(() => {});
await Promise.all(waits);
assert.ok(Number(kv.get(`${month}:Paul`)) >= 0.004);
// Modèle qui a vraiment répondu : nom daté au tarif demandé (0,012), modèle de secours inconnu au tarif d'Opus (0,024)
for (const [answered, usd] of [['claude-sonnet-5-5-20261001', 0.012], ['claude-sonnet-9', 0.024]]) {
  kv.clear();
  globalThis.fetch = async () => new Response(sse.replace('claude-opus-5-5', answered), { headers: { 'content-type': 'text/event-stream' } });
  await (await post({ ...appAsk, model: 'claude-sonnet-5-5' })).text();
  await Promise.all(waits);
  noted(usd);
}
kv.set(`${month}:Paul`, '0.024');
// Usage illisible : la dépense déjà notée reste un nombre
globalThis.fetch = async () => new Response(JSON.stringify({ model: 'claude-opus-5-5', usage: {} }), { headers: { 'content-type': 'application/json' } });
await post(opus);
await Promise.all(waits);
noted(0.024);
globalThis.fetch = realFetch;
env.CODES = JSON.stringify({ 'abc-123': { nom: 'Paul', plafond: 0.01 } });
console.log('relais OK');

// Intervals.icu pour la version web : relayé tel quel, seulement vers l'API
const icu = await relay.fetch(new Request('https://r.example/icu/api/v1/athlete/0/wellness?oldest=2026-01-01', { headers: { authorization: 'Basic abc' } }), env, ctx);
assert.equal(icu.status, 200);
assert.equal(icu.headers.get('x-content-type-options'), 'nosniff');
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
// Cochée « faite » par l'admin seulement
const faite = { method: 'PUT', body: JSON.stringify({ nom: 'Paul', date: all[0].date, faite: true }) };
assert.equal((await remark('abc-123', faite)).status, 403);
assert.equal((await remark('adm-1', faite)).status, 200);
assert.deepEqual(await (await remark('adm-1')).json(), [{ ...all[0], faite: true }]);
console.log('remarques OK');

// Connexion Intervals.icu : le code repart vers l'app du téléphone
const back = await relay.fetch(new Request('https://r.example/intervals-app?code=c1&state=s1'), env, ctx);
assert.equal(back.status, 302);
assert.equal(back.headers.get('location'), 'coachtri://intervals?code=c1&state=s1');
console.log('retour Intervals OK');

await import('./test-comptes.mjs');
