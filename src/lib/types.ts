export type Sport = 'swim' | 'bike' | 'run' | 'strength' | 'other';

export type SessionSource = 'club' | 'ai' | 'perso';

export type SessionStatus = 'planned' | 'done' | 'missed';

/** Intensité de la séance, indiquée par le coach (ou à la main) : sert à la notif du soir */
export type Intensity = 'easy' | 'moderate' | 'hard';

/** Un bloc d'une séance vélo structurée (pour l'export MyWhoosh) */
export interface WorkoutStep {
  /** Durée du bloc en minutes */
  min: number;
  /** Puissance cible en % de FTP (début du bloc si rampe) */
  pct: number;
  /** Puissance en fin de bloc, en % de FTP, pour une rampe (échauffement, retour au calme) */
  pctEnd?: number;
  /** Cadence cible en rpm (tours de pédale par minute) */
  cadence?: number;
  /** Texte affiché pendant le bloc, ex : "Seuil 1/3" */
  label?: string;
}

export interface Session {
  id: string;
  /** Jour de la séance, format AAAA-MM-JJ (heure locale) */
  date: string;
  /** Heure de début, format HH:MM, vide si non précisée */
  startTime: string;
  sport: Sport;
  title: string;
  /** Thème ou contenu détaillé de la séance */
  description: string;
  durationMin: number;
  /** Facile, modérée ou dure (vide = inconnue, ex : séance club sans détail) */
  intensity?: Intensity;
  /** club = imposée par le club : le coach IA ne la modifie jamais */
  source: SessionSource;
  status: SessionStatus;
  /** Ressenti après la séance, de 1 (très facile) à 10 (maximal) */
  rpe?: number;
  notes?: string;
  /** Séance vélo découpée en blocs (puissance en % FTP), exportable vers MyWhoosh */
  steps?: WorkoutStep[];
  /** Activité de la montre (Intervals.icu) liée à cette séance */
  activityId?: string;
  /** Validée automatiquement grâce à la montre */
  autoDone?: boolean;
  /** Distance ou durée notée à la main quand la séance est faite sans montre, ex : « 4000 m » */
  manualDistance?: string;
}

/** Une activité enregistrée par la montre, récupérée via Intervals.icu */
export interface Activity {
  id: string;
  date: string;
  startTime: string;
  sport: Sport;
  name: string;
  durationMin: number;
  distanceKm?: number;
  avgHr?: number;
  avgW?: number;
  /** Puissance normalisée */
  np?: number;
  /** Charge d'entraînement (Intervals.icu) */
  load?: number;
  /** Allure moyenne en s/km (course) ou s/100 m (natation) */
  paceSec?: number;
}

/** Une journée de forme (Intervals.icu) */
export interface Wellness {
  date: string;
  /** Condition (forme de fond, charge chronique) */
  ctl?: number;
  /** Fatigue (charge aiguë) */
  atl?: number;
  rampRate?: number;
  restingHr?: number;
  hrv?: number;
  sleepH?: number;
}

export interface Sync {
  /** Dernière synchronisation réussie (ISO) */
  lastSync?: string;
  /** Envoyer les séances prévues vers Intervals.icu (montre Garmin, MyWhoosh) */
  pushPlanned: boolean;
  /** Séances déjà envoyées (id de séance), pour supprimer celles qui disparaissent */
  pushed: string[];
  /** Séances vélo envoyées mais dont Intervals.icu n'a pas lu les blocs (MyWhoosh les recevrait vides) */
  pushIssues?: string[];
  /** Historique long (6 mois) déjà récupéré une fois */
  historyLoaded?: boolean;
  /** Utiliser la durée de sommeil de la montre (souvent fausse sur certaines montres) */
  useWatchSleep: boolean;
  /** Notifications : séance sans activité, rappel sommeil le soir */
  notifications: boolean;
}

export interface Profile {
  name: string;
  weightKg: number;
  ftpW: number;
  vmaKmh: number;
  /** Temps au 400 m nage, format m:ss */
  swim400: string;
  category: string;
  /** Heures d'entraînement max par semaine (toutes séances) */
  weeklyHoursMax: number;
  /** Disponibilités en texte libre, ex : "mardi soir 1h, samedi matin 3h" */
  availability: string;
  /** Matériel, contraintes, blessures… */
  notes: string;
}

export type GoalPriority = 'A' | 'B' | 'C';

export interface Goal {
  id: string;
  name: string;
  date: string;
  priority: GoalPriority;
  /** Objectifs chiffrés, ex : "400 m nage < 5'20, 3000 m < 10'00" */
  targets: string;
}

export interface AppData {
  sessions: Session[];
  profile: Profile;
  goals: Goal[];
  activities: Activity[];
  wellness: Wellness[];
  sync: Sync;
  /** Nuits contestées : VFC, FC de repos et sommeil ignorés ce jour-là (AAAA-MM-JJ) */
  ignoredNights: string[];
}
