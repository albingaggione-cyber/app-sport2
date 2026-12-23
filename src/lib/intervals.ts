import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { RELAY_URL } from './coachAccess';
import { addDays, todayISO } from './dates';
import { Activity, AppData, Session, Sport, Wellness } from './types';
import { toZwo } from './zwo';
import { liveText } from './liveText';

// Intervals.icu fait le pont avec la montre Garmin (activités, sommeil, VFC)
// et renvoie les séances prévues vers la montre et MyWhoosh.
// Deux façons de se connecter : le bouton « Connecter Intervals.icu » (connexion officielle, OAuth avec PKCE,
// sans secret) ou, en secours, la clé API personnelle (intervals.icu → Settings → Developer Settings).

const BASE = 'https://intervals.icu/api/v1/athlete/0';
const KEY_NAME = 'intervals-api-key';
const isWeb = Platform.OS === 'web';
/** Date de la copie gardée par le compte, si l'accès de cet appareil en vient (connexions.ts) */
export const ICU_DEPOSEE = 'intervals-compte';

export async function getIcuKey(): Promise<string | null> {
  return isWeb ? AsyncStorage.getItem(KEY_NAME) : SecureStore.getItemAsync(KEY_NAME);
}
export async function saveIcuKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(ICU_DEPOSEE);
  if (isWeb) await AsyncStorage.setItem(KEY_NAME, key.trim());
  else await SecureStore.setItemAsync(KEY_NAME, key.trim());
}
export async function deleteIcuKey(): Promise<void> {
  await AsyncStorage.removeItem(ICU_DEPOSEE);
  if (isWeb) await AsyncStorage.removeItem(KEY_NAME);
  else await SecureStore.deleteItemAsync(KEY_NAME);
}

export class IcuError extends Error {}

// ---------- Connexion en un clic (OAuth) ----------

// shortcut: vide tant qu'Intervals.icu n'a pas validé l'app (intervals.icu/oauth/apply) ; le bouton reste caché et la clé API sert.
export const ICU_CLIENT_ID = '';
// Droits demandés : lire le compte, lire et écrire les activités (« je l'ai faite »), lire la forme, écrire le calendrier
const ICU_SCOPES = 'SETTINGS:READ,ACTIVITY:WRITE,WELLNESS:READ,CALENDAR:WRITE';
const PENDING_KEY = 'intervals-pending';
// Adresses à déclarer chez Intervals.icu : /intervals (version web) et /intervals-app (le relais renvoie vers coachtri://intervals)
const icuRedirect = () => `${RELAY_URL}/${isWeb ? 'intervals' : 'intervals-app'}`;
export const canConnectIcu = () => !!ICU_CLIENT_ID;

async function icuExchange(code: string, verifier: string): Promise<void> {
  const body = new URLSearchParams({ client_id: ICU_CLIENT_ID, code, code_verifier: verifier, redirect_uri: icuRedirect() }).toString();
  // Version web : par le relais, à la même adresse que l'app (CORS)
  const url = isWeb ? `${RELAY_URL}/icu/api/oauth/token` : 'https://intervals.icu/api/oauth/token';
  let tok: { access_token?: string } | null = null;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    if (res.ok) tok = await res.json();
  } catch {
    throw new IcuError('Pas de connexion internet, ou Intervals.icu ne répond pas.');
  }
  if (!tok?.access_token) throw new IcuError("Intervals.icu n'a pas validé la connexion. Réessaie.");
  await saveIcuKey('bearer:' + tok.access_token);
}

/**
 * Ouvre la page « Autoriser » d'Intervals.icu. Téléphone : renvoie true une fois connecté (false si annulé).
 * Version web : la page part chez Intervals.icu puis revient sur /intervals, qui appelle finishIcuWeb.
 */
export async function connectIcu(): Promise<boolean> {
  const req = new AuthSession.AuthRequest({ clientId: ICU_CLIENT_ID, redirectUri: icuRedirect(), scopes: [ICU_SCOPES] });
  const url = await req.makeAuthUrlAsync({ authorizationEndpoint: 'https://intervals.icu/oauth/authorize' });
  if (isWeb) {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ state: req.state, verifier: req.codeVerifier }));
    globalThis.location.assign(url);
    return false;
  }
  const res = await WebBrowser.openAuthSessionAsync(url, 'coachtri://intervals');
  if (res.type !== 'success') return false;
  const p = Object.fromEntries(new URL(res.url.replace('coachtri://', 'https://x/')).searchParams);
  if (p.error) return false;
  if (!p.code || p.state !== req.state) throw new IcuError('Connexion Intervals.icu interrompue. Réessaie.');
  await icuExchange(p.code, req.codeVerifier!);
  return true;
}

