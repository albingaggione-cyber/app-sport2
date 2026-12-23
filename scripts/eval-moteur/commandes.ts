// La commande attendue de la petite IA pour chaque demande que le moteur sait traiter. Écrites à la main :
// elles servent à essayer le moteur seul, puis à vérifier que la petite IA comprend la même chose.
import type { SeasonOrder } from '../../src/lib/moteur/saison';
import type { Order, Window } from '../../src/lib/moteur/semaine';
import type { Goal } from '../../src/lib/types';
import { athletes, d } from './athletes';

const w = (day: number, from: string, to: string, pool = false): Window => ({ date: d(day), from, to, pool });
const jours = (days: number[], from: string, to: string, pool = false) => (s: number) => days.map((x) => w(s + x, from, to, pool));
/** Disponibilités de chaque athlète pour la semaine qui commence au jour s */
const DISPOS: Record<keyof typeof athletes, ((s: number) => Window[])[]> = {
  leo: [jours([0, 1, 2, 3, 4], '18:00', '20:30'), jours([5], '09:00', '12:30', true), jours([6], '09:00', '12:30')],
  claire: [jours([0, 1], '13:00', '15:00', true), jours([3], '13:00', '14:00'), jours([2, 4], '06:00', '08:00'), jours([5, 6], '08:00', '12:30')],
  marc: [jours([0, 1, 2, 3, 4], '19:00', '21:30'), jours([3], '12:00', '14:00'), jours([5, 6], '08:00', '13:00')],
  ines: [jours([1], '18:00', '19:30', true), jours([3], '18:00', '19:30'), jours([6], '09:00', '12:00')],
  thomas: [jours([0, 1, 2, 3, 4], '06:00', '08:00'), jours([0, 1, 2, 3, 4], '18:00', '21:00'), jours([5, 6], '07:30', '18:00')],
  julie: [jours([1, 3, 4], '18:00', '20:30'), jours([6], '09:00', '12:30')],
  nathan: [jours([0, 1, 2, 3, 4], '16:30', '21:00'), jours([0, 1, 2, 3, 4], '06:00', '08:00'), jours([5, 6], '08:00', '18:00')],
  sophie: [jours([1, 3, 4], '18:00', '20:30'), jours([6], '09:00', '12:30')],
  paul: [jours([0, 2, 4], '18:00', '20:30'), jours([5], '09:00', '12:30')],
  emma: [jours([1, 3], '18:00', '20:30'), jours([2], '14:00', '18:00'), jours([5], '10:00', '18:00'), jours([6], '09:00', '12:30')],
  hugo: [jours([1, 3], '12:00', '14:00'), jours([4], '18:30', '21:00'), jours([5], '14:00', '18:00'), jours([6], '08:30', '12:30')],
  karim: [jours([0, 1, 2, 3, 4], '18:00', '21:00'), jours([5], '08:00', '18:00'), jours([6], '08:00', '12:30')],
};
const dispo = (qui: keyof typeof athletes, s = 0) => DISPOS[qui].flatMap((f) => f(s));
const sem = (qui: keyof typeof athletes, x: Partial<Order> = {}, s = 0): Order => ({ monday: d(s), windows: dispo(qui, s), ...x });
const id = (qui: keyof typeof athletes, day: number, title: string) => athletes[qui].sessions.find((x) => x.date === d(day) && x.title.startsWith(title))!.id;
const but = (qui: keyof typeof athletes, change: Record<string, Partial<Goal>>, plus: Goal[] = []): Goal[] => [...athletes[qui].goals.map((g) => ({ ...g, ...change[g.id] })), ...plus];

export interface Commande {
  semaines?: Order[];
  saison?: SeasonOrder & { goals?: Goal[] };
}

