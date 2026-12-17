// Vérifie la banque du quiz (questions.txt) et l'écrit dans systeme.html, entre les repères QZ_BANK.
// Usage, depuis la racine du projet : node outils/quiz/injecter.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(__dirname, "questions.txt"), "utf8");
const THEMES = ["general", "histoire", "sciences", "geo", "sport", "jeux"];
const rows = [], errs = [], seenFr = new Map(), seenEn = new Map();
src.split(/\r?\n/).forEach((line, n)=>{
  if(!line.trim() || line.trim().startsWith("#")) return;
  const f = line.split("|").map(s=>s.trim()), at = `ligne ${n + 1}`;
  if(f.length !== 12) return errs.push(`${at} : ${f.length} champs au lieu de 12`);
  const [th, lv, qf, ...rest] = f, af = rest.slice(0, 4), qe = rest[4], ae = rest.slice(5, 9);
  if(!THEMES.includes(th)) errs.push(`${at} : thème inconnu « ${th} »`);
  if(!["1", "2", "3"].includes(lv)) errs.push(`${at} : niveau « ${lv} »`);
  if(f.some(x=>!x)) errs.push(`${at} : champ vide`);
  if(new Set(af.map(s=>s.toLowerCase())).size !== 4) errs.push(`${at} : réponses FR en double`);
  if(new Set(ae.map(s=>s.toLowerCase())).size !== 4) errs.push(`${at} : réponses EN en double`);
  if(f.some(x=>x.length > 230)) errs.push(`${at} : texte trop long`);
  const kf = qf.toLowerCase(), ke = qe.toLowerCase();
  if(seenFr.has(kf)) errs.push(`${at} : question FR déjà posée ${seenFr.get(kf)}`); else seenFr.set(kf, at);
  if(seenEn.has(ke)) errs.push(`${at} : question EN déjà posée ${seenEn.get(ke)}`); else seenEn.set(ke, at);
  rows.push([th, +lv, qf, af, qe, ae]);
});
const count = {};
rows.forEach(r=>{ const k = r[0] + " " + r[1]; count[k] = (count[k] || 0) + 1; });
THEMES.forEach(t=>[1, 2, 3].forEach(l=>{ if((count[t + " " + l] || 0) < 12) errs.push(`${t} niveau ${l} : seulement ${count[t + " " + l] || 0} questions (12 au moins)`); }));
if(errs.length){ console.error(errs.join("\n")); process.exit(1); }
const file = path.join(root, "systeme.html");
let html = fs.readFileSync(file, "utf8");
const A = "/* QZ_BANK:debut */", B = "/* QZ_BANK:fin */", i = html.indexOf(A), j = html.indexOf(B);
if(i < 0 || j < i) { console.error("Repères QZ_BANK introuvables dans systeme.html"); process.exit(1); }
const body = "\nconst QZ_BANK = [\n" + rows.map(r=>"  " + JSON.stringify(r).replace(/</g, "\\u003c")).join(",\n") + "\n];\n";
html = html.slice(0, i + A.length) + body + html.slice(j);
fs.writeFileSync(file, html);
console.log(`${rows.length} questions écrites dans systeme.html`);
THEMES.forEach(t=>console.log(`  ${t.padEnd(9)} ${[1, 2, 3].map(l=>count[t + " " + l]).join(" / ")}`));
