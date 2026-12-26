import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, fromISO, toISO, todayISO } from './dates';
import { cleanWellness, computeForme, manualActivities } from './forme';
import { historyInfo } from './formeState';
import { sportInfo } from './sports';
import { AppData, Session } from './types';

// Notifications locales (programmées sur le téléphone, pas de serveur) :
// 1. 2 h après une séance, seulement si aucune activité n'est arrivée : « faite ? »
// 2. Le soir à 21 h : grosse journée ou grosse séance demain, ou récup moyenne : « dors bien »
// Heures de silence : de 23 h à 6 h.

export const CHECK_CATEGORY = 'seance_check';
export const ACTION_SYNC = 'sync';
export const ACTION_YES = 'yes';
export const ACTION_NO = 'no';
const CHANNEL_SESSIONS = 'seances';
const CHANNEL_RECOVERY = 'recup';
const CHANNEL_RENFO = 'renfo';
const EVENING_HOUR = 21;

/** Réglages des notifications (écran Réglages), avec les valeurs par défaut */
export interface NotifPrefs {
  check: boolean;
  delayH: number;
  evening: boolean;
  quietFrom: number;
  quietTo: number;
}

export function notifPrefs(sync: AppData['sync']): NotifPrefs {
  return {
    check: sync.checkNotif ?? true,
    delayH: sync.checkDelayH ?? 2,
    evening: sync.eveningNotif ?? true,
    quietFrom: sync.quietFrom ?? 23,
    quietTo: sync.quietTo ?? 6,
  };
}

const DEFAULT_PREFS: NotifPrefs = { check: true, delayH: 2, evening: true, quietFrom: 23, quietTo: 6 };

const supported = Platform.OS !== 'web';

