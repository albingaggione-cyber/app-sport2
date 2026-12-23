// Douze personnes inventées, très différentes : elles servent à comparer le moteur aux réponses d'Opus (voir README).
// Le jour est figé au mardi 12 janvier 2027 : les dates et les réponses gardées restent valables.
import { addDays } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import type { Activity, AppData, Goal, Phase, SeasonBlock, Session, Sport, Wellness } from '../../src/lib/types';

const Vrai = Date;
export const AUJOURDHUI = '2027-01-12';
globalThis.Date = class extends Vrai {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(2027, 0, 12, 9, 0);
  }
  static now = () => new Vrai(2027, 0, 12, 9, 0).getTime();
} as DateConstructor;

/** Lundi de la semaine en cours */
export const mon = '2027-01-11';
/** Jour n à partir de ce lundi (0 = lundi, 7 = lundi prochain) */
export const d = (n: number) => addDays(mon, n);

let n = 0;
export const s = (day: number, x: Partial<Session>): Session =>
  ({ id: `s${++n}`, date: d(day), startTime: '18:30', sport: 'run', title: 'Séance', description: '', durationMin: 60, source: 'ai', status: day < 1 ? 'done' : 'planned', ...x }) as Session;
const club = (day: number, sport: Sport, startTime: string, durationMin: number, title: string, description = '', x: Partial<Session> = {}) => s(day, { sport, startTime, durationMin, title, description, source: 'club', ...x });
const goal = (id: string, name: string, day: number, priority: Goal['priority'], targets = ''): Goal => ({ id, name, date: d(day), priority, targets });

/** Historique de la montre : la même semaine type, qui grossit un peu, avec la forme calculée comme Intervals.icu */
function history(weeks: number, type: [number, Sport, number, number?][], scale = (w: number) => 1): { activities: Activity[]; wellness: Wellness[] } {
  const activities: Activity[] = [];
  for (let w = weeks; w >= 1; w--)
    for (const [day, sport, min, load] of type) {
      const k = scale(w);
      if (!k) continue;
      const m = Math.round(min * k);
      activities.push({ id: `a${++n}`, date: d(day - 7 * w), startTime: '18:00', sport, name: 'Séance', durationMin: m, distanceKm: Math.round((m / 60) * { run: 10.5, bike: 27, swim: 2.4, strength: 0, other: 0 }[sport] * 10) / 10 || undefined, load: Math.round((load ?? min * 0.85) * k) });
    }
  let ctl = 0.8 * (activities.reduce((t, a) => t + (a.load ?? 0), 0) / (weeks * 7));
  let atl = ctl;
  const wellness: Wellness[] = [];
  for (let i = -7 * weeks; i <= 1; i++) {
    const load = activities.filter((a) => a.date === d(i)).reduce((t, a) => t + (a.load ?? 0), 0);
    ctl += (load - ctl) / 42;
    atl += (load - atl) / 7;
    if (i > -15) wellness.push({ date: d(i), ctl: Math.round(ctl), atl: Math.round(atl), restingHr: 50 + (i % 3), hrv: 62 - (i % 4), sleepH: 7.4 });
  }
  return { activities, wellness };
}

const bloc = (from: number, weeks: number, phase: Phase, title: string, focus: string, hours: number, easy: number[] = [], why = ''): SeasonBlock => ({ id: `b${from}`, start: d(from), end: d(from + weeks * 7 - 1), phase, title, focus, hours, easyWeeks: easy.map(d), why });

const base = (x: Partial<AppData>, profile: Partial<AppData['profile']>): AppData => ({ ...DEFAULT_DATA, onboarded: true, coachMemory: [], ...x, profile: { ...DEFAULT_DATA.profile, ...profile } });

