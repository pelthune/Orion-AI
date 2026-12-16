# Crédits : origine et licence des dessins et des sons

Ce fichier liste l'origine de chaque dessin et de chaque son d'Orion AI. À tenir à jour à chaque ajout.

## Dessins

| Fichiers | Origine | Licence / droits |
|---|---|---|
| `graphismes/web/img/avatar-01` à `avatar-12` (de face `.jpg`, de dos `-dos.png`), `avatar-monarque`, `avatar-conquerant`, `avatar-erudit` | Générés avec DALL·E 3 dans ChatGPT par l'auteur du projet, à partir des prompts de `graphismes/PROMPTS-DALLE3.md` | Conditions d'utilisation d'OpenAI : les images générées appartiennent à l'utilisateur, usage commercial autorisé, pas de crédit obligatoire. |
| `graphismes/web/img/monstre-*` (17 monstres) | Idem (DALL·E 3 via ChatGPT) | Idem |
| `graphismes/web/img/decor-*` (6 décors de portail) | Idem | Idem |
| `graphismes/web/img/salle-*` (4 salles) | Idem | Idem |
| `graphismes/web/img/rang-*` (6 insignes de rang) | Idem | Idem |
| Avatar « dessin » personnalisable (SVG dans `systeme.html`, fonction `avatarSVG`) | Dessiné dans le code pour le projet | Original, propriété du projet |
| Accessoires posés sur les portraits (lunettes, casque, bandeau, couronne : SVG dans `systeme.html`) | Dessinés dans le code pour le projet | Original, propriété du projet |
| Effets de combat (étincelles, onde de choc, trait de coupe, projectile de mana, chiffres) | Dessinés en CSS et SVG dans `systeme.html` | Original, propriété du projet |
| Monstres sans illustration, décorations des couloirs, icônes des boutons | Emojis du système (police du téléphone) | Affichés avec la police du système : aucune image incluse dans l'appli |

À noter : les images générées par IA ne sont en général pas protégées par le droit d'auteur, ce qui veut dire
que d'autres pourraient aussi les réutiliser. Les personnages ne doivent pas imiter de personnage connu
(c'est l'objet de l'étape 3 de la refonte : l'avatar `avatar-01` ressemble trop à un personnage existant).

## Sons

| Sons | Origine | Licence / droits |
|---|---|---|
| Combat : élan, coup, coup critique, coup reçu, magie, bouclier, garde, esquive, soin, charge du gardien, K.O., monstre vaincu, victoire, défaite (fonction `sfx` dans `systeme.html`) | Fabriqués dans le code avec Web Audio (oscillateurs et bruit filtré), aucun fichier audio | Original, propriété du projet |
| Bips de l'interface et des mini-jeux (fonctions `tone` et `blip`) | Fabriqués dans le code avec Web Audio | Original, propriété du projet |

## Polices

| Police | Origine | Licence |
|---|---|---|
| Chakra Petch, IBM Plex Sans, Share Tech Mono (chargées depuis Google Fonts) | fonts.google.com | SIL Open Font License 1.1 |
