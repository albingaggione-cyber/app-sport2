# Product

<!-- impeccable:product-schema 1 -->

> Rédigé le 22/12/2026 à partir du dépôt et des échanges du projet.

## Platform

adaptive

<!-- Une base Expo / React Native. Android : app native (APK). iPhone : version web installée sur l'écran d'accueil pendant le test, app native plus tard si un compte Apple est pris. -->

## Users

- **Utilisateur principal (choix d'Albin, 22/12/2026) : le triathlète licencié d'Angers Triathlon.** Il a une course en vue et une vie à côté. Il suit les séances du club quand il le peut, et cherche quoi faire le reste du temps selon son niveau et ses disponibilités. **Certains ne peuvent pas venir sur les créneaux du club : l'app est faite pour eux aussi.** Ce n'est pas un sportif de très haut niveau qui ne manque aucune séance. Il ouvre l'app sur son téléphone, souvent juste avant ou après une séance.
- **Premier utilisateur : Albin**, jeune compétiteur qui vise le haut niveau. L'app est née de son besoin et il teste chaque version.
- **Testeurs actuels** : quelques membres du club, sur Android et iPhone, équipés Garmin. Ils passent avant les licenciés.
- **Coachs et dirigeants du club** : ils donnent à l'IA le cap de la période, en langage courant ; ils voient des totaux, jamais les données d'un athlète.
- **Admin (Albin)** : codes, rôles, plafonds et dépannage à distance, sans lire les données de quelqu'un.
- **Secondaire, plus tard** : le sportif sans club ni coach (triathlon, vélo, course, natation). C'était dans l'idée de départ.
- Les niveaux vont de « Je découvre le triathlon » à « Vise le haut niveau », du XS à l'XL. Ne pas supposer un compétiteur, un âge ou un sexe.

## Product Purpose

Aider les gens du club à atteindre leurs objectifs : découvrir la personne, puis lui proposer un plan de saison vers une date précise, avec des séances placées sur ses disponibilités, en plus de celles du club.

Un seul endroit pour savoir quoi faire aujourd'hui, pourquoi, et si ça avance vers la course visée. L'app réunit les séances du club, celles créées par le coach IA et ce que la montre a vraiment enregistré, puis adapte la suite.

Réussite (validée par Albin, 22/12/2026) : l'athlète fait la bonne dose d'entraînement, club compris, il sait pourquoi, et il arrive à son échéance en progrès et en état de courir. Quatre niveaux, du plus rapide au plus lent à juger :

| Niveau | Réussi si | Échec si |
| --- | --- | --- |
| **Le jour** | En ouvrant l'app, il sait quoi faire et à quelle intensité ; il peut dire à quoi sert une séance clé. | Il retourne sur Epeak ou dans un autre planning pour savoir ; il exécute sans comprendre. |
| **La semaine** | Club et hors club forment une seule charge : les séances dures ne se collent pas, le facile reste facile. | Le coach ajoute une séance dure à côté d'une séance dure du club ; la charge monte trop vite. |
| **L'imprévu** | Une séance manquée, une fatigue ou un examen réorganise la suite ; on garde les séances clés et on ne rattrape pas tout. | La séance manquée laisse un trou, s'empile sur les jours suivants ou culpabilise. |
| **La saison** | L'écart à l'objectif se réduit entre deux tests, sans blessure ni fatigue installée ; un objectif hors de portée est dit tôt. | Beaucoup de séances cochées, mais des repères qui stagnent ou une forme qui se dégrade. |

Condition commune : les coachs du club restent la référence dans leurs sports. Si l'app détourne du club un athlète qui pouvait y aller, c'est un échec, même s'il progresse. S'il ne peut pas venir sur ces créneaux, l'aider à s'entraîner autrement est une réussite.

Ne prouvent pas la réussite : le temps passé dans l'app, le nombre de messages au coach, 100 % de séances faites (sauter une séance peut être la bonne décision), ni un résultat de course isolé.

Limite de mesure : les données d'un athlète ne sont lues par personne, même enregistrées dans son compte. L'app peut montrer ces signes à l'athlète (séances faites, charge, fraîcheur, écart à l'objectif) ; au niveau du club, seuls les retours des utilisateurs les donnent.

