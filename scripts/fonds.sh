#!/bin/sh
# git garde des photos libres (assets/fonds/CREDITS.md). Celles d'Adobe Stock, dont la licence interdit de
# donner les fichiers, sont chiffrées dans assets/fonds.enc et ne vont que dans l'APK.
#   FONDS_CLE=… sh scripts/fonds.sh          pose les photos Adobe Stock
#   FONDS_CLE=… sh scripts/fonds.sh chiffrer range celles du dossier dans fonds.enc
# Ne jamais committer celles d'Adobe : git update-index --skip-worktree assets/fonds/*.webp
set -e
cd "$(dirname "$0")/.."
: "${FONDS_CLE:?clé manquante}"
export FONDS_CLE
if [ "$1" = chiffrer ]; then
  tar -C assets/fonds -cf - . | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -pass env:FONDS_CLE -out assets/fonds.enc
else
  T=$(mktemp)
  trap 'rm -f "$T"' EXIT
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:FONDS_CLE -in assets/fonds.enc -out "$T"
  tar -C assets/fonds -xf "$T"
fi
