import { daysBetween, formatShort, fromISO, todayISO } from './dates';
import { parseClock } from './goalGaps';
import { hrZones, restingHr } from './hrZones';
import { AppData } from './types';

// Valeurs vivantes : une info n'existe qu'à un seul endroit de l'app.
// Le coach n'écrit pas « 238 W » ou « mardi 17/12 » dans ses textes : il écrit {w:95} ou {seance:id},
// et l'app remplace ces repères au moment d'afficher, avec les données du moment.
// Quand la FTP change ou qu'une séance est déplacée, tous les textes suivent tout seuls.
//
// Repères acceptés :
//   {ftp}            FTP actuelle                      → 250 W
//   {w:95}           95 % de la FTP                    → 238 W
//   {w:88-94}        plage en % de la FTP              → 220-235 W
//   {vma}            VMA actuelle                      → 17,5 km/h
//   {allure:95}      allure à 95 % de la VMA           → 3'37/km
//   {allure:70-75}   plage d'allures                   → 4'54-4'34/km
//   {400m}           chrono du 400 m nage              → 5'40
//   {nage}           allure du 400 m, au 100 m          → 1'25/100
//   {nage:+5}        allure du 400 m + 5 s au 100 m    → 1'30/100
//   {fc:z2}          zone de fréquence cardiaque       → 135-148 bpm
//   {seance:ID}      jour d'une séance                 → mardi 17/12
//   {objectif:ID}    nom et date d'un objectif         → Class Tri (6 févr.)
//   {j:ID}           jours restants avant un objectif  → J-52

export type LiveData = Pick<AppData, 'profile' | 'sessions' | 'goals'> & Partial<Pick<AppData, 'wellness'>>;

const TOKEN = /\{(ftp|vma|400m|w|allure|nage|fc|seance|objectif|j)(?::([^{}\s]+))?\}/gi;

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

const num = (n: number, digits = 1) => String(Math.round(n * 10 ** digits) / 10 ** digits).replace('.', ',');

/** Secondes → 3'37 */
export function clock(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}`;
}

/** Allure (secondes au km) pour une vitesse en km/h */
function paceSec(kmh: number): number {
  return 3600 / kmh;
}

/** « 95 » ou « 88-94 » → [95] ou [88, 94] ; null si illisible */
function percents(arg: string | undefined): number[] | null {
  if (!arg) return null;
  const parts = arg.split(/[-–à]/).map((x) => parseFloat(x.replace(',', '.')));
  if (!parts.length || parts.length > 2 || parts.some((x) => !isFinite(x) || x <= 0 || x > 250)) return null;
  return parts;
}

/** Allure de base en natation (secondes au 100 m), tirée du 400 m */
function swimBase(data: LiveData): number | null {
  const s = parseClock(data.profile.swim400 || '');
  return s ? s / 4 : null;
}

function renderToken(kind: string, arg: string | undefined, data: LiveData): string | null {
  const p = data.profile;
  switch (kind.toLowerCase()) {
    case 'ftp':
      return p.ftpW ? `${p.ftpW} W` : null;
    case 'vma':
      return p.vmaKmh ? `${num(p.vmaKmh, 2)} km/h` : null;
    case '400m':
      return p.swim400 ? p.swim400.replace(':', "'") : null;
    case 'w': {
      const pc = percents(arg);
      if (!pc || !p.ftpW) return null;
      return `${pc.map((x) => Math.round((p.ftpW * x) / 100)).join('-')} W`;
    }
    case 'allure': {
      const pc = percents(arg);
      if (!pc || !p.vmaKmh) return null;
      return `${pc.map((x) => clock(paceSec((p.vmaKmh * x) / 100))).join('-')}/km`;
    }
    case 'nage': {
      const base = swimBase(data);
      if (!base) return null;
      const delta = arg ? parseFloat(arg.replace(',', '.')) : 0;
      if (!isFinite(delta)) return null;
      return `${clock(base + delta)}/100`;
    }
    case 'fc': {
      const zones = hrZones(p, restingHr({ profile: p, wellness: data.wellness ?? [] }));
      const z = zones.find((x) => x.key === (arg ?? '').toLowerCase());
      return z ? `${z.from}-${z.to} bpm` : null;
    }
    case 'seance': {
      const s = data.sessions.find((x) => x.id === arg);
      if (!s) return 'séance supprimée';
      const d = fromISO(s.date);
      return `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
    }
    case 'objectif': {
      const g = data.goals.find((x) => x.id === arg);
      if (!g) return 'objectif supprimé';
      return `${g.name} (${formatShort(g.date)})`;
    }
    case 'j': {
      const g = data.goals.find((x) => x.id === arg);
      if (!g) return null;
      const n = daysBetween(todayISO(), g.date);
      return n > 0 ? `J-${n}` : n === 0 ? 'jour J' : 'passé';
    }
  }
  return null;
}

