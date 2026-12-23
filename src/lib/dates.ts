// Toutes les dates sont des chaînes AAAA-MM-JJ en heure locale du téléphone.

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(): string {
  return toISO(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function addMonths(iso: string, months: number): string {
  const d = fromISO(iso);
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  return toISO(d);
}

/** Lundi de la semaine qui contient cette date */
export function startOfWeek(iso: string): string {
  const d = fromISO(iso);
  const dow = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - dow);
  return toISO(d);
}

export function weekDays(iso: string): string[] {
  const start = startOfWeek(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Grille du mois : semaines complètes du lundi au dimanche */
export function monthGrid(iso: string): string[][] {
  const d = fromISO(iso);
  const first = toISO(new Date(d.getFullYear(), d.getMonth(), 1));
  const last = toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const weeks: string[][] = [];
  let cursor = startOfWeek(first);
  while (cursor <= last) {
    weeks.push(weekDays(cursor));
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

export function isValidISO(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISO(fromISO(s)) === s;
}

/** « 14/06/2027 » ou « 2027-06-14 » → AAAA-MM-JJ, sinon null */
export function parseDateFr(s: string): string | null {
  const t = s.trim();
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t;
  return isValidISO(iso) ? iso : null;
}

/** AAAA-MM-JJ → 14/06/2027 */
export const toDateFr = (iso: string) => iso.split('-').reverse().join('/');

/** « 18:30 », « 18h30 », « 1830 », « 18h », « 7 » → HH:MM, sinon null */
export function parseTime(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})(?:\s*[:hH.]?\s*(\d{2})|\s*[hH])?$/);
  if (!m || +m[1] > 23 || +(m[2] ?? 0) > 59) return null;
  return `${pad(+m[1])}:${m[2] ?? '00'}`;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000);
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DAYS_SHORT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
export const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

export const WEEK_HEADER = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export function dayName(iso: string): string {
  return DAYS[fromISO(iso).getDay()];
}

export function shortDayName(iso: string): string {
  return DAYS_SHORT[fromISO(iso).getDay()];
}

export function formatLong(iso: string): string {
  const d = fromISO(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export function formatShort(iso: string): string {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function monthTitle(iso: string): string {
  const d = fromISO(iso);
  const m = MONTHS[d.getMonth()];
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${d.getFullYear()}`;
}

export function dayOfMonth(iso: string): number {
  return fromISO(iso).getDate();
}

export function formatDuration(min: number): string {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h}h${pad(m)}` : `${h}h`;
}

/** Numéro de semaine ISO */
export function weekNumber(iso: string): number {
  const d = fromISO(iso);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayNr = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const diff = (target.getTime() - firstThursday.getTime()) / 86400000;
  return 1 + Math.round((diff - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
}

export function monthName(iso: string): string {
  const m = MONTHS[fromISO(iso).getMonth()];
  return m.charAt(0).toUpperCase() + m.slice(1);
}
