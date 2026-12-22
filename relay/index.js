// AT coach en ligne : la version web de l'app (dossier dist, servi par Cloudflare) et le relais du coach.
// Relais : garde la clé Claude hors des téléphones.
// L'app envoie sa demande avec son code d'accès (à la place de la clé) ; le relais vérifie le code,
// le plafond du mois, transmet à Claude avec la vraie clé et compte le coût de la réponse.
// Il garde aussi les remarques envoyées par les testeurs, et les comptes (comptes.js) : données que chacun choisit
// d'enregistrer, cap du club. Jamais les messages au coach.
import { comptes, corriger, qui, reserver } from './comptes.js';

export { Comptes } from './comptes.js';

/** Coût compté avant l'appel, corrigé à la réponse : deux demandes en même temps ne passent plus toutes les deux sous le plafond */
const ESTIME_USD = 0.1;

/** Tarifs en dollars par million de tokens (mêmes valeurs que l'app, src/lib/coach.ts) */
const PRICES = {
  'claude-opus-5-5': { input: 4, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 },
  'claude-sonnet-5-5': { input: 2, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1, output: 10 },
  'claude-haiku-5-5': { input: 0.1, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5 },
};

export function costUsd(u, price) {
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  const w5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const w1h = u.cache_creation ? u.cache_creation.ephemeral_1h_input_tokens : write;
  return (u.input_tokens * price.input + w5 * price.cacheWrite5m + w1h * price.cacheWrite1h + read * price.cacheRead + u.output_tokens * price.output) / 1e6;
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' };

/**
 * Version web : passe les appels à Intervals.icu que le navigateur refuserait (CORS), clé de l'athlète comprise,
 * sans rien garder. Même adresse que l'app, donc pas de CORS de ce côté.
 */
async function intervals(req, url) {
  const target = `https://intervals.icu/${url.pathname.slice('/icu/'.length)}${url.search}`;
  if (!target.startsWith('https://intervals.icu/api/')) return fail(404, 'not_found_error', 'Adresse Intervals.icu inconnue.');
  const headers = { authorization: req.headers.get('authorization') ?? '', 'content-type': req.headers.get('content-type') ?? 'application/json' };
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();
  return fetch(target, { method: req.method, headers, body });
}

/**
 * Version web : passe à Epeak l'échange du jeton de connexion et les appels à son connecteur (MCP), que le
 * navigateur refuserait (CORS). Le jeton reste celui de l'athlète, rien n'est gardé.
 */
async function epeak(req, url) {
  const path = url.pathname.slice('/epeak-api'.length);
  if (req.method !== 'POST' || !['/oauth/token', '/mcp'].includes(path)) return fail(404, 'not_found_error', 'Adresse Epeak inconnue.');
  const headers = {};
  for (const h of ['authorization', 'content-type', 'accept', 'mcp-session-id', 'mcp-protocol-version']) if (req.headers.has(h)) headers[h] = req.headers.get(h);
  return fetch(`https://api.epeak.co${path}`, { method: 'POST', headers, body: await req.arrayBuffer() });
}

/** Erreur au format de l'API Claude : le SDK de l'app la lit comme une vraie erreur de l'API */
function fail(status, type, message) {
  return new Response(JSON.stringify({ type: 'error', error: { type, message } }), { status, headers: { ...CORS, 'content-type': 'application/json' } });
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json' } });

/** Remarques des testeurs : chacun en envoie (POST), le code « admin » les lit toutes (GET), les plus récentes d'abord */
async function remarks(req, env, who) {
  if (req.method === 'POST') {
    const r = await req.json().catch(() => null);
    const texte = String(r?.texte ?? '').trim().slice(0, 4000);
    if (!texte) return fail(400, 'invalid_request_error', 'Remarque vide.');
    const date = new Date().toISOString();
    await env.SPEND.put(`remarque:${date}:${who.nom}`, JSON.stringify({ nom: who.nom, date, texte, version: String(r?.version ?? '').slice(0, 40) }));
    return json({ ok: true });
  }
  if (req.method !== 'GET') return fail(404, 'not_found_error', 'Inconnu.');
  if (!who.admin) return fail(403, 'permission_error', 'Seul Albin peut lire toutes les remarques.');
  // shortcut: une seule page de 1000 clés, assez pour un test entre amis ; paginer (cursor) pour le club
  const { keys } = await env.SPEND.list({ prefix: 'remarque:' });
  const list = await Promise.all(keys.map((k) => env.SPEND.get(k.name)));
  return json(list.filter(Boolean).map((v) => JSON.parse(v)).reverse());
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') {
      // Le SDK envoie des en-têtes x-stainless-* : on accepte ceux que le navigateur annonce.
      return new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-headers': req.headers.get('access-control-request-headers') ?? '*' } });
    }
    const url = new URL(req.url);
    if (url.pathname.startsWith('/icu/')) return intervals(req, url);
    if (url.pathname.startsWith('/epeak-api/')) return epeak(req, url);
    // Retour de la page « Autoriser » d'Intervals.icu : renvoie le code vers l'app du téléphone (protégé par PKCE)
    if (url.pathname === '/intervals-app') return Response.redirect(`coachtri://intervals${url.search}`, 302);
    if (!url.pathname.startsWith('/v1/')) return env.ASSETS ? env.ASSETS.fetch(req) : fail(404, 'not_found_error', 'Page inconnue.');

    if (url.pathname.startsWith('/v1/compte/')) return comptes(req, env);
    // Le SDK envoie le code dans x-api-key, ou en « Authorization: Bearer » quand il ne ressemble pas à une clé sk-ant-.
    const code = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const who = await qui(env, code);
    if (!who) return fail(401, 'authentication_error', "Code d'accès inconnu. Recopie-le, tirets compris, dans Réglages > Accès au coach.");
    if (url.pathname === '/v1/remarques') return remarks(req, env, who);
    if (req.method !== 'POST' || url.pathname !== '/v1/messages') return fail(404, 'not_found_error', 'Seul le coach passe par ce relais.');

    const body = await req.text();
    let model;
    try {
      model = JSON.parse(body).model;
    } catch {
      return fail(400, 'invalid_request_error', 'Demande illisible.');
    }
    if (!PRICES[model]) return fail(400, 'invalid_request_error', `Modèle non autorisé : ${model}.`);
    if (!(await reserver(env, who, ESTIME_USD))) return fail(403, 'permission_error', `Plafond du mois atteint (${who.plafond ?? 10} $). Il repart le 1er du mois prochain.`);

    const headers = { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': req.headers.get('anthropic-version') ?? '2023-06-01' };
    const beta = req.headers.get('anthropic-beta');
    if (beta) headers['anthropic-beta'] = beta;
    const compter = (usd, erreur) => ctx.waitUntil(corriger(env, who, usd - ESTIME_USD, erreur));
    let res, text;
    try {
      res = await fetch(`https://api.anthropic.com${url.pathname}${url.search}`, { method: 'POST', headers, body });
      text = await res.text();
    } catch {
      compter(0, 'Claude injoignable');
      return fail(502, 'api_error', 'Le relais du club ne joint pas Claude. Réessaie dans une minute.');
    }
    let cost = 0;
    if (res.ok) {
      try {
        const out = JSON.parse(text);
        cost = costUsd(out.usage, PRICES[out.model] ?? PRICES[model]);
      } catch {
        // Réponse sans usage lisible : on la renvoie quand même, sans la compter.
      }
    }
    compter(cost, res.ok ? undefined : `Claude a répondu ${res.status}${/credit balance/i.test(text) ? ' (plus de crédit)' : ''}`);
    // Refus côté Claude : la clé ou le crédit du club, pas le code du testeur.
    if (res.status === 401) return fail(502, 'api_error', 'Le relais du club est refusé par Claude (clé du club). Ton code est bon : préviens Albin.');
    if (res.status === 400 && /credit balance/i.test(text)) return fail(502, 'api_error', "Le relais du club n'a plus de crédit Claude. Ton code est bon : préviens Albin.");
    return new Response(text, { status: res.status, headers: { ...CORS, 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  },
};
