# Coach Tri – hub d'entraînement avec coach IA

Application mobile (Android / iPhone) pour centraliser son entraînement de triathlon,
vélo, course à pied ou natation, avec un coach IA (Claude) qui crée les séances en
autonomie autour des séances du club.

## Ce que fait l'app

- **Calendrier façon agenda** (thème sombre) : vues jour, semaine et mois avec grille horaire.
  Les séances du club ont un cadenas : le coach ne les touche pas.
- **Coach en chat** : tu lui parles comme à un coach. Il voit ton calendrier, tes objectifs
  et tes séances passées. Il peut lire une capture de ton planning Epeak, créer tes séances,
  les déplacer, analyser ta forme. Chaque changement arrive sous forme de carte : tu appliques
  ou tu refuses.
- **Moi** : FTP, VMA, 400 m, disponibilités, objectifs, zones calculées. L'accès au coach et les connexions
  (Intervals.icu, Epeak, Google Agenda) sont dans Réglages.
- **Vélo vers MyWhoosh** : les séances vélo structurées (blocs en % FTP) s'exportent en fichier `.zwo`,
  à importer sur workout.mywhoosh.com puis « Export to MyWhoosh ».
- **Un créneau = une séance** : une nouvelle séance sur un créneau déjà pris remplace l'ancienne.
- **Montre Garmin via Intervals.icu** : les activités arrivent toutes seules et valident les séances prévues ;
  les séances prévues (14 jours) repartent vers la montre et MyWhoosh. Connexion dans Réglages.
- **Forme** : condition (CTL), fatigue (ATL), fraîcheur (TSB), VFC, FC de repos, sommeil, charge par semaine, alertes.
- **Notifications** : 2 h après une séance sans activité reçue (Faire la synchro / Oui + distance / Non),
  et le soir vers 21 h si la récup est moyenne. Synchro en arrière-plan toutes les 30 min environ (selon Android).
- **Sommeil et VFC** : la durée de sommeil de la montre est ignorée par défaut ; VFC des nuits trop courtes marquée douteuse ;
  bouton « Valeur fausse » pour contester une nuit.
- **Fichiers pour le coach** : PDF, Excel (.xlsx), CSV ou texte (ex : planning de programmation).
- **Calendrier** : glisser à gauche ou à droite pour changer de jour, de semaine ou de mois.
- **Suivi** (dans Forme) : séances faites ou manquées, ressenti, régularité.
- **Textes qui suivent** : le coach écrit des repères vivants (`{w:95}`, `{allure:90}`, `{nage:+5}`, `{fc:z2}`, `{seance:id}`, `{objectif:id}`).
  L'app affiche la valeur du moment partout : une FTP ou une séance qui change, et tous les textes suivent.
- **Plan de saison** : le pourquoi du plan et de chaque bloc, les séances par sport, l'historique des révisions,
  et une alerte quand un objectif, un repère ou les coachs du club ont changé depuis.