## Positioning

Partage des rôles, décrit par Albin le 22/12/2026 :

| Les coachs du club | L'app |
| --- | --- |
| Préparent les séances et les cycles du groupe, les publient sur Epeak | Lit ces séances et construit autour |
| Encadrent sur place, conseillent, apportent le contact humain | Ne prétend pas remplacer ce contact |
| N'ont pas pour mission de faire un plan de saison par personne ni un suivi individuel | Fait le plan de saison vers la date visée, le suivi individuel et les séances hors créneaux du club |

Ne jamais présenter la troisième ligne comme un manque des coachs : ce n'est pas leur mission.

Le coach IA est un **coach adjoint du club**, pas un remplaçant. Il construit autour des séances du club, qu'il ne modifie pas ; dans les sports gérés par le club, les séances du club passent d'abord, et il en ajoute seulement s'il en manque : créneau impossible, ou besoin de plus de séances que les créneaux possibles (5 nages utiles, 4 au club : il en ajoute une). C'est une priorité, pas une interdiction. Ses séances sont dans le style des séances récentes du club, dosées selon les autres séances du sport et ramenées à son niveau (la séance publiée vaut pour les meilleures lignes). Un générateur de plans générique ne connaît ni ces séances, ni ces coachs.

**Le cap du club** sert à ne jamais se contredire : un coach dit ce qu'on accentue et jusqu'à quand, le coach IA oriente chaque athlète en partie dans ce sens. Passent avant : sa santé, sa fatigue, ses consignes, puis sa course et ses disponibilités. S'il s'en écarte, il dit pourquoi sans contredire le coach. Une directive a toujours une fin. En mode Éco, le code lit le cap une fois et l'applique lui-même aux semaines et au plan de saison ; ce qu'il ne sait pas traduire, il le dit.

## Operating Context

- **Epeak** : planning du club. L'athlète connecte son compte ; le contenu n'est lisible que pour les séances auxquelles il a répondu. Une capture ou un fichier (PDF, Excel, CSV) lu par le coach sert de secours.
- **Intervals.icu** : passerelle avec la montre et le home trainer. Les activités arrivent, les séances prévues repartent (montre, MyWhoosh, Zwift).
- **Google Agenda** (Android seulement) : l'app y écrit les séances, marquées « Club » ou « Hors club ». Un déplacement dans Google ne revient pas dans l'app.
- **Moments d'usage** : regarder la semaine, discuter avec le coach, suivre un renfo guidé téléphone posé et écran verrouillé, valider une séance, lire sa forme.

## Capabilities and Constraints

Ce que fait l'app :
- Calendrier jour, semaine, mois ; séances du club verrouillées.
- Coach en chat : diagnostic avant plan, puis changements proposés sous forme de carte que l'athlète applique ou refuse.
- Plan de saison avec le pourquoi du plan et de chaque bloc.
- Forme : condition, fatigue, fraîcheur, sommeil, VFC, volume, charge.
- Renfo guidé, avec fiches d'exercices.
- Accueil en étapes ; toute valeur inconnue peut rester vide et devient un test.