/** Version web : retour d'Intervals.icu sur /intervals?code=…&state=… */
export async function finishIcuWeb(p: { code?: string; state?: string; error?: string }): Promise<void> {
  const pending = JSON.parse((await AsyncStorage.getItem(PENDING_KEY)) ?? 'null') as { state: string; verifier: string } | null;
  await AsyncStorage.removeItem(PENDING_KEY);
  if (p.error) throw new IcuError('Connexion Intervals.icu annulée.');
  if (!pending || !p.code || p.state !== pending.state) throw new IcuError('Connexion Intervals.icu interrompue. Recommence depuis Réglages.');
  await icuExchange(p.code, pending.verifier);
}

/** Déconnecte, et retire aussi l'autorisation chez Intervals.icu si elle vient du bouton */
export async function disconnectIcu(): Promise<void> {
  const k = await getIcuKey();
  if (k?.startsWith('bearer:')) await icu('https://intervals.icu/api/v1/disconnect-app', { method: 'DELETE' }).catch(() => null);
  await deleteIcuKey();
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i += 3) {
    const [a, b, c] = [str.charCodeAt(i), str.charCodeAt(i + 1), str.charCodeAt(i + 2)];
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (isNaN(b) ? '=' : B64[(n >> 6) & 63]) + (isNaN(c) ? '=' : B64[n & 63]);
  }
  return out;
}

