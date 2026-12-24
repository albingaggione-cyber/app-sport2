import type { Session } from './types';

// Ce que l'athlète tape : on accepte les écritures courantes, on garde des nombres propres.

/** « 5,2 » → 5,2 km ; « 2500 m » ou, en natation, « 2500 » → 2,5 km (un nombre au-delà de 20 se lit en mètres) */
export function parseKm(text: string, sport: Session['sport']): number | null {
  const m = text.replace(/\s/g, '').replace(',', '.').match(/^(\d+(?:\.\d+)?)(km|m)?$/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!v) return null;
  if (m[2]?.toLowerCase() === 'm' || (!m[2] && sport === 'swim' && v > 20)) return v / 1000;
  return v;
}

/** « 45 », « 45 min », « 1h30 », « 1:30 », « 1 heure 30 », « 1,5 h » → minutes */
export function parseMin(text: string): number | null {
  const t = text
    .toLowerCase()
    .replace(/\s/g, '')
    .replace(/heures?/, 'h')
    .replace(/(minutes?|mins?|mn)$/, '')
    .replace(',', '.');
  const half = t.match(/^(\d{1,2}\.\d+)h$/);
  if (half) return Math.round(parseFloat(half[1]) * 60);
  const hm = t.match(/^(\d{1,2})[h:](\d{1,2})?$/);
  if (hm) return +hm[1] * 60 + (hm[2] ? +hm[2] : 0);
  return /^\d{1,3}$/.test(t) ? +t : null;
}
