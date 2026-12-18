# Fiche Google Play — Orion AI

## Textes à copier : français (langue par défaut)
**Nom de l'application** (30 caractères max)
Orion AI : quêtes & progrès

**Description courte** (80 caractères max)
Ta vie devient un jeu : quêtes du quotidien, niveaux, Arène et coach vocal.

**Description complète**
Orion AI transforme ton quotidien en aventure. Réussis tes quêtes, gagne de l'XP et monte de niveau, à ton rythme.

• Choisis ce que tu veux suivre : sport, hygiène, repas, sommeil, apprentissage, lecture, épargne, confiance…
• Valide tes quêtes du jour, gagne de l'XP et monte en rang, de E jusqu'au très difficile rang S.
• Personnalise ton avatar et débloque des titres avec l'or gagné.
• L'Arène : 4 mini-jeux en récompense, dont des portails à explorer avec de vrais combats contre des monstres.
• Des rappels et des séries de jours pour garder la motivation.
• Orion, ton assistant (facultatif) : il t'écoute, te parle à voix haute et remplit l'application pour toi.
• En français ou en anglais, au choix.

L'assistant demande ta propre clé API (Anthropic, Google, OpenRouter, Groq, Mistral, Cohere ou NVIDIA). Certaines offres sont gratuites mais limitées,
d'autres payantes selon l'usage. Sans clé, Orion donne des réponses préparées. La synchronisation, facultative, utilise ton propre projet Supabase.
Aucune publicité, aucune mesure d'audience, aucun abonnement. L'application ne remplace pas un avis médical.

## Textes à copier : anglais (ajoute la langue « English (United Kingdom) » ou « English (United States) » dans « Traductions »)
**App name**
Orion AI: Quests & Progress

**Short description**
Turn your life into a game: daily quests, levels, an Arena and a voice coach.

**Full description**
Orion AI turns your everyday life into an adventure. Complete your quests, earn XP and level up, at your own pace.

• Choose what you want to track: sport, hygiene, meals, sleep, learning, reading, savings, confidence…
• Complete your daily quests, earn XP and rank up, from E all the way to the very hard S rank.
• Customise your avatar and unlock titles with the gold you earn.
• The Arena: 4 reward mini-games, including portals to explore with real monster fights.
• Reminders and day streaks to keep you motivated.
• Orion, your assistant (optional): it listens, speaks out loud and fills in the app for you.
• In English or French, your choice.

The assistant needs your own API key (Anthropic, Google, OpenRouter, Groq, Mistral, Cohere or NVIDIA). Some plans are free but limited,
others are paid by usage. Without a key, Orion gives prepared answers. Optional sync uses your own Supabase project.
No ads, no analytics, no subscription. This app is not a substitute for medical advice.

**Catégorie :** Santé et remise en forme (ou Productivité)
**Politique de confidentialité :**
https://github.com/pelthune/Orion-AI/blob/main/PRIVACY.md
**Lien de suppression de compte :**
https://github.com/pelthune/Orion-AI/blob/main/PRIVACY.md#supprimer-tes-données

## Images (toutes dans ce dossier)
- Icône 512 × 512 : `app-android/icone-512.png`
- Bannière 1024 × 500 : `play-store/banniere.png`
- Captures d'écran téléphone : `play-store/captures/capture-fr-*.png` (fiche française) et `capture-en-*.png` (fiche anglaise), 5 de chaque, 1080 × 1920.
  Pour les refaire : `..\pc\node_modules\electron\dist\electron.exe captures.js` dans ce dossier.

