// Découpe les planches LPC téléchargées (graphismes/lpc/sources) en petites bandes utiles à Orion
// et les écrit dans systeme.html (<script id="orion-lpc">), en images data: pour qu'Android, le PC et l'iPhone
// puissent les recolorer dans un canvas (peau, cheveux, tissus) sans souci d'origine des fichiers.
// Lancer depuis la racine du projet : pc\node_modules\electron\dist\electron.exe outils\lpc\assembler.js
//
// Bandes gardées par couche (images de 64 px, ou 128 px pour l'attaque des armes) :
//   idleN = repos vu de dos (combat)       idleS = repos vu de face (Statut, création)
//   slash = attaque vue de dos              cast  = sort vu de dos        hurt = chute (K.O.)
const { app, BrowserWindow } = require("electron"); const path = require("path"), fs = require("fs"), url = require("url"), zlib = require("zlib");
// PNG à palette (les dessins LPC n'ont que quelques dizaines de couleurs) compressé au maximum : bien plus léger que toDataURL.
function png(w, h, rgba){
  const pal = new Map(), idx = Buffer.alloc(w * h);
  for(let i = 0; i < w * h; i++){ let k = rgba.readUInt32BE(i * 4); if((k & 255) === 0) k = 0; let n = pal.get(k); if(n === undefined){ n = pal.size; pal.set(k, n); } idx[i] = n; }
  if(pal.size > 256) throw new Error("plus de 256 couleurs");
  const cols = [...pal.keys()], raw = Buffer.alloc(h * (w + 1));
  for(let y = 0; y < h; y++){ raw[y * (w + 1)] = 0; idx.copy(raw, y * (w + 1) + 1, y * w, y * w + w); }
  const crcT = Array.from({length:256}, (_, n) => { let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for(const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3;
  const plte = Buffer.alloc(cols.length * 3), trns = Buffer.alloc(cols.length);
  cols.forEach((k, i) => { plte[i * 3] = k >>> 24; plte[i * 3 + 1] = (k >>> 16) & 255; plte[i * 3 + 2] = (k >>> 8) & 255; trns[i] = k & 255; });
  return "data:image/png;base64," + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("tRNS", trns),
    chunk("IDAT", zlib.deflateSync(raw, {level:9, memLevel:9})), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}
const ROOT = path.resolve(__dirname, "..", ".."), SRC = path.join(ROOT, "graphismes", "lpc", "sources"), PAGE = path.join(ROOT, "systeme.html");
// [nom de la bande, animation source, ligne dans la planche, nombre d'images]
// (5e valeur : animation de secours dont on reprend la 1re image, pour les objets sans « idle », comme le bâton)
const STRIPS = [["idleN", "idle", 0, 2, "walk"], ["idleS", "idle", 2, 2, "walk"], ["slash", "slash", 0, 6], ["cast", "spellcast", 0, 7], ["hurt", "hurt", 0, 6]];
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, webSecurity: false } });
  await w.loadURL("data:text/html,<canvas id=c></canvas>");
  // Découpe dans la page : renvoie une image PNG en data: (vide si l'animation n'existe pas pour cette couche).
  const crop = (file, size, strips) => w.webContents.executeJavaScript(`(async () => {
    const strips = ${JSON.stringify(strips)}, size = ${size}, c = document.getElementById("c"), x = c.getContext("2d");
    const load = f => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = f; });
    c.width = 7 * size; c.height = strips.length * size; x.clearRect(0, 0, c.width, c.height);
    let any = false;
    for(let k = 0; k < strips.length; k++){ const s = strips[k];
      // s.src : taille des images d'origine plus grande (192 px) : on garde le centre de chaque image (marge s.off).
      if(s.f && s.src){ const im = await load(s.f); if(im){ for(let i = 0; i < s.n; i++) x.drawImage(im, i * s.src + s.off, s.row * s.src + s.off, size, size, i * size, k * size, size, size); any = true; continue; } }
      if(s.f){ const im = await load(s.f); if(im){ x.drawImage(im, 0, s.row * size, s.n * size, size, 0, k * size, s.n * size, size); any = true; continue; } }
      if(s.alt){ const im = await load(s.alt); if(im){ for(let i = 0; i < s.n; i++) x.drawImage(im, 0, s.row * size, size, size, i * size, k * size, size, size); any = true; } } }
    if(!any) return null;
    const d = x.getImageData(0, 0, c.width, c.height).data; let s = ""; for(let i = 0; i < d.length; i += 8192) s += String.fromCharCode.apply(null, d.subarray(i, i + 8192));
    return {w:c.width, h:c.height, b:btoa(s)};
  })()`);
  const man = JSON.parse(fs.readFileSync(path.join(SRC, "manifest.json"), "utf8"));
  const out = { v: 1, strips: STRIPS.map(s => [s[0], s[3]]), pal: JSON.parse(fs.readFileSync(path.join(SRC, "palettes.json"), "utf8")), el: {}, cr: {} };
  let bytes = 0;
  for (const id in man.elements) {
    const e = man.elements[id], L = [];
    for (const c of e.couches) {
      // Attaques « oversize » (192 px) : recadrées au centre en 128 px, comme les attaques agrandies classiques.
      const big = c.taille === 192, layer = { z: c.z, s: big ? 128 : c.taille, img: {} };
      for (const v in c.fichiers) for (const b in c.fichiers[v]) {
        const files = c.fichiers[v][b], f = a => files[a] ? url.pathToFileURL(path.join(SRC, files[a])).href : null;
        // Couche d'attaque agrandie (128 px) : une seule bande, l'attaque vue de dos.
        const strips = big ? [{ f: f("slash"), row: 0, n: 6, src: 192, off: 32 }] : c.taille === 128 ? [{ f: f("slash"), row: 0, n: 6 }] : STRIPS.map(s => ({ f: f(s[1]), alt: s[4] ? f(s[4]) : null, row: s[2], n: s[3] }));
        const r = await crop(null, big ? 128 : c.taille, strips); if (!r) continue;
        const data = png(r.w, r.h, Buffer.from(r.b, "base64"));
        (layer.img[v] ||= {})[b] = data; bytes += data.length;
      }
      if (Object.keys(layer.img).length) L.push(layer);
    }
    out.el[id] = { rc: e.recolors, L };
    out.cr[id] = { nom: e.nom, credits: e.credits.map(c => ({ a: c.auteurs, l: c.licences, u: c.liens })) };
  }
  const js = "window.ORION_LPC = " + JSON.stringify(out).replace(/</g, "\\u003c") + ";";
  let src = fs.readFileSync(PAGE, "utf8");
  const tag = `<script id="orion-lpc">${js}</script>`;
  if (/<script id="orion-lpc">[\s\S]*?<\/script>/.test(src)) src = src.replace(/<script id="orion-lpc">[\s\S]*?<\/script>/, () => tag);
  else src = src.replace(/(<script id="orion-en">[\s\S]*?<\/script>)/, (m) => m + "\n" + tag);
  fs.writeFileSync(PAGE, src);
  console.log(Object.keys(out.el).length, "éléments,", (bytes / 1024).toFixed(0), "Ko d'images (base64) dans systeme.html");
  app.quit();
});
