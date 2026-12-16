import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';
import { addDays, fromISO, todayISO } from './dates';
import { liveText } from './liveText';
import { sportInfo } from './sports';
import { AppData, PhoneCalendar, Session } from './types';

// Envoi des séances vers l'agenda du téléphone. En choisissant le calendrier de son compte Google,
// les séances arrivent dans Google Agenda (Android synchronise tout seul), sans connexion à Google dans l'app.
// L'app ne touche qu'aux événements qu'elle a créés (gardés dans phoneCalendar.events).

export const calendarSupported = Platform.OS === 'android' || Platform.OS === 'ios';

/** Fenêtre envoyée : la semaine passée et les 8 semaines à venir */
const PAST_DAYS = 7;
const NEXT_DAYS = 56;

export interface PickableCalendar {
  id: string;
  title: string;
  /** Compte, ex : prenom.nom@gmail.com */
  account: string;
  color?: string;
  primary: boolean;
}

export async function askCalendarAccess(): Promise<boolean> {
  if (!calendarSupported) return false;
  const cur = await Calendar.getCalendarPermissions();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Calendar.requestCalendarPermissions()).granted;
}

/** Calendriers où l'app peut écrire, ceux de Google d'abord */
export async function writableCalendars(): Promise<PickableCalendar[]> {
  if (!(await askCalendarAccess())) return [];
  const list = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return list
    .filter((c) => c.allowsModifications)
    .map((c) => ({
      id: c.id,
      title: c.title,
      account: c.source?.name ?? c.ownerAccount ?? '',
      color: c.color,
      primary: !!c.isPrimary,
    }))
    .sort((a, b) => Number(isGoogle(b)) - Number(isGoogle(a)) || Number(b.primary) - Number(a.primary) || a.title.localeCompare(b.title));
}

const isGoogle = (c: PickableCalendar) => /gmail|google/i.test(c.account);

function eventTitle(s: Session): string {
  return `${s.source === 'club' ? 'Club · ' : ''}${sportInfo(s.sport).label} · ${s.title || sportInfo(s.sport).label}${s.status === 'done' ? ' ✓' : ''}`;
}

function eventTimes(s: Session): { startDate: Date; endDate: Date; allDay: boolean; timeZone?: string } {
  if (!s.startTime) {
    // Journée entière : Android veut minuit UTC et le fuseau UTC, sinon la séance glisse d'un jour dans Google Agenda
    const utc = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
    return { startDate: utc(s.date), endDate: utc(addDays(s.date, 1)), allDay: true, timeZone: 'UTC' };
  }
  const [h, m] = s.startTime.split(':').map(Number);
  const start = fromISO(s.date);
  start.setHours(h, m || 0, 0, 0);
  const end = new Date(start.getTime() + Math.max(15, s.durationMin || 60) * 60_000);
  return { startDate: start, endDate: end, allDay: false };
}

function eventNotes(s: Session, data: AppData): string {
  const text = liveText(s.description, data).trim();
  const club = s.source === 'club' ? 'Club : séance du club, horaire fixe, ne pas déplacer.' : 'Hors club : peut être déplacée.';
  return [club, text, 'AT coach'].filter(Boolean).join('\n\n');
}

/** Empreinte d'une séance : si elle change, l'événement est mis à jour */
function fingerprint(s: Session, data: AppData): string {
  return [eventTitle(s), s.date, s.startTime, s.durationMin, eventNotes(s, data)].join('|');
}

/** Séances à avoir dans l'agenda : prévues ou faites (pas les manquées), dans la fenêtre */
function wantedSessions(data: AppData): Session[] {
  const today = todayISO();
  const from = addDays(today, -PAST_DAYS);
  const to = addDays(today, NEXT_DAYS);
  return data.sessions.filter((s) => s.status !== 'missed' && s.date >= from && s.date <= to);
}

/**
 * Met l'agenda d'accord avec le calendrier de l'app : crée, met à jour ou supprime les événements de l'app.
 * Renvoie le nouvel état à enregistrer, ou null si rien n'a changé.
 */
export async function syncPhoneCalendar(data: AppData): Promise<PhoneCalendar | null> {
  const pc = data.phoneCalendar;
  if (!calendarSupported || !pc?.calendarId) return null;
  const perm = await Calendar.getCalendarPermissions();
  if (!perm.granted) return null;
  const cal = await Calendar.ExpoCalendar.get(pc.calendarId);
  const events = { ...pc.events };
  const hashes = { ...(pc.hashes ?? {}) };
  let changed = false;
  const wanted = wantedSessions(data);
  const keep = new Set(wanted.map((s) => s.id));
  for (const s of wanted) {
    const hash = fingerprint(s, data);
    if (events[s.id] && hashes[s.id] === hash) continue;
    const details = { title: eventTitle(s), notes: eventNotes(s, data), ...eventTimes(s) };
    try {
      if (events[s.id]) {
        const ev = await Calendar.ExpoCalendarEvent.get(events[s.id]);
        await ev.update(details);
      } else {
        const ev = await cal.createEvent(details);
        events[s.id] = ev.id;
      }
    } catch {
      // Événement supprimé à la main dans l'agenda : on le recrée
      const ev = await cal.createEvent(details);
      events[s.id] = ev.id;
    }
    hashes[s.id] = hash;
    changed = true;
  }
  // Séances supprimées, manquées ou sorties de la fenêtre à venir : on retire l'événement.
  // Les séances passées restent dans l'agenda (on les oublie simplement).
  const today = todayISO();
  for (const [sid, eid] of Object.entries(events)) {
    if (keep.has(sid)) continue;
    const s = data.sessions.find((x) => x.id === sid);
    const past = s && s.date < addDays(today, -PAST_DAYS);
    if (!past) {
      try {
        await (await Calendar.ExpoCalendarEvent.get(eid)).delete();
      } catch {
        // déjà supprimé
      }
    }
    delete events[sid];
    delete hashes[sid];
    changed = true;
  }
  return changed ? { ...pc, events, hashes, lastSync: new Date().toISOString() } : null;
}

/** Retire de l'agenda tous les événements créés par l'app (quand on arrête l'envoi) */
export async function clearPhoneCalendar(pc: PhoneCalendar | undefined): Promise<void> {
  if (!calendarSupported || !pc) return;
  for (const eid of Object.values(pc.events)) {
    try {
      await (await Calendar.ExpoCalendarEvent.get(eid)).delete();
    } catch {
      // déjà supprimé
    }
  }
}
