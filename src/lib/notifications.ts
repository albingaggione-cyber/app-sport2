import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, fromISO, toISO, todayISO } from './dates';
import { cleanWellness, computeForme } from './forme';
import { sportInfo } from './sports';
import { AppData, Session } from './types';

// Notifications locales (programmées sur le téléphone, pas de serveur) :
// 1. 2 h après une séance, seulement si aucune activité n'est arrivée : « faite ? »
// 2. Le soir à 21 h, seulement si la récup est moyenne : « pense à bien dormir »

export const CHECK_CATEGORY = 'seance_check';
export const ACTION_SYNC = 'sync';
export const ACTION_YES = 'yes';
export const ACTION_NO = 'no';
const CHANNEL_SESSIONS = 'seances';
const CHANNEL_RECOVERY = 'recup';
const EVENING_HOUR = 21;
const QUIET_FROM = 22;
const QUIET_TO = 8;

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

/** Heure de la question « faite ? » : 2 h après la fin, jamais entre 22 h et 8 h (reportée à 8 h). */
export function checkTime(s: Session): Date {
  const [h, m] = (s.startTime || '18:00').split(':').map(Number);
  const end = at(s.date, h, m || 0);
  end.setMinutes(end.getMinutes() + (s.durationMin || 60) + 120);
  const hour = end.getHours();
  if (hour >= QUIET_FROM) {
    const next = new Date(end);
    next.setDate(next.getDate() + 1);
    next.setHours(QUIET_TO, 0, 0, 0);
    return next;
  }
  if (hour < QUIET_TO) {
    const morning = new Date(end);
    morning.setHours(QUIET_TO, 0, 0, 0);
    return morning;
  }
  return end;
}

export interface Planned {
  id: string;
  date: Date;
  title: string;
  body: string;
  kind: 'check' | 'evening';
  sessionId?: string;
}

const HARD = /seuil|vma|pma|fraction|interval|piste|test|course|comp[ée]t|tempo|sprint|\d+\s*[x×]\s*\d+/i;

/** Pourquoi penser au sommeil ce soir (rien = pas de notification) */
export function eveningReasons(data: AppData, today = todayISO()): { recovery: string[]; tomorrow?: string } {
  const recovery: string[] = [];
  const f = computeForme(cleanWellness(data), today);
  if (f && f.tsb < -20) recovery.push(`fraîcheur basse (${f.tsb})`);
  if (f?.hrvTrend !== undefined && f.hrvTrend <= -7) recovery.push(`VFC en baisse (${f.hrvTrend} % sur 7 jours)`);
  if (f?.restingHrTrend !== undefined && f.restingHrTrend >= 5) recovery.push(`FC de repos en hausse (+${f.restingHrTrend} %)`);
  const next = data.sessions.filter((s) => s.date === addDays(today, 1) && s.status === 'planned');
  const big = next.find((s) => (s.durationMin || 0) >= 90 || HARD.test(s.title));
  return { recovery, tomorrow: big ? big.title || sportInfo(big.sport).label : undefined };
}

/** Toutes les notifications à programmer, d'après les données actuelles */
export function plannedNotifications(data: AppData, now = new Date()): Planned[] {
  if (!data.sync.notifications) return [];
  const today = toISO(now);
  const out: Planned[] = [];
  for (const s of data.sessions) {
    if (s.status !== 'planned' || s.activityId) continue;
    if (s.date < addDays(today, -1) || s.date > addDays(today, 7)) continue;
    const when = checkTime(s);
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
  const r = eveningReasons(data, today);
  if (evening > now && (r.recovery.length || r.tomorrow)) {
    const body = [
      r.recovery.length ? `Ta récup est moyenne : ${r.recovery.join(', ')}.` : '',
      r.tomorrow ? `Demain : ${r.tomorrow}.` : '',
      'Vise 8 h 30 de sommeil.',
    ]
      .filter(Boolean)
      .join(' ');
    out.push({
      id: `evening_${today}`,
      date: evening,
      kind: 'evening',
      title: r.recovery.length ? 'Pense à bien dormir ce soir' : 'Grosse séance demain : dors bien',
      body,
    });
  }
  return out;
}

/** Remplace les notifications programmées par celles qui correspondent aux données actuelles */
export async function rescheduleNotifications(data: AppData): Promise<void> {
  if (!supported) return;
  const wanted = plannedNotifications(data);
  const current = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    current
      .filter((n) => n.identifier.startsWith('check_') || n.identifier.startsWith('evening_'))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  // Une notif « faite ? » déjà affichée n'a plus lieu d'être si la séance a reçu son activité ou a été validée.
  const stillOpen = new Set(data.sessions.filter((s) => s.status === 'planned' && !s.activityId).map((s) => `check_${s.id}`));
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(
    shown
      .filter((n) => n.request.identifier.startsWith('check_') && !stillOpen.has(n.request.identifier))
      .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)),
  );
  if (!wanted.length) return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  for (const n of wanted) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: {
        title: n.title,
        body: n.body,
        data: { sessionId: n.sessionId, kind: n.kind },
        categoryIdentifier: n.kind === 'check' ? CHECK_CATEGORY : undefined,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: n.date,
        channelId: n.kind === 'check' ? CHANNEL_SESSIONS : CHANNEL_RECOVERY,
      },
    });
  }
}