## Questionnaire « Sécurité des données » (propositions, à vérifier : tu en es responsable)
Les données qui quittent l'appareil (IA ou synchro, à l'initiative de l'utilisateur) sont à déclarer.
- Collecte : oui. Toutes les collectes sont **facultatives**. Chiffrement en transit : oui (HTTPS).
- Types : adresse e-mail (compte de synchro), nom ou pseudo, santé et forme (sommeil, sport, poids, consommations),
  informations financières (objectifs d'épargne), messages et contenu créé (conversations, journal),
  événements d'agenda, enregistrements vocaux (traités par la reconnaissance vocale du téléphone),
  historique de recherche dans l'application.
- Finalité : fonctionnement de l'application, gestion du compte. Aucune publicité.
- Suppression : l'utilisateur peut supprimer son compte et demander l'effacement de ses données.

## Autres déclarations
- Publicités : non.
- Accès à l'application : tout est accessible sans identifiants. Pour tester l'assistant, une clé API est nécessaire :
  indique-le à l'équipe de vérification.
- Contenu généré par IA : oui ; bouton « Signaler cette réponse » sous chaque réponse d'Orion (« Report this answer » en anglais).
- Public visé : 15 ans et plus (ne coche aucune tranche « enfants »).
- Classification du contenu : réponds honnêtement ; mentionne le suivi du tabac et de l'alcool (pour les réduire).
- Santé : l'app suit sommeil, sport et consommations ; remplis la déclaration « applications de santé » si elle est demandée.
- Autorisations : micro (parler à l'assistant, à la demande), agenda (afficher, ajouter, modifier ou supprimer des rendez-vous après
  confirmation), notifications (rappels), internet.

## Étapes (à faire par toi)
1. Créer le compte développeur sur https://play.google.com/console (paiement et vérification d'identité).
   Un compte personnel affiche publiquement certaines informations : lis ce que Google montre avant de valider.
   Pour le contact public, utilise une adresse e-mail dédiée au projet.
2. Créer l'application (gratuite, en français).
3. Signature de l'appli, **au premier envoi, avant tout .aab** (le choix est définitif) : garder ta propre clé,
   pour que la version Play et l'APK de GitHub soient la même appli (mise à jour de l'une par l'autre, sans
   désinstaller ni perdre la partie).
   - Intégrité de l'appli › Signature de l'appli : ne pas prendre la clé générée par Google. Choisir
     « Utiliser une autre clé », puis « Exporter et importer une clé depuis un keystore Java ».
   - Télécharger l'outil `pepk.jar` et la clé de chiffrement proposés par Play, puis lancer la commande affichée
     par Play avec le keystore `app-android\signature\le-systeme.jks` et l'alias `systeme` (mot de passe :
     `mot-de-passe.txt`). Téléverser le fichier `.zip` chiffré obtenu. L'outil lit la clé sans la modifier.
   - Clé d'envoi : la même clé (`build.ps1 -play` signe déjà le .aab avec elle).
   - Vérifier : l'empreinte SHA-256 du certificat de signature de l'appli affichée par Play commence par
     `03:35:91:28:F3:30:7C:CC`, comme tous les APK publiés.
   - Avant : sauvegarder `le-systeme.jks` et son mot de passe à deux endroits sûrs (clé USB, gestionnaire de
     mots de passe). Cette clé signe GitHub et Play : sa perte bloquerait les mises à jour.
4. Test fermé : envoyer `app-android/play/orionai.aab`, ajouter au moins 12 testeurs, les garder inscrits
   14 jours d'affilée (obligatoire pour les comptes personnels récents : la production n'est pas débloquée avant).
5. Remplir la fiche et les déclarations ci-dessus.
6. Demander l'accès à la production, puis publier.

## Bon à savoir
- Avec ta propre clé (étape 3), la version Play et l'APK de GitHub s'installent l'une par-dessus l'autre, sans
  désinstaller : la partie est gardée. Pour plus de sûreté (changement de téléphone, désinstallation),
  Réglages › Sauvegarde de la partie exporte et réimporte toute la partie dans un fichier.
- Chaque nouvel envoi demande un numéro de version plus grand : `$versionCode` dans `app-android/build.ps1`.
- Connexion Google (synchro) et fonctions vocales : à vérifier sur un vrai téléphone pendant le test fermé.
- La vérification anti-copie de l'appli laisse passer les installations faites par le Play Store :
  si un testeur voit « Cette copie d'Orion AI a été modifiée », préviens-moi.
- Nouveau fichier : `powershell -ExecutionPolicy Bypass -File app-android\build.ps1 -play`