- **« Je l'ai faite »** à tout moment, avec les km et la durée (la durée prévue si on ne la change pas).
- **Google Agenda** : Réglages > Google Agenda, choisir l'agenda du compte Google ; les séances y arrivent et suivent les changements.
- **Zones de fréquence cardiaque** : FC max et FC de repos (ou celle de la montre) dans Mes infos.
- **Renfo écran verrouillé** : son et vibration à chaque changement d'étape.
- **Compte** : on entre avec son e-mail (un numéro reçu par mail, sans mot de passe sauf pour l'admin) et, la première fois seulement, le code donné par
  le club. Avec l'accord de la personne, ses données et ses connexions Epeak et Intervals.icu la suivent d'un appareil à l'autre.
- **Cap du club** : un coach ou un dirigeant dit la direction de la période à l'IA, relit la directive et la publie ;
  le coach IA de chaque athlète s'oriente en partie dans ce sens, après sa santé, sa fatigue et sa course.
- **Espace admin** : codes, rôles, plafonds, état de l'app de chacun, retour à un enregistrement d'avant. Sans voir les données.
  Sur un ordinateur (`/compte/admin`), la liste reste à gauche. « À régler » réunit problèmes de connexion, synchro, plantages et refus du
  coach (journal de 30 jours dans `relay/comptes.js`) ; les remarques se cochent une fois faites.

Les données sont enregistrées sur l'appareil. Partent ailleurs seulement : ce que le coach IA doit lire (Claude, avec ton accord),
les séances prévues si tu connectes Intervals.icu ou Google Agenda, et une copie dans ton compte si tu actives l'enregistrement
(serveur Cloudflare en Europe, 14 jours de retour en arrière, effacée quand tu le demandes).

## Installer l'app sur Android (sans ordinateur)

À chaque mise à jour, GitHub fabrique l'application tout seul (environ 15 minutes).

1. Sur le téléphone, ouvre la page **Releases** du dépôt :
   https://github.com/albingaggione-cyber/app-sport2/releases (connecté à GitHub).
2. Télécharge le fichier `coach-tri-XX.apk` de la release la plus récente.
3. Ouvre-le. Android demande d'autoriser l'installation depuis ton navigateur : accepte.
4. Pour une mise à jour, refais pareil avec le nouvel APK : tes données sont conservées.

## Version testeurs (Android et iPhone)

- **Première ouverture** : un accueil en 5 étapes remplit le profil (toi, objectif, repères, semaine, connexions).
  Une valeur inconnue reste vide et devient un test pendant le calibrage. Une installation existante garde ses données.
- **iPhone** : pas d'app native sans compte Apple payant. On ouvre la **version web** (adresse Cloudflare du relais)
  dans Safari, puis Partager, « Sur l'écran d'accueil ». Limites : synchro à l'ouverture, pas de notifications, pas d'agenda.
- **Coach IA** : chaque testeur entre dans son compte (Réglages, « Mon compte »). Le relais (`relay/`) garde la clé
  Claude, vérifie le compte et le plafond du mois, et compte le coût par personne. Une clé `sk-ant-` marche toujours en direct.
- **Mise en ligne** (workflow « Version web et relais ») : secrets GitHub `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `ANTHROPIC_API_KEY`, `RELAY_CODES` (JSON `{"code": {"nom": "Paul", "plafond": 10}}`, plafond en dollars par mois).
  L'adresse du relais est dans `src/lib/coachAccess.ts` (`RELAY_URL`).
- **Comptes** : chaque code de `RELAY_CODES` devient un compte une seule fois. Ensuite, codes, plafonds, rôles et dépenses se
  gèrent dans l'app (Réglages > Espace admin) ; `RELAY_CODES` ne sert plus que de secours : un code nouveau à ton nom avec
  `"admin": true`, puis une mise en ligne, te rend l'accès. Un nom par code. Les comptes vivent dans un Durable Object
  Cloudflare (`relay/comptes.js`) : une branche sans ce fichier ne peut plus être mise en ligne.
- **Connexion par e-mail** : fermée tant que `MAIL_DE` (`relay/wrangler.toml`) et le secret GitHub `BREVO_API_KEY` ne sont pas
  remplis ; le code du club sert alors de connexion. `MAIL_DE` est une adresse d'un sous-domaine validé chez Brevo (lignes DNS TXT et
  CNAME). Le code du club s'arrête dès qu'un e-mail est sur le compte. La clé qui chiffre les connexions (`CLE_COMPTES`) est
  fabriquée une seule fois par le workflow et ne vit que chez Cloudflare : l'effacer oblige chacun à reconnecter Epeak et Intervals.icu.
- **Retours** : menu, « Une remarque, une idée ? ». Avec un compte, la remarque est gardée par le relais (prénom, version, date) ;
  l'admin les lit toutes sur le même écran. Sinon, partage du téléphone. **Sauvegarde** : Réglages, « Sauvegarde ».

## L'essayer avec Expo Go (pour développer)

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
3. Dans l'app : **Réglages** → **Mon compte** → colle la clé.

La clé est enregistrée chiffrée sur le téléphone. Elle n'est jamais dans le code ni sur GitHub.

## Pour plus tard

- Health Connect, Whoop (récupération, sommeil) pour adapter les zones de fréquence cardiaque.

## Pour les développeurs

- Expo SDK 58, Expo Router (`src/app/`), TypeScript.
- Logique dans `src/lib/` : `store.tsx` (données locales), `compte.tsx`, `compteApi.ts`, `connexions.ts` et `fusion.ts` (compte, connexions qui suivent, réunion de deux appareils),
  `coach.ts` et `cap.ts` (appels Claude), `moteur/` (mode Éco : le code fait les semaines et le plan, une petite IA oriente ; `controle.ts` relit chaque plan de saison sans dépendre de `saison.ts` qui le construit, `PROFILS=20000` devant les tests pour un grand passage), `intervals.ts` et `epeak.ts` (synchros), `dates.ts`. Le relais et les comptes sont dans `relay/`.
- Vérifier le code : `npx tsc --noEmit` puis `npm test`. Niveau attendu : `STANDARDS.md`.
