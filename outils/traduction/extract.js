// Extrait les textes français affichables de systeme.html : littéraux JS (texte entre balises), modèles `${}` en motifs, texte HTML statique.
const fs = require("fs");
const src = fs.readFileSync(process.argv[2], "utf8");
const out = new Map(); // texte -> nb
const add = t => { t = t.replace(/\s+/g, " ").trim(); if(!t || !/[A-Za-zÀ-ÿ]{2}/.test(t)) return; if(/^[\w$.\-]+$/.test(t) && !/[À-ÿ]/.test(t) && !/^[A-ZÀ-Ý][a-zà-ÿ]+$/.test(t)) return; out.set(t, (out.get(t) || 0) + 1); };
// Découpe un texte (avec {0} pour les ${}) en morceaux de texte hors balises / hors style.
function harvest(s){
  s = s.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<script[\s\S]*?<\/script>/g, " ");
  // attributs à traduire
  s.replace(/\b(?:placeholder|title|aria-label|alt|data-tip)="([^"]*)"/g, (m, v) => { add(v); return m; });
  const noTags = s.split(/<[^>]*>/);
  if(noTags.length > 1 || !/[<>]/.test(s)) noTags.forEach(add);
}
// Tokenizer JS minimal
function scanJS(code){
  let i = 0, n = code.length, last = "";
  function readTemplate(){ // après `
    let parts = "", ph = 0;
    while(i < n){
      const c = code[i];
      if(c === "\\"){ parts += code[i + 1] === "n" ? "\n" : code[i + 1]; i += 2; continue; }
      if(c === "`"){ i++; break; }
      if(c === "$" && code[i + 1] === "{"){ i += 2; scanExpr(); parts += "{" + (ph++) + "}"; continue; }
      parts += c; i++;
    }
    harvest(parts);
  }
  function scanExpr(){ let depth = 1; scan(() => { if(code[i] === "{") depth++; else if(code[i] === "}"){ depth--; if(!depth){ i++; return true; } } return false; }); }
  function scan(stop){
    while(i < n){
      if(stop && stop()) return;
      const c = code[i];
      if(c === "/" && code[i + 1] === "/"){ while(i < n && code[i] !== "\n") i++; continue; }
      if(c === "/" && code[i + 1] === "*"){ i = code.indexOf("*/", i + 2) + 2; continue; }
      if(c === "'" || c === '"'){ let s = ""; i++; while(i < n && code[i] !== c){ if(code[i] === "\\"){ s += code[i + 1] === "n" ? "\n" : code[i + 1]; i += 2; } else s += code[i++]; } i++; harvest(s); last = "s"; continue; }
      if(c === "`"){ i++; readTemplate(); last = "s"; continue; }
      if(c === "/" && (/[(,=:\[!&|?{};+\-*%<>~^]/.test(last) || last === "" || /\b(return|typeof|case|in|of)$/.test(code.slice(Math.max(0, i - 8), i).trim()))){
        i++; let cls = false; while(i < n){ const d = code[i]; if(d === "\\"){ i += 2; continue; } if(d === "[") cls = true; else if(d === "]") cls = false; else if(d === "/" && !cls) break; else if(d === "\n") break; i++; } i++; while(/[a-z]/.test(code[i])) i++; last = "r"; continue;
      }
      if(!/\s/.test(c)) last = /[\w$)\]]/.test(c) ? "w" : c;
      i++;
    }
  }
  scan(null);
}
// HTML statique hors <script>, puis chaque <script>
const html = src.replace(/(<script[^>]*>)([\s\S]*?)<\/script>/g, (m, tag, js) => { if(!/application\/json|id="orion-en"/.test(tag)) scanJS(js); return " "; });
harvest(html);
const arr = [...out.keys()];
fs.writeFileSync(process.argv[3], JSON.stringify(arr, null, 0));
console.log("textes :", arr.length, "| motifs avec {n} :", arr.filter(t => /\{\d\}/.test(t)).length, "| caractères :", arr.join("").length);
