# Coach Tri – hub d'entraînement avec coach IA

Application mobile (Android / iPhone) pour centraliser son entraînement de triathlon,
vélo, course à pied ou natation, avec un coach IA (Claude) qui crée les séances en
autonomie autour des séances du club.

## Ce que fait la version 1

- **Calendrier** jour / semaine / mois. Les séances du club se saisissent à la main
  (avec répétition chaque semaine) et sont marquées 🔒 : le coach IA ne les touche jamais.
- **Profil** : poids, FTP, VMA, 400 m nage, disponibilités, volume max. Zones vélo et
  allures course calculées automatiquement.
- **Objectifs** avec date, priorité (A/B/C) et chronos visés.
- **Coach IA** :
  - « Créer mes séances » : propose des séances (vélo par défaut) pour la semaine,
    2 semaines ou 4 semaines, autour du club, de tes objectifs et de tes dernières
    séances. Tu valides avant que ça arrive dans le calendrier.
  - « Analyse & conseils » : analyse tes objectifs comme un coach et répond à tes questions.
- **Suivi** : séances faites / manquées, ressenti (1 à 10), points, niveaux et semaines parfaites.

Toutes les données restent sur le téléphone.

## L'essayer sur ton téléphone Android

1. Installe **Expo Go** depuis le Play Store.
2. Sur un ordinateur avec [Node.js](https://nodejs.org) (version LTS) installé :
   ```bash
   git clone https://github.com/albingaggione-cyber/app-sport2.git
   cd app-sport2
   npm install
   npx expo start
   ```
3. Un QR code s'affiche dans le terminal. Ouvre Expo Go sur le téléphone et scanne-le.
   Le téléphone et l'ordinateur doivent être sur le même Wi-Fi
   (sinon lance `npx expo start --tunnel`).

## Activer le coach IA (clé API Claude)

Le coach utilise l'API Claude, payante à l'usage (quelques centimes par demande).

1. Va sur [platform.claude.com](https://platform.claude.com), crée un compte et ajoute
   un peu de crédit (Billing).
2. Dans **API keys**, crée une clé (elle commence par `sk-ant-`).
3. Dans l'app : onglet **Profil** → **Coach IA – clé API** → colle la clé.

La clé est enregistrée chiffrée sur le téléphone. Elle n'est jamais dans le code ni sur GitHub.

## Pour plus tard

- Connexion Strava (Garmin Forerunner 255 + compteur Bryton) pour récupérer les séances réalisées.
- Health Connect, Whoop (récupération, sommeil) pour adapter les zones de fréquence cardiaque.
- Import du planning club (Epeak).

## Pour les développeurs

- Expo SDK 58, Expo Router (`src/app/`), TypeScript.
- Logique dans `src/lib/` : `store.tsx` (données locales), `coach.ts` (appels Claude),
  `points.ts` (points), `dates.ts`.
- Vérifier le code : `npx tsc --noEmit`.
