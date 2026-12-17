// Vérifie les quêtes du Système (quetes.txt) et les messages (messages.txt), puis les écrit dans systeme.html,
// entre les repères SYSQ. Usage, depuis la racine du projet : node outils/quetes/injecter.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", ".."), errs = [];
const lines = f => fs.readFileSync(path.join(__dirname, f), "utf8").split(/\r?\n/).map((l, i)=>({l, n:i + 1})).filter(x=>x.l.trim() && !x.l.trim().startsWith("#"));
const CATS = ["general", "maison", "mental", "sport", "sommeil", "hygiene", "repas", "apprentissage", "lecture", "epargne", "social", "conso", "journal"];
const STATS = ["FOR", "VIT", "INT", "FORT", "CHA", "MEN", "DIS"];
const EVENTS = ["quete", "journee", "serie", "gelee", "penalite", "penfaite", "niveau", "rang", "matin", "aprem", "soir", "retour3", "retour7", "sysq"];
const quests = [], seen = new Set();
lines("quetes.txt").forEach(({l, n})=>{
  const f = l.split("|").map(s=>s.trim()), at = `quetes.txt ligne ${n}`;
  if(f.length !== 5 || f.some(x=>!x)) return errs.push(`${at} : il faut 5 champs remplis`);
  const [c, t, st, fr, en] = f;
  if(!CATS.includes(c)) errs.push(`${at} : objectif inconnu « ${c} »`);
  if(!["1", "2", "3"].includes(t)) errs.push(`${at} : taille « ${t} »`);
  if(!STATS.includes(st)) errs.push(`${at} : stat « ${st} »`);
  if(seen.has(fr.toLowerCase())) errs.push(`${at} : quête en double`); seen.add(fr.toLowerCase());
  quests.push([c, +t, st, fr, en]);
});
const msgs = Object.fromEntries(EVENTS.map(e=>[e, []]));
lines("messages.txt").forEach(({l, n})=>{
  const f = l.split("|").map(s=>s.trim()), at = `messages.txt ligne ${n}`;
  if(f.length !== 3 || f.some(x=>!x)) return errs.push(`${at} : il faut 3 champs remplis`);
  if(!msgs[f[0]]) return errs.push(`${at} : événement inconnu « ${f[0]} »`);
  if(msgs[f[0]].some(m=>m[0] === f[1])) errs.push(`${at} : message en double`);
  msgs[f[0]].push([f[1], f[2]]);
});
EVENTS.forEach(e=>{ if(msgs[e].length < 10) errs.push(`événement ${e} : ${msgs[e].length} messages (10 au moins)`); });
CATS.forEach(c=>[1, 2, 3].forEach(t=>{ if(!quests.some(q=>q[0] === c && q[1] === t)) errs.push(`objectif ${c} : aucune quête de taille ${t}`); }));
if(errs.length){ console.error(errs.join("\n")); process.exit(1); }
const file = path.join(root, "systeme.html");
let html = fs.readFileSync(file, "utf8");
const A = "/* SYSQ:debut */", B = "/* SYSQ:fin */", i = html.indexOf(A), j = html.indexOf(B);
if(i < 0 || j < i){ console.error("Repères SYSQ introuvables dans systeme.html"); process.exit(1); }
const J = x => JSON.stringify(x).replace(/</g, "\\u003c");
const body = "\nconst SYSQ_BANK = [\n" + quests.map(q=>"  " + J(q)).join(",\n") + "\n];\nconst SYS_MSG = {\n"
  + EVENTS.map(e=>`  ${e}:[\n` + msgs[e].map(m=>"    " + J(m)).join(",\n") + "\n  ]").join(",\n") + "\n};\n";
html = html.slice(0, i + A.length) + body + html.slice(j);
fs.writeFileSync(file, html);
const nm = EVENTS.reduce((a, e)=>a + msgs[e].length, 0);
console.log(`${quests.length} quêtes et ${nm} messages écrits dans systeme.html`);
console.log("  quêtes par taille : " + [1, 2, 3].map(t=>quests.filter(q=>q[1] === t).length).join(" / "));
console.log("  messages : " + EVENTS.map(e=>`${e} ${msgs[e].length}`).join(", "));
