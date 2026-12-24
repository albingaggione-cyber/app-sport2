---
name: wiki-projet
description: Tenir le wiki d'AT coach (docs/wiki) pour garder le contexte d'une session à l'autre. À utiliser avant un gros sujet (relire ce qui est su), après une décision, une étude ou un bug instructif (le noter), ou quand on demande de vérifier le wiki.
---

# Wiki du projet

Adapté de l'idée « LLM Wiki » d'Andrej Karpathy : https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
Claude écrit et entretient le wiki ; Albin apporte les sources et tranche.

- **Sources** : le code, les PR, les documents fournis. On les cite, on ne les modifie pas depuis ce skill.
- **Wiki** : `docs/wiki/*.md`, une page par sujet, reliées entre elles.
- **Règles** : ce fichier. `AGENTS.md`, `STANDARDS.md`, `PRODUCT.md` et `DESIGN.md` font autorité : y renvoyer, ne pas les recopier.

## Consulter
Lire `docs/wiki/index.md`, puis seulement les pages utiles. Vérifier dans le code avant d'affirmer : le code a raison contre le wiki.

## Noter
1. Mettre à jour la page du sujet, ou la créer si aucune ne convient.
2. Écrire ce que le code ne dit pas : la décision, sa raison, les options écartées, la source (PR, fichier, lien) et la date.
3. Si une information en contredit une ancienne, corriger la page et dire ce qui a changé.
4. Mettre à jour `index.md` (une ligne par page) et ajouter à la fin de `log.md` : `## [AAAA-MM-JJ] note | Sujet`.

## Vérifier
Chercher les contradictions, les affirmations périmées, les pages sans lien et les sujets cités sans page. Corriger, puis l'inscrire dans `log.md`.

## Interdit
Ce dépôt est public : jamais de clé, de mot de passe, de code d'accès, ni de donnée sur un membre du club ou sa santé.