/** Remplace les repères vivants par les valeurs du moment. Un repère illisible reste tel quel. */
export function liveText(text: string | undefined, data: LiveData): string {
  if (!text) return '';
  if (!text.includes('{')) return text;
  return text.replace(TOKEN, (whole, kind: string, arg: string | undefined) => renderToken(kind, arg, data) ?? whole);
}

/** Repères qui ne mènent à rien (séance ou objectif introuvable, valeur manquante) : pour refuser une proposition du coach */
export function brokenTokens(text: string | undefined, data: LiveData, extraSessionIds: string[] = []): string[] {
  if (!text || !text.includes('{')) return [];
  const out: string[] = [];
  const known = { ...data, sessions: [...data.sessions, ...extraSessionIds.map((id) => ({ id, date: todayISO() }) as AppData['sessions'][number])] };
  for (const m of text.matchAll(TOKEN)) {
    const kind = m[1].toLowerCase();
    const r = renderToken(kind, m[2], known);
    if (r === null || r === 'séance supprimée' || r === 'objectif supprimé') out.push(m[0]);
  }
  return out;
}

// ---------- Valeurs écrites en dur qui ne suivent plus ----------

export interface RefValues {
  ftpW?: number;
  vmaKmh?: number;
  swim400?: string;
}

/**
 * Cherche, dans un texte, une ancienne valeur écrite en dur (« FTP 250 W », « VMA 17,5 », « 400 m en 5'40 »).
 * Sert quand le profil change : ces textes ne suivent pas et doivent être réécrits (idéalement avec des repères vivants).
 */
export function oldValueMentions(text: string | undefined, old: RefValues, now: RefValues): string[] {
  if (!text) return [];
  const out: string[] = [];
  if (old.ftpW && now.ftpW && old.ftpW !== now.ftpW) {
    const re = new RegExp(`(FTP[^0-9{]{0,12}${old.ftpW}\\b|\\b${old.ftpW}\\s?W\\b)`, 'i');
    if (re.test(text)) out.push(`FTP ${old.ftpW} W`);
  }
  if (old.vmaKmh && now.vmaKmh && old.vmaKmh !== now.vmaKmh) {
    const v = String(old.vmaKmh).replace('.', '[.,]');
    const re = new RegExp(`(VMA[^0-9{]{0,12}${v}\\b|\\b${v}\\s?km/h)`, 'i');
    if (re.test(text)) out.push(`VMA ${num(old.vmaKmh)} km/h`);
  }
  if (old.swim400 && now.swim400 && old.swim400 !== now.swim400) {
    const sec = parseClock(old.swim400);
    if (sec) {
      const m = Math.floor(sec / 60);
      const s = String(sec % 60).padStart(2, '0');
      const re = new RegExp(`\\b${m}\\s?['’:]\\s?${s}\\b`);
      if (re.test(text)) out.push(`400 m en ${clock(sec)}`);
    }
  }
  return out;
}
