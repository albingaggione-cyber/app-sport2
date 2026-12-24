import { Session } from './types';

// Le relief d'une séance : l'effort, minute par minute. Dessiné seulement quand les étapes sont vraiment connues.

export interface Seg {
  min: number;
  /** Hauteur, de 0 (repos) à 1 (à fond) */
  level: number;
  hard: boolean;
}

/** À partir de ce % de la FTP, un bloc de vélo est un effort dur */
export const HARD_PCT = 83;

const D = '(\\d+)\\s*(min|s\\b|\')\\s*(\\d+)?';
const minutes = (n: string, unit: string, rest?: string) => (unit === 's' ? +n / 60 : +n + (rest ? +rest / 60 : 0));

/** Étapes de la séance : les blocs à vélo, ou un fractionné de course bien décrit. Sinon null (contenu libre, nage, club…) */
export function effort(s: Pick<Session, 'sport' | 'steps' | 'description' | 'durationMin' | 'intensity'>): Seg[] | null {
  if (s.sport === 'bike' && s.steps?.length)
    return s.steps.map((x) => {
      const pct = x.pctEnd === undefined ? x.pct : (x.pct + x.pctEnd) / 2;
      return { min: x.min, level: Math.min(0.95, Math.max(0.14, (pct - 25) / 95)), hard: pct >= HARD_PCT };
    });
  if (s.sport !== 'run') return null;
  // Les allures (« 3'50/km », repères vivants) ne sont pas des durées
  const text = s.description.replace(/\{[^}]*\}/g, '').replace(/\d+'\d*(?:\s*(?:-|à)\s*\d+'\d*)?\s*(?:\/|au )\s*(?:km|100)/g, '');
  const warm = /[ée]chauffement\D{0,12}(\d+)\s*min/i.exec(text);
  const cool = /retour au calme\D{0,12}(\d+)\s*min/i.exec(text);
  const body = new RegExp(`(?:(\\d+) séries de )?(\\d+)\\s*[x×]\\s*(?:\\d+ m \\(environ )?${D}([^\\n]*?)récup\\D{0,6}${D}`, 'i').exec(text);
  if (!warm || !cool || !body) return null;
  const [sets, reps] = [+(body[1] ?? 1), +body[2]];
  const work = minutes(body[3], body[4], body[5]);
  const rest = minutes(body[7], body[8], body[9]);
  const pause = +(/Entre les séries, (\d+) min/.exec(text)?.[1] ?? 0);
  const hard = s.intensity === 'hard';
  const out: Seg[] = [{ min: +warm[1], level: 0.3, hard: false }];
  for (let i = 0; i < sets * reps; i++) {
    if (i) out.push({ min: i % reps ? rest : pause, level: 0.36, hard: false });
    out.push({ min: work, level: hard ? 0.92 : 0.64, hard });
  }
  out.push({ min: +cool[1], level: 0.22, hard: false });
  const total = out.reduce((t, x) => t + x.min, 0);
  // Le compte n'y est pas : le texte dit autre chose que ce qu'on a compris
  if (out.length > 90 || Math.abs(total - s.durationMin) > Math.max(5, s.durationMin * 0.12)) return null;
  return out;
}

const PART = /^\s*(ech(?:auf(?:fement)?)?|échauffement|échauf|corps(?: de (?:la )?séance)?|rac|retour au calme|récup(?:ération)?|pré-?série|série|éducatifs?|technique|plaques|palmes)(?=[\s:.]|$)\s*[:.]?/i;
const FIRST = /^((?:\d+ séries de )?\d+\s*[x×]\s*(?:\d+\s*[x×]\s*)?\d+\s*(?:min|m|s|km)?(?=[\s,.)]|$)|\d+\s*(?:min|m|km)(?=[\s,.)]|$))[\s,.:]*/i;

/** Une ligne d'une séance : « Échauffement : 20 min facile » → la partie, le nombre mis en grand, le reste */
export function partLine(line: string): { head?: string; big?: string; text: string } {
  const found = line.match(PART)?.[0];
  const rest = found ? line.slice(found.length).trim() : line.trim();
  const big = rest.match(FIRST);
  const text = big ? rest.slice(big[0].length) : rest;
  return {
    head: found?.replace(/\s*[:.]\s*$/, '').trim(),
    big: big?.[1].replace(/(\d+) séries de /, '$1 × ').replace(/\s*x\s*/i, ' × '),
    text: text.charAt(0).toUpperCase() + text.slice(1),
  };
}
