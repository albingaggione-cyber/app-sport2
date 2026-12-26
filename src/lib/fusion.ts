import type { AppData, Goal, Session, Sync } from './types';

// Ce qui part sur le compte, et comment réunir deux appareils sans rien perdre.
// Principe : on compare chaque appareil au dernier état commun (la « base »). Ce qui n'a changé que d'un côté est pris
// de ce côté ; une séance absente n'est supprimée que si elle existait dans la base.

type Objet = Record<string, unknown>;
/** Les données enregistrées sur le compte. Les clés inconnues (app plus récente ailleurs) sont gardées telles quelles. */
export type Partage = Objet;

/** Le reste est partagé, `genes` compris : une gêne dite sur le téléphone doit être connue de l'ordinateur (réunies par zone). */
/** Propre à un appareil, ou relu depuis Intervals.icu, Epeak et le compte : ne part pas */
const LOCAL = ['activities', 'wellness', 'sync', 'phoneCalendar', 'calendarView', 'hintsSeen', 'compte', 'capClub', 'semaineClub', 'clubPlanning', 'clubReadings', 'capReadings'] as const;
/** Dans `sync`, ce qui décrit cet appareil ; le reste (réglages) suit la personne, même un réglage que cette version ne connaît pas */
const SYNC_LOCAL: readonly string[] = ['lastSync', 'epeakLastSync', 'pushed', 'pushIssues', 'historyLoaded', 'notifications'] satisfies (keyof Sync)[];

const estObjet = (v: unknown): v is Objet => !!v && typeof v === 'object' && !Array.isArray(v);

/** Texte identique pour des données identiques, quel que soit l'ordre des champs */
export const texte = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (estObjet(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? '';

const pareil = (a: unknown, b: unknown) => a === b || texte(a) === texte(b);

export function partage(d: AppData): Partage {
  const out: Objet = { ...d };
  for (const k of LOCAL) delete out[k];
  out.reglages = Object.fromEntries(Object.entries(d.sync).filter(([k]) => !SYNC_LOCAL.includes(k)));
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

/** Réunit deux listes d'éléments à id : l'ordre du compte d'abord (il est en premier quand il n'y a pas de base), puis les ajouts de cet appareil */
function listes(base: unknown, local: { id: string }[], distant: { id: string }[]) {
  const b = new Map((parId(base) ? base : []).map((x) => [x.id, x]));
  const l = new Map(local.map((x) => [x.id, x]));
  const r = new Map(distant.map((x) => [x.id, x]));
  const out: unknown[] = [];
  for (const id of new Set(parId(base) ? [...r.keys(), ...l.keys()] : [...l.keys(), ...r.keys()])) {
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
    // Jamais vues ensemble : une séance faite l'emporte sur la même encore prévue
    if (!base && distant.status === 'done' && local.status !== 'done') return objets({}, distant, local);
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

/** Une seule séance par clé : la prévue plutôt que celle créée par la montre, la faite plutôt que la prévue, avec le ressenti et les notes de l'autre */
function uneParCle(all: Session[], cle: (s: Session) => string | undefined): Session[] {
  const rang = (s: Session) => (s.id === `act-${s.activityId}` ? 2 : 0) + (s.status === 'done' ? 0 : 1);
  const garde = new Map<string, Session>();
  for (const s of all) {
    const k = cle(s);
    const g = k && garde.get(k);
    if (!k) continue;
    if (!g) garde.set(k, s);
    else {
      const [a, b] = rang(s) < rang(g) ? [s, g] : [g, s];
      garde.set(k, { ...a, ...(a.rpe === undefined && b.rpe !== undefined && { rpe: b.rpe }), ...(!a.notes && b.notes && { notes: b.notes }) });
    }
  }
  return all.flatMap((s) => {
    const g = garde.get(cle(s) ?? '');
    return !g ? [s] : g.id === s.id ? [g] : [];
  });
}

/** Deux appareils utilisés chacun de son côté avec la même montre et le même Epeak : ce qui vient des deux ne compte qu'une fois */
function sansDoublon(p: Partage): Partage {
  if (!Array.isArray(p.sessions)) return p;
  const uniques = uneParCle(uneParCle(p.sessions as Session[], (s) => s.activityId), (s) => s.epeakId);
  // Dite manquée ici, reliée à une activité de la montre là-bas : elle a été faite
  const sessions = uniques.map((s) => (s.activityId && s.status !== 'done' ? { ...s, status: 'done' as const } : s));
  const courses = new Set<string>();
  const nouvelle = (g: Goal) => {
    const k = `${g.date} ${g.name.trim().toLowerCase()}`;
    return !courses.has(k) && !!courses.add(k);
  };
  return { ...p, sessions, ...(Array.isArray(p.goals) && { goals: (p.goals as Goal[]).filter(nouvelle) }) };
}

/**
 * Sans base (premier branchement, ou base perdue), tout est gardé des deux côtés et rien n'est supprimé. Une même chose
 * différente des deux côtés : le compte l'emporte, car l'appareil peut être un vieux téléphone ressorti d'un tiroir.
 */
export const fusion = (base: Partage | null, local: Partage, distant: Partage): Partage => sansDoublon(base ? objets(base, local, distant) : objets({}, distant, local));

/** Cet appareil contient-il quelque chose qui serait regretté ? */
export const aDesDonnees = (d: AppData) => d.sessions.length > 0 || d.goals.length > 0 || !!d.season || !!d.coachMemory?.length || !!d.coachRules?.length;
