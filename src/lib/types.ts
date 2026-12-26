import type { Quality } from './moteur/regles';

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

/** Lieu d'une séance de renfo */
export type RenfoPlace = 'maison' | 'salle_club' | 'salle';

/** Un exo dans une séance de renfo guidée (les consignes viennent de la bibliothèque) */
export interface RenfoItem {
  /** id de l'exo dans la bibliothèque */
  ex: string;
  /** Effort en secondes (par côté pour un exo un côté puis l'autre) */
  sec?: number;
  /** Ou nombre de répétitions, en texte : « 12 », « 8 à 10 » (par côté si besoin) */
  reps?: string;
  /** Repos après l'exo, en secondes */
  restSec: number;
  /** Intensité visée, de 1 à 10 */
  rpe?: number;
  /** Rythme imposé par le coach, ex : « descente en 3 s » */
  tempo?: string;
  /** Version plus facile ou plus dure (décrite dans la bibliothèque) */
  variant?: 'facile' | 'dure';
  /** Charge, ex : « haltères de 8 kg » */
  load?: string;
  /** Remarque du coach pour cette séance */
  note?: string;
}

export interface RenfoBlock {
  /** Ex : « Échauffement », « Circuit » */
  name: string;
  rounds: number;
  /** Récupération entre deux tours (et avant le bloc suivant), en secondes */
  restRoundSec: number;
  items: RenfoItem[];
}

export const RENFO_FREE = { haut: 'haut du corps', jambes: 'jambes', gainage: 'gainage', complet: 'tout le corps' } as const;
export type RenfoFree = keyof typeof RENFO_FREE;

export interface RenfoPlan {
  place: RenfoPlace;
  blocks: RenfoBlock[];
}

/** Bilan d'une séance de renfo : faite avec le lecteur, ou faite ailleurs et déclarée */
export interface RenfoResult {
  /** Fin de la séance (ISO) */
  doneAt: string;
  /** Début de la séance (ISO) */
  startedAt: string;
  /** Temps passé dans la séance, pauses exclues, en minutes */
  activeMin: number;
  workDone: number;
  workTotal: number;
  /** Zones fatiguées, de la plus sollicitée à la moins sollicitée */
  fatigue: ('jambes' | 'haut' | 'gainage' | 'impacts')[];
  /** Charge estimée (échelle Intervals.icu) */
  load: number;
  /** Envoi à Intervals.icu : fait, inutile (activité de la montre déjà là) ou en échec */
  icu?: 'sent' | 'watch' | 'failed';
  /** Faite hors de l'app (vidéo, salle, club) et déclarée après coup ; sinon faite avec le lecteur */
  declared?: boolean;
  /** Ce qui a été fait, en clair, pour une séance déclarée (ex : « vidéo YouTube gainage ») */
  what?: string;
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
  /** Distance prévue en km (course, vélo, natation), si elle est connue */
  distanceKm?: number;
  /** Séance clé de la semaine (2 ou 3 au plus) : badge « Clé » dans le calendrier */
  key?: boolean;
  /** Facile, modérée ou dure (vide = inconnue, ex : séance club sans détail) */
  intensity?: Intensity;
  /** club = imposée par le club : le coach IA ne la modifie jamais */
  source: SessionSource;
  /** Séance du coach dans un sport du club : pourquoi pas un créneau du club (ex : « pas libre le lundi 19 h ») */
  whyNotClub?: string;
  status: SessionStatus;
  /** Ressenti après la séance, de 1 (très facile) à 10 (maximal) */
  rpe?: number;
  notes?: string;
  /** Séance vélo découpée en blocs (puissance en % FTP), exportable vers MyWhoosh */
  steps?: WorkoutStep[];
  /** Séance du club lue sur Epeak (id de l'événement) : mise à jour à chaque synchro */
  epeakId?: string;
  /** Contenu compris (séance du club), posé par le moteur le temps d'un calcul */
  reading?: ClubReading;
  /** Activité de la montre (Intervals.icu) liée à cette séance */
  activityId?: string;
  /** Validée automatiquement grâce à la montre */
  autoDone?: boolean;
  /** Distance ou durée notée à la main quand la séance est faite sans montre, ex : « 4000 m » */
  manualDistance?: string;
  /** Valeurs d'avant la validation à la main, pour pouvoir l'annuler */
  before?: { durationMin: number; manualDistance?: string };
  /** Séance de renfo guidée : exos de la bibliothèque, tours, temps */
  renfo?: RenfoPlan;
  /** Renfo libre : l'athlète choisit ses exercices, le coach ne donne que le créneau et la partie du corps */
  libre?: RenfoFree;
  /** Bilan de la séance de renfo guidée */
  renfoResult?: RenfoResult;
}