/** Canaux Android et boutons de la notification « faite ? » */
export async function setupNotifications(): Promise<void> {
  if (!supported) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_SESSIONS, {
    name: 'Séances à confirmer',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync(CHANNEL_RECOVERY, {
    name: 'Récupération',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  // Renfo guidé écran verrouillé : son et vibration à chaque changement d'étape
  await Notifications.setNotificationChannelAsync(CHANNEL_RENFO, {
    name: 'Renfo guidé (écran verrouillé)',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 350, 150, 350],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationCategoryAsync(CHECK_CATEGORY, [
    { identifier: ACTION_SYNC, buttonTitle: 'Faire la synchro', options: { opensAppToForeground: true } },
    {
      identifier: ACTION_YES,
      buttonTitle: 'Oui',
      options: { opensAppToForeground: true },
      textInput: { placeholder: 'Distance ou durée, ex : 4000 m', submitButtonTitle: 'Valider' },
    },
    { identifier: ACTION_NO, buttonTitle: 'Non', options: { opensAppToForeground: true } },
  ]);
}

export async function askPermission(): Promise<boolean> {
  if (!supported) return false;
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

function at(iso: string, hour: number, minute = 0): Date {
  const d = fromISO(iso);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/**
 * Heure de la question « faite ? » : 2 h (réglable) après la fin de la séance.
 * Si ça tombe dans les heures de silence (23 h par défaut), on la pose au début du silence.
 * Seulement si la séance finit elle-même pendant le silence, elle part à la fin du silence (6 h par défaut).
 */
export function checkTime(s: Session, prefs: NotifPrefs = DEFAULT_PREFS): Date {
  const QUIET_FROM = prefs.quietFrom;
  const QUIET_TO = prefs.quietTo;
  const [h, m] = (s.startTime || '18:00').split(':').map(Number);
  const finish = at(s.date, h, m || 0);
  finish.setMinutes(finish.getMinutes() + (s.durationMin || 60));
  const check = new Date(finish);
  check.setMinutes(check.getMinutes() + prefs.delayH * 60);
  const cap = at(s.date, QUIET_FROM);
  if (finish >= cap || finish.getHours() < QUIET_TO) {
    const morning = new Date(finish);
    if (finish.getHours() >= QUIET_TO) morning.setDate(morning.getDate() + 1);
    morning.setHours(QUIET_TO, 0, 0, 0);
    return morning;
  }
  if (check > cap) return cap;
  return check;
}

export interface Planned {
  id: string;
  date: Date;
  title: string;
  body: string;
  kind: 'check' | 'evening';
  sessionId?: string;
  /** Notif du soir : le jour à ouvrir (demain) et les séances à mettre en avant */
  day?: string;
  focus?: string[];
}

/** « 12 h 15 », « 20 h » */
export function frenchTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** « Vélo 12 h 15 », ou le sport seul si pas d'heure */
function sessionShort(s: Session): string {
  const label = sportInfo(s.sport).label;
  return s.startTime ? `${label} ${frenchTime(s.startTime)}` : label;
}

export interface EveningPlan {
  recovery: string[];
  /** Toutes les séances prévues demain, dans l'ordre */
  tomorrow: Session[];
  /** Séances dures de demain (intensité indiquée par le coach ou à la main) */
  hard: Session[];
  /** 2 séances ou plus demain */
  bigDay: boolean;
}

/** Pourquoi penser au sommeil ce soir (rien = pas de notification) */
export function eveningReasons(data: AppData, today = todayISO()): EveningPlan {
  const recovery: string[] = [];
  const f = computeForme(cleanWellness(data), historyInfo(data, today), today, manualActivities(data));
  if (f?.freshness !== undefined && f.freshness < -20) recovery.push('fraîcheur basse');
  if (f?.hrvTrend !== undefined && f.hrvTrend <= -7) recovery.push(`VFC en baisse (${f.hrvTrend} % sur 7 jours)`);
  if (f?.restingHrTrend !== undefined && f.restingHrTrend > 5) recovery.push(`FC de repos en hausse (+${f.restingHrTrend} %)`);
  const tomorrow = data.sessions
    .filter((s) => s.date === addDays(today, 1) && s.status === 'planned')
    .sort((a, b) => (a.startTime || '99').localeCompare(b.startTime || '99'));
  const hard = tomorrow.filter((s) => s.intensity === 'hard');
  return { recovery, tomorrow, hard, bigDay: tomorrow.length >= 2 };
}

/** Titre et texte de la notif du soir, ou rien s'il n'y a pas de raison de l'envoyer */
export function eveningMessage(r: EveningPlan): { title: string; body: string; focus: string[] } | undefined {
  const recup = r.recovery.length ? `Ta récup est moyenne : ${r.recovery.join(', ')}.` : '';
  if (r.bigDay) {
    return {
      title: 'Demain, grosse journée',
      body: [r.tomorrow.map(sessionShort).join(' · ') + '.', recup, 'Dors bien, vise 8 h de sommeil.'].filter(Boolean).join(' '),
      focus: r.tomorrow.map((s) => s.id),
    };
  }
  if (r.hard.length) {
    const s = r.hard[0];
    return {
      title: 'Demain, grosse séance',
      body: [`${s.title || sportInfo(s.sport).label}${s.startTime ? ` à ${frenchTime(s.startTime)}` : ''}.`, recup, 'Dors bien, vise 8 h de sommeil.']
        .filter(Boolean)
        .join(' '),
      focus: [s.id],
    };
  }
  if (r.recovery.length) {
    return { title: 'Pense à bien dormir ce soir', body: `${recup} Vise 8 h de sommeil.`, focus: r.tomorrow.map((s) => s.id) };
  }
  return undefined;
}

/** Toutes les notifications à programmer, d'après les données actuelles */
export function plannedNotifications(data: AppData, now = new Date()): Planned[] {
  if (!data.sync.notifications) return [];
  const prefs = notifPrefs(data.sync);
  const today = toISO(now);
  const out: Planned[] = [];
  for (const s of prefs.check ? data.sessions : []) {
    if (s.status !== 'planned' || s.activityId) continue;
    if (s.date < addDays(today, -1) || s.date > addDays(today, 7)) continue;
    const when = checkTime(s, prefs);
    if (when <= now) continue;
    const label = s.title || sportInfo(s.sport).label;
    out.push({
      id: `check_${s.id}`,
      date: when,
      kind: 'check',
      sessionId: s.id,
      title: `${label}${s.startTime ? ` (${s.startTime.replace(':', 'h')})` : ''} : faite ?`,
      body: "Rien reçu de ta montre. Si c'est juste la synchro, appuie sur « Faire la synchro ». Sinon, Oui avec la distance, ou Non.",
    });
  }
  const evening = at(today, EVENING_HOUR);
  const msg = prefs.evening ? eveningMessage(eveningReasons(data, today)) : undefined;
  if (evening > now && msg) {
    out.push({
      id: `evening_${today}`,
      date: evening,
      kind: 'evening',
      title: msg.title,
      body: msg.body,
      day: addDays(today, 1),
      focus: msg.focus,
    });
  }
  return out;
}

/**
 * Met les notifications programmées d'accord avec les données actuelles, sans toucher à celles qui sont bonnes.
 * Avant, tout était annulé puis reprogrammé à chaque changement (et à chaque synchro en arrière-plan) :
 * une notif « faite ? » qu'Android avait un peu retardée (alarmes non exactes) était annulée
 * puis jamais reprogrammée, son heure étant passée. Elle n'arrivait donc jamais.
 */
export async function rescheduleNotifications(data: AppData): Promise<void> {
  if (!supported) return;
  const now = new Date();
  const wanted = plannedNotifications(data, now);
  const wantedById = new Map(wanted.map((n) => [n.id, n]));
  const current = (await Notifications.getAllScheduledNotificationsAsync()).filter(
    (n) => n.identifier.startsWith('check_') || n.identifier.startsWith('evening_'),
  );
  const pending = new Set(data.sessions.filter((s) => s.status === 'planned' && !s.activityId).map((s) => `check_${s.id}`));
  const keep = new Set<string>();
  for (const n of current) {
    const w = wantedById.get(n.identifier);
    const at = triggerDate(n.trigger);
    const same = w && at && Math.abs(at.getTime() - w.date.getTime()) < 60_000 && n.content.title === w.title && n.content.body === w.body;
    // Heure passée mais pas encore affichée (Android l'a décalée) : on la laisse partir si la séance attend toujours.
    const overdue = !w && at && at <= now && pending.has(n.identifier) && data.sync.notifications && notifPrefs(data.sync).check;
    if (same || overdue) keep.add(n.identifier);
    else await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  // Une notif « faite ? » déjà affichée n'a plus lieu d'être si la séance a reçu son activité ou a été validée.
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(
    shown
      .filter((n) => n.request.identifier.startsWith('check_') && !pending.has(n.request.identifier))
      .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)),
  );
  const toAdd = wanted.filter((n) => !keep.has(n.id));
  if (!toAdd.length) return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  for (const n of toAdd) await schedule(n);
}

async function schedule(n: Planned): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title: n.title,
      body: n.body,
      data: { sessionId: n.sessionId, kind: n.kind, day: n.day, focus: n.focus?.join(',') },
      categoryIdentifier: n.kind === 'check' ? CHECK_CATEGORY : undefined,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: n.date,
      channelId: n.kind === 'check' ? CHANNEL_SESSIONS : CHANNEL_RECOVERY,
    },
  });
}

/** Date de déclenchement d'une notification programmée (format variable selon la plateforme) */
function triggerDate(trigger: unknown): Date | null {
  const t = trigger as { value?: number; date?: number | string; type?: string } | null;
  const v = t?.value ?? t?.date;
  if (v === undefined || v === null) return null;
  const d = new Date(typeof v === 'number' ? v : v);
  return isNaN(d.getTime()) ? null : d;
}

/** État des notifications pour l'écran Réglages : autorisation, heure exacte, prochaine notif */
export interface NotifStatus {
  granted: boolean;
  canAsk: boolean;
  /** Android 12+ : sans ça, Android peut décaler les notifs de plusieurs dizaines de minutes */
  exact: boolean;
  scheduled: number;
  next?: Date;
}

export async function notifStatus(): Promise<NotifStatus | null> {
  if (!supported) return null;
  const perm = await Notifications.getPermissionsAsync();
  let exact = true;
  try {
    exact = (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    exact = true;
  }
  const list = (await Notifications.getAllScheduledNotificationsAsync()).filter(
    (n) => n.identifier.startsWith('check_') || n.identifier.startsWith('evening_'),
  );
  const dates = list.map((n) => triggerDate(n.trigger)).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime());
  return { granted: perm.granted, canAsk: perm.canAskAgain, exact, scheduled: list.length, next: dates.find((d) => d > new Date()) };
}

/** Ouvre le réglage Android « Alarmes et rappels » pour que les notifs partent à l'heure */
export async function askExactAlarms(): Promise<boolean> {
  if (!supported) return false;
  try {
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Notification d'essai dans 5 secondes */
export async function testNotification(): Promise<boolean> {
  if (!supported || !(await askPermission())) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'AT coach', body: 'Les notifications arrivent bien.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL_SESSIONS },
  });
  return true;
}

// ---------- Renfo guidé : signaux quand l'écran est verrouillé ----------

export interface RenfoCue {
  /** Heure (ms) */
  at: number;
  title: string;
  body?: string;
}

/** Programme les changements d'étape à venir (quand l'app passe en arrière-plan ou l'écran se verrouille) */
export async function scheduleRenfoCues(cues: RenfoCue[]): Promise<void> {
  if (!supported) return;
  await cancelRenfoCues();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  const now = Date.now();
  for (const [i, c] of cues.filter((x) => x.at > now + 500).slice(0, 30).entries()) {
    await Notifications.scheduleNotificationAsync({
      identifier: `renfo_${i}`,
      content: { title: c.title, body: c.body ?? '', sound: 'default', data: { kind: 'renfo' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(c.at), channelId: CHANNEL_RENFO },
    });
  }
}

export async function cancelRenfoCues(): Promise<void> {
  if (!supported) return;
  const list = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(list.filter((n) => n.identifier.startsWith('renfo_')).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(shown.filter((n) => n.request.identifier.startsWith('renfo_')).map((n) => Notifications.dismissNotificationAsync(n.request.identifier)));
}
