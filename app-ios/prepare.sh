#!/bin/bash
# Prépare l'appli iPhone sur le Mac : copie la page d'Orion AI dans www/, puis crée le projet Xcode.
#   ./prepare.sh          version à publier, SANS serveur de synchro (App Store)
#   ./prepare.sh --perso  avec le serveur de app-android/supabase/supabase.json (pour toi seulement)
set -euo pipefail
cd "$(dirname "$0")"
racine=".."
www="www"
rm -rf "$www"
mkdir -p "$www"

config='window.SYSTEME_CONFIG = {};'
if [ "${1:-}" = "--perso" ]; then
  f="$racine/app-android/supabase/supabase.json"
  [ -f "$f" ] || { echo "Fichier introuvable : $f"; exit 1; }
  url=$(plutil -extract supabaseUrl raw -o - "$f")
  cle=$(plutil -extract supabaseKey raw -o - "$f")
  config="window.SYSTEME_CONFIG = {\"supabaseUrl\":\"$url\",\"supabaseKey\":\"$cle\"};"
  echo "Synchro : $url (version personnelle : ne la publie pas)"
else
  echo "Synchro : aucun serveur par défaut (version à publier)"
fi
printf '%s' "$config" > "$www/config.js"
cp "$racine/app-android/web/native.js" "$www/native.js"
cp -R "$racine/graphismes/web/img" "$www/img"   # images du jeu (avatars, décors, salles…)

# Mêmes règles de sécurité (CSP) que sur Android et PC : la page ne contacte aucun serveur elle-même.
csp="default-src 'none'; script-src 'self' file: 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' file: data: blob:; media-src 'self' data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
{
  printf '%s' "<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"$csp\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\"><meta name=\"color-scheme\" content=\"dark\">"
  printf '%s' '<script src="config.js"></script><script src="img/art.js"></script><script src="native.js"></script></head><body style="margin:0">'
  # Le mode test (entre /*TEST:DEBUT*/ et /*TEST:FIN*/) n'existe que dans l'APK perso : retiré ici,
  # et /*PUBLIC: … */ le remplace par des valeurs neutres.
  perl -0pe 's#/\*TEST:DEBUT\*/.*?/\*TEST:FIN\*/##gs; s#/\*PUBLIC:(.*?)\*/#$1#g' "$racine/systeme.html"
  printf '%s' '</body></html>'
} > "$www/index.html"
for trace in "TEST:DEBUT" "TEST:FIN" "OrionDebug" "openArchiDebug" "archiDebugAct" "ORION_DEBUG" "/debug"; do
  if grep -qF "$trace" "$www/index.html"; then echo "Version iPhone : « $trace » est encore dans la page." >&2; exit 1; fi
done
echo "Page prête : $www/index.html"

if command -v xcodegen >/dev/null 2>&1; then
  xcodegen generate
  echo "Projet prêt : ouvre OrionAI.xcodeproj"
else
  echo "XcodeGen manquant : installe-le avec « brew install xcodegen », puis relance ce script."
fi
