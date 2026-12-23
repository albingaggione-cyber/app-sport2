// AT coach en ligne : la version web de l'app (dossier dist, servi par Cloudflare) et le relais du coach.
// Relais : garde la clé Claude hors des téléphones.
// L'app envoie sa demande avec son accès au compte (à la place de la clé) ; le relais le vérifie,
// le plafond du mois, transmet à Claude avec la vraie clé et compte le coût de la réponse.
// Il garde aussi les remarques envoyées par les testeurs, et les comptes (comptes.js) : données que chacun choisit
// d'enregistrer, cap du club. Jamais les messages au coach.
import { accesEpeak, comptes, corriger, coachUnique, qui, reserver } from './comptes.js';

export { Comptes } from './comptes.js';

/** Coût compté avant l'appel, corrigé à la réponse : deux demandes en même temps ne passent plus toutes les deux sous le plafond */
const ESTIME_USD = 0.1;

/** Tarifs en dollars par million de tokens (mêmes valeurs que l'app, src/lib/coach.ts) */
const PRICES = {
  'claude-opus-5-5': { input: 4, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 },
  'claude-sonnet-5-5': { input: 2, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1, output: 10 },
  'claude-haiku-5-5': { input: 0.1, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5 },
};

/** Une recherche web : 10 $ les 1 000 */
const SEARCH_USD = 0.01;

export function costUsd(u, price) {
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  const w5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const w1h = u.cache_creation ? u.cache_creation.ephemeral_1h_input_tokens : write;
  return (u.input_tokens * price.input + w5 * price.cacheWrite5m + w1h * price.cacheWrite1h + read * price.cacheRead + u.output_tokens * price.output) / 1e6 + (u.server_tool_use?.web_search_requests ?? 0) * SEARCH_USD;
}

/** Coût d'une réponse, ou 0 si l'usage est illisible (jamais NaN : le plafond ne marcherait plus) */
function spentOn(usage, model) {
  const price = PRICES[Object.hasOwn(PRICES, model) ? model : 'claude-opus-5-5'];
  // Haiku coûte 5 fois plus cher au-delà de 100 000 tokens envoyés
  const sent = (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0);
  const usd = usage ? costUsd(usage, price) * (model === 'claude-haiku-5-5' && sent > 1e5 ? 5 : 1) : 0;
  return Number.isFinite(usd) ? usd : 0;
}

/** Lit une réponse au fil de l'eau jusqu'au bout et renvoie son coût */
async function streamCost(body, model) {
  let usage;
  let rest = '';
  const dec = new TextDecoder();
  // Flux coupé en route : on compte au moins ce qui a été lu (l'entrée, connue dès le début)
  try {
    for await (const chunk of body) {
      const lines = (rest + dec.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data:') || !l.includes('"usage"')) continue;
        try {
          const e = JSON.parse(l.slice(5));
          if (e.type === 'message_start') {
            usage = e.message.usage;
            // Nom daté du modèle demandé : même tarif. Autre modèle (secours) : le sien, ou celui d'Opus s'il est inconnu
            if (!e.message.model?.startsWith(model)) model = e.message.model;
          } else if (e.type === 'message_delta') usage = { ...usage, ...Object.fromEntries(Object.entries(e.usage ?? {}).filter(([, v]) => v !== null)) };
        } catch {
          // Ligne sans usage lisible
        }
      }
    }
  } catch {
    // Connexion perdue avec Claude
  }
  return spentOn(usage, model);
}

// Ce que l'app envoie, et rien d'autre : une option inconnue (mode rapide, outils facturés à part…) coûterait sans être comptée.
const FIELDS = ['model', 'max_tokens', 'messages', 'system', 'tools', 'thinking', 'output_config', 'cache_control', 'fallbacks', 'stream'];
const BETAS = ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01', 'mid-conversation-output-config-2026-07-01'];
const MAX_TOKENS = 32000;
const MAX_BYTES = 32 * 1024 * 1024; // limite de l'API Claude

/** Seul outil de Claude permis : la recherche web directe, deux fois au plus (elle est facturée à part, et comptée) */
const search = (t) => t.type === 'web_search_20260318' && t.name === 'web_search' && [1, 2].includes(t.max_uses) && JSON.stringify(t.allowed_callers) === '["direct"]' && Object.keys(t).length === 4;

/** Raison du refus d'une demande, ou null si c'est bien une demande de l'app */
function refused(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'Demande illisible.';
  if (!Object.hasOwn(PRICES, b.model)) return `Modèle non autorisé : ${b.model}.`;
  const extra = Object.keys(b).find((k) => !FIELDS.includes(k));
  if (extra) return `Option non autorisée : ${extra}.`;
  if (b.max_tokens !== undefined && !(b.max_tokens <= MAX_TOKENS)) return 'Réponse demandée trop longue.';
  if (b.fallbacks !== undefined && b.fallbacks !== 'default') return 'Modèle de secours non autorisé.';
  if (b.tools !== undefined && !(Array.isArray(b.tools) && b.tools.every((t) => t && (t.type === undefined || t.type === 'custom' || search(t))))) return 'Outil non autorisé.';
  return null;
}

