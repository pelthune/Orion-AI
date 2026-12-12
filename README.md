ORION AI — progression perso façon RPG + assistant vocal (Android et PC)
Projet non officiel, sans lien avec Anthropic, Google ni Supabase.

Installer
- Lis cette notice jusqu'au bout (voir « /!\ » à la fin).
- Android (8 ou plus récent) :
  1. Télécharge orionai.apk sur le téléphone (il arrive dans Mes fichiers › Téléchargements) :
     https://github.com/pelthune/Orion-AI/releases/latest
     Cet APK ne contient aucun serveur de synchro : chacun règle le sien (voir plus bas).
  2. Autorise l'installation : Paramètres › Applications › ⋮ (en haut à droite) › Accès spécial
     › Installation d'applis inconnues › Mes fichiers › Autoriser depuis cette source.
  3. Ouvre orionai.apk depuis Mes fichiers et installe-le.
  4. Par sécurité, après l'installation : désactive cette autorisation (même chemin)
     et supprime orionai.apk des téléchargements.
  (Les noms des menus peuvent varier selon la marque du téléphone.)
- PC (Windows) : télécharge OrionAI-Windows.zip (même page que l'APK), fais clic droit › Extraire tout,
  puis lance « LANCER ORION AI.exe » dans le dossier « Orion AI ». Le logiciel n'est pas signé : si Windows
  affiche « Windows a protégé votre ordinateur », clique sur « Informations complémentaires » › « Exécuter quand même »
  seulement si le fichier vient bien de cette page.
- Au premier lancement : ton pseudo, puis le questionnaire (ce que tu veux suivre).
- Assistant : dans Réglages & profils, choisis une IA puis suis le guide de connexion.
  La clé reste sur l'appareil, chiffrée.
  Payantes : Sonnet 5.5, Opus 5.5, Gemini 4 Argon.
  Avec une offre gratuite limitée (sans recherche web) : OpenRouter, Google Gemini (modèles Flash), Groq,
  Mistral, Cohere (clé d'essai, usage non commercial) et NVIDIA (essais seulement).
  Les offres et leurs limites changent : vérifie sur le site du fournisseur. Si la facturation est activée
  sur ton compte, l'usage peut devenir payant. Évite les infos très personnelles avec les offres gratuites.
- Le plus simple (OpenRouter, sans clé à copier) :
  Réglages & profils › « Se connecter à OpenRouter » › connecte-toi ou crée ton compte › « Authorize »
  › reviens dans l'app. La connexion expire au bout de 10 minutes : recommence si besoin.
- Les autres IA (3 étapes guidées) : 1. « Ouvrir » la page des clés et connecte-toi ; 2. crée une clé et
  copie-la ; 3. reviens dans l'app et appuie sur « Coller et vérifier ».
  Ne t'envoie pas tes clés par mail ou message.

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
- Interface (commune à toutes les versions) : systeme.html.
- Images du jeu (avatars, décors, salles, insignes) : graphismes/web/img. Pour en ajouter, mets les images
  générées dans graphismes/a-integrer (noms dans graphismes/PROMPTS-DALLE3.md), puis lance
  powershell -ExecutionPolicy Bypass -File graphismes\preparer-images.ps1 (Python nécessaire).
- Version iPhone : dossier app-ios/ (se compile sur un Mac avec Xcode) : voir app-ios/LISEZMOI-IPHONE.md.
- Version Android : dossier app-android/.
  Prérequis (Windows) : JDK 17+ et SDK Android (build-tools 35+, platforms;android-35), trouvés automatiquement.
  Commande : powershell -ExecutionPolicy Bypass -File app-android\build.ps1
  Résultat : app-android/orionai-perso.apk, le fichier à installer sur le téléphone.
  APK à partager publiquement (sans ton serveur) : ajoute -public (résultat : app-android/public/orionai.apk).
- Version PC (Windows) : dossier pc/.
  Prérequis : Node.js, puis « npm install » dans le dossier pc (télécharge Electron 44.5.1).
  Commande : powershell -ExecutionPolicy Bypass -File pc\build-pc.ps1
  Résultat : pc/Orion AI/, avec « LANCER ORION AI.exe ».
  Version à partager (sans ton serveur) : ajoute -public (résultat : pc/public/OrionAI-Windows.zip).
- Serveur de synchro par défaut (facultatif) : copie app-android/supabase/supabase.exemple.json
  en supabase.json et remplis-le avant de compiler. Sans lui, chacun règle son serveur dans l'app.
  (À publier : systeme.html, app-android/ et pc/ sans les fichiers ci-dessous, LICENSE, README.
   À ne JAMAIS publier : app-android/signature/ et app-android/supabase/supabase.json.)

/!\ Ne jamais publier : app-android/signature/ (clé de signature) et supabase.json (adresse de ton serveur).
Le fichier .gitignore les exclut déjà, ainsi que les fichiers générés (APK, pc/Orion AI, pc/runtime).
Licence : MIT (voir LICENSE).
