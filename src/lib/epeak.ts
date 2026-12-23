import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getApiKey, RELAY_URL } from './coachAccess';
import { addDays, fromISO, todayISO, toISO } from './dates';
import { AppData, ClubPlanning, Session, Sport } from './types';

// Epeak (club) : chaque athlète branche son propre compte, avec la connexion officielle d'Epeak (OAuth) et
// son connecteur IA (MCP). On lit ses séances cochées « je participe » et leur contenu et, s'il l'accepte,
// la liste des créneaux du club. L'app n'inscrit et ne modifie rien.

const isWeb = Platform.OS === 'web';
const API = 'https://api.epeak.co';
const MCP = `${API}/mcp`;
// Version web : le navigateur refuse l'appel direct (CORS), on passe par le relais, à la même adresse que l'app
const base = () => (isWeb ? `${globalThis.location.origin}/epeak-api` : API);
// shortcut: application enregistrée une fois chez Epeak le 19/12/2026 (POST /oauth/register) avec coachtri://epeak et
// https://at-coach.albingaggione.workers.dev/epeak ; si l'adresse web change ou si Epeak l'oublie, en enregistrer une nouvelle.
const CLIENT_ID = '87111767a05cef9df9952f577934fc74';
const SCOPES = ['activities:read', 'offline_access'];
// shortcut: demandé à part (bouton « Voir tous les créneaux ») tant qu'Epeak ne l'a pas accepté en vrai ; ensuite, l'ajouter à SCOPES
const CLUB_SCOPE = 'clubs:read';
const TOKEN_KEY = 'epeak-token';
const PENDING_KEY = 'epeak-pending';
const discovery = () => ({ authorizationEndpoint: `${API}/oauth/authorize`, tokenEndpoint: `${base()}/oauth/token` });
const redirectUri = () => (isWeb ? `${globalThis.location.origin}/epeak` : 'coachtri://epeak');

export class EpeakError extends Error {}

const store = {
  get: (k: string) => (isWeb ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (isWeb ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: (k: string) => (isWeb ? AsyncStorage.removeItem(k) : SecureStore.deleteItemAsync(k)),
};

export async function isEpeakConnected(): Promise<boolean> {
  return !!(await store.get(TOKEN_KEY));
}
/** À la place du jeton quand c'est le compte qui le garde (connexions.ts) : les lectures passent alors par le serveur */
const SUR_COMPTE = 'compte';
export const epeakSurCompte = () => store.set(TOKEN_KEY, SUR_COMPTE);
/** Le jeton obtenu sur cet appareil et pas encore confié au compte */
export async function jetonEpeak(): Promise<string | null> {
  const v = await store.get(TOKEN_KEY);
  return v === SUR_COMPTE ? null : v;
}
/** Oublie la connexion du compte ; aussi celle propre à l'appareil si `tout` */
export async function oublierEpeak(tout = false): Promise<void> {
  if (tout || !(await jetonEpeak())) await store.del(TOKEN_KEY);
}

async function exchange(code: string, verifier: string): Promise<void> {
  let tok: AuthSession.TokenResponse;
  try {
    tok = await AuthSession.exchangeCodeAsync(
      { clientId: CLIENT_ID, code, redirectUri: redirectUri(), extraParams: { code_verifier: verifier, resource: MCP } },
      discovery(),
    );
  } catch {
    throw new EpeakError("Epeak n'a pas validé la connexion. Réessaie.");
  }
  await store.set(TOKEN_KEY, JSON.stringify(tok.getRequestConfig()));
}

/**
 * Ouvre la page de connexion d'Epeak. Téléphone : renvoie true une fois connecté (false si annulé).
 * Version web : la page part chez Epeak puis revient sur /epeak, qui appelle finishEpeakWeb.
 */
export async function connectEpeak(allSlots = false): Promise<boolean> {
  const req = new AuthSession.AuthRequest({ clientId: CLIENT_ID, redirectUri: redirectUri(), scopes: allSlots ? [...SCOPES, CLUB_SCOPE] : SCOPES, extraParams: { resource: MCP } });
  if (isWeb) {
    // Redirection plutôt que fenêtre : l'app web posée sur l'écran d'accueil d'un iPhone ne récupère pas une fenêtre ouverte à côté
    const url = await req.makeAuthUrlAsync(discovery());
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ state: req.state, verifier: req.codeVerifier }));
    globalThis.location.assign(url);
    return false;
  }
  const res = await req.promptAsync(discovery());
  if (res.type === 'error') throw new EpeakError('Epeak a refusé la connexion.');
  if (res.type !== 'success') return false;
  await exchange(res.params.code, req.codeVerifier!);
  return true;
}

