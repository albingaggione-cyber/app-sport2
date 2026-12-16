import { Session } from './types';

// Deux séances ne peuvent pas occuper le même créneau :
// une nouvelle séance remplace celle(s) qu'elle chevauche le même jour.

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

function range(s: Pick<Session, 'startTime' | 'durationMin'>): [number, number] {
  const start = minutes(s.startTime);
  return [start, start + Math.max(s.durationMin || 45, 15)];
}

/** Séances de `existing` qui chevauchent `candidate` (même jour, horaires qui se croisent) */
export function overlapping(existing: Session[], candidate: Pick<Session, 'id' | 'date' | 'startTime' | 'durationMin'>): Session[] {
  if (!candidate.startTime) return [];
  const [a1, a2] = range(candidate);
  return existing.filter((s) => {
    if (s.id === candidate.id || s.date !== candidate.date || !s.startTime) return false;
    const [b1, b2] = range(s);
    return a1 < b2 && b1 < a2;
  });
}

/**
 * Ajoute ou remplace des séances : chaque séance de `incoming` écrase celles qu'elle chevauche.
 * Les séances de `incoming` sont prioritaires dans l'ordre (la dernière gagne entre elles).
 */
export function placeSessions(current: Session[], incoming: Session[]): { sessions: Session[]; replaced: Session[] } {
  let sessions = current.filter((s) => !incoming.some((n) => n.id === s.id));
  const replaced: Session[] = [];
  for (const n of incoming) {
    const hits = overlapping(sessions, n);
    if (hits.length) {
      const ids = new Set(hits.map((h) => h.id));
      sessions = sessions.filter((s) => !ids.has(s.id));
      replaced.push(...hits.filter((h) => current.some((c) => c.id === h.id)));
    }
    sessions.push(n);
  }
  return { sessions, replaced };
}
