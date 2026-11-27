LE SYSTÈME — progression perso façon RPG + assistant vocal (Android et PC)
Projet non officiel, sans lien avec Anthropic, Google ni Supabase.

Installer
- Lis cette notice jusqu'au bout (voir « /!\ » à la fin).
- Android (8 ou plus récent) :
  1. Télécharge LeSysteme.apk sur le téléphone (il arrive dans Mes fichiers › Téléchargements) :
     https://github.com/pelthune/le-systeme-jarvis-et-solo-leveling/releases/latest
     Cet APK ne contient aucun serveur de synchro : chacun règle le sien (voir plus bas).
  2. Autorise l'installation : Paramètres › Applications › ⋮ (en haut à droite) › Accès spécial
     › Installation d'applis inconnues › Mes fichiers › Autoriser depuis cette source.
  3. Ouvre LeSysteme.apk depuis Mes fichiers et installe-le.
  4. Par sécurité, après l'installation : désactive cette autorisation (même chemin)
     et supprime LeSysteme.apk des téléchargements.
  (Les noms des menus peuvent varier selon la marque du téléphone.)
- PC (Windows) : ouvre le dossier « Le Systeme » et lance « LANCER LE SYSTÈME.exe ».
- Au premier lancement : ton pseudo, puis le questionnaire (ce que tu veux suivre).
- Assistant : dans Réglages & profils, choisis le modèle (Sonnet 5.5, Opus 5.5, Gemini 4 Argon
  ou OpenRouter gratuit) et colle ta propre clé API (platform.claude.com, aistudio.google.com ou openrouter.ai).
  Elle reste sur l'appareil ; quelques centimes par message au plus, payés via ton compte API.
  OpenRouter : modèles open source gratuits, avec une limite de messages par jour et sans recherche web.
- IA gratuite sur Android (OpenRouter) :
  1. Crée un compte gratuit sur openrouter.ai, puis Keys › Create Key.
  2. Copie la clé (elle commence par sk-or-v1-…) : elle ne s'affiche qu'une seule fois.
  3. Pour l'avoir sur le téléphone, envoie-la-toi par mail et/ou colle-la dans Mes notes.
  4. Dans l'app : Réglages & profils › choisis « OpenRouter (gratuit) » › colle la clé dans « Clé OpenRouter ».
  5. Par sécurité, supprime ensuite le mail ou la note : la clé reste enregistrée (chiffrée) dans l'app.

Profils
- Plusieurs personnes peuvent utiliser le même appareil : Réglages & profils › Nouveau profil.
- Chaque profil garde ses données, sa connexion de synchro, ses clés API et son modèle.
- Sur un autre appareil : « Récupérer un profil depuis un compte », puis connecte-toi.

Synchro avec ton propre serveur (gratuit)
- Crée un projet sur supabase.com, lance app-android/supabase/installation.sql dans le SQL Editor.
- Colle l'adresse du projet et la clé publishable dans Réglages › Serveur de synchro.
- Jamais de clé secrète dans l'app. Laisse « Confirm email » activé.
- Connexion avec Google (Android, facultatif) : active Google dans Authentication › Sign In / Providers
  (identifiants OAuth de Google Cloud, adresse de retour https://TON-PROJET.supabase.co/auth/v1/callback),
  puis ajoute app.lesysteme://auth dans Authentication › URL Configuration › Redirect URLs.

Fichiers du projet
- Interface (commune aux deux versions) : systeme.html.
- Version Android : dossier app-android/.
  Prérequis (Windows) : JDK 17+ et SDK Android (build-tools 35+, platforms;android-35), trouvés automatiquement.
  Commande : powershell -ExecutionPolicy Bypass -File app-android\build.ps1
  Résultat : app-android/LeSysteme.apk, le fichier à installer sur le téléphone.
  APK à partager publiquement (sans ton serveur) : ajoute -public (résultat : app-android/public/LeSysteme.apk).
- Version PC (Windows) : dossier pc/.
  Prérequis : Node.js, puis « npm install » dans le dossier pc (télécharge Electron 44.5.1).
  Commande : powershell -ExecutionPolicy Bypass -File pc\build-pc.ps1
  Résultat : pc/Le Systeme/, avec « LANCER LE SYSTÈME.exe ».
- Serveur de synchro par défaut (facultatif) : copie app-android/supabase/supabase.exemple.json
  en supabase.json et remplis-le avant de compiler. Sans lui, chacun règle son serveur dans l'app.
  (À publier : systeme.html, app-android/ et pc/ sans les fichiers ci-dessous, LICENSE, README.
   À ne JAMAIS publier : app-android/signature/ et app-android/supabase/supabase.json.)

/!\ Ne jamais publier : app-android/signature/ (clé de signature) et supabase.json (adresse de ton serveur).
Le fichier .gitignore les exclut déjà, ainsi que les fichiers générés (APK, pc/Le Systeme, pc/runtime).
Licence : MIT (voir LICENSE).
