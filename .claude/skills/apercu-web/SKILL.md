---
name: apercu-web
description: Voir l'app AT coach à l'écran sans téléphone (export web Expo + Playwright) pour vérifier une modif visuelle, prendre des captures ou auditer un écran. À utiliser après tout changement d'interface, avant de livrer un APK.
---

# Aperçu web d'AT coach

L'app est en React Native / Expo. `react-native-web` permet d'en sortir une version web qu'on pilote avec Playwright.
C'est une approximation de l'APK : la mise en page, les couleurs, les textes et les polices sont fidèles ;
les modules natifs (notifications, tâches de fond, stockage sécurisé, montre) ne fonctionnent pas sur le web.
Ne jamais conclure qu'un bug natif est corrigé à partir de cet aperçu.

## 1. Exporter

```bash
npm ci                                   # si node_modules absent
EXPO_OFFLINE=1 npx expo export -p web --output-dir dist
```

`EXPO_OFFLINE=1` évite l'appel à api.expo.dev, bloqué dans les sessions cloud.

## 2. Servir

```bash
node .claude/skills/apercu-web/serve.js dist 8765   # en arrière-plan
```

## 3. Regarder

Deux outils, au choix :

- **playwright-cli** (skill `playwright-cli`) pour naviguer, cliquer, lire l'arbre d'accessibilité :
  `npx -y @playwright/cli@latest open http://localhost:8765/` puis `snapshot`, `click eN`, `screenshot`, `close`.
- **Script Playwright** pour une série de captures : viewport téléphone `390x844`,
  `deviceScaleFactor: 2` si les captures sont pour Albin, `1` pour une vérification interne.
  Attendre ~2 s après `goto` (polices). Relever les erreurs console (`pageerror`).

Routes utiles : `/` (calendrier), `/coach`, `/forme`, `/moi`, `/saison`, `/reglages`, `/renfo/exercices`, `/moi/zones`.

## 4. Vérifier

- Comparer à `DESIGN.md` (couleurs du club, ArchivoTitre en titres, zones tactiles 44 px).
- Le snapshot de playwright-cli montre les rôles : un élément cliquable lu comme `generic` au lieu de `button`
  est un `Pressable` sans `accessibilityRole="button"`.
- Joindre les captures utiles à la réponse, pas toutes.

Arrêter le serveur à la fin (par son PID).
