# Orion AI sur iPhone

L'appli iPhone affiche la même interface qu'Android et PC. Le code propre à l'iPhone est dans `Orion/` :
clés chiffrées dans le trousseau d'Apple, réseau limité aux serveurs autorisés, agenda, voix, micro, rappels
et connexion OpenRouter en un bouton. La connexion Google (synchro) n'est pas proposée sur iPhone :
utilise e-mail et mot de passe.

## 1. Préparer le Mac (une seule fois)
1. Installe **Xcode** depuis l'App Store du Mac (gratuit, mais lourd : prévois du temps), puis ouvre-le une fois
   pour accepter la licence et installer les composants. Il faut aussi le kit **iOS** proposé au premier lancement.
2. Installe **Homebrew** en suivant https://brew.sh, puis, dans le Terminal :
   ```
   brew install xcodegen
   ```
3. Récupère le projet :
   ```
   git clone https://github.com/pelthune/Orion-AI.git
   cd Orion-AI/app-ios
   ```

## 2. Créer le projet Xcode
```
bash prepare.sh
```
Le script copie la page dans `www/` (sans serveur de synchro) et crée `OrionAI.xcodeproj`.
Relance-le après chaque mise à jour du projet (`git pull`), avant de compiler.
Pour une version perso avec ton serveur : copie ton `supabase.json` dans `app-android/supabase/` sur le Mac,
puis lance `bash prepare.sh --perso`. Ne publie jamais cette version.

## 3. Tester gratuitement sur un iPhone (sans payer Apple)
1. Ouvre `OrionAI.xcodeproj`.
2. Xcode › Settings › Accounts › « + » › Apple ID : connecte ton compte Apple (gratuit).
3. Clique sur le projet « OrionAI » à gauche › onglet **Signing & Capabilities** › « Team » : choisis ton nom.
   Si Xcode dit que l'identifiant est déjà pris, change `app.lesysteme.ios` en quelque chose d'unique
   (par exemple `app.pelthune.orionai`) dans `project.yml`, puis relance `bash prepare.sh`.
4. Branche l'iPhone au Mac avec un câble, déverrouille-le et touche « Se fier à cet ordinateur ».
5. Sur l'iPhone : Réglages › Confidentialité et sécurité › **Mode développeur** › activé (il redémarre).
6. En haut d'Xcode, choisis l'iPhone, puis le bouton ▶ (Run).
7. Première fois : sur l'iPhone, Réglages › Général › VPN et gestion de l'appareil › ton compte › « Faire confiance ».

Avec un compte gratuit, l'appli fonctionne 7 jours, puis il faut la relancer depuis Xcode.
**À vérifier pendant le test :** pseudo et questionnaire, quêtes, voix d'Orion, bouton micro, agenda (ajout,
modification, suppression), rappels (attends l'heure d'un rappel, appli fermée), « Se connecter à OpenRouter »,
« Coller et vérifier », boutons ✎. Note tout ce qui bloque et envoie-le-moi.

## 4. Publier sur l'App Store (compte payant, 99 $ par an)
1. Inscris-toi sur https://developer.apple.com/programs/enroll/ (vrai nom, carte à ton nom, double authentification).
   Le nom saisi s'affiche publiquement comme vendeur de l'appli.
2. Sur https://appstoreconnect.apple.com › Apps › « + » › Nouvelle app : plateforme iOS, nom « Orion AI »
   (si le nom est pris, essaie par exemple « Orion AI : quêtes »), langue Français, l'identifiant de l'appli,
   et une référence au choix (par exemple `orionai`).
3. Dans Xcode : choisis « Any iOS Device (arm64) » en haut, puis Product › **Archive**. Dans la fenêtre qui
   s'ouvre : **Distribute App** › App Store Connect › Upload.
4. Dans App Store Connect › **TestFlight** : ajoute ton proche comme testeur (son e-mail). Il installe l'appli
   « TestFlight », puis Orion AI. Plus besoin de câble ni de limite de 7 jours.
5. Fiche de l'appli : reprends les textes de `play-store/fiche.md`. Il faut :
   - des captures d'écran d'iPhone 6,9 pouces (le simulateur « iPhone 16 Pro Max » d'Xcode convient :
     Cmd + S enregistre une capture) ;
   - l'adresse de confidentialité : https://github.com/pelthune/Orion-AI/blob/main/PRIVACY.md ;
   - la section « Confidentialité de l'app » : mêmes réponses que pour Google Play (données facultatives,
     envoyées seulement au fournisseur d'IA ou au serveur de synchro choisis, aucun pistage, aucune pub) ;
   - « Notes pour la vérification » : explique que tout marche sans compte, et que l'assistant demande la clé
     de l'utilisateur (le plus simple pour eux : « Réglages & profils › Se connecter à OpenRouter », gratuit).
6. Choisis la version envoyée, puis **Soumettre pour vérification**. Apple répond en général en quelques jours ;
   en cas de refus, envoie-moi leur message.

Chaque nouvelle version demande un numéro plus grand : `CURRENT_PROJECT_VERSION` (et `MARKETING_VERSION`)
dans `project.yml`.