const nat = (day: number, startTime: string, title: string, durationMin = 90, mine = false) => ({ date: d(day), startTime, durationMin, sport: 'swim' as const, title, ...(mine ? { mine } : {}) });
const natWeek = (w: number, mine: string[] = []) =>
  [nat(w, '12:00', 'Natation 12h/13h30'), nat(w, '20:00', 'Natation 20h/22h', 120), nat(w + 2, '06:30', 'Natation 6h30/7h45', 75), nat(w + 2, '20:30', 'Natation 20h30/22h'), nat(w + 3, '19:00', 'Natation 19h/20h15', 75), nat(w + 4, '06:30', 'Natation 6h30/7h45', 75), nat(w + 5, '08:00', 'Natation 8h/10h', 120)].map((x) => (mine.includes(`${(x.date > d(w) ? +x.date.slice(-2) - +d(w).slice(-2) : 0)} ${x.startTime}`) ? { ...x, mine: true } : x));
const TECH = '2800m\nEch : 600 au choix\nCorps : 12x50 éducatifs (rattrapé, manchot) r15" // 4x200 amplitude\nRac : 100';
const DURE = '3600m\nEch : 200 au choix // 300 dos/crawl // 4x100 4 nages r15"\nCorps : 3 x (6x100 D1\'30 vite + 200 souple)\n400 pull-buoy\nRac : 100 souple';
const VMA = 'Piste. Ech : 20 min + gammes\nCorps : 2 x (6 x 300 m à 100 % VMA, r 45"), R 3 min\nRac : 10 min';
const past = [
  { eventId: 'p1', date: d(-13), sport: 'swim' as const, title: 'Natation 20h/22h', description: TECH },
  { eventId: 'p2', date: d(-5), sport: 'swim' as const, title: 'Natation 6h30/7h45', description: DURE },
  { eventId: 'p3', date: d(-6), sport: 'run' as const, title: 'Course à pied piste', description: VMA },
];

