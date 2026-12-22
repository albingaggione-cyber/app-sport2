---
name: AT coach
description: Système visuel d'AT coach, l'app de coaching triathlon d'Angers Triathlon. À lire avant toute modification d'interface.
source-of-truth: src/components/ui.tsx (COLORS, FONT_TITLE, composants). Ce fichier décrit ; en cas d'écart, le code fait foi et ce fichier doit être corrigé.
format: inspiré de awesome-design-md (VoltAgent), adapté à une app mobile React Native.
---

# AT coach — DESIGN.md

## Intention

App de club, sombre et sportive, aux couleurs d'Angers Triathlon. Peu de texte : un écran répond à une question
(« qu'est-ce que je fais aujourd'hui ? », « où en est ma forme ? »). L'orange sert à agir, le marine porte le reste.

## Couleurs (thème sombre unique, `userInterfaceStyle: dark`)

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `bg` | `#141C36` | fond des écrans |
| `card` | `#23315F` | cartes, groupes (marine du club) |
| `cardAlt` | `#2A3767` | carte secondaire, segment actif |
| `text` | `#F5F7FC` | texte principal |
| `textSoft` | `#DDE2F2` | corps de texte |
| `muted` | `#AEB7D5` | sous-titres, valeurs secondaires |
| `faint` | `#98A2C8` | indications très secondaires (4,5:1 au moins sur toutes les cartes) |
| `border` / `line` | `#3A4880` / `#2C3A6B` | bordures, séparateurs |
| `accent` | `#E75D0D` | orange du club : bouton principal, « aujourd'hui », onglet actif, FAB |
| `accentText` | `#F58A4E` | orange éclairci pour du **texte** orange sur marine (lisibilité) |
| `onAccent` | `#141C36` | texte sur fond orange |
| `danger` / `success` / `info` | `#FF5A5F` / `#4ADE80` / `#38BDF8` | états |

Règles :
- Un seul bouton orange plein par écran (l'action principale). Une action répétée dans une liste est en `secondary`.
- Texte orange : toujours `accentText`, jamais `accent` (contraste insuffisant sur marine).
- Texte sur orange : `onAccent` (marine), jamais blanc (3,3:1).
- Un sport se reconnaît à sa forme : `SportBadge` (pictogramme dans la couleur du sport), pas à un liseré ou une pastille seule.
- Pas de nouvelle couleur hors de `COLORS` ; en ajouter une = l'ajouter dans `ui.tsx` et ici.

## Typographie

- Titres : **Bebas Neue** (`FONT_TITLE`, capitales, `letterSpacing 0.6`). Police du club = Hartwell Alt, payante, pas encore obtenue : Bebas Neue en attendant.
- Texte : police système (Roboto sur Android).

| Rôle | Taille / interligne | Graisse |
| --- | --- | --- |
| `H1` (titre d'écran) | 34 / 38 | Bebas |
| `Title` (titre de carte) | 21 / 24 | Bebas |
| `Body` | 15 / 22 | 400 |
| Titre de ligne (`Row`) | 15 | 600 |
| `Muted`, valeur de ligne | 13 | 400 |
| `GroupLabel` | 12, majuscules, `letterSpacing 0.8` | 700 |
| Bouton | 15 | 700 |

## Formes et espacements

- Rayons : carte et groupe 16, bouton et champ 12, chip 20 (pilule).
- Marges internes : carte 14, groupe 14 horizontal ; ligne `minHeight 52`.
- Zones tactiles : 44 px minimum (bouton `minHeight 44`).
- Pas d'ombres : la profondeur vient du contraste `bg` → `card` → `cardAlt`.

## Composants (dans `src/components/ui.tsx`)

`SportBadge`, `Card`, `Title`, `H1`, `Body`, `Muted`, `Button` (primaire orange / secondaire), `Chip`, `Field`, `Segmented`,
`Group` + `GroupLabel` + `Row` / `SwitchRow` / `LinkRow` (listes type Réglages), `Icon` (SVG trait 2 px, 24×24).
Réutiliser ces composants avant d'en créer un.

## Navigation

Barre d'onglets en bas : Calendrier, Coach, Forme, Moi (onglet actif en orange). Menu latéral (3 barres) dans le Calendrier.
Bouton flottant orange « + » pour ajouter une séance.

## Ton des textes

Tutoiement, phrases courtes, pas de jargon technique. Les nombres à la française (`3,78 W/kg`, `3'17/km`, `1'20/100`).
Les kilomètres avant les heures dans les volumes.

## À faire / à ne pas faire

- Faire : une info principale par carte ; l'état vide dit quoi faire (« Connecte ta montre… ») et propose le bouton.
- Faire : aujourd'hui passe avant tout le reste (grande carte avec le contenu), le repos tient sur une ligne.
- Faire : une phrase qui répond avant les chiffres (Forme) ; une valeur inconnue s'écrit « À tester », pas « ? ».
- Faire : dates en `JJ/MM/AAAA`, heures acceptées en `18:30` ou `18h30`.
- Ne pas faire : liseré coloré sur le côté d'une carte, message qui culpabilise (séance manquée = rien de rouge).
- Faire : `accessibilityRole` et `accessibilityLabel` sur tout `Pressable`.
- Ne pas faire : paragraphes explicatifs, cartes dans des cartes, plusieurs oranges qui se disputent l'attention.

## Références

`docs/design-references/` contient deux analyses tierces (licence MIT, VoltAgent/awesome-design-md) à consulter
pour s'inspirer, jamais pour copier : `nike.md` (sport, typo condensée, énergie) et `oura.md` (données santé calmes, lisibles).
