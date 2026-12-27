---
name: AT coach
description: Système visuel d'AT coach, l'app de coaching triathlon d'Angers Triathlon. À lire avant toute modification d'interface.
source-of-truth: src/components/ui.tsx (COLORS, FONT_TITLE, composants). Ce fichier décrit ; en cas d'écart, le code fait foi et ce fichier doit être corrigé.
format: inspiré de awesome-design-md (VoltAgent), adapté à une app mobile React Native.
---

# AT coach — DESIGN.md

## Intention

Style « Le Relief », choisi par Albin le 24/12/2026 : la nuit marine d'Angers Triathlon, de vraies photos de sport,
de grands titres penchés, et l'effort de la séance dessiné comme une montagne. Haut de gamme mais vivant, esprit club.
Un écran répond à une question (« qu'est-ce que je fais aujourd'hui ? ») et un seul bloc domine.

## Couleurs (thème sombre unique, `userInterfaceStyle: dark`)

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `bg` | `#0A1130` | fond des écrans |
| `card` / `cardAlt` | `#141F4B` / `#22306A` | encadrés / segment actif, cases |
| `text` / `textSoft` | `#F7F9FF` / `#DDE2F2` | texte principal / corps de texte |
| `muted` / `faint` | `#B4BEE3` / `#A3AED6` | seconde ligne / indications (4,5:1 au moins) |
| `border` / `line` | `#5665A6` / `#26346E` | contours / traits fins entre les lignes |
| `action` / `onAction` | `#F7F9FF` / `#101A42` | bouton principal, choix sélectionné |
| `accent` / `onAccent` | `#FF6B1A` / `#14100C` | orange : aujourd'hui, séance clé, effort dur, ajouter, envoyer |
| `accentText` | `#FF9152` | texte orange sur le marine |
| `bar` / `halo` | `#4A5FB4` / `#3550B8` | barres des graphiques / lueur derrière un titre |
| `danger` / `success` / `info` | `#FF5A5F` / `#5BE08A` / `#4CC9F0` | états |

Règles :
- Un seul grand aplat orange dans l'app : l'affiche de l'objectif. Partout ailleurs, l'orange est une touche.
- Le bouton principal est blanc et penché, un seul par écran ; les autres sont des contours.
- Un sport se reconnaît à sa forme (`SportBadge`), pas à une pastille seule.
- Pas de nouvelle couleur hors de `COLORS`.

## Typographie

- Titres et grands chiffres : **ArchivoTitre** (`Big`, `FONT_TITLE`), Archivo italique, noir, étroit, licence OFL, dans
  `assets/fonts`. Pas de majuscules forcées. Police du club = Hartwell Alt, payante, pas encore obtenue.
- `fitTitle` choisit la taille pour ne jamais couper un mot, `glue` garde « 3 × 8 min » d'un seul tenant.
- Texte : police système, 16 pour lire, 14 pour la seconde ligne, 13 au minimum sur les écrans principaux.

| Rôle | Taille |
| --- | --- |
| Titre d'écran sur photo | 50 à 78, selon la longueur |
| `Stats`, grands chiffres | 34 à 42 |
| `Title`, `GroupLabel` | 24 à 26 |
| Titre de ligne | 16, gras |

## Photos (`src/components/Decor.tsx`)

- `FondSeance` : la photo du sport, avec la place du titre prévue dans l'image. `Halo` quand il n'y a pas de séance.
- Dépôt et web : photos libres d'Unsplash (`assets/fonds/CREDITS.md`). APK avec la clé : photos Adobe Stock, chiffrées, jamais sur le web (`scripts/fonds.sh`).
  Elles seront remplacées par des photos du club, avec l'accord des personnes.
- Pas d'image générée, pas de personnage 3D pour les athlètes (le mannequin 3D reste pour les exercices de renfo).

## Version web sur iPhone (`scripts/pwa.mjs`, `scripts/web/iphone.js`)

- Les marges de l'écran (heure, barre du bas) viennent du `SafeAreaProvider` posé dans `_layout.tsx` : celui d'Expo Router vaut toujours zéro sur le web.
- `hitSlop` ne fait rien sur le web : `pwa.mjs` donne 44 px à chaque bouton. Un bouton doit donc avoir son `accessibilityRole`.
- Pas de `router.back()` seul : `goBack()` (`src/lib/nav.ts`), sinon un écran ouvert directement est une impasse.
- Barre de l'heure transparente pour les icônes posées avant le 27/12/2026 seulement ; les nouvelles ont une barre pleine.

