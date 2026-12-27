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
npx -y esbuild@0.25.0 scripts/test-club.ts scripts/test-fusion.ts scripts/tests/parcours.ts scripts/tests/moteur.ts scripts/tests/saison.ts scripts/tests/regles.ts scripts/tests/demandes.ts scripts/tests/semaine.ts scripts/tests/course.ts scripts/tests/velo.ts scripts/tests/natation.ts scripts/tests/muscu.ts scripts/tests/relief.ts --bundle --platform=node --jsx=automatic --log-level=error --outdir="$OUT" --outbase=scripts $ALIAS
node relay/test.mjs
node scripts/tests/iphone.mjs
node "$OUT/test-club.js"
node "$OUT/test-fusion.js"
# Indépendants, donc en même temps ; la sortie d'un fichier s'affiche d'un bloc
for t in parcours moteur saison regles demandes semaine course velo natation muscu relief; do
  (node "$OUT/tests/$t.js" >"$OUT/$t.log" 2>&1 || touch "$OUT/echec") &
done
wait
cat "$OUT"/*.log
[ ! -e "$OUT/echec" ]
