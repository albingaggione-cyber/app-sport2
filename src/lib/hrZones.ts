import { AppData, Profile } from './types';

// Zones de fréquence cardiaque. Avec la FC de repos : méthode de Karvonen (% de la réserve cardiaque),
// plus juste d'une personne à l'autre ; sans : % de la FC max.

export const HR_ZONES = [
  { key: 'z1', label: 'Z1 Récup', lo: 0.5, hi: 0.6 },
  { key: 'z2', label: 'Z2 Endurance', lo: 0.6, hi: 0.7 },
  { key: 'z3', label: 'Z3 Tempo', lo: 0.7, hi: 0.8 },
  { key: 'z4', label: 'Z4 Seuil', lo: 0.8, hi: 0.9 },
  { key: 'z5', label: 'Z5 VMA', lo: 0.9, hi: 1 },
] as const;

/** FC de repos : celle du profil, sinon la médiane des 14 dernières nuits de la montre */
export function restingHr(data: Pick<AppData, 'profile' | 'wellness'>): number | undefined {
  if (data.profile.hrRest) return data.profile.hrRest;
  const vals = data.wellness
    .slice(-14)
    .map((w) => w.restingHr)
    .filter((v): v is number => !!v)
    .sort((a, b) => a - b);
  return vals.length >= 3 ? vals[Math.floor(vals.length / 2)] : undefined;
}

export interface HrZone {
  key: string;
  label: string;
  from: number;
  to: number;
}

/** Zones en battements par minute, ou rien sans FC max */
export function hrZones(profile: Pick<Profile, 'hrMax'>, rest?: number): HrZone[] {
  const max = profile.hrMax;
  if (!max) return [];
  const bpm = (pct: number) => Math.round(rest ? rest + (max - rest) * pct : max * pct);
  return HR_ZONES.map((z) => ({ key: z.key, label: z.label, from: bpm(z.lo), to: bpm(z.hi) }));
}

/** « Z2 135-148 » pour le contexte du coach */
export function hrZonesText(data: Pick<AppData, 'profile' | 'wellness'>): string {
  const rest = restingHr(data);
  const zones = hrZones(data.profile, rest);
  if (!zones.length) return 'FC max inconnue (pas de zones FC)';
  return `FC max ${data.profile.hrMax}${rest ? `, repos ${rest}` : ''} : ${zones.map((z) => `${z.key.toUpperCase()} ${z.from}-${z.to}`).join(', ')}`;
}
