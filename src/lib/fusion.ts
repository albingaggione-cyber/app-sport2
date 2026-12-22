import type { AppData, Session } from './types';

// Ce qui part sur le compte, et comment réunir deux appareils sans rien perdre.
// Principe : on compare chaque appareil au dernier état commun (la « base »). Ce qui n'a changé que d'un côté est pris
// de ce côté ; une séance absente n'est supprimée que si elle existait dans la base.

type Objet = Record<string, unknown>;
/** Les données enregistrées sur le compte. Les clés inconnues (app plus récente ailleurs) sont gardées telles quelles. */
export type Partage = Objet;

/** Propre à un appareil, ou relu depuis Intervals.icu, Epeak et le compte : ne part pas */
const LOCAL = ['activities', 'wellness', 'sync', 'phoneCalendar', 'calendarView', 'hintsSeen', 'compte', 'capClub', 'clubPlanning'] as const;
/** Réglages de synchro qui suivent la personne (le reste de `sync` décrit cet appareil) */
const REGLAGES = ['pushPlanned', 'useWatchSleep', 'doubtfulSleepH', 'checkNotif', 'checkDelayH', 'eveningNotif', 'quietFrom', 'quietTo', 'ignoredActivities'] as const;

const estObjet = (v: unknown): v is Objet => !!v && typeof v === 'object' && !Array.isArray(v);

/** Texte identique pour des données identiques, quel que soit l'ordre des champs */
export const texte = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (estObjet(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? '';

const pareil = (a: unknown, b: unknown) => a === b || texte(a) === texte(b);

export function partage(d: AppData): Partage {
  const out: Objet = { ...d };
  for (const k of LOCAL) delete out[k];
  out.reglages = Object.fromEntries(REGLAGES.filter((k) => d.sync[k] !== undefined).map((k) => [k, d.sync[k]]));
  return JSON.parse(JSON.stringify(out));
}

/** Remet des données partagées dans l'app, en gardant ce qui est propre à cet appareil */
export function appliquer(d: AppData, p: Partage): AppData {
  const local = Object.fromEntries(LOCAL.filter((k) => k in d).map((k) => [k, d[k]])) as Pick<AppData, 'activities' | 'wellness' | 'sync'>;
  const { reglages, ...reste } = p;
  return { ...(reste as unknown as AppData), ...local, sync: { ...local.sync, ...(reglages as object) } };
}

const vide = (v: unknown) => v === undefined || v === null || v === '' || v === 0;
const parId = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.every((x) => estObjet(x) && typeof x.id === 'string');

/** Réunit deux listes d'éléments à id : l'ordre du compte d'abord, puis les ajouts de cet appareil */
function listes(base: unknown, local: { id: string }[], distant: { id: string }[]) {
  const b = new Map((parId(base) ? base : []).map((x) => [x.id, x]));
  const l = new Map(local.map((x) => [x.id, x]));
  const r = new Map(distant.map((x) => [x.id, x]));
  const out: unknown[] = [];
  for (const id of new Set([...r.keys(), ...l.keys()])) {
    const [vb, vl, vr] = [b.get(id), l.get(id), r.get(id)];
    if (vl && vr) out.push(valeur(vb, vl, vr));
    // D'un seul côté : ajouté là, ou supprimé de l'autre. Supprimé ici et modifié là-bas : on garde.
    else if (!vb || !pareil(vb, vl ?? vr)) out.push(vl ?? vr);
  }
  return out;
}

function valeur(base: unknown, local: unknown, distant: unknown): unknown {
  if (pareil(local, distant) || pareil(local, base)) return distant;
  if (pareil(distant, base)) return local;
  // Changé des deux côtés
  if (Array.isArray(local) && Array.isArray(distant)) {
    if (parId(local) && parId(distant)) return listes(base, local, distant);
    // Notes et consignes du coach (textes) : les ajouts des deux, moins ce que l'un des deux a retiré
    if ([...local, ...distant].every((x) => typeof x === 'string')) {
      const b = Array.isArray(base) ? base : [];
      return [...distant.filter((x) => local.includes(x) || !b.includes(x)), ...local.filter((x) => !distant.includes(x) && !b.includes(x))];
    }
    return local;
  }
  if (estObjet(local) && estObjet(distant)) {
    // Plan de saison : un tout cohérent, on ne mélange pas deux plans. Le plus récent.
    if ('blocks' in local && 'blocks' in distant) return String(local.updatedAt) >= String(distant.updatedAt) ? local : distant;
    return objets(estObjet(base) ? base : {}, local, distant);
  }
  return vide(local) ? distant : local;
}

function objets(base: Objet, local: Objet, distant: Objet): Objet {
  const out: Objet = {};
  for (const k of new Set([...Object.keys(distant), ...Object.keys(local)])) {
    const v = valeur(base[k], local[k], distant[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Une activité de la montre comptée deux fois (rattachée à la séance prévue sur un appareil, ajoutée à part sur l'autre) :
 * il reste la séance prévue, avec le ressenti et les notes saisis sur l'autre.
 */
function sansDoublon(p: Partage): Partage {
  if (!Array.isArray(p.sessions)) return p;
  const all = p.sessions as Session[];
  const seule = (s: Session) => !!s.activityId && s.id === `act-${s.activityId}`;
  const prevues = new Set(all.filter((s) => s.activityId && !seule(s)).map((s) => s.activityId));
  const enTrop = new Map(all.filter((s) => seule(s) && prevues.has(s.activityId)).map((s) => [s.activityId, s]));
  if (!enTrop.size) return p;
  const sessions = all
    .filter((s) => enTrop.get(s.activityId) !== s)
    .map((s) => {
      const x = s.activityId ? enTrop.get(s.activityId) : undefined;
      return x ? { ...s, ...(s.rpe === undefined && x.rpe !== undefined && { rpe: x.rpe }), ...(!s.notes && x.notes && { notes: x.notes }) } : s;
    });
  return { ...p, sessions };
}

/** Base absente (premier branchement, ou base perdue) = {} : tout est gardé des deux côtés, rien n'est supprimé */
export const fusion = (base: Partage, local: Partage, distant: Partage): Partage => sansDoublon(objets(base, local, distant));

/** Cet appareil contient-il quelque chose qui serait regretté ? */
export const aDesDonnees = (d: AppData) => d.sessions.length > 0 || d.goals.length > 0 || !!d.season || !!d.coachMemory?.length || !!d.coachRules?.length;