/** Version web : retour d'Epeak sur /epeak?code=…&state=… */
export async function finishEpeakWeb(p: { code?: string; state?: string; error?: string }): Promise<void> {
  const pending = JSON.parse((await AsyncStorage.getItem(PENDING_KEY)) ?? 'null') as { state: string; verifier: string } | null;
  await AsyncStorage.removeItem(PENDING_KEY);
  if (p.error) throw new EpeakError('Connexion Epeak annulée.');
  if (!pending || !p.code || p.state !== pending.state) throw new EpeakError('Connexion Epeak interrompue. Recommence depuis Réglages.');
  await exchange(p.code, pending.verifier);
}

async function accessToken(): Promise<string> {
  const raw = await store.get(TOKEN_KEY);
  if (!raw) throw new EpeakError("Epeak n'est pas connecté.");
  if (raw === SUR_COMPTE) return raw;
  const tok = new AuthSession.TokenResponse(JSON.parse(raw));
  if (tok.shouldRefresh()) {
    try {
      await tok.refreshAsync({ clientId: CLIENT_ID, extraParams: { resource: MCP } }, discovery());
    } catch {
      throw new EpeakError('Connexion Epeak expirée. Reconnecte Epeak dans Réglages.');
    }
    // Epeak peut changer le jeton de renouvellement à chaque fois : on garde le nouveau
    // Sauf si Epeak a été déconnecté pendant l'attente
    if (await store.get(TOKEN_KEY)) await store.set(TOKEN_KEY, JSON.stringify(tok.getRequestConfig()));
  }
  return tok.accessToken;
}

// ---------- Connecteur Epeak (MCP, JSON-RPC sur HTTP) ----------

type Json = Record<string, any>;

async function rpc(token: string, msg: Json, sid?: string): Promise<{ body: Json | null; sid?: string }> {
  const surCompte = token === SUR_COMPTE;
  let res: Response;
  try {
    res = await fetch(`${surCompte ? `${RELAY_URL}/epeak-api` : base()}/mcp`, {
      method: 'POST',
      headers: {
        ...(surCompte ? { 'x-api-key': (await getApiKey()) ?? '' } : { Authorization: `Bearer ${token}` }),
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
        ...(sid ? { 'Mcp-Session-Id': sid } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...msg }),
    });
  } catch {
    throw new EpeakError('Pas de connexion internet, ou Epeak ne répond pas.');
  }
  if (res.status === 401 || res.status === 403) throw new EpeakError('Epeak a refusé la connexion. Reconnecte Epeak dans Réglages.');
  if (!res.ok) throw new EpeakError(`Erreur Epeak (${res.status}).`);
  const text = await res.text();
  // Réponse en JSON, ou en flux (lignes « data: … ») : on garde le message qui porte la réponse
  let msgs: Json[];
  try {
    msgs = (res.headers.get('content-type') ?? '').includes('text/event-stream')
      ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)))
      : text ? [JSON.parse(text)] : [];
  } catch {
    throw new EpeakError('Réponse d’Epeak illisible.');
  }
  return { body: msgs.find((m) => m.id === msg.id) ?? null, sid: res.headers.get('mcp-session-id') ?? sid };
}

/** Ouvre une session avec le connecteur et renvoie une fonction qui appelle ses outils */
async function openMcp(): Promise<(name: string, args: Json) => Promise<Json>> {
  const token = await accessToken();
  let id = 0;
  const init = await rpc(token, {
    id: ++id,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'AT coach', version: '1.0.0' } },
  });
  const sid = init.sid;
  await rpc(token, { method: 'notifications/initialized' }, sid);
  return async (name, args) => {
    const { body } = await rpc(token, { id: ++id, method: 'tools/call', params: { name, arguments: args } }, sid);
    const r = body?.result;
    if (!r || r.isError) throw new EpeakError(`Epeak n'a pas répondu à « ${name} ».`);
    return r.structuredContent ?? JSON.parse(r.content?.[0]?.text ?? '{}');
  };
}

// ---------- Séances du club ----------

const SPORT_OF: Record<string, Sport> = {
  swimming: 'swim',
  running: 'run',
  trail: 'run',
  athletics: 'run',
  biking: 'bike',
  cycling: 'bike',
  gravel: 'bike',
  vtt: 'bike',
  mtb: 'bike',
  strength_training: 'strength',
};
const MULTI = ['triathlon', 'duathlon', 'swimbike', 'swim_run', 'aquathlon', 'aquabike', 'run_and_bike'];