/** Ce que gèrent les coachs du club : le coach IA ne programme aucune séance dans ces sports */
export interface ClubCoaching {
  sports: Sport[];
  /** Les coachs, en clair, ex : « Julien (natation), Marc (entraîneur principal) » */
  coaches: string;
}

/** À quoi l'athlète a accès pour le renfo (réglages par personne) */
export interface RenfoSettings {
  /** Salle de muscu du club, non encadrée */
  clubGym: boolean;
  /** Jour du créneau, 1 = lundi … 7 = dimanche */
  clubGymDay: number;
  clubGymFrom: string;
  clubGymTo: string;
  /** Salle de muscu hors club */
  outsideGym: boolean;
  /** Jours possibles, 1 = lundi … 7 = dimanche */
  outsideGymDays: number[];
  /** Matériel à la maison */
  homeEquip: string[];
  /** CrossFit du club une fois par mois (encadré, contenu inconnu) */
  clubCrossfit: boolean;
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
  /** Dernière lecture réussie des séances du club sur Epeak (ISO) */
  epeakLastSync?: string;
  /** Envoyer les séances prévues vers Intervals.icu (montre Garmin, MyWhoosh) */
  pushPlanned: boolean;
  /** Séances déjà envoyées (id de séance), pour supprimer celles qui disparaissent */
  pushed: string[];
  /** Séances vélo envoyées mais dont Intervals.icu n'a pas lu les blocs (MyWhoosh les recevrait vides) */
  pushIssues?: string[];
  /** Activités de la montre dont l'athlète a supprimé la séance : elles ne reviennent pas au calendrier */
  ignoredActivities?: string[];
  /** Historique long (6 mois) déjà récupéré une fois */
  historyLoaded?: boolean;
  /** Utiliser la durée de sommeil de la montre (souvent fausse sur certaines montres) */
  useWatchSleep: boolean;
  /** Notifications : séance sans activité, rappel sommeil le soir */
  notifications: boolean;
  /** Réglages fins (écran Réglages) ; absents = valeurs par défaut */
  /** Question « faite ? » après une séance sans activité (défaut : oui) */
  checkNotif?: boolean;
  /** Délai de la question « faite ? » après la fin de la séance, en heures (défaut : 2) */
  checkDelayH?: number;
  /** Notification du soir vers 21 h (défaut : oui) */
  eveningNotif?: boolean;
  /** Heures de silence : de quietFrom h à quietTo h (défaut : 23 h - 6 h) */
  quietFrom?: number;
  quietTo?: number;
  /** Sommeil détecté sous ce seuil (heures) : VFC de la nuit jugée douteuse (défaut : 4) */
  doubtfulSleepH?: number;
}

export interface Profile {
  name: string;
  weightKg: number;
  ftpW: number;
  vmaKmh: number;
  /** Temps au 400 m nage, format m:ss */
  swim400: string;
  /** Fréquence cardiaque max (bpm), pour les zones FC */
  hrMax?: number;
  /** FC de repos (bpm) ; sinon celle de la montre */
  hrRest?: number;
  category: string;
  /** Groupe de niveau au club (ex : « Rouge ») : les séances du club ont souvent une variante par groupe */
  clubGroup?: string;
  /** Année de naissance (âge pour le coach) */
  birthYear?: number;
  /** Pour accorder les textes du coach et ses repères */
  sex?: 'F' | 'M';
  /** Home trainer qui reçoit les séances vélo par Intervals.icu (absent = MyWhoosh) */
  trainer?: Trainer;
  /** Heures d'entraînement max par semaine (toutes séances) */
  weeklyHoursMax: number;
  /** Disponibilités en texte libre, ex : "mardi soir 1h, samedi matin 3h" */
  availability: string;
  /** Matériel, contraintes, blessures… */
  notes: string;
}

export type Trainer = 'mywhoosh' | 'zwift' | 'autre' | 'aucun';

export type GoalPriority = 'A' | 'B' | 'C';

export interface Goal {
  id: string;
  name: string;
  date: string;
  priority: GoalPriority;
  /** Objectifs chiffrés, ex : "400 m nage < 5'20, 3000 m < 10'00" */
  targets: string;
}

/** Phase d'un bloc du plan de saison */
export type Phase = 'calibrage' | 'foncier' | 'developpement' | 'specifique' | 'affutage' | 'competition' | 'transition';