Contraintes à préserver :
- **Rien ne change sans l'accord de l'athlète.** Le coach propose. Si une activité de la montre contredit une saisie, l'athlète doit choisir laquelle garder (décidé, écran pas encore codé).
- **Une information changée l'est partout.** Les textes utilisent des repères vivants (`{w:95}`, `{seance:id}`…).
- **Données de santé.** Elles restent sur le téléphone, sauf ce qui part au coach IA après accord explicite, ce qui passe par les services connectés et, si la personne l'active, la copie dans son compte (serveur en Europe). Deux accords séparés, éteints par défaut, retirables. Sans eux, l'app marche.
- **Coût de l'IA.** Chaque message coûte : code personnel et plafond mensuel par personne, via le relais. L'utilisateur ne choisit pas de modèle : un seul coach (le code, plus une petite IA), un budget doublé le premier mois, et le relais qui tient la règle (`COACH_UNIQUE` dans `relay/wrangler.toml`, éteint tant qu'Albin ne l'a pas essayé). Le choix reste à l'admin, et à qui paie avec sa propre clé.
- **Version web (iPhone)** : pas de notifications, pas d'agenda, synchro à l'ouverture seulement. Ne jamais promettre ces fonctions à l'écran sur iPhone.
- **Pas un avis médical.** Une douleur qui dure : réduire, et voir un médecin ou un kiné.
- Développement : Expo SDK 58, Expo Router, TypeScript. Règles dans `AGENTS.md`.

Vocabulaire : séance, coach, coachs du club, plan de saison, bloc, renfo, Forme, condition / fatigue / fraîcheur, FTP, VMA, 400 m nage, zones, « Je l'ai faite ».

Ouverture au club : visée dès janvier 2027 si le club est d'accord, sinon d'ici mars (Albin, 22/12/2026). La plupart des utilisateurs seront majeurs, mais des 15-17 ans sont possibles : l'accord et les conseils doivent en tenir compte.

Pas encore décidé : qui paie l'IA pour les licenciés, app iPhone native, publication sur les stores, responsable officiel des données (le club est recommandé), ouverture hors du club.

## Brand Commitments

- Nom : **AT coach** (« Coach Tri » est l'ancien nom, encore présent dans le README et les identifiants techniques).
- Identité d'Angers Triathlon. Le système visuel en place est décrit dans `DESIGN.md`.
- Police officielle du club : Hartwell Alt, payante, pas encore obtenue. Archivo (étroit, italique) la remplace pour les titres.
- Voix : français, tutoiement, phrases courtes, sans jargon technique. Factuelle et franche : le coach ne flatte pas et dit quand un objectif est hors de portée.
- Peu de texte à l'écran, sauf le pourquoi du plan de saison, à ne pas sacrifier.
- Albin ne veut pas d'un rendu « fait par une IA ».

## Evidence on Hand

- L'app elle-même : `src/app/`, icônes dans `assets/`.
- Banc d'essai du coach : `scripts/eval-coach/results.md`, sur la branche de la PR 7.
- Absents, à ne pas inventer : témoignages, nombre d'utilisateurs, progrès mesurés, logo vectoriel du club, approbation officielle du club ou d'un service connecté.

## Product Principles

1. **En harmonie avec les coachs du club, jamais à leur place** (principe posé par Albin). Aucun écran ni texte ne présente l'IA comme une alternative à eux, ne la compare à eux ou ne juge leurs séances. L'app complète ce qu'ils donnent et renvoie vers eux dans leurs sports.
2. **Chaque séance a une raison**, reliée à un objectif, et l'app sait la dire.
3. **L'athlète décide.** On propose, on montre l'écart, on n'écrase jamais en silence.
4. **De la marge, pas de culpabilité.** Manquer une séance est normal : le plan s'adapte, l'écran ne juge pas.
5. **Une valeur inconnue est un état normal.** On la laisse vide ou on la marque estimée, on ne l'invente pas.
6. **La réponse avant l'explication.** L'écran dit quoi faire ; le détail se déplie.

## Accessibility & Inclusion

- Aucune norme officielle choisie.
- Déjà en place dans `DESIGN.md` : zones tactiles de 44 px minimum, rôle et libellé sur les éléments touchables.
- Usage en plein effort ou téléphone posé à distance (renfo) : l'information du moment doit se lire d'un coup d'œil, et le son et la vibration doublent l'écran.
- Non traité dans le code : réglage « réduire les animations ». Non vérifié : affichage avec une grande taille de texte.