async function icu<T>(path: string, init: RequestInit = {}, key?: string): Promise<T> {
  const k = key ?? (await getIcuKey());
  if (!k) throw new IcuError("Intervals.icu n'est pas connecté. Ajoute ta clé dans Réglages, « Montre et données ».");
  const url = path.startsWith('https://') ? path : BASE + path;
  const auth = k.startsWith('bearer:') ? 'Bearer ' + k.slice(7) : 'Basic ' + base64('API_KEY:' + k);
  const opts = { ...init, headers: { Authorization: auth, 'Content-Type': 'application/json', ...(init.headers ?? {}) } };
  let res: Response;
  try {
    res = await fetch(url, opts);
  } catch {
    // Version web : si le navigateur refuse l'appel direct (CORS), on passe par le relais du club, à la même adresse que l'app
    try {
      if (!isWeb) throw new Error();
      res = await fetch(`${globalThis.location.origin}/icu/${url.replace('https://intervals.icu/', '')}`, opts);
    } catch {
      throw new IcuError('Pas de connexion internet, ou Intervals.icu ne répond pas.');
    }
  }
  if (res.status === 401 || res.status === 403) throw new IcuError('Intervals.icu refuse la connexion. Reconnecte-le dans Réglages, « Montre et données ».');
  if (res.status === 429) throw new IcuError('Intervals.icu demande de patienter un peu. Réessaie dans une minute.');
  if (!res.ok) throw new IcuError(`Erreur Intervals.icu (${res.status}).`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Vérifie la clé et renvoie le nom du compte */
export async function testIcuKey(key: string): Promise<string> {
  const a = await icu<{ name?: string; firstname?: string }>('', {}, key);
  return a?.name || a?.firstname || 'compte connecté';
}

// ---------- Lecture ----------

const SPORT_OF: Record<string, Sport> = {
  Ride: 'bike',
  VirtualRide: 'bike',
  GravelRide: 'bike',
  MountainBikeRide: 'bike',
  EBikeRide: 'bike',
  TrackRide: 'bike',
  Run: 'run',
  VirtualRun: 'run',
  TrailRun: 'run',
  Swim: 'swim',
  OpenWaterSwim: 'swim',
  WeightTraining: 'strength',
  Workout: 'strength',
};

type Num = number | null | undefined;
const num = (v: Num) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : undefined);
const round = (v: Num, d = 0) => (num(v) !== undefined ? Math.round((v as number) * 10 ** d) / 10 ** d : undefined);

interface RawActivity {
  id: string | number;
  start_date_local?: string;
  type?: string;
  name?: string;
  moving_time?: Num;
  elapsed_time?: Num;
  distance?: Num;
  average_heartrate?: Num;
  icu_average_watts?: Num;
  icu_weighted_avg_watts?: Num;
  icu_training_load?: Num;
  average_speed?: Num;
}

export function toActivity(r: RawActivity): Activity | null {
  // Les activités venues de Strava n'ont pas de données via l'API (règles Strava) : on les ignore.
  if (!r.start_date_local || !r.type) return null;
  const sport = SPORT_OF[r.type] ?? 'other';
  const sec = num(r.moving_time) ?? num(r.elapsed_time) ?? 0;
  const dist = num(r.distance);
  let paceSec: number | undefined;
  if (dist && sec && sport === 'run') paceSec = Math.round(sec / (dist / 1000));
  if (dist && sec && sport === 'swim') paceSec = Math.round(sec / (dist / 100));
  return {
    id: String(r.id),
    date: r.start_date_local.slice(0, 10),
    startTime: r.start_date_local.slice(11, 16),
    sport,
    name: r.name || r.type,
    durationMin: Math.round(sec / 60),
    distanceKm: dist ? Math.round(dist / 10) / 100 : undefined,
    avgHr: round(r.average_heartrate),
    avgW: round(r.icu_average_watts),
    np: round(r.icu_weighted_avg_watts),
    load: round(r.icu_training_load),
    paceSec,
  };
}

interface RawWellness {
  id: string;
  ctl?: Num;
  atl?: Num;
  rampRate?: number | null;
  restingHR?: Num;
  hrv?: Num;
  sleepSecs?: Num;
}

export function toWellness(r: RawWellness): Wellness {
  return {
    date: r.id,
    ctl: round(r.ctl, 1),
    atl: round(r.atl, 1),
    rampRate: typeof r.rampRate === 'number' ? Math.round(r.rampRate * 10) / 10 : undefined,
    restingHr: round(r.restingHR),
    hrv: round(r.hrv),
    sleepH: num(r.sleepSecs) ? Math.round(((r.sleepSecs as number) / 3600) * 10) / 10 : undefined,
  };
}

// ---------- Validation automatique ----------

function minutes(t: string): number {
  if (!t) return 12 * 60;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

/**
 * Écart entre une activité et une séance (minutes d'horaire + minutes de durée), ou null si elles ne vont pas ensemble :
 * une activité trois fois plus courte que prévu et loin de l'heure prévue (trajet à vélo…) n'est pas la séance.
 */
function gap(s: Session, a: Activity): number | null {
  const hours = Math.abs(minutes(s.startTime) - minutes(a.startTime));
  if (a.durationMin * 3 < s.durationMin && (!s.startTime || hours > 180)) return null;
  return hours + (s.durationMin ? Math.abs(s.durationMin - a.durationMin) : 0);
}

/**
 * Relie chaque nouvelle activité à la séance du même jour et du même sport la plus proche en horaire et en durée
 * (l'échauffement enregistré à part ne prend pas la place de la séance) et la marque comme faite.
 * Une activité sans séance prévue est ajoutée au calendrier comme séance perso faite.
 */
export function matchActivities(sessions: Session[], activities: Activity[], ignored: string[] = []): { sessions: Session[]; validated: number; added: number } {
  const known = new Set([...ignored, ...sessions.map((s) => s.activityId).filter(Boolean)]);
  const fresh = activities.filter((a) => !known.has(a.id)).sort((x, y) => (x.date + x.startTime).localeCompare(y.date + y.startTime));
  // Séances pas encore reliées : prévues, manquées, ou validées à la main (« Oui » sans montre) :
  // l'activité arrivée plus tard s'y rattache, sans doublon.
  const pairs = fresh
    .flatMap((a) => sessions.filter((s) => s.date === a.date && s.sport === a.sport && !s.activityId).map((s) => ({ a, s, gap: gap(s, a) })))
    .filter((p): p is typeof p & { gap: number } => p.gap !== null)
    .sort((x, y) => x.gap - y.gap);
  const bySession = new Map<string, Activity>();
  const linked = new Set<string>();
  for (const { a, s } of pairs) {
    if (bySession.has(s.id) || linked.has(a.id)) continue;
    bySession.set(s.id, a);
    linked.add(a.id);
  }
  const out = sessions.map((s): Session => {
    const a = bySession.get(s.id);
    return a ? { ...s, status: 'done', activityId: a.id, autoDone: s.status !== 'done' } : s;
  });
  const extra = fresh.filter((a) => !linked.has(a.id));
  for (const a of extra)
    out.push({
      id: 'act-' + a.id,
      date: a.date,
      startTime: a.startTime,
      sport: a.sport,
      title: a.name,
      description: '',
      durationMin: a.durationMin,
      source: 'perso',
      status: 'done',
      activityId: a.id,
      autoDone: true,
    });
  return { sessions: out, validated: linked.size, added: extra.length };
}

// ---------- Envoi des séances prévues (montre Garmin, MyWhoosh) ----------

const ICU_TYPE: Record<Sport, string> = { swim: 'Swim', bike: 'Ride', run: 'Run', strength: 'WeightTraining', other: 'Workout' };

function toEvent(s: Session) {
  const base = {
    category: 'WORKOUT',
    external_id: s.id,
    start_date_local: `${s.date}T${s.startTime || '00:00'}:00`,
    name: s.title || s.sport,
    type: ICU_TYPE[s.sport],
    moving_time: (s.durationMin || 0) * 60,
  };
  // Séance vélo structurée : le fichier .zwo part tel quel (MyWhoosh et Garmin le lisent).
  if (s.sport === 'bike' && s.steps?.length) return { ...base, filename: `${s.id}.zwo`, file_contents: toZwo(s) };
  // Sinon, texte simple : on retire les tirets en début de ligne pour qu'Intervals.icu
  // ne les prenne pas pour des étapes de séance.
  return { ...base, description: (s.description || '').replace(/^\s*-\s+/gm, '• ') };
}

interface RawEvent {
  external_id?: string;
  icu_training_load?: number | null;
  workout_doc?: { steps?: unknown[] } | null;
}

/**
 * Séances vélo structurées qu'Intervals.icu n'a pas su lire (aucun bloc, charge nulle) :
 * MyWhoosh les recevrait vides. On ne signale que ce que la réponse permet d'affirmer.
 */
export function unreadWorkouts(sent: Session[], saved: unknown): string[] {
  if (!Array.isArray(saved)) return [];
  const byExt = new Map((saved as RawEvent[]).filter((e) => e?.external_id).map((e) => [e.external_id!, e]));
  return sent
    .filter((s) => s.sport === 'bike' && s.steps?.length)
    .filter((s) => {
      const ev = byExt.get(s.id);
      if (!ev) return false;
      const noSteps = ev.workout_doc != null && Array.isArray(ev.workout_doc.steps) && ev.workout_doc.steps.length === 0;
      return noSteps || ev.icu_training_load === 0;
    })
    .map((s) => s.id);
}

/** Séances à envoyer : celles qui restent à faire dans les 14 prochains jours */
export function upcomingToPush(data: AppData): Session[] {
  const today = todayISO();
  const end = addDays(today, 14);
  return data.sessions.filter((s) => s.status === 'planned' && s.date >= today && s.date <= end);
}

// ---------- Séance de renfo faite avec l'app ----------

/** Heure locale au format d'Intervals.icu : AAAA-MM-JJTHH:MM:SS */
export function localStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

interface RawManual {
  id?: string | number;
  icu_training_load?: number | null;
}

/**
 * Envoie une séance de renfo terminée comme activité manuelle « WeightTraining »,
 * avec la durée, le ressenti et la charge estimée. Renvoie l'id de l'activité créée.
 */
export async function postStrengthActivity(a: {
  sessionId: string;
  name: string;
  description: string;
  startedAt: Date;
  activeSec: number;
  elapsedSec: number;
  rpe: number;
  load: number;
}): Promise<string> {
  const body = {
    start_date_local: localStamp(a.startedAt),
    type: 'WeightTraining',
    name: a.name,
    description: a.description,
    moving_time: Math.round(a.activeSec),
    elapsed_time: Math.round(Math.max(a.elapsedSec, a.activeSec)),
    icu_rpe: a.rpe,
    icu_training_load: a.load,
    external_id: `coach-tri-${a.sessionId}`,
  };
  const created = await icu<RawManual>('/activities/manual', { method: 'POST', body: JSON.stringify(body) });
  if (!created?.id) throw new IcuError("Intervals.icu n'a pas renvoyé l'activité créée.");
  const id = String(created.id);
  // Si Intervals.icu n'a pas gardé la charge envoyée, on la remet sur l'activité.
  if (!created.icu_training_load) {
    try {
      await icu(`https://intervals.icu/api/v1/activity/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ icu_training_load: a.load, icu_rpe: a.rpe }) });
    } catch {
      // L'activité est créée ; la charge manquera seulement dans Intervals.icu.
    }
  }
  return id;
}

// ---------- Synchronisation complète ----------

export interface SyncResult {
  data: (d: AppData) => AppData;
  summary: string;
}

export async function syncIntervals(data: AppData): Promise<SyncResult> {
  const today = todayISO();
  // Première fois : 6 mois d'historique (utile au coach pour la suite), ensuite 6 semaines suffisent,
  // ou depuis la dernière synchro si l'app est restée fermée plus longtemps (6 mois au plus).
  const since = data.sync.historyLoaded ? addDays((data.sync.lastSync ?? today).slice(0, 10), -7) : '';
  const oldest = [addDays(today, -182), [since, addDays(today, -42)].sort()[0]].sort()[1];
  const [rawActs, rawWell] = await Promise.all([
    icu<RawActivity[]>(`/activities?oldest=${oldest}&newest=${today}`),
    icu<RawWellness[]>(`/wellness?oldest=${oldest}&newest=${today}`),
  ]);
  const activities = (rawActs ?? []).map(toActivity).filter((a): a is Activity => !!a);
  const wellness = (rawWell ?? []).map(toWellness).sort((a, b) => a.date.localeCompare(b.date));

  let pushedIds = data.sync.pushed;
  let pushIssues = data.sync.pushIssues ?? [];
  // Un envoi refusé ne doit pas faire perdre les activités déjà lues : on le signale, on réessaie à la prochaine synchro.
  let pushError = '';
  if (data.sync.pushPlanned) {
    try {
      const upcoming = upcomingToPush(data);
      if (upcoming.length) {
        const saved = await icu<RawEvent[]>('/events/bulk?upsert=true', { method: 'POST', body: JSON.stringify(upcoming.map((s) => toEvent({ ...s, description: liveText(s.description, data) }))) });
        pushIssues = unreadWorkouts(upcoming, saved);
        pushedIds = [...new Set([...pushedIds, ...upcoming.map((s) => s.id)])];
      }
      const keep = new Set(upcoming.map((s) => s.id));
      const byId = new Map(data.sessions.map((s) => [s.id, s]));
      const end = addDays(today, 14);
      // Séances supprimées, ou déplacées loin dans le futur : on les retire du calendrier Intervals.icu.
      const gone = pushedIds.filter((id) => !keep.has(id) && (!byId.has(id) || byId.get(id)!.date > end));
      if (gone.length) await icu('/events/bulk-delete', { method: 'PUT', body: JSON.stringify(gone.map((id) => ({ external_id: id }))) });
      // On oublie les séances passées : Intervals.icu les relie lui-même aux activités.
      const recentPast = pushedIds.filter((id) => !keep.has(id) && !gone.includes(id) && (byId.get(id)?.date ?? '') >= today);
      pushedIds = [...recentPast, ...keep];
    } catch (e) {
      pushError = `Séances non envoyées à la montre. ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  const preview = matchActivities(data.sessions, activities, data.sync.ignoredActivities);
  const read =
    preview.validated || preview.added
      ? `${preview.validated} séance${preview.validated > 1 ? 's' : ''} validée${preview.validated > 1 ? 's' : ''}${preview.added ? `, ${preview.added} activité${preview.added > 1 ? 's' : ''} ajoutée${preview.added > 1 ? 's' : ''}` : ''}`
      : 'À jour';
  const summary = [pushError, read].filter(Boolean).join(' · ');
  const update = (d: AppData): AppData => {
    // Les activités récentes remplacent les anciennes copies ; on garde l'historique plus ancien.
    const fresh = new Map(activities.map((a) => [a.id, a]));
    const allActs = [...d.activities.filter((a) => a.date < oldest && !fresh.has(a.id)), ...activities];
    const m = matchActivities(d.sessions, activities, d.sync.ignoredActivities);
    const allWell = [...d.wellness.filter((w) => w.date < oldest), ...wellness];
    return {
      ...d,
      sessions: m.sessions,
      activities: allActs,
      wellness: allWell,
      sync: { ...d.sync, lastSync: new Date().toISOString(), pushed: pushedIds, pushIssues, historyLoaded: true },
    };
  };
  return { data: update, summary };
}