/** Sport de l'app ; null = pas une séance (repas, réunion…) */
export function epeakSport(sport: string | null | undefined, title: string): Sport | null {
  if (sport && SPORT_OF[sport]) return SPORT_OF[sport];
  const t = title.toLowerCase();
  if (/natation|nage|piscine/.test(t)) return 'swim';
  if (/v[ée]lo|home ?trainer|\bbike\b/.test(t)) return 'bike';
  if (/\bcap\b|course|\brun|piste|trail|fractionn/.test(t)) return 'run';
  if (/ppg|renfo|crossfit|muscu|gainage/.test(t)) return 'strength';
  return sport && MULTI.includes(sport) ? 'other' : null;
}

/** « Natation 7h15/8h30 » : 75 min. Sert quand Epeak donne une fin égale au début */
function titleMinutes(title: string): number {
  const m = title.match(/(\d{1,2})\s*[h:]\s*(\d{2})?\s*(?:[/–-]|à)\s*(\d{1,2})\s*[h:]\s*(\d{2})?/i);
  const min = m ? +m[3] * 60 + +(m[4] ?? 0) - +m[1] * 60 - +(m[2] ?? 0) : 0;
  return min >= 15 && min <= 300 ? min : 60;
}

export interface EpeakEvent {
  eventId: string;
  title: string;
  description: string;
  sport: Sport;
  date: string;
  startTime: string;
  durationMin: number;
}

const plainText = (t: unknown) => String(t ?? '').replace(/\r\n?/g, '\n').trim();
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Même créneau : heure absente d'un côté, ou moins d'une heure d'écart (capture approximative)
const near = (a: string, b: string) => !a || !b || Math.abs(minutes(a) - minutes(b)) <= 60;

/** Une activité Epeak lue par le connecteur → séance (null si ce n'est pas une séance de sport) */
export function toEpeakEvent(a: Json): EpeakEvent | null {
  const sport = epeakSport(a.sport, a.title ?? '');
  if (!sport) return null;
  const start = new Date(a.startDate);
  const end = a.endDate ? new Date(a.endDate) : null;
  return {
    eventId: a.eventId,
    // L'heure est déjà affichée à part : « Natation 12h/13h30 Bassin » → « Natation Bassin »
    title: (a.title ?? '').replace(/\s*\b\d{1,2}\s*[h:]\s*\d{0,2}\s*(?:[/–-]|à)\s*\d{1,2}\s*[h:]\s*(?:\d{2})?(?!\d)/gi, ' ').replace(/\s+/g, ' ').trim() || 'Séance du club',
    description: plainText(a.description),
    sport,
    date: toISO(start),
    startTime: a.isAllDay ? '' : hhmm(start),
    durationMin: end && end > start && !a.isAllDay ? Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000)) : titleMinutes(a.title ?? ''),
  };
}

/**
 * Fusionne les séances Epeak de la période [from, to] dans le calendrier :
 * - une séance déjà reliée (epeakId) est mise à jour (jour, heure, titre, contenu) ; statut, ressenti et notes restent ;
 * - une séance du club ajoutée avant (capture) au même créneau est reliée au lieu d'être doublée ;
 * - une séance reliée, prévue dans la période et plus cochée sur Epeak, est retirée. Le passé ne bouge pas.
 */