## Le calendrier (`src/components/calendar`)

Trois vues, choisies en haut (Jour, Semaine, Mois) ; l'app s'ouvre sur Jour. Choix d'Albin, 24/12/2026.

- Jour : une affiche. La photo du sport en plein écran, la séance en bas avec son bouton, le détail en descendant, la semaine en vignettes (`Vignettes`).
- Semaine : une bande photo penchée par séance (`Bande`), du lundi au dimanche, aujourd'hui en grand ; ou heure par heure.
- Mois : une crête par semaine, la hauteur dit l'effort.
- Chaque sport a sa photo, « Autre » aussi (`fondDuSport`, `SPORT_PHOTOS`).

## Le relief (`src/lib/relief.ts`, `src/components/Relief.tsx`)

L'effort minute par minute : le terrain en marine, les blocs durs en orange. Dessiné seulement quand les étapes sont
connues et que leur total tombe juste ; sinon rien, une forme inventée serait crue exacte.

## Formes et espacements

- Marge d'écran 20. Lignes séparées par un trait fin plutôt que des cartes ; encadré (`Card`, rayon 18) quand il y a une décision.
- Zones tactiles : 44 px minimum. Barres et badges penchés (`skewX`), comme les titres. Pas d'ombres.

## Mouvements et gestes (`src/components/motion.tsx`)

Tout passe par ce fichier : `Tap`, `Glider`, `Grow`, `Appear`, `Pop`, `Moment`, `Sheet`. Pas d'`Animated` à la main ailleurs, sauf le glissement entre les jours.

- Plus un geste est fréquent, moins il bouge. Changer de jour ou d'onglet : moins de 0,3 s. Ouvrir une séance ou la saison : le relief se lève une fois. Séance terminée : `Moment`, une seconde, deux bandes pour une séance clé.
- Jamais de vitesse constante : on part doucement ou on se pose (`leave`, `glide`, `settle`). Une seule chose bouge à la fois ; le détail (minutes, drapeau) arrive après.
- Rien ne bloque : on peut toucher avant la fin. Pas de confettis, pas de fête à chaque appui, pas d'entrée animée sur une liste.
- « Réduire les animations » du téléphone (`lessMotion`) : même information, en fondu ou sur place. À écrire en même temps que le mouvement.
- Zones à toucher : 44 px, 64 px pendant une séance de renfo ; `hitSlop` quand le dessin est plus petit.
- Saisie (`src/lib/saisie.ts`) : on accepte `1h30`, `90 min`, `2500 m`, `7/2/27`, on enregistre propre. Une valeur illisible se dit, elle ne devient jamais zéro en silence.
- Formulaire : l'essentiel d'abord, le reste derrière une ligne ; groupes de sept champs au plus.

## Navigation

Onglets : Aujourd'hui, Coach, Forme, Moi. Menu latéral (3 barres) dans Aujourd'hui, « + » orange en haut à droite.
Sur les écrans à photo, `TopBar` garde le retour en place.

## Ton des textes

Tutoiement, phrases courtes, pas de jargon technique. Les nombres à la française (`3,78 W/kg`, `3'17/km`, `1'20/100`).
Les kilomètres avant les heures dans les volumes.

## À faire / à ne pas faire

- Faire : une info principale par carte ; l'état vide dit quoi faire (« Connecte ta montre… ») et propose le bouton.
- Faire : aujourd'hui passe avant tout le reste (photo, titre, relief), le repos se dit en un mot.
- Faire : une phrase qui répond avant les chiffres (Forme) ; une valeur inconnue s'écrit « à tester », pas « ? ».
- Faire : sans assez de données, montrer le chiffre sans verdict ni couleur (gris, « trop tôt ») ; titre, couleur, fiche et notification partent du même calcul (`computeForme`).
- Faire : dates en `JJ/MM/AAAA`, heures acceptées en `18:30` ou `18h30`.
- Ne pas faire : recopier dans un écran une explication donnée en discussion ; message qui culpabilise (séance manquée = rien de rouge).
- Faire : `accessibilityRole` et `accessibilityLabel` sur tout `Pressable`.
- Ne pas faire : paragraphes explicatifs, cartes dans des cartes, plusieurs oranges qui se disputent l'attention.

## Références

`docs/design-references/` contient deux analyses tierces (licence MIT, VoltAgent/awesome-design-md) à consulter
pour s'inspirer, jamais pour copier : `nike.md` (sport, typo condensée, énergie) et `oura.md` (données santé calmes, lisibles).