/** Un bloc du plan de saison (en général 3 à 6 semaines, du lundi au dimanche) */
export interface SeasonBlock {
  id: string;
  /** Premier jour (lundi), AAAA-MM-JJ */
  start: string;
  /** Dernier jour (dimanche), AAAA-MM-JJ */
  end: string;
  phase: Phase;
  /** Titre court, ex : « Développement VMA et vitesse en natation » */
  title: string;
  /** Ce qu'on accentue dans ce bloc, sport par sport */
  focus: string;
  /** Volume visé, en heures par semaine (indicatif) */
  hours?: number;
  /** Lundis des semaines de décharge dans ce bloc */
  easyWeeks?: string[];
  /** Bilan écrit par le coach à la fin du bloc */
  review?: string;
  /** Pourquoi ce bloc, à ce moment, sur cette durée (le raisonnement du coach) */
  why?: string;
  /** Séances par semaine et par sport : celles du club et celles du coach */
  split?: SeasonSplit[];
}

/** Répartition d'un bloc pour un sport : séances par semaine */
export interface SeasonSplit {
  sport: Sport;
  club: number;
  coach: number;
  /** Pourquoi des séances du coach dans un sport géré par le club */
  whyNotClub?: string;
}

/** Une révision du plan de saison : ce qui a changé et pourquoi */
export interface SeasonChange {
  /** AAAA-MM-JJ */
  date: string;
  text: string;
}

/** Les repères sur lesquels le plan a été écrit : s'ils changent, le plan est signalé à revoir */
export interface SeasonBasis {
  ftpW: number;
  vmaKmh: number;
  swim400: string;
  /** Objectifs au moment du plan : id → « nom|date|priorité » */
  goals: Record<string, string>;
  /** Sports gérés par le club au moment du plan */
  clubSports: Sport[];
}

export interface SeasonPlan {
  /** provisoire = pas assez de données ; calibrage = 2 semaines de tests en cours ; calibre = plan fiable */
  status: 'provisoire' | 'calibrage' | 'calibre';
  /** Début des 2 semaines de calibrage */
  calibrationStart?: string;
  /** La logique du plan en quelques phrases */
  summary: string;
  /** Pourquoi ce plan : ce que mesure l'échéance, l'écart, l'ordre des blocs */
  why?: string;
  blocks: SeasonBlock[];
  updatedAt: string;
  /** Révisions successives, la plus récente en dernier */
  changes?: SeasonChange[];
  /** Repères au moment où le plan a été écrit */
  basis?: SeasonBasis;
}

/** Créneau du club (Epeak), sans contenu : Epeak ne le donne que pour les séances cochées */
export interface ClubSlot {
  eventId?: string;
  date: string;
  startTime: string;
  durationMin: number;
  sport: Sport;
  title: string;
  /** Déjà coché par l'athlète (donc déjà dans son calendrier) */
  mine?: boolean;
  /** Il a répondu qu'il n'y va pas */
  declined?: boolean;
  /** Séance type non encadrée : l'heure affichée ne compte pas, il la fait quand il veut dans la journée */
  free?: boolean;
  /** Contenu, lisible dès qu'il a répondu quelque chose sur Epeak, même « intéressé » ou « non » */
  description?: string;
  reading?: ClubReading;
  /** Créneau habituel de la semaine type, pas lu sur Epeak : le coach peut l'ajouter au calendrier, rien n'est à cocher */
  usual?: boolean;
}

/** Un créneau habituel du club, chaque semaine */
export interface CreneauClub {
  /** 1 = lundi, 7 = dimanche */
  jour: number;
  debut: string;
  fin: string;
  sport: Sport;
  lieu: string;
}
export interface SemaineClub {
  creneaux: CreneauClub[];
  /** Vacances, piscine fermée… ; sans sport, tout le club */
  fermetures: { debut: string; fin: string; sport?: Sport }[];
}

/** Ce qu'une séance du club fait travailler, compris par la petite IA dans le texte du coach */
export interface ClubReading {
  /** Absents : le texte ne permet pas de le dire */
  quality?: Quality;
  intensity?: Intensity;
  /** Le cœur de la séance pour son groupe, en quelques mots */
  main?: string;
}

/** Ce que demande un cap du club, compris par la petite IA : intensité basse, sports en avant ou en retrait, travail à privilégier */
export interface CapReading {
  easy: Sport[];
  more: Sport[];
  less: Sport[];
  work: Quality[];
  /** Une consigne que le code ne sait pas appliquer : l'athlète le sait */
  other?: boolean;
}

/** Planning du club lu sur Epeak, pour le coach IA */
export interface ClubPlanning {
  /** Tous les créneaux des 3 prochaines semaines ; absent = accès au planning complet pas encore accordé */
  slots?: ClubSlot[];
  /** Séances cochées des 5 dernières semaines, avec leur contenu : le style du club */
  past: { eventId: string; date: string; sport: Sport; title: string; description: string; reading?: ClubReading }[];
}

