#!/bin/sh
# Tests de l'app et du relais, sans réseau ni clé : npm test
set -e
cd "$(dirname "$0")/../.."
S=./scripts/tests/stubs.cjs
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
ALIAS=""
for m in react-native react-native-svg react-native-safe-area-context @react-native-async-storage/async-storage \
  expo-auth-session expo-background-task expo-calendar expo-constants expo-crypto expo-document-picker expo-file-system \
  expo-font expo-image-manipulator expo-image-picker expo-notifications expo-router expo-secure-store expo-sharing \
  expo-task-manager expo-video expo-web-browser; do ALIAS="$ALIAS --alias:$m=$S"; done
npx -y esbuild@0.25.0 scripts/test-club.ts scripts/test-fusion.ts scripts/tests/parcours.ts scripts/tests/moteur.ts scripts/tests/saison.ts scripts/tests/regles.ts --bundle --platform=node --jsx=automatic --log-level=error --outdir="$OUT" --outbase=scripts $ALIAS
node relay/test.mjs
node "$OUT/test-club.js"
node "$OUT/test-fusion.js"
node "$OUT/tests/parcours.js"
node "$OUT/tests/moteur.js"
node "$OUT/tests/saison.js"
node "$OUT/tests/regles.js"
