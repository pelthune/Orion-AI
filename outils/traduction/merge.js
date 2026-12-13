// Assemble le dictionnaire français → anglais et l'écrit dans <script id="orion-en"> de systeme.html.
const fs = require("fs"), S = process.argv[2], page = process.argv[3];
const fr = JSON.parse(fs.readFileSync(S + "/fr.json")), extra = JSON.parse(fs.readFileSync(S + "/extra.json"));
const D = {}; let n = 0, bad = [];
const load = (file, list) => fs.readFileSync(file, "utf8").split(/\r?\n/).forEach(l => {
  const m = /^(\d+)\t(.+)$/.exec(l); if(!m) return;
  const f = list[+m[1]]; if(f == null){ bad.push("index " + m[1]); return; }
  const ph = s => (s.match(/\{\d+\}/g) || []).sort().join();
  if(ph(f) !== ph(m[2])) bad.push(`placeholders ${m[1]}: ${f} → ${m[2]}`);
  D[f] = m[2]; n++;
});
for(let i = 0; i < 8; i++) load(`${S}/en${i}.txt`, fr);
load(`${S}/en8.txt`, extra);
if(fs.existsSync(`${S}/en9.txt`)) fs.readFileSync(`${S}/en9.txt`, "utf8").split(/\r?\n/).forEach(l => { const m = /^(.+?)\t(.+)$/.exec(l); if(m){ D[m[1]] = m[2]; n++; } });
let src = fs.readFileSync(page, "utf8");
const js = JSON.stringify(D).replace(/</g, "\\u003c");
src = src.replace(/<script id="orion-en">[\s\S]*?<\/script>/, () => `<script id="orion-en">window.ORION_EN = ${js};</script>`);
fs.writeFileSync(page, src);
console.log(n, "traductions,", Object.keys(D).length, "uniques,", (js.length / 1024).toFixed(0), "Ko");
bad.forEach(b => console.log("!", b));