export interface AppData {
  clubPlanning?: ClubPlanning;
  /** Séances du club déjà comprises, rangées par contenu : chaque texte n'est lu qu'une fois */
  clubReadings?: Record<string, ClubReading>;
  /** Accueil fait (absent sur une installation d'avant l'accueil : considéré comme fait) */
  onboarded?: boolean;
  /** Accord pour envoyer ses données au coach IA (Claude) ; absent = accord donné avant l'écran d'accord */
  aiConsent?: boolean;
  /** Semaine du calendrier en liste ou en grille horaire (le dernier choix est gardé) */
  calendarView?: 'list' | 'grid';
  /** Aides affichées seulement tant qu'elles n'ont pas servi (ex : « forme-fiches ») */
  hintsSeen?: string[];
  sessions: Session[];
  profile: Profile;
  goals: Goal[];
  activities: Activity[];
  wellness: Wellness[];
  sync: Sync;
  /** Nuits contestées : VFC, FC de repos et sommeil ignorés ce jour-là (AAAA-MM-JJ) */
  ignoredNights: string[];
  /** Plan de saison : les grandes phases jusqu'aux échéances */
  season?: SeasonPlan;
  /** Ce que le coach retient d'une conversation à l'autre (blessure, préférence, décision…) */
  coachMemory?: string[];
  /** Réglages du renfo : salles, matériel ; absents = à la maison sans matériel */
  renfoSettings?: RenfoSettings;
  clubCoaching?: ClubCoaching;
  /** Consignes permanentes (médecin, kiné, contraintes) : relues à chaque message, le coach ne peut pas les retirer */
  coachRules?: string[];
  /** Gênes déjà traitées par le grand coach, suivies quelques jours pour épargner la zone (moteur/faits.ts) */
  genes?: Gene[];
  /** Modèle du coach IA (absent = Opus 5.5) */
  coachModel?: CoachModelChoice;
  /** Mode Éco, à part : un appareil resté sur une version d'avant garde le modèle ci-dessus */
  coachEco?: boolean;
  /** Envoi des séances vers l'agenda du téléphone (Google Agenda) */
  phoneCalendar?: PhoneCalendar;
  /** Compte où ces données sont enregistrées (absent = seulement sur cet appareil) */
  compte?: LienCompte;
  /** Directives des coachs du club, relues à chaque ouverture (compte.tsx) */
  capClub?: Cap[];
  /** Semaine type du club changée depuis l'espace admin ; absente = celle de l'app (semaineClub.ts) */
  semaineClub?: SemaineClub;
  /** Caps du club déjà lus, par texte */
  capReadings?: Record<string, CapReading>;
}

/** Une gêne dont l'athlète a parlé */
export interface Gene {
  /** La zone : « cuisse », « epaule »… */
  id: string;
  /** Premier jour où il en a parlé, AAAA-MM-JJ */
  depuis: string;
  /** Dernière réponse du grand coach sur cette gêne */
  vu: string;
  /** Dernier jour où il a répondu « rien de nouveau » */
  ok?: string;
  /** Signe sérieux ou avis d'un soignant : jamais au code */
  grave?: boolean;
}

export interface LienCompte {
  /** La personne, pas son code : un code remplacé garde le lien */
  id: string;
  /** Dernière version du compte reçue ou envoyée par cet appareil */
  version: number;
}

/** Une directive de période publiée par un coach du club */
export interface Cap {
  id: number;
  auteur: string;
  texte: string;
  /** AAAA-MM-JJ */
  debut: string;
  fin: string;
  /** ISO */
  publie: string;
}

export interface PhoneCalendar {
  calendarId: string;
  /** Nom affiché, ex : « prenom@gmail.com » */
  calendarName: string;
  /** Séance → événement créé par l'app */
  events: Record<string, string>;
  /** Séance → empreinte au dernier envoi (pour ne renvoyer que ce qui change) */
  hashes?: Record<string, string>;
  lastSync?: string;
}

export type CoachModelKey = 'opus' | 'sonnet' | 'haiku';
/** « auto » : Sonnet pour les échanges courants, Opus pour planifier, faire un bilan ou lire une capture */
export type CoachModelChoice = CoachModelKey | 'auto';
/** Réglage de l'athlète. « eco » : le code fait les semaines et les plans (lib/moteur), l'IA oriente ; le reste comme « auto » */
export type CoachMode = CoachModelChoice | 'eco';