export const COMMANDES: Record<string, Commande> = {
  court: { semaines: [sem('marc', { edit: [{ id: id('marc', 2, 'Home'), min: 40 }] })] },
  hotel: { semaines: [sem('julie', { edit: [{ id: id('julie', 3, 'Seuil'), indoor: true }] })] },
  pluie: { semaines: [sem('claire', { banned: [{ sport: 'bike', from: d(5), until: d(5), gear: true }] })] },
  'piscine-fermee': { semaines: [sem('thomas', { banned: [{ sport: 'swim', until: d(6), gear: true }] })] },
  inverser: { semaines: [sem('hugo', { off: [d(6)], move: [{ id: id('hugo', 6, 'Sortie'), date: d(4), startTime: '18:30' }] })] },
  'plus-dur': { semaines: [sem('nathan', { edit: [{ id: id('nathan', 3, 'PMA'), effort: 'plus' }] })] },
  'plus-facile': { semaines: [sem('julie', { edit: [{ id: id('julie', 3, 'Seuil'), effort: 'moins' }] })] },
  cotes: { semaines: [sem('hugo', { edit: [{ id: id('hugo', 1, 'Seuil'), quality: 'cotes' }] })] },
  retirer: { semaines: [sem('marc', { remove: [id('marc', 3, 'Footing')] })] },
  'ajouter-renfo': { semaines: [sem('paul', { want: { strength: 2 } })] },
  'soir-matin': { semaines: [sem('thomas', { move: [{ id: id('thomas', 4, 'Footing'), date: d(4), startTime: '18:30' }] })] },
  enchainement: { semaines: [sem('karim', { brick: d(5) })] },
  'longue-trop': { semaines: [sem('hugo', { edit: [{ id: id('hugo', 6, 'Sortie'), min: 150 }] })] },
  double: { semaines: [sem('leo', { off: [d(5)], move: [{ id: id('leo', 5, 'Allure'), date: d(6), startTime: '09:00' }] })] },
  distance: { semaines: [sem('julie', { edit: [{ id: id('julie', 6, 'Sortie'), km: 15 }] })] },
  'pas-structuree': { semaines: [sem('paul', { edit: [{ id: id('paul', 5, 'Endurance'), effort: 'plus', min: 75 }] })] },
  creve: { semaines: [sem('karim', { keep: 0.6, easyDays: 3 })] },
  examens: { semaines: [sem('nathan', { calm: [d(7), d(8), d(9), d(10)], keep: 0.6 }, 7)] },
  manquees: { semaines: [sem('hugo', { restart: 7 })] },
  'manque-hier': { semaines: [sem('marc', { redo: ['sm'] })] },
  'vacances-ski': { semaines: [sem('julie', { banned: [{ sport: 'run', from: d(5), until: d(12), gear: true }], off: [d(5), d(6)] }), sem('julie', { banned: [{ sport: 'run', from: d(5), until: d(12), gear: true }], off: [d(7), d(8), d(9), d(10), d(11), d(12)] }, 7)] },
  'plus-de-temps': { semaines: [{ monday: d(7), windows: jours([0, 1, 2, 3, 4, 5, 6], '08:00', '19:00', true)(7), fill: true, moreTime: true }] },
  stage: {
    semaines: [
      sem('thomas', { off: [d(12), d(13)], extra: [12, 13].map((x) => ({ date: d(x), sport: 'bike' as const, min: 240, title: 'Stage vélo' })) }, 7),
      sem('thomas', { off: [14, 15, 16, 17, 18, 19].map(d), extra: [14, 15, 16, 17, 18, 19].map((x) => ({ date: d(x), sport: 'bike' as const, min: 240, title: 'Stage vélo' })) }, 14),
      sem('thomas', { fill: true }, 21),
    ],
  },
  'moins-heures': { semaines: [sem('marc', { maxMin: 360 }), sem('marc', { maxMin: 360 }, 7)] },
  'dix-km': { semaines: [sem('julie', { extra: [{ date: d(6), sport: 'run', min: 60, title: '10 km', race: true, startTime: '10:00' }] })] },
  'velo-casse': { semaines: [sem('marc', { banned: [{ sport: 'bike', until: d(11), gear: true }] }), sem('marc', { banned: [{ sport: 'bike', until: d(11), gear: true }] }, 7)] },
  'nouvelles-dispos': { semaines: [{ monday: d(7), windows: [...jours([1, 2, 4], '18:00', '20:30')(7), ...jours([6], '09:00', '12:30')(7)], off: [d(10)] }] },
  'trois-sports': { semaines: [{ ...sem('julie', { want: { swim: 1 } }), windows: [...jours([1, 3], '18:00', '20:30')(0), ...jours([4], '18:00', '20:30', true)(0), ...jours([6], '09:00', '12:30')(0)] }] },
  'decale-tout': { semaines: [sem('hugo', { shift: 1 })] },
  'semaine-claire': { semaines: [sem('claire', { fill: true }, 7)] },
  'semaine-paul': { semaines: [sem('paul', { fill: true }, 7)] },
  'semaine-ines': { semaines: [sem('ines', { fill: true }, 7)] },
  'semaine-karim': { semaines: [sem('karim', { fill: true }, 7)] },
  'semaine-nathan': { semaines: [sem('nathan', { fill: true }, 7)] },
  'deux-semaines': { semaines: [sem('hugo', { fill: true }, 7), sem('hugo', { fill: true }, 14)] },
  'nage-midi': { semaines: [{ ...sem('claire', { want: { swim: 3 } }, 7), windows: [w(7, '12:00', '14:00', true)] }] },
  test: { semaines: [sem('ines', { tests: ['run'] })] },
  'saison-leo': { saison: {} },
  'saison-claire': { saison: {} },
  'saison-ines': { saison: { club: { swim: 0 } } },
  'saison-thomas': { saison: {} },
  'saison-julie': { saison: {} },
  'saison-nathan': { saison: {} },
  'saison-sophie': { saison: { banned: [{ sport: 'run', until: '2027-01-31' }] } },
  'saison-paul': { saison: { weeks: 12 } },
  'saison-emma': { saison: {} },
  'saison-hugo': { saison: {} },
  'saison-karim': { saison: {} },
  'saison-revue': { saison: { goals: but('marc', { g1: { date: '2027-06-13' } }), change: 'Ton 70.3 est avancé au 13 juin.' } },
  'saison-course': { saison: { goals: but('marc', {}, [{ id: 'g3', name: 'Semi-marathon', date: '2027-03-07', priority: 'C', targets: '' }]), change: 'Semi-marathon ajouté le 7 mars.' } },
};
