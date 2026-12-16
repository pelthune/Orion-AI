// Écrit dans CREDITS.md la section des dessins LPC (auteurs, licences, liens), à partir de
// graphismes/lpc/sources/manifest.json (rempli par telecharger.js). La section est remplacée entre deux balises.
// Lancer depuis la racine du projet : node outils/lpc/credits.js
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", ".."), FILE = path.join(ROOT, "CREDITS.md");
const man = JSON.parse(fs.readFileSync(path.join(ROOT, "graphismes", "lpc", "sources", "manifest.json"), "utf8"));
const cell = t => String(t).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
const lic = new Set();
let rows = "";
for (const id in man.elements) {
  const e = man.elements[id];
  for (const c of e.credits) {
    c.licences.forEach(l => lic.add(l));
    rows += `| ${cell(e.nom)} (\`${id}\`) | \`${cell(c.fichier)}\` | ${cell(c.auteurs.join(", "))} | ${cell(c.licences.join(", "))} | ${c.liens.map(u => `<${u}>`).join(" ")}${c.notes ? " — " + cell(c.notes) : ""} |\n`;
  }
}
const section = `<!-- LPC:DEBUT (section écrite par outils/lpc/credits.js, ne pas modifier à la main) -->
## Dessins du personnage : Liberated Pixel Cup (LPC)

L'avatar en couches (corps, tête, cheveux, tenues, armes, accessoires) utilise des dessins du projet libre
**Liberated Pixel Cup**, réunis par le **Universal LPC Spritesheet Character Generator**
(<https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator>, téléchargés le ${man.date}).

- Fichiers d'origine : \`graphismes/lpc/sources/\` (planches telles quelles, avec \`manifest.json\` et \`palettes.json\`).
- Dans l'appli : bandes découpées et réencodées dans \`systeme.html\` (\`<script id="orion-lpc">\`), puis recolorées
  au lancement (peau, cheveux, tissus, métal, yeux). Ce sont des **modifications** des dessins d'origine.
- Outils : \`outils/lpc/\` (\`selection.json\`, \`telecharger.js\`, \`assembler.js\`, \`credits.js\`).
- Licences présentes : ${[...lic].join(", ")}. Chaque dessin est disponible sous **au moins une** des licences listées
  sur sa ligne ; Orion l'utilise sous la plus permissive (CC0, sinon OGA-BY / CC-BY, sinon CC-BY-SA).
- Obligations : citer les auteurs ci-dessous (fait ici et dans l'appli, bouton « Crédits » en bas de l'écran) ;
  pour les dessins seulement en CC-BY-SA, les versions modifiées restent sous CC-BY-SA (les planches modifiées
  peuvent être extraites de \`systeme.html\`) ; la clause CC-BY-SA 3.0 interdit d'empêcher techniquement la
  réutilisation de ces dessins (DRM) : la vérification de signature de l'APK protège le code, pas les dessins,
  qui restent lisibles dans la page.
- Crédits complets du générateur : <https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator/blob/master/CREDITS.csv>

| Élément | Fichiers d'origine (spritesheets/) | Auteurs | Licences | Liens |
|---|---|---|---|---|
${rows}<!-- LPC:FIN -->`;
let md = fs.readFileSync(FILE, "utf8");
if (/<!-- LPC:DEBUT[\s\S]*?<!-- LPC:FIN -->/.test(md)) md = md.replace(/<!-- LPC:DEBUT[\s\S]*?<!-- LPC:FIN -->/, () => section);
else md = md.replace(/\n## Sons/, () => "\n" + section + "\n\n## Sons");
fs.writeFileSync(FILE, md);
console.log("CREDITS.md : " + rows.split("\n").length + " lignes LPC");
