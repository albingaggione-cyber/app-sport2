#!/bin/sh
# Un seul fichier de tests du moteur, vite : sh scripts/tests/un.sh course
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
npx -y esbuild@0.25.0 "scripts/tests/$1.ts" --bundle --platform=node --jsx=automatic --log-level=error --outdir="$OUT" $ALIAS
node "$OUT/$1.js"