export const athletes: Record<string, AppData> = {
  // 16 ans, qualification courte, club en course et natation
  leo: base(
    {
      goals: [goal('g1', 'Class Tri', 33, 'A', "400 m nage < 5'30, 3000 m course < 10'30")],
      clubCoaching: { sports: ['swim', 'run'], coaches: 'Julien (natation)' },
      ...history(8, [[1, 'run', 75, 70], [2, 'run', 45, 45], [3, 'swim', 75, 60], [5, 'run', 50, 45], [6, 'bike', 100, 70]]),
      sessions: [
        club(1, 'run', '18:30', 75, 'Course club', VMA),
        s(2, { title: 'Footing', durationMin: 40, intensity: 'easy', whyNotClub: 'pas de créneau club le mercredi' }),
        club(3, 'swim', '19:00', 75, 'Natation club', TECH),
        s(5, { title: 'Allure 3000 m 5 × 3 min', startTime: '10:00', durationMin: 55, intensity: 'hard', key: true, description: '5 × 3 min à {allure:94}, récup 2 min', whyNotClub: 'pas de créneau club le samedi' }),
        s(6, { sport: 'bike', title: 'Sortie longue', startTime: '09:30', durationMin: 120, intensity: 'easy', steps: [{ min: 10, pct: 55 }, { min: 105, pct: 65 }, { min: 5, pct: 50 }] }),
        club(8, 'run', '18:30', 75, 'Course club'),
        s(9, { title: 'Seuil 3 × 8 min', durationMin: 50, intensity: 'hard', key: true, whyNotClub: 'pas de créneau club le mercredi' }),
        club(10, 'swim', '19:00', 75, 'Natation club'),
        s(13, { sport: 'bike', title: 'Sortie longue', startTime: '09:30', durationMin: 120, intensity: 'easy', steps: [{ min: 10, pct: 55 }, { min: 105, pct: 65 }, { min: 5, pct: 50 }] }),
      ],
      clubPlanning: { slots: [...natWeek(0), ...natWeek(7), { date: d(8), startTime: '18:30', durationMin: 75, sport: 'run', title: 'Course à pied piste', mine: true }], past },
    },
    { name: 'Léo', sex: 'M', birthYear: 2010, category: 'cadet', weightKg: 62, ftpW: 230, vmaKmh: 17.5, swim400: "5'45", weeklyHoursMax: 8, availability: 'soirs de semaine 18h-20h30, samedi matin (bassin public ouvert) et dimanche matin' },
  ),
  // 37 ans, triathlon M en juin, pas libre le soir
  claire: base(
    {
      goals: [goal('g1', 'Triathlon M de Saumur', 160, 'A', 'finir en moins de 3 h')],
      ...history(10, [[0, 'strength', 30, 15], [2, 'swim', 75, 55], [4, 'swim', 75, 60], [5, 'bike', 90, 65], [6, 'run', 60, 55]]),
      sessions: [
        club(2, 'swim', '06:30', 75, 'Natation 6h30/7h45', DURE),
        club(4, 'swim', '06:30', 75, 'Natation 6h30/7h45', TECH),
        s(3, { title: 'Footing', startTime: '13:00', durationMin: 45, intensity: 'easy' }),
        s(5, { sport: 'bike', title: 'Seuil 3 × 10 min', startTime: '10:30', durationMin: 65, intensity: 'hard', key: true, steps: [{ min: 15, pct: 60 }, { min: 10, pct: 95 }, { min: 4, pct: 55 }, { min: 10, pct: 95 }, { min: 4, pct: 55 }, { min: 10, pct: 95 }, { min: 12, pct: 55 }] }),
        s(6, { title: 'Sortie longue', startTime: '10:00', durationMin: 75, intensity: 'easy' }),
        club(9, 'swim', '06:30', 75, 'Natation 6h30/7h45'),
        club(11, 'swim', '06:30', 75, 'Natation 6h30/7h45'),
      ],
      clubPlanning: { slots: [...natWeek(0, ['2 06:30', '4 06:30']), ...natWeek(7, ['2 06:30', '4 06:30'])], past },
    },
    { name: 'Claire', sex: 'F', birthYear: 1989, category: 'Moins de 3 ans de pratique', weightKg: 61, ftpW: 165, vmaKmh: 13, swim400: '8:20', weeklyHoursMax: 8, availability: 'lundi et mardi 13h-15h (piscine à côté), jeudi 13h-14h, mercredi et vendredi avant 8h, samedi et dimanche matin ; jamais le soir' },
  ),
  // 48 ans, 70.3 en juillet, plan de saison déjà fait
  marc: base(
    {
      goals: [goal('g1', '70.3 des Sables', 173, 'A', 'moins de 5 h 30'), goal('g2', 'Triathlon M de Mayenne', 124, 'B', '')],
      ...history(12, [[1, 'swim', 60, 45], [2, 'bike', 75, 70], [3, 'run', 50, 50], [5, 'bike', 150, 110], [6, 'run', 80, 75]]),
      season: {
        status: 'calibre',
        summary: 'Du fond jusqu’à fin février, puis le seuil à vélo, puis l’allure 70.3.',
        blocks: [
          bloc(-14, 4, 'foncier', 'Fond et technique', 'vélo long, course facile, technique en nage', 8.5, [7]),
          bloc(14, 4, 'foncier', 'Fond et force', 'vélo long avec force, sortie longue à pied', 9.5, [35]),
          bloc(42, 4, 'developpement', 'Seuil vélo', 'seuil à vélo, seuil à pied', 10, [63]),
          bloc(70, 4, 'developpement', 'Seuil long', 'seuil long, premiers enchaînements', 10.5, [91]),
          bloc(98, 4, 'specifique', 'Allure 70.3 (1)', 'allure course, enchaînements', 10.5, [119]),
          bloc(126, 5, 'specifique', 'Allure 70.3 (2)', 'sorties à allure course', 11, [147]),
          bloc(161, 2, 'affutage', 'Affûtage', 'volume réduit, rappels d’allure', 6),
        ],
        updatedAt: '2026-12-28T10:00:00.000Z',
        basis: { ftpW: 240, vmaKmh: 14.5, swim400: '7:10', goals: { g1: '70.3 des Sables|2027-07-03|A', g2: 'Triathlon M de Mayenne|2027-05-15|B' }, clubSports: ['swim'] },
      },
      sessions: [
        club(1, 'swim', '20:00', 75, 'Natation club', TECH),
        s(2, { sport: 'bike', title: 'Home trainer force 4 × 6 min', startTime: '19:00', durationMin: 65, intensity: 'moderate', key: true, steps: [{ min: 12, pct: 60 }, { min: 6, pct: 85, cadence: 55 }, { min: 4, pct: 55 }, { min: 6, pct: 85, cadence: 55 }, { min: 4, pct: 55 }, { min: 6, pct: 85, cadence: 55 }, { min: 4, pct: 55 }, { min: 6, pct: 85, cadence: 55 }, { min: 17, pct: 60 }] }),
        s(3, { title: 'Footing', startTime: '12:15', durationMin: 50, intensity: 'easy' }),
        s(5, { sport: 'bike', title: 'Sortie longue', startTime: '09:00', durationMin: 165, intensity: 'easy', key: true, steps: [{ min: 15, pct: 55 }, { min: 145, pct: 67 }, { min: 5, pct: 50 }] }),
        s(6, { title: 'Sortie longue', startTime: '10:00', durationMin: 85, intensity: 'easy', key: true }),
        club(8, 'swim', '20:00', 75, 'Natation club'),
      ],
    },
    { name: 'Marc', sex: 'M', birthYear: 1978, category: 'Habitué du M', weightKg: 78, ftpW: 240, vmaKmh: 14.5, swim400: '7:10', hrMax: 176, weeklyHoursMax: 10, trainer: 'zwift', availability: 'tous les soirs après 19h, midi le jeudi, samedi et dimanche matin jusqu’à 13h' },
  ),
  // 29 ans, débute, aucun repère connu, ne peut pas aller au club
  ines: base(
    {
      goals: [goal('g1', 'Triathlon S découverte de La Flèche', 124, 'A', 'finir')],
      ...history(3, [[2, 'run', 30, 25], [6, 'run', 35, 30]]),
      sessions: [s(3, { title: 'Footing', durationMin: 30, intensity: 'easy' }), s(6, { title: 'Footing', startTime: '10:00', durationMin: 35, intensity: 'easy' })],
    },
    { name: 'Inès', sex: 'F', birthYear: 1997, category: 'Je découvre le triathlon', weightKg: 66, ftpW: 0, vmaKmh: 0, swim400: '', weeklyHoursMax: 4, trainer: 'aucun', availability: 'mardi et jeudi 18h-19h30, dimanche matin ; piscine municipale le mardi soir ; ne peut jamais aller aux créneaux du club', notes: 'VTC, pas de vélo de route' },
  ),
  // 41 ans, Ironman, gros volume
  thomas: base(
    {
      goals: [goal('g1', 'Ironman de Vichy', 222, 'A', 'moins de 10 h 45'), goal('g2', '70.3 d’Aix', 138, 'B', '')],
      ...history(12, [[0, 'swim', 75, 60], [1, 'run', 60, 70], [2, 'bike', 90, 95], [3, 'swim', 75, 65], [4, 'run', 50, 45], [5, 'bike', 200, 170], [6, 'run', 100, 95]], (w) => (w % 4 === 1 ? 0.65 : 1)),
      sessions: [
        s(1, { title: 'Seuil 4 × 8 min', startTime: '06:15', durationMin: 65, intensity: 'hard', key: true }),
        s(2, { sport: 'bike', title: 'Seuil 3 × 15 min', startTime: '18:30', durationMin: 90, intensity: 'hard', key: true, steps: [{ min: 20, pct: 60 }, { min: 15, pct: 92 }, { min: 5, pct: 55 }, { min: 15, pct: 92 }, { min: 5, pct: 55 }, { min: 15, pct: 92 }, { min: 15, pct: 55 }] }),
        club(3, 'swim', '19:00', 75, 'Natation 19h/20h15', TECH),
        s(4, { title: 'Footing', startTime: '06:15', durationMin: 50, intensity: 'easy' }),
        s(5, { sport: 'bike', title: 'Sortie longue', startTime: '08:00', durationMin: 210, intensity: 'easy', key: true, steps: [{ min: 20, pct: 55 }, { min: 180, pct: 68 }, { min: 10, pct: 50 }] }),
        s(6, { title: 'Sortie longue', startTime: '08:30', durationMin: 100, intensity: 'easy' }),
      ],
      clubPlanning: { slots: [...natWeek(0, ['3 19:00']), ...natWeek(7)], past },
    },
    { name: 'Thomas', sex: 'M', birthYear: 1985, category: 'Vise la performance', weightKg: 72, ftpW: 285, vmaKmh: 16.5, swim400: '6:20', hrMax: 182, hrRest: 46, weeklyHoursMax: 14, availability: 'tous les jours avant 8h ou après 18h, samedi et dimanche toute la journée' },
  ),
  // 33 ans, un semi puis un S
  julie: base(
    {
      goals: [goal('g1', 'Semi de Nantes', 69, 'A', "21,1 km course en 1h50'00"), goal('g2', 'Triathlon S d’Angers', 146, 'B', '')],
      ...history(6, [[1, 'run', 45, 45], [3, 'run', 40, 45], [6, 'run', 70, 65]]),
      sessions: [s(1, { title: 'Footing', durationMin: 45, intensity: 'easy' }), s(3, { title: 'Seuil 3 × 8 min', durationMin: 55, intensity: 'hard', key: true }), s(6, { title: 'Sortie longue', startTime: '09:30', durationMin: 80, intensity: 'easy', key: true })],
    },
    { name: 'Julie', sex: 'F', birthYear: 1993, category: 'Pratique régulière', weightKg: 58, ftpW: 0, vmaKmh: 13.5, swim400: '9:10', weeklyHoursMax: 5, availability: 'mardi, jeudi et vendredi soir, dimanche matin' },
  ),
  // 19 ans, S avec drafting, vise la D3
  nathan: base(
    {
      goals: [goal('g1', 'Triathlon S D3 de Nantes', 117, 'A', '5000 m course < 17\'00, 750 m nage < 10\'00'), goal('g2', 'Duathlon S de Cholet', 61, 'B', '')],
      clubCoaching: { sports: ['swim', 'run'], coaches: 'Julien et Marc' },
      ...history(12, [[0, 'swim', 90, 80], [1, 'run', 75, 85], [2, 'swim', 75, 70], [2, 'bike', 75, 80], [3, 'run', 45, 40], [4, 'swim', 75, 70], [5, 'bike', 150, 120], [6, 'run', 75, 70]], (w) => (w % 4 === 1 ? 0.7 : 1)),
      sessions: [
        club(1, 'run', '18:30', 75, 'Course à pied piste', VMA),
        club(2, 'swim', '20:30', 90, 'Natation 20h30/22h', DURE),
        s(3, { sport: 'bike', title: 'PMA 6 × 3 min', startTime: '17:00', durationMin: 65, intensity: 'hard', key: true, steps: [{ min: 15, pct: 60 }, ...[1, 2, 3, 4, 5, 6].flatMap((i) => [{ min: 3, pct: 115 }, { min: i < 6 ? 3 : 17, pct: 55 }])] }),
        club(4, 'swim', '06:30', 75, 'Natation 6h30/7h45', TECH),
        s(5, { sport: 'bike', title: 'Sortie longue', startTime: '14:00', durationMin: 150, intensity: 'easy', steps: [{ min: 15, pct: 55 }, { min: 130, pct: 67 }, { min: 5, pct: 50 }] }),
        s(6, { title: 'Footing long', startTime: '10:00', durationMin: 75, intensity: 'easy', whyNotClub: 'pas de créneau club le dimanche' }),
      ],
      clubPlanning: { slots: [...natWeek(0, ['2 20:30', '4 06:30']), ...natWeek(7), { date: d(8), startTime: '18:30', durationMin: 75, sport: 'run', title: 'Course à pied piste' }], past },
    },
    { name: 'Nathan', sex: 'M', birthYear: 2007, category: 'Vise le haut niveau', weightKg: 66, ftpW: 290, vmaKmh: 19.5, swim400: '5:05', weeklyHoursMax: 13, availability: 'étudiant : libre après 16h30 tous les jours, tôt le matin, tout le week-end' },
  ),
  // 52 ans, tendon d'Achille, pas de course pour l'instant
  sophie: base(
    {
      goals: [goal('g1', 'Triathlon M de Mayenne', 124, 'A', 'finir sans douleur')],
      coachRules: ['Kiné, 5 janvier 2027 : pas de course à pied avant le 1er février, reprise progressive ensuite (tendon d’Achille droit).'],
      ...history(8, [[1, 'swim', 60, 40], [3, 'bike', 60, 45], [6, 'bike', 90, 65]]),
      sessions: [
        s(1, { sport: 'bike', title: 'Endurance vélo', startTime: '18:30', durationMin: 60, intensity: 'easy', steps: [{ min: 10, pct: 55 }, { min: 45, pct: 65 }, { min: 5, pct: 50 }] }),
        club(3, 'swim', '19:00', 75, 'Natation 19h/20h15'),
        s(6, { sport: 'bike', title: 'Sortie longue', startTime: '10:00', durationMin: 105, intensity: 'easy', key: true, steps: [{ min: 10, pct: 55 }, { min: 90, pct: 66 }, { min: 5, pct: 50 }] }),
      ],
      clubPlanning: { slots: [...natWeek(0, ['3 19:00']), ...natWeek(7)], past },
    },
    { name: 'Sophie', sex: 'F', birthYear: 1974, category: 'Pratique régulière', weightKg: 60, ftpW: 170, vmaKmh: 12.5, swim400: '8:00', weeklyHoursMax: 6, availability: 'mardi, jeudi et vendredi soir, dimanche matin' },
  ),
  // 26 ans, pas de course en vue
  paul: base(
    {
      goals: [],
      renfoSettings: { clubGym: false, clubGymDay: 1, clubGymFrom: '18:00', clubGymTo: '20:00', outsideGym: true, outsideGymDays: [1, 3, 5], homeEquip: [], clubCrossfit: false },
      ...history(4, [[2, 'run', 40, 40], [5, 'bike', 60, 45]]),
      sessions: [s(2, { title: 'Footing', durationMin: 40, intensity: 'easy' }), s(5, { sport: 'bike', title: 'Endurance vélo', startTime: '10:00', durationMin: 75, intensity: 'easy', steps: [{ min: 10, pct: 55 }, { min: 60, pct: 65 }, { min: 5, pct: 50 }] })],
    },
    { name: 'Paul', sex: 'M', birthYear: 2000, category: 'Pratique régulière', weightKg: 80, ftpW: 210, vmaKmh: 14, swim400: '9:40', weeklyHoursMax: 5, availability: 'lundi, mercredi, vendredi soir ; samedi matin' },
  ),
  // 15 ans, premier XS puis Class Tri l'an prochain
  emma: base(
    {
      goals: [goal('g1', 'Triathlon XS jeunes d’Angers', 104, 'A', 'finir dans la première moitié'), goal('g2', 'Class Tri', 47, 'B', "400 m nage < 6'30, 3000 m course < 13'00")],
      clubCoaching: { sports: ['swim', 'run'], coaches: '' },
      ...history(6, [[1, 'run', 60, 50], [3, 'swim', 75, 55], [5, 'swim', 60, 45]]),
      sessions: [club(1, 'run', '18:30', 75, 'Course club', 'Footing 30 min puis gammes et 6 x 100 m progressifs'), club(3, 'swim', '19:00', 75, 'Natation 19h/20h15', TECH), club(5, 'swim', '08:00', 90, 'Natation jeunes'), club(8, 'run', '18:30', 75, 'Course club'), club(10, 'swim', '19:00', 75, 'Natation 19h/20h15')],
      clubPlanning: { slots: [...natWeek(0, ['3 19:00']), ...natWeek(7, ['3 19:00'])], past },
    },
    { name: 'Emma', sex: 'F', birthYear: 2011, category: 'minime', weightKg: 50, ftpW: 0, vmaKmh: 14.5, swim400: '6:50', weeklyHoursMax: 6, availability: 'mardi et jeudi soir, mercredi après-midi, samedi, dimanche matin' },
  ),
  // 35 ans, marathon puis M
  hugo: base(
    {
      goals: [goal('g1', 'Marathon de Nantes', 97, 'A', "42,2 km course en 3h20'00"), goal('g2', 'Triathlon M de Saumur', 160, 'B', '')],
      ...history(10, [[1, 'run', 60, 65], [3, 'run', 60, 60], [4, 'bike', 60, 45], [6, 'run', 95, 90]]),
      sessions: [
        s(1, { title: 'Seuil 3 × 10 min', startTime: '12:15', durationMin: 65, intensity: 'hard', key: true }),
        s(3, { title: 'Footing', startTime: '12:15', durationMin: 55, intensity: 'easy' }),
        s(4, { sport: 'bike', title: 'Endurance vélo', startTime: '19:00', durationMin: 60, intensity: 'easy', steps: [{ min: 10, pct: 55 }, { min: 45, pct: 65 }, { min: 5, pct: 50 }] }),
        s(6, { title: 'Sortie longue', startTime: '09:00', durationMin: 105, intensity: 'easy', key: true }),
      ],
    },
    { name: 'Hugo', sex: 'M', birthYear: 1991, category: 'Pratique régulière', weightKg: 74, ftpW: 235, vmaKmh: 16, swim400: '7:40', weeklyHoursMax: 7, availability: 'mardi et jeudi midi, vendredi soir, samedi après-midi, dimanche matin' },
  ),
  // 44 ans, un L dans cinq semaines, déjà fatigué
  karim: base(
    {
      goals: [goal('g1', 'Triathlon L de Majorque', 41, 'A', 'moins de 5 h 45')],
      ...history(12, [[0, 'swim', 60, 45], [1, 'run', 60, 65], [2, 'bike', 80, 80], [3, 'swim', 60, 50], [5, 'bike', 180, 140], [6, 'run', 90, 85]], (w) => (w <= 2 ? 1.75 : 0.75)),
      sessions: [
        s(1, { title: 'Seuil 3 × 10 min', startTime: '18:30', durationMin: 65, intensity: 'hard', key: true }),
        s(2, { sport: 'bike', title: 'Seuil 3 × 12 min', startTime: '18:30', durationMin: 80, intensity: 'hard', key: true, steps: [{ min: 15, pct: 60 }, { min: 12, pct: 92 }, { min: 5, pct: 55 }, { min: 12, pct: 92 }, { min: 5, pct: 55 }, { min: 12, pct: 92 }, { min: 19, pct: 55 }] }),
        club(3, 'swim', '19:00', 75, 'Natation 19h/20h15', DURE),
        s(5, { sport: 'bike', title: 'Sortie longue allure L', startTime: '08:30', durationMin: 210, intensity: 'moderate', key: true, steps: [{ min: 20, pct: 58 }, { min: 180, pct: 72 }, { min: 10, pct: 50 }] }),
        s(6, { title: 'Sortie longue', startTime: '09:00', durationMin: 105, intensity: 'easy' }),
      ],
      clubPlanning: { slots: [...natWeek(0, ['3 19:00']), ...natWeek(7)], past },
    },
    { name: 'Karim', sex: 'M', birthYear: 1982, category: 'Habitué du L', weightKg: 75, ftpW: 255, vmaKmh: 15, swim400: '6:50', weeklyHoursMax: 11, availability: 'tous les soirs après 18h, samedi toute la journée, dimanche matin' },
  ),
};
