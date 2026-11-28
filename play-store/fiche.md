# Fiche Google Play — Le Système

## Textes à copier
**Nom de l'application** (30 caractères max)
Le Système : quêtes & progrès

**Description courte** (80 caractères max)
Transforme tes habitudes en quêtes : stats, rangs, avatar et assistant Orion.

**Description complète**
Le Système transforme ta progression personnelle en jeu de rôle.

• Choisis ce que tu veux suivre : sport, hygiène, repas, sommeil, apprentissage, lecture, épargne, confiance…
• Valide tes quêtes du jour, gagne de l'XP et monte en rang, de E jusqu'au très difficile rang S.
• Personnalise ton avatar et débloque des titres honorifiques avec l'or gagné.
• Crée des classes spéciales : quand un grand événement arrive dans ta vie, ton personnage s'éveille, pour de bon.
• Reçois des rappels et des conseils pour garder l'équilibre.
• Assistant « Orion » (facultatif) : il répond à l'écrit ou à la voix et remplit le Système pour toi.

L'assistant demande ta propre clé API (Anthropic, Google ou OpenRouter). Certaines offres sont gratuites mais limitées,
d'autres payantes selon l'usage. La synchronisation, facultative, utilise ton propre projet Supabase.
Aucune publicité, aucune mesure d'audience. L'application ne remplace pas un avis médical.

**Catégorie :** Productivité
**Politique de confidentialité :**
https://github.com/pelthune/le-systeme-jarvis-et-solo-leveling/blob/main/PRIVACY.md
**Lien de suppression de compte :**
https://github.com/pelthune/le-systeme-jarvis-et-solo-leveling/blob/main/PRIVACY.md#supprimer-tes-données

## Images
- Icône 512 × 512 : `app-android/icone-512.png`
- Bannière 1024 × 500 : `play-store/banniere.png`
- Captures d'écran (au moins 2) : à faire sur ton téléphone, sans données personnelles (utilise un profil de test).
  Google refuse les images dont le grand côté dépasse 2 fois le petit : recadre-les en 9:16.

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
- Contenu généré par IA : oui ; bouton « Signaler cette réponse » sous les réponses.
- Public visé : 15 ans et plus (ne coche aucune tranche « enfants »).
- Classification du contenu : réponds honnêtement ; mentionne le suivi du tabac et de l'alcool (pour les réduire).
- Santé : l'app suit sommeil, sport et consommations ; remplis la déclaration « applications de santé » si elle est demandée.
- Autorisations : micro (parler à l'assistant, à la demande), agenda (afficher et ajouter des rendez-vous après
  confirmation), notifications (rappels), internet.

## Étapes (à faire par toi)
1. Créer le compte développeur sur https://play.google.com/console (paiement et vérification d'identité).
   Un compte personnel affiche publiquement certaines informations : lis ce que Google montre avant de valider.
   Pour le contact public, utilise une adresse e-mail dédiée au projet.
2. Créer l'application (gratuite, en français).
3. Activer « Play App Signing » (proposé par défaut). La clé de `app-android/signature/` devient ta clé d'envoi :
   garde-la sauvegardée et privée.
4. Test fermé : envoyer `app-android/play/LeSysteme.aab`, ajouter au moins 12 testeurs, les garder inscrits
   14 jours d'affilée.
5. Remplir la fiche et les déclarations ci-dessus.
6. Demander l'accès à la production, puis publier.

## Bon à savoir
- La version Play Store est signée par Google : elle ne s'installe pas par-dessus l'APK téléchargé sur GitHub.
  Avant de passer de l'un à l'autre, active la synchro, sinon la désinstallation efface les données.
- Chaque nouvel envoi demande un numéro de version plus grand : `$versionCode` dans `app-android/build.ps1`.
- Connexion Google (synchro) et fonctions vocales : à vérifier sur un vrai téléphone pendant le test fermé.
- Nouveau fichier : `powershell -ExecutionPolicy Bypass -File app-android\build.ps1 -play`
