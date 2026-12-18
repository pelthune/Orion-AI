# Politique de confidentialité — Orion AI

Dernière mise à jour : 18 décembre 2026

Orion AI est une application de progression personnelle (quêtes, statistiques, assistant « Orion »).
Projet non officiel et gratuit, sans lien avec Anthropic, Google, OpenRouter, Groq, Mistral, Cohere, NVIDIA ni Supabase.

## En bref
- Pas de publicité, pas de mesure d'audience, pas de revente de données.
- L'auteur de l'application ne reçoit aucune de tes données et n'exploite aucun serveur pour l'application.
- Tes données restent sur ton appareil, sauf si tu actives toi-même un des services ci-dessous.

## Données enregistrées sur ton appareil
Ton pseudo et ce que tu notes dans l'application : quêtes, sport et poids de corps, sommeil, consommations
suivies (par exemple tabac ou alcool), apprentissage, lectures, journal, épargne, quêtes sociales, classes,
avatar, conversations avec Orion, faits retenus par Orion (voir « Mémoire d'Orion ») et recherches.
Tes clés API sont chiffrées sur le téléphone (Android ou iPhone) et sur le PC.

## Services facultatifs (seulement si tu les utilises)
**Assistant IA.** Si tu ajoutes ta propre clé API, chaque demande est envoyée au fournisseur que tu as choisi
(Anthropic, Google, OpenRouter et l'hébergeur du modèle, Groq, Mistral, Cohere ou NVIDIA). Elle contient ton message, les derniers messages
de la conversation et un résumé de tes données pour que l'assistant puisse t'aider. Ce résumé peut inclure :
pseudo, statistiques, quêtes, pénalités, consommations suivies, sommeil, sport et poids, apprentissage, lectures,
extraits récents du journal, épargne, quêtes sociales et classes. Si tu demandes à l'assistant de consulter
ton agenda, les rendez-vous lus lui sont aussi envoyés. La politique du fournisseur choisi s'applique ; avec
les offres gratuites, les messages peuvent être conservés, lus ou réutilisés par le fournisseur, par exemple
pour améliorer ses modèles.
La connexion guidée à OpenRouter ouvre son site dans ton navigateur ; la réponse revient directement à
l'application sur ton appareil. « Coller et vérifier » ne lit le presse-papiers que lorsque tu appuies sur le bouton,
et la vérification envoie la clé uniquement à son fournisseur.

**Mémoire d'Orion.** Avec une IA connectée, Orion retient quelques faits durables sur toi, tirés de tes
messages : objectifs, préférences, contraintes (par exemple « Le joueur veut courir un 10 km en mars »).
Pour cela, après une dizaine de réponses ou quand tu quittes la conversation, une demande supplémentaire part
chez ton fournisseur d'IA avec tes derniers messages et les faits déjà retenus. Les faits obtenus (50 au plus,
les plus anciens remplacés) sont enregistrés dans l'application, envoyés au fournisseur au début de chaque
demande à l'assistant, et synchronisés si tu utilises la synchronisation. Les clés API, mots de passe, codes et
numéros de carte sont masqués avant tout envoi et ne sont jamais retenus. Dans Réglages › « Ce qu'Orion
retient de toi », tu peux lire tous les faits, en supprimer un, tout effacer ou désactiver la mémoire.
Sans clé API, la mémoire ne fonctionne pas.

**Recherche web.** Tes recherches sont traitées par le fournisseur d'IA ou ouvertes sur le site choisi
(Google, YouTube, Wikipédia, Reddit, actualités).

**Synchronisation.** Si tu configures un serveur Supabase (le tien ou celui d'une personne en qui tu as confiance),
et que tu crées un compte, ton adresse e-mail et les données de l'application (dont le journal et les
conversations, mais pas les clés API) y sont enregistrées. La personne qui administre ce serveur peut
techniquement accéder à ces données. La connexion avec Google transmet ton adresse e-mail à ce serveur.

**Micro et voix.** Le micro n'est utilisé que lorsque tu appuies sur le bouton. La reconnaissance et la synthèse
vocales sont assurées par les services de ton téléphone (souvent Google), selon leur propre politique.
L'application n'enregistre pas de fichier audio.

**Agenda.** Avec ton autorisation, l'application lit les rendez-vous du téléphone, et en ajoute, modifie ou supprime seulement après ta confirmation.

**Notifications.** Les rappels sont programmés sur ton appareil.

**Polices d'affichage.** Elles sont chargées depuis Google Fonts, qui reçoit alors ton adresse IP.

## Signaler une réponse de l'IA
Le bouton « Signaler cette réponse » masque la réponse et ouvre la page de signalement du projet sur GitHub.
La conversation n'y est pas envoyée automatiquement. Les signalements y sont publics : n'y mets aucune
information personnelle.

## Supprimer tes données
- **Sur l'appareil :** réinitialise un onglet, supprime le profil, ou désinstalle l'application
  (sur Android, la désinstallation efface toutes ses données).
- **Mémoire d'Orion :** Réglages › « Ce qu'Orion retient de toi » › ✕ sur un fait, ou « Tout effacer ».
- **Compte de synchro :** dans l'application, Réglages & profils › « Supprimer mon compte ». Le compte et ses
  données sont effacés du serveur. Sans l'application, demande la suppression à la personne qui administre
  le serveur que tu utilises (elle peut le faire dans Supabase › Authentication › Users).
- **Fournisseurs d'IA :** adresse ta demande au fournisseur concerné.

## Âge
L'application n'est pas destinée aux enfants de moins de 15 ans.

## Contact
https://github.com/pelthune/Orion-AI/issues
