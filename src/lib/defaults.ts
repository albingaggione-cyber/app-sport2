import { AppData } from './types';

// Données de départ : le profil d'Albin. Tout est modifiable dans l'onglet Profil.
export const DEFAULT_DATA: AppData = {
  activities: [],
  wellness: [],
  sync: { pushPlanned: true, pushed: [], useWatchSleep: false, notifications: true },
  ignoredNights: [],
  profile: {
    name: 'Albin',
    weightKg: 74,
    ftpW: 280,
    vmaKmh: 18.25,
    swim400: '5:20',
    category: 'Junior, triathlon (vise le haut niveau)',
    weeklyHoursMax: 12,
    availability: '',
    notes:
      'Club : planning sur Epeak. Montre Garmin Forerunner 255 (natation, course, un peu vélo), compteur vélo Bryton.',
  },
  goals: [
    {
      id: 'goal-class-tri',
      name: 'Test Class Tri',
      date: '2027-02-06',
      priority: 'A',
      targets: "400 m nage en moins de 5'20 ; 3000 m course en moins de 10'00",
    },
    {
      id: 'goal-half-final',
      name: '½ finale régionale – Championnat de France junior S (date à confirmer)',
      date: '2027-05-29',
      priority: 'A',
      targets: 'Se qualifier pour le Championnat de France junior distance S',
    },
  ],
  sessions: [],
};
