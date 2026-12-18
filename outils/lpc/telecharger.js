// Télécharge depuis le dépôt du générateur LPC uniquement les images listées dans selection.json,
// avec leurs crédits (auteurs, licences, liens). Résultat : graphismes/lpc/sources/ + manifest.json.
// Lancer depuis la racine du projet : node outils/lpc/telecharger.js
// Mode ajout : node outils/lpc/telecharger.js id1 id2 … télécharge seulement ces éléments (pris dans selection.json),
// sans rien effacer, et les ajoute à manifest.json (les autres éléments et les palettes restent tels quels).
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", ".."), SEL = require("./selection.json");
const OUT = path.join(ROOT, "graphismes", "lpc", "sources");
const API = "https://api.github.com/repos/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator/git/trees/master?recursive=1";

async function get(url, binary){
  const r = await fetch(url, {headers:{"User-Agent":"orion-lpc-outil"}});
  if(r.status === 404) return null;
  if(!r.ok) throw new Error(r.status + " " + url);
  return binary ? Buffer.from(await r.arrayBuffer()) : r.text();
}
(async () => {
  const tree = JSON.parse(await get(API)).tree.map(e => e.path).filter(p => p.startsWith("sheet_definitions/") && p.endsWith(".json"));
  const only = process.argv.slice(2), add = only.length > 0, manPath = path.join(OUT, "manifest.json");
  if(add && !fs.existsSync(manPath)) throw new Error("Mode ajout : lance d'abord le téléchargement complet.");
  if(!add){ fs.rmSync(OUT, {recursive:true, force:true}); fs.mkdirSync(OUT, {recursive:true}); }
  const manifest = add ? JSON.parse(fs.readFileSync(manPath, "utf8")) : {source:SEL.depot, date:new Date().toISOString().slice(0, 10), elements:{}};
  if(add) manifest.ajouts = Object.assign(manifest.ajouts || {}, Object.fromEntries(only.map(id => [id, new Date().toISOString().slice(0, 10)])));
  let n = 0, octets = 0;
  for(const it of SEL.elements.filter(e => !add || only.includes(e.id))){
    const defPath = tree.find(p => p.endsWith("/" + it.id + ".json"));
    if(!defPath){ console.log("définition introuvable :", it.id); continue; }
    const def = JSON.parse(await get(SEL.depot + defPath));
    const corps = it.corps || SEL.corps, variants = it.variant || [null], used = new Set();
    const entry = {nom:def.name, recolors:def.recolors || null, couches:[], credits:[]};
    for(const lk of Object.keys(def).filter(k => /^layer_\d+$/.test(k)).sort((a, b) => +a.slice(6) - +b.slice(6))){
      const L = def[lk], custom = L.custom_animation || null;
      // seules les attaques « slash » agrandies servent : 128 px, ou 192 px (« oversize », recadrées en 128 par assembler.js)
      if(custom && custom !== "slash_128" && custom !== "slash_oversize") continue;
      const couche = {n:+lk.slice(6), z:L.zPos, taille:custom === "slash_oversize" ? 192 : custom ? 128 : 64, fichiers:{}};
      for(const v of variants) for(const b of corps){
        const base = L[b]; if(!base) continue;
        const anims = custom ? ["slash"] : SEL.animations.concat(it.plus || []);
        for(const a of anims){
          const cands = custom ? [base + (v || "") + ".png", base + ".png"]
            : v ? [base + a + "/" + v + ".png", base + a + ".png"] : [base + a + ".png"];
          for(const c of cands){
            const buf = await get(SEL.depot + "spritesheets/" + c, true); if(!buf) continue;
            const rel = path.join(it.id, v || "base", b, "L" + couche.n + "_" + a + ".png");
            fs.mkdirSync(path.dirname(path.join(OUT, rel)), {recursive:true}); fs.writeFileSync(path.join(OUT, rel), buf);
            ((couche.fichiers[v || "base"] ||= {})[b] ||= {})[a] = rel.replace(/\\/g, "/");
            used.add(c); n++; octets += buf.length; break;
          }
        }
      }
      if(Object.keys(couche.fichiers).length) entry.couches.push(couche);
    }
    // Crédits des fichiers réellement utilisés (sinon tous ceux de la définition).
    const cr = (def.credits || []).filter(c => [...used].some(u => u.startsWith(c.file)));
    entry.credits = (cr.length ? cr : def.credits || []).map(c => ({fichier:c.file, auteurs:c.authors, licences:c.licenses, liens:c.urls, notes:c.notes || ""}));
    manifest.elements[it.id] = entry;
    console.log(it.id.padEnd(28), entry.couches.length + " couche(s)", [...new Set(entry.credits.flatMap(c => c.licences))].join(" / "));
  }
  fs.writeFileSync(manPath, JSON.stringify(manifest, null, 1));
  if(add){ console.log(`${n} images, ${(octets / 1024).toFixed(0)} Ko ajoutées -> ${OUT}`); return; }
  // Palettes de couleurs (peau, cheveux, tissus, métal, yeux) : la première est la couleur de base des images.
  const pal = {};
  for(const m of ["body", "hair", "cloth", "metal", "eye"]) pal[m] = JSON.parse(await get(SEL.depot + "palette_definitions/" + m + "/" + m + "_ulpc.json"));
  fs.writeFileSync(path.join(OUT, "palettes.json"), JSON.stringify(pal));
  console.log(`${n} images, ${(octets / 1024).toFixed(0)} Ko -> ${OUT}`);
})().catch(e => { console.error(e); process.exit(1); });