export function mergeEpeak(sessions: Session[], events: EpeakEvent[], from: string, to: string) {
  const seen = new Set(events.map((e) => e.eventId));
  let out = sessions.filter((s) => !(s.epeakId && !seen.has(s.epeakId) && s.status === 'planned' && s.date >= from && s.date <= to));
  const removed = sessions.length - out.length;
  let added = 0;
  let updated = 0;
  for (const e of events) {
    const fields = {
      epeakId: e.eventId,
      date: e.date,
      startTime: e.startTime,
      durationMin: e.durationMin,
      title: e.title,
      ...(e.description ? { description: e.description } : {}),
    };
    const target =
      out.find((s) => s.epeakId === e.eventId) ??
      out.find((s) => !s.epeakId && s.source === 'club' && s.date === e.date && s.sport === e.sport && near(s.startTime, e.startTime));
    if (!target) {
      out.push({ id: `epeak-${e.eventId}`, source: 'club', status: 'planned', sport: e.sport, description: '', ...fields });
      added++;
    } else if (Object.entries(fields).some(([k, v]) => target[k as keyof Session] !== v)) {
      out = out.map((s) => (s === target ? { ...s, ...fields } : s));
      updated++;
    }
  }
  return { sessions: out, added, updated, removed };
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

type Call = (name: string, args: Json) => Promise<Json>;

/** Séances où l'athlète a répondu, de from à to inclus */
async function myActivities(call: Call, from: string, to: string): Promise<Json[]> {
  const list: Json[] = [];
  for (let page = 1; page <= 5; page++) {
    const r = await call('list_my_activities', {
      kind: 'sessions',
      startDate: fromISO(from).toISOString(),
      endDate: fromISO(addDays(to, 1)).toISOString(),
      limit: 50,
      page,
    });
    list.push(...(r.activities ?? []));
    if (!r.meta?.hasNextPage) break;
  }
  return list;
}

const HISTORY_DAYS = 35;

/**
 * Pour le coach (code et IA), jamais dans le calendrier : le contenu des séances cochées des 5 dernières semaines (le style du club),
 * tous les créneaux à venir, et le contenu de ceux où il a répondu autre chose que « je participe ».
 * Un refus ou une panne ici ne bloque pas la lecture des séances : on garde ce qu'on avait.
 */
async function readClub(call: Call, prev: ClubPlanning | undefined, today: string, to: string, answered: Set<string>): Promise<ClubPlanning> {
  const start = addDays(today, -HISTORY_DAYS);
  const past = (prev?.past ?? []).filter((p) => p.date >= start);
  let slots = prev?.slots?.filter((s) => s.date >= today);
  // L'accès aux créneaux peut être refusé alors que l'historique marche (et l'inverse) : chacun de son côté
  const attempt = (f: () => Promise<void>) => f().catch(() => {});
  await attempt(async () => {
    const known = new Set(past.map((p) => p.eventId));
    for (const a of await myActivities(call, start, addDays(today, -1))) {
      if (a.status !== 'participate' || known.has(a.eventId)) continue;
      const e = toEpeakEvent({ ...a, ...(await call('get_activity', { eventId: a.eventId })).activity });
      if (e?.description) past.push({ eventId: e.eventId, date: e.date, sport: e.sport, title: e.title, description: e.description });
    }
  });
  past.sort((a, b) => a.date.localeCompare(b.date));
  await attempt(async () => {
    const next: NonNullable<ClubPlanning['slots']> = [];
    for (const c of (await call('list_my_clubs', {})).clubs ?? []) {
      let offset: number | null = 0;
      for (let i = 0; i < 5 && offset !== null; i++) {
        const r: Json = await call('list_club_events', {
          clubId: c.clubId,
          startDate: fromISO(today).toISOString(),
          endDate: fromISO(addDays(to, 1)).toISOString(),
          limit: 50,
          offset,
        });
        for (const x of r.events ?? []) {
          const e = /cancel/.test(x.status ?? '') ? null : toEpeakEvent(x);
          if (e) next.push({ eventId: e.eventId, date: e.date, startTime: e.startTime, durationMin: e.durationMin, sport: e.sport, title: e.title, ...(x.myStatus === 'participate' ? { mine: true } : /declin/i.test(x.myStatus ?? '') ? { declined: true } : {}), ...(x.type === 'slot' || /non encadr/i.test(x.title ?? '') ? { free: true } : {}) });
        }
        offset = r.nextOffset ?? null;
      }
    }
    slots = next;
    // Répondu sans participer : Epeak donne le contenu, le créneau reste hors du calendrier
    for (const slot of next.filter((s) => !s.mine && answered.has(s.eventId!))) await attempt(async () => {
      const text = plainText((await call('get_activity', { eventId: slot.eventId })).activity?.description);
      if (text) slot.description = text;
    });
  });
  return { past, ...(slots ? { slots } : {}) };
}

/** Lit les séances cochées « je participe » des 3 prochaines semaines et les met dans le calendrier */
export async function syncEpeak(data: AppData): Promise<{ data: (d: AppData) => AppData; summary: string }> {
  const from = todayISO();
  const to = addDays(from, 21);
  const call = await openMcp();
  const list = await myActivities(call, from, to);
  // Le contenu (et le sport) n'est que dans le détail de chaque séance ; une à une pour ne pas surcharger Epeak
  const events: EpeakEvent[] = [];
  for (const a of list.filter((x) => x.status === 'participate')) {
    const e = toEpeakEvent({ ...a, ...(await call('get_activity', { eventId: a.eventId })).activity });
    if (e) events.push(e);
  }
  const clubPlanning = await readClub(call, data.clubPlanning, from, to, new Set(list.map((x) => x.eventId)));
  const preview = mergeEpeak(data.sessions, events, from, to);
  const parts = [
    preview.added && `${plural(preview.added, 'séance')} du club ajoutée${preview.added > 1 ? 's' : ''}`,
    preview.updated && `${preview.updated} mise${preview.updated > 1 ? 's' : ''} à jour`,
    preview.removed && `${preview.removed} retirée${preview.removed > 1 ? 's' : ''}`,
  ].filter(Boolean);
  return {
    data: (d) => ({ ...d, clubPlanning, sessions: mergeEpeak(d.sessions, events, from, to).sessions, sync: { ...d.sync, epeakLastSync: new Date().toISOString() } }),
    summary: parts.length ? parts.join(', ') : 'À jour',
  };
}
