import { AppData } from './types';

// Données de départ d'une installation neuve : tout est vide, l'accueil (écran /accueil) remplit le profil.
export const DEFAULT_DATA: AppData = {
  onboarded: false,
  activities: [],
  wellness: [],
  sync: { pushPlanned: true, pushed: [], useWatchSleep: false, notifications: true },
  ignoredNights: [],
  profile: {
    name: '',
    weightKg: 0,
    ftpW: 0,
    vmaKmh: 0,
    swim400: '',
    category: '',
    weeklyHoursMax: 0,
    availability: '',
    notes: '',
  },
  goals: [],
  sessions: [],
};