/**
 * Coach unique : seul le code de l'app peut appeler le grand modèle, et il dit pourquoi (en-tête x-coach-motif).
 * Une app modifiée peut mentir sur le motif : la vraie barrière est l'argent, plafond du mois + marge.
 * Passé le plafond, la petite IA qui commande le moteur continue (0,50 $ = des centaines de demandes) et la santé aussi.
 */
function permis(env, who, model, motif) {
  if (!coachUnique(env) || who.admin) return { marge: 0 };
  if (model === 'claude-opus-5-5' && !(['sante', 'code'].includes(motif) || (motif === 'cap' && who.role === 'club')))
    return { non: "Le relais du club n'accepte plus cette version de l'app : recharge la page, ou installe la dernière version." };
  return { marge: motif === 'sante' ? 2 : model === 'claude-haiku-5-5' ? 0.5 : 0 };
}

/** Réponse d'un service extérieur servie depuis notre adresse : seulement les en-têtes utiles, jamais affichée comme une page */
async function relayed(res) {
  const headers = { 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'", 'cache-control': 'no-store' };
  for (const h of ['content-type', 'mcp-session-id', 'retry-after']) if (res.headers.has(h)) headers[h] = res.headers.get(h);
  return new Response(res.body, { status: res.status, headers });
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' };

/**
 * Version web : passe les appels à Intervals.icu que le navigateur refuserait (CORS), clé de l'athlète comprise,
 * sans rien garder. Même adresse que l'app, donc pas de CORS de ce côté.
 */
async function intervals(req, url) {
  const target = `https://intervals.icu/${url.pathname.slice('/icu/'.length)}${url.search}`;
  if (!target.startsWith('https://intervals.icu/api/')) return fail(404, 'not_found_error', 'Adresse Intervals.icu inconnue.');
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) return fail(405, 'invalid_request_error', 'Méthode refusée.');
  const headers = { authorization: req.headers.get('authorization') ?? '', 'content-type': req.headers.get('content-type') ?? 'application/json' };
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();
  return relayed(await fetch(target, { method: req.method, headers, body }));
}

/**
 * Version web : passe à Epeak l'échange du jeton de connexion et les appels à son connecteur (MCP), que le
 * navigateur refuserait (CORS). Le jeton reste celui de l'athlète, rien n'est gardé.
 * Connexion gardée par le compte (tous appareils) : l'app envoie son accès au compte, le jeton Epeak est ajouté ici.
 */
async function epeak(req, url, env) {
  const path = url.pathname.slice('/epeak-api'.length);
  if (req.method !== 'POST' || !['/oauth/token', '/mcp'].includes(path)) return fail(404, 'not_found_error', 'Adresse Epeak inconnue.');
  const headers = {};
  for (const h of ['authorization', 'content-type', 'accept', 'mcp-session-id', 'mcp-protocol-version']) if (req.headers.has(h)) headers[h] = req.headers.get(h);
  if (!headers.authorization && path === '/mcp') {
    try {
      const jeton = await accesEpeak(env, req.headers.get('x-api-key') ?? '');
      if (!jeton) return fail(401, 'authentication_error', 'Epeak est à reconnecter.');
      headers.authorization = `Bearer ${jeton}`;
    } catch {
      return fail(502, 'api_error', 'Epeak ne répond pas.');
    }
  }
  return relayed(await fetch(`https://api.epeak.co${path}`, { method: 'POST', headers, body: await req.arrayBuffer() }));
}

/** Erreur au format de l'API Claude : le SDK de l'app la lit comme une vraie erreur de l'API */
function fail(status, type, message) {
  return new Response(JSON.stringify({ type: 'error', error: { type, message } }), { status, headers: { ...CORS, 'content-type': 'application/json' } });
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json' } });

/** Remarques des testeurs : chacun en envoie (POST), l'admin les lit toutes (GET), les plus récentes d'abord, et coche celles qui sont faites (PUT) */
async function remarks(req, env, who) {
  if (req.method === 'POST') {
    const r = await req.json().catch(() => null);
    const texte = String(r?.texte ?? '').trim().slice(0, 4000);
    if (!texte) return fail(400, 'invalid_request_error', 'Remarque vide.');
    const date = new Date().toISOString();
    await env.SPEND.put(`remarque:${date}:${who.nom}`, JSON.stringify({ nom: who.nom, date, texte, version: String(r?.version ?? '').slice(0, 40) }));
    return json({ ok: true });
  }
  if (!who.admin) return fail(403, 'permission_error', 'Seul Albin peut lire toutes les remarques.');
  if (req.method === 'PUT') {
    const { nom, date, faite } = (await req.json().catch(() => null)) ?? {};
    const cle = `remarque:${date}:${nom}`;
    const r = JSON.parse((await env.SPEND.get(cle)) ?? 'null');
    if (!r) return fail(404, 'not_found_error', "Cette remarque n'existe plus.");
    await env.SPEND.put(cle, JSON.stringify({ ...r, faite: !!faite }));
    return json({ ok: true });
  }
  if (req.method !== 'GET') return fail(404, 'not_found_error', 'Inconnu.');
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
    if (url.pathname.startsWith('/epeak-api/')) return epeak(req, url, env);
    // Retour de la page « Autoriser » d'Intervals.icu : renvoie le code vers l'app du téléphone (protégé par PKCE)
    if (url.pathname === '/intervals-app') return Response.redirect(`coachtri://intervals${url.search}`, 302);
    if (!url.pathname.startsWith('/v1/')) return env.ASSETS ? env.ASSETS.fetch(req) : fail(404, 'not_found_error', 'Page inconnue.');

    if (url.pathname.startsWith('/v1/compte/')) return comptes(req, env);
    // Le SDK envoie cet accès dans x-api-key, ou en « Authorization: Bearer » quand il ne ressemble pas à une clé sk-ant-.
    const code = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const who = await qui(env, code);
    if (!who) return fail(401, 'authentication_error', 'Connexion à refaire : ouvre Réglages, « Mon compte ».');
    if (who.panne) return fail(503, 'api_error', 'Le relais du club est en panne. Réessaie dans quelques minutes.');
    if (who.coupe) return fail(403, 'permission_error', 'Ton accès au coach est fermé par le club. Tes données restent sur ton compte.');
    if (url.pathname === '/v1/remarques') return remarks(req, env, who);
    if (req.method !== 'POST' || url.pathname !== '/v1/messages') return fail(404, 'not_found_error', 'Seul le coach passe par ce relais.');

    if (Number(req.headers.get('content-length')) > MAX_BYTES) return fail(413, 'request_too_large', 'Demande trop lourde : envoie un fichier plus petit.');
    const ask = await req.json().catch(() => null);
    const no = refused(ask);
    if (no) return fail(400, 'invalid_request_error', no);
    const { non, marge } = permis(env, who, ask.model, req.headers.get('x-coach-motif'));
    if (non) return fail(403, 'permission_error', non);
    if (!(await reserver(env, who, ESTIME_USD, marge)))
      return fail(403, 'permission_error', coachUnique(env) && !who.admin
        ? 'Plafond du mois atteint pour les longues discussions. Je fais toujours tes semaines, ton plan et tes séances : demande-les en une phrase. Le reste revient le 1er du mois.'
        : `Plafond du mois atteint (${who.plafond ?? 10} $). Il repart le 1er du mois prochain.`);
    const compter = (usd, erreur) => corriger(env, who, usd - ESTIME_USD, erreur);

    const headers = { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': req.headers.get('anthropic-version') ?? '2023-06-01' };
    const beta = (req.headers.get('anthropic-beta') ?? '').split(',').map((b) => b.trim()).filter((b) => BETAS.includes(b));
    if (beta.length) headers['anthropic-beta'] = beta.join(',');
    let res, text;
    try {
      res = await fetch(`https://api.anthropic.com/v1/messages${url.search === '?beta=true' ? url.search : ''}`, { method: 'POST', headers, body: JSON.stringify(ask) });
      if (!res.headers.get('content-type')?.startsWith('text/event-stream')) text = await res.text();
    } catch {
      ctx.waitUntil(compter(0, 'Claude injoignable'));
      return fail(502, 'api_error', 'Le relais du club ne joint pas Claude. Réessaie dans une minute.');
    }
    // Réponse au fil de l'eau : une copie part vers l'app, l'autre sert à compter
    // shortcut: l'app ferme la connexion pendant la réponse = Cloudflare arrête ce comptage au bout de 30 s, il reste alors
    // l'estimation. Au pire un message long compté 0,10 $ ; à revoir si l'écart avec la facture de Claude se voit.
    // Même limite pour une rafale de demandes énormes : chacune réserve 0,10 $, le plafond peut être dépassé une fois. La
    // vraie barrière est le crédit prépayé du compte Claude, sans recharge automatique.
    if (text === undefined) {
      const [toApp, toCount] = res.body.tee();
      ctx.waitUntil(streamCost(toCount, ask.model).then((usd) => compter(usd)));
      return new Response(toApp, { status: res.status, headers: { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
    }
    let usd = 0;
    if (res.ok) {
      try {
        const out = JSON.parse(text);
        usd = spentOn(out.usage, Object.hasOwn(PRICES, out.model) ? out.model : ask.model);
      } catch {
        // Réponse sans usage lisible : on la renvoie quand même, sans la compter.
      }
    }
    ctx.waitUntil(compter(usd, res.ok ? undefined : `Claude a répondu ${res.status}${/credit balance/i.test(text) ? ' (plus de crédit)' : ''}`));
    // Refus côté Claude : la clé ou le crédit du club, pas le code du testeur.
    if (res.status === 401) return fail(502, 'api_error', 'Le relais du club est refusé par Claude (clé du club). Ton code est bon : préviens Albin.');
    if (res.status === 400 && /credit balance/i.test(text)) return fail(502, 'api_error', "Le relais du club n'a plus de crédit Claude. Ton code est bon : préviens Albin.");
    return new Response(text, { status: res.status, headers: { ...CORS, 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  },
};
