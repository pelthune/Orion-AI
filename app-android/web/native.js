/* Orion AI · adaptateur Android
   Branche la page sur le téléphone à travers window.SystemeNative (Bridge.java) :
   - Orion : API Claude avec la clé de l'utilisateur (gardée côté Android, jamais lue ici), recherche web incluse
   - micro et voix du téléphone
   - agenda du téléphone (comptes Google inclus)
   - synchro par compte (Supabase), si l'app a été configurée avec un projet
   Il expose la même interface que les capacités d'artefact (window.claude.use), si bien que la page ne change presque pas. */
(function(){
"use strict";
const N = window.SystemeNative;
if(!N) return;
const CFG = window.SYSTEME_CONFIG || {};
const parse = s => { try{ return JSON.parse(s); }catch(e){ return null; } };
// Langue choisie dans l'app (bouton Français / English) : Orion répond, parle et écoute dans cette langue.
const EN = (() => { try{ return localStorage.getItem("orion-langue") === "en"; }catch(e){ return false; } })();
try{ if(N.setLangue) N.setLangue(EN ? "en" : "fr"); }catch(e){}
let seq = 0;
const nid = () => "n" + (++seq) + "-" + Date.now();

/* ---------------- réseau (fait par le téléphone) ---------------- */
const httpWait = {};
window.__nativeHttp = (id, status, body) => { const w = httpWait[id]; if(w){ delete httpWait[id]; w({status, body}); } };
const DESKTOP = !!N.desktop; // version PC (Electron) : pas de micro, de voix ni d'agenda du téléphone
// Réglage « Supprimer les animations » du téléphone : la page coupe ses animations (classe reduce-motion).
try{ if(typeof N.animationsReduites === "function" && N.animationsReduites()) document.documentElement.classList.add("reduce-motion"); }catch(e){}
function http(method, url, headers, body, keyProvider){
  if(N.httpAsync) return N.httpAsync(method, url, headers || {}, body == null ? "" : (typeof body === "string" ? body : JSON.stringify(body)), keyProvider || "");
  return new Promise(res => {
    const id = nid(); httpWait[id] = res;
    N.http(id, method, url, JSON.stringify(headers || {}), body == null ? "" : (typeof body === "string" ? body : JSON.stringify(body)), keyProvider || "");
  });
}
/* Streaming (Android : Bridge.httpStream) : la réponse arrive par paquets de lignes « data: {...} » (format SSE).
   Sur PC et iPhone, httpStream n'existe pas : tout continue comme avant, réponse complète d'un coup. */
const CAN_STREAM = typeof N.httpStream === "function";
const httpChunk = {};
window.__nativeHttpChunk = (id, chunk) => { const f = httpChunk[id]; if(f){ try{ f(chunk); }catch(e){} } };
// onChunk(lignes) renvoie true quand de vraies données sont arrivées : le délai « trop lent » repart alors de zéro.
// Si rien n'arrive pendant limit ms, la requête est coupée côté téléphone et slowErr() est renvoyée.
function streamPost(url, headers, body, keyProvider, onChunk, limit, slowErr, signal){
  return new Promise((resolve, reject) => {
    const id = nid();
    let timer = null, done = false;
    const stop = () => { done = true; clearTimeout(timer); delete httpWait[id]; delete httpChunk[id]; try{ N.httpCancel(id); }catch(e){} };
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { if(!done){ stop(); reject(slowErr()); } }, limit); };
    httpChunk[id] = chunk => { if(!done && onChunk(chunk)) arm(); };
    httpWait[id] = v => { if(done) return; done = true; clearTimeout(timer); delete httpChunk[id]; resolve(v); };
    if(signal) signal.addEventListener("abort", () => { if(!done) stop(); }, {once:true});
    arm();
    try{ N.httpStream(id, "POST", url, JSON.stringify(headers || {}), JSON.stringify(body), keyProvider || ""); }
    catch(e){ done = true; clearTimeout(timer); delete httpWait[id]; delete httpChunk[id]; resolve({status:-3, body:""}); }
  });
}
/* Reconstitue une réponse « chat completions » à partir du flux : texte (montré au fur et à mesure via onSaid)
   et appels d'outils (arguments reçus par morceaux). */
function chatStream(onSaid){
  let buf = "", content = "", shown = "", finish = null, error = null;
  const calls = [], byKey = {}, acc = {got:false};
  const take = j => {
    if(j.error){ error = j.error; return; }
    const ch = (Array.isArray(j.choices) ? j.choices : [])[0];
    if(!ch) return;
    if(ch.finish_reason) finish = ch.finish_reason;
    const d = ch.delta || ch.message || {};
    if(typeof d.content === "string") content += d.content;
    else if(Array.isArray(d.content)) content += d.content.map(c => (c && c.text) || "").join("");
    (Array.isArray(d.tool_calls) ? d.tool_calls : []).forEach(tc => {
      if(!tc) return;
      const k = typeof tc.index === "number" ? "i" + tc.index : tc.id ? "d" + tc.id : "n" + calls.length;
      let c = byKey[k];
      if(!c){ c = byKey[k] = {id:"", type:"function", function:{name:"", arguments:""}}; calls.push(c); }
      if(tc.id) c.id = tc.id;
      const f = tc.function || {};
      if(typeof f.name === "string" && f.name && !c.function.name.endsWith(f.name)) c.function.name += f.name;
      if(typeof f.arguments === "string") c.function.arguments += f.arguments;
      else if(f.arguments && typeof f.arguments === "object") c.function.arguments = JSON.stringify(f.arguments);
    });
  };
  acc.feed = chunk => {
    buf += chunk;
    let got = false, i;
    while((i = buf.indexOf("\n")) >= 0){
      const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
      if(!line.startsWith("data:")) continue; // lignes vides, « event: », commentaires d'attente (« : OPENROUTER PROCESSING »)
      const d = line.slice(5).trim();
      if(!d || d === "[DONE]") continue;
      const j = parse(d);
      if(j && typeof j === "object"){ acc.got = got = true; take(j); }
    }
    if(content !== shown){ shown = content; onSaid(content); }
    return got;
  };
  // Appels d'outils complets et lisibles ? Sinon on refait ce tour sans streaming (rien n'a encore été enregistré).
  acc.callsOk = () => calls.every(c => c.function.name && (!c.function.arguments.trim() || parse(c.function.arguments) !== null));
  acc.result = () => {
    if(error) return {error};
    calls.forEach((c, n) => { if(!c.id) c.id = "call_" + Date.now() + "_" + n; });
    const message = {role:"assistant", content};
    if(calls.length) message.tool_calls = calls;
    return {choices:[{message, finish_reason:finish}]};
  };
  return acc;
}
function raceAbort(p, signal, text){
  if(!signal) return p;
  return new Promise((res, rej) => {
    if(signal.aborted) return rej({code:"cancelled", message:"annulé", text});
    const onAbort = () => rej({code:"cancelled", message:"annulé", text});
    signal.addEventListener("abort", onAbort, {once:true});
    p.then(v => { signal.removeEventListener("abort", onAbort); res(v); }, e => { signal.removeEventListener("abort", onAbort); rej(e); });
  });
}

/* ---------------- Orion : choix du modèle (HTTP brut, pas de SDK possible dans cette page sans compilation) ---------------- */
const MODELS = {
  sonnet:{id:"claude-sonnet-5-5", label:"Sonnet 5.5", provider:"anthropic"},
  opus:{id:"claude-opus-5-5", label:"Opus 5.5", provider:"anthropic"},
  gemini:{id:"gemini-4-argon", label:"Gemini 4 Argon", provider:"gemini"},
  openrouter:{id:"openrouter/free", label:"OpenRouter (gratuit)", provider:"openrouter"},
  geminilibre:{label:"Google Gemini (gratuit)", provider:"geminilibre"},
  groq:{label:"Groq (gratuit)", provider:"groq"},
  mistral:{label:"Mistral (crédit nécessaire)", provider:"mistral"},
  cohere:{label:"Cohere (clé d'essai gratuite)", provider:"cohere"},
  nvidia:{label:"NVIDIA (essai gratuit)", provider:"nvidia"}
};
/* Fournisseurs gratuits au format « chat completions » (compatible OpenAI).
   base : adresse officielle · prefer : modèles choisis en priorité dans la liste du fournisseur · fallback : modèle par défaut
   si la liste ne se charge pas · keep : modèles à proposer (offre gratuite) · maxTokens : longueur maximale d'une réponse. */
const COMPAT = {
  openrouter:{name:"OpenRouter", base:"https://openrouter.ai/api/v1", fallback:"openrouter/free", maxTokens:4000, console:"openrouter.ai/settings/credits"},
  geminilibre:{name:"Google Gemini", base:"https://generativelanguage.googleapis.com/v1beta/openai", fallback:"gemini-flash-latest", maxTokens:4000, console:"aistudio.google.com",
    keep:/^(gemini-.*flash|gemma-)/i, prefer:[/^gemini-flash-latest$/, /^gemini-[\d.]+-flash$/, /^gemini-[\d.]+-flash-lite$/, /flash/]},
  groq:{name:"Groq", base:"https://api.groq.com/openai/v1", fallback:"openai/gpt-oss-120b", maxTokens:1500, console:"console.groq.com",
    prefer:[/^openai\/gpt-oss-120b$/, /gpt-oss/, /llama.*70b/, /qwen/, /llama/]},
  mistral:{name:"Mistral", base:"https://api.mistral.ai/v1", fallback:"mistral-small-latest", maxTokens:3000, console:"console.mistral.ai",
    prefer:[/^mistral-small-latest$/, /^mistral-medium-latest$/, /^mistral-.*latest$/]},
  cohere:{name:"Cohere", base:"https://api.cohere.ai/compatibility/v1", fallback:"command-a-plus-05-2026", maxTokens:3000, console:"dashboard.cohere.com",
    prefer:[/^command-a-plus/, /^command-a-\d/, /^command-a/, /^command-r/]},
  nvidia:{name:"NVIDIA", base:"https://integrate.api.nvidia.com/v1", fallback:"nvidia/nemotron-3-ultra-550b-a55b", maxTokens:3000, console:"build.nvidia.com",
    prefer:[/nemotron.*ultra/, /mistral-large/, /gpt-oss/, /llama.*instruct/]}
};
// Modèles qui ne servent pas à discuter (images, son, recherche, modération…).
const NOT_CHAT = /embed|whisper|tts|speech|audio|transcri|guard|safety|rerank|image|vision-only|ocr|moderation|translate|reward|parse|detector|clip|imagen|veo|lyria|aqa|live|robotics|computer-use/i;
// OpenRouter : modèle open source gratuit choisi dans Réglages (par défaut, le routeur qui prend un modèle gratuit disponible).
const OR_ID = /^[a-z0-9._\/:-]{1,100}$/i;
function currentCompat(){ const m = MODELS[modelChoice()]; return COMPAT[m.provider] ? m.provider : "openrouter"; }
// Modèle retenu chez un fournisseur gratuit (« chosen » : choisi par l'utilisateur ou trouvé dans sa liste).
const slot = p => p === "openrouter" ? OR_KEY : "systeme-ia-" + p + (PID ? "-" + PID : "");
function chosen(p){ let m = null; try{ m = localStorage.getItem(slot(p)); }catch(e){} return m && OR_ID.test(m) ? m : ""; }
function orModel(p){ p = p || currentCompat(); return chosen(p) || COMPAT[p].fallback; }
// Profil actif : chaque profil a ses propres clés API et son propre modèle. Le premier profil (« principal ») garde les réglages d'origine.
function profileId(){ try{ const p = JSON.parse(localStorage.getItem("systeme-profils") || "null"); return p && p.current && p.current !== "principal" && /^[A-Za-z0-9]{1,24}$/.test(p.current) ? p.current : ""; }catch(e){ return ""; } }
const PID = profileId();
const kp = p => PID ? p + ":" + PID : p;
const MODEL_KEY = "systeme-modele" + (PID ? "-" + PID : "");
const OR_KEY = "systeme-or-modele" + (PID ? "-" + PID : "");
function modelChoice(){ let m = null; try{ m = localStorage.getItem(MODEL_KEY); }catch(e){} return MODELS[m] ? m : "sonnet"; }
const PROVIDER_NAME = {anthropic:"Anthropic", gemini:"Google", openrouter:"OpenRouter", geminilibre:"Google", groq:"Groq", mistral:"Mistral", cohere:"Cohere", nvidia:"NVIDIA"};
function toTurns(input){
  const turns = typeof input === "string" ? [{role:"user", content:input}] : input;
  const out = [];
  for(const t of turns){
    const last = out[out.length-1];
    if(last && last.role === t.role) last.content += "\n\n" + String(t.content);
    else out.push({role:t.role, content:String(t.content)});
  }
  return out;
}
function apiError(provider, status, body){
  const j = parse(body), msg = (j && j.error && (j.error.message || j.error.status)) || String(body || "");
  const who = PROVIDER_NAME[provider];
  const console_ = provider === "gemini" ? "aistudio.google.com" : COMPAT[provider] ? COMPAT[provider].console : "platform.claude.com/settings/billing";
  const free = COMPAT[provider] && provider !== "openrouter";
  if(free && (status === 413 || /request too large|context.{0,20}length|too many tokens|reduce (your|the) (message|prompt)/i.test(msg))) return {code:"too_big", message:msg, text:`Ta demande est trop grosse pour l'offre gratuite de ${who} : choisis un autre modèle ou un autre fournisseur dans Réglages.\n(Message de ${who} : ${msg.slice(0, 300)})`};
  if(free && status === 404) return {code:"upstream_error", message:msg, text:`Ce modèle n'existe pas ou n'est plus proposé par ${who} : choisis-en un autre dans Réglages.\n(Message de ${who} : ${msg.slice(0, 300)})`};
  if(free && status === 402) return {code:"no_credit", message:msg, text:`${who} demande un paiement : l'offre gratuite n'est pas (ou plus) disponible pour ce compte ou ce modèle. Choisis un autre fournisseur dans Réglages.\n(Message de ${who} : ${msg.slice(0, 300)})`};
  if(status === 429){
    // La vraie raison du blocage : message du fournisseur (OpenRouter met parfois le détail dans metadata.raw).
    const meta = j && j.error && j.error.metadata;
    const detail = [msg, meta && typeof meta.raw === "string" ? meta.raw : ""].filter(Boolean).join(" · ").slice(0, 300);
    let why = `${who} refuse la demande pour le moment : trop de demandes ou quota atteint. Réessaie dans quelques minutes.`;
    if(provider === "openrouter"){
      if(/per-day|daily/i.test(detail)) why = "Tu as atteint la limite de messages gratuits du jour sur OpenRouter. Elle se remet à zéro le lendemain.";
      else if(/per-min/i.test(detail)) why = "Trop de messages en une minute sur OpenRouter : attends une minute, puis réessaie.";
      else if(/upstream|provider returned/i.test(detail)) why = "Les modèles gratuits essayés sont saturés en ce moment (trop de monde). Réessaie dans quelques minutes, ou ajoute la clé d'une autre IA gratuite (Groq par exemple) dans Réglages pour que le relais prenne le relais.";
      else why = "Limite gratuite d'OpenRouter atteinte (ou modèle saturé) : réessaie un peu plus tard, ou choisis un autre modèle gratuit dans Réglages.";
    } else if(/credit|balance|billing/i.test(detail)) why = `Ton compte ${who} n'a pas assez de crédit ou la facturation n'est pas activée : vérifie sur ${console_}.`;
    return {code:"rate_limited", message:msg, text: why + (detail ? `\n(Détail ${who} : ${detail})` : "")};
  }
  if(provider === "openrouter" && status === 402) return {code:"no_credit", message:msg, text:`Ce modèle OpenRouter n'est pas gratuit : choisis un modèle « gratuit » dans Réglages.\n(Message d'OpenRouter : ${msg.slice(0, 300)})`};
  if(status === -2) return {code:"no_key", message:"Clé API manquante", text:`Ajoute ta clé API ${who} dans Réglages pour que je puisse réfléchir.`};
  if(status === -1) return {code:"upstream_error", message:"Pas de connexion internet."};
  if(status === 401 || status === 403 || /api key not valid|invalid api key|API_KEY_INVALID/i.test(msg)) return {code:"bad_key", message:msg, text:`Ta clé API est refusée par ${who}. Vérifie-la dans Réglages.`};
  if(provider === "gemini" && /free tier|billing|FAILED_PRECONDITION/i.test(msg)) return {code:"no_credit", message:msg, text:"Gemini 4 Argon n'est pas disponible sans facturation : active-la sur aistudio.google.com."};
  if(/credit|balance|billing|quota/i.test(msg)) return {code:"no_credit", message:msg, text:`Ton compte API n'a plus de crédit : recharge-le sur ${console_}.\n(Message de ${who} : ${msg.slice(0, 300)})`};
  if(status === 529 || status >= 500) return {code:"upstream_error", message:"Le service d'IA est surchargé, réessaie dans un instant."};
  return {code:"upstream_error", message:msg};
}
async function runTool(byName, name, args, signal){
  const t = byName[name];
  if(!t) return {ok:false, out:"Outil inconnu."};
  try{
    const out = await t.execute(args || {}, {signal: signal || new AbortController().signal});
    return {ok:true, out: typeof out === "string" ? out : JSON.stringify(out == null ? null : out)};
  }catch(e){ return {ok:false, out:"Erreur : " + ((e && e.message) || e)}; }
}

// Claude Sonnet 5.5 / Opus 5.5 : Messages API, recherche web côté Anthropic
const CLAUDE_API = "https://api.anthropic.com/v1/messages";
let webDisabled = false;
const CLAUDE_HEADERS = {"content-type":"application/json", "anthropic-version":"2026-10-21", "anthropic-beta":"server-side-fallback-2026-07-01"};
async function sampleClaude(model, input, opts){
  const signal = opts.signal;
  const client = opts.tools || [];
  const byName = {}; client.forEach(t => { byName[t.name] = t; });
  const tools = client.map(t => ({name:t.name, description:t.description, input_schema:t.inputSchema || {type:"object", properties:{}}}));
  // Recherche web côté Anthropic, limitée à la source choisie (YouTube, Wikipédia…) si besoin.
  const web = {type:"web_search_20260209", name:"web_search", max_uses:3};
  if(Array.isArray(opts.domains) && opts.domains.length) web.allowed_domains = opts.domains;
  let tools2 = webDisabled ? tools : tools.concat([web]), webNote = false;
  const messages = toTurns(input);
  let text = "", truncated = false;
  for(let round = 0; round < 10; round++){
    const body = {model:model.id, max_tokens:16000, messages, tools:tools2, output_config:{effort:"low"}, fallbacks:"default"};
    const r = await raceAbort(http("POST", CLAUDE_API, CLAUDE_HEADERS, body, kp("anthropic")), signal, text);
    // Recherche web désactivée sur le compte API : on répond sans le web, et on le signale.
    if(r.status === 400 && !webDisabled && /web.?search/i.test(String(r.body))){ webDisabled = true; webNote = true; tools2 = tools; round--; continue; }
    if(r.status !== 200){ const e = apiError("anthropic", r.status, r.body); if(text) e.text = text + (e.text ? "\n" + e.text : ""); throw e; }
    const msg = parse(r.body);
    if(!msg) throw {code:"upstream_error", message:"Réponse illisible.", text};
    if(msg.stop_reason === "refusal") throw {code:"refused", message:"Orion ne peut pas répondre à ça."};
    const content = msg.content || [];
    messages.push({role:"assistant", content}); // renvoyé tel quel (blocs de réflexion compris)
    const said = content.filter(b => b.type === "text").map(b => b.text).join("");
    if(said.trim()){ text = text ? text + "\n\n" + said : said; if(opts.onText){ try{ opts.onText({text, delta:said}); }catch(e){} } }
    if(msg.stop_reason === "pause_turn") continue;
    if(msg.stop_reason === "tool_use"){
      const calls = content.filter(b => b.type === "tool_use");
      const results = await Promise.all(calls.map(async c => {
        const r2 = await runTool(byName, c.name, c.input, signal);
        return r2.ok ? {type:"tool_result", tool_use_id:c.id, content:r2.out} : {type:"tool_result", tool_use_id:c.id, content:r2.out, is_error:true};
      }));
      if(signal && signal.aborted) throw {code:"cancelled", message:"annulé", text};
      messages.push({role:"user", content:results}); // tous les résultats dans un seul message
      continue;
    }
    truncated = msg.stop_reason === "max_tokens";
    break;
  }
  if(!text.trim()) throw {code:"empty_completion", message:"Réponse vide."};
  if(webNote) text += "\n\n(Recherche web désactivée sur ton compte Anthropic : active-la dans les réglages de ton organisation sur platform.claude.com. J'ai répondu sans le web.)";
  return {text, truncated, modelTierApplied:"default"};
}

// Gemini 4 Argon : Interactions API de Google, sans état (tout l'historique est renvoyé), recherche Google intégrée
const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta/interactions";
const GEMINI_HEADERS = {"content-type":"application/json", "Api-Revision":"2026-05-20"};
function geminiSchema(s){
  // Google n'accepte qu'un sous-ensemble du schéma : on garde type, description, enum, items, properties, required.
  if(!s || typeof s !== "object") return s;
  const out = {};
  for(const k of ["type","description","enum","required"]) if(s[k] !== undefined) out[k] = s[k];
  if(s.items) out.items = geminiSchema(s.items);
  if(s.properties){ out.properties = {}; for(const p in s.properties) out.properties[p] = geminiSchema(s.properties[p]); }
  return out;
}
async function sampleGemini(model, input, opts){
  const signal = opts.signal;
  const client = opts.tools || [];
  const byName = {}; client.forEach(t => { byName[t.name] = t; });
  const tools = client.map(t => ({type:"function", name:t.name, description:t.description, parameters:geminiSchema(t.inputSchema || {type:"object", properties:{}})}));
  tools.push({type:"google_search"});
  const history = toTurns(input).map(t => ({type: t.role === "user" ? "user_input" : "model_output", content:[{type:"text", text:t.content}]}));
  let text = "", truncated = false;
  for(let round = 0; round < 10; round++){
    const body = {model:model.id, input:history, tools, generation_config:{thinking_level:"low"}, store:false};
    const r = await raceAbort(http("POST", GEMINI_API, GEMINI_HEADERS, body, kp("gemini")), signal, text);
    if(r.status !== 200){ const e = apiError("gemini", r.status, r.body); if(text) e.text = text + (e.text ? "\n" + e.text : ""); throw e; }
    const res = parse(r.body);
    if(!res) throw {code:"upstream_error", message:"Réponse illisible.", text};
    const steps = res.steps || [];
    history.push(...steps); // renvoyés tels quels (réflexions et signatures comprises)
    const said = steps.filter(s => s.type === "model_output").map(s => (s.content || []).filter(c => c.type === "text").map(c => c.text).join("")).join("");
    if(said.trim()){ text = text ? text + "\n\n" + said : said; if(opts.onText){ try{ opts.onText({text, delta:said}); }catch(e){} } }
    const calls = steps.filter(s => s.type === "function_call");
    if(calls.length){
      const results = await Promise.all(calls.map(async c => {
        const r2 = await runTool(byName, c.name, c.arguments, signal);
        return {type:"function_result", name:c.name, call_id:c.id, result:[{type:"text", text:r2.out}]};
      }));
      if(signal && signal.aborted) throw {code:"cancelled", message:"annulé", text};
      history.push(...results);
      continue;
    }
    truncated = res.status === "incomplete";
    break;
  }
  if(!text.trim()) throw {code:"empty_completion", message:"Réponse vide."};
  return {text, truncated, modelTierApplied:"default"};
}

// Fournisseurs gratuits (OpenRouter, Gemini, Groq, Mistral, Cohere, NVIDIA) : format « chat completions », sans recherche web.
/* Modèles qui refusent le réglage de réflexion courte : retenus (aussi après redémarrage de l'app)
   pour ne pas perdre un aller-retour à chaque message. */
function memo(store){
  const mem = {};
  const read = () => { try{ return store ? JSON.parse(localStorage.getItem(store) || "{}") || {} : {}; }catch(e){ return {}; } };
  return {
    has: k => !!(mem[k] || read()[k]),
    add: k => { mem[k] = 1; if(!store) return; try{ const o = read(); o[k] = 1; localStorage.setItem(store, JSON.stringify(o)); }catch(e){} }
  };
}
const NO_EFFORT = memo("systeme-sans-effort");
const NO_STREAM = memo(null); // modèles qui gèrent mal le streaming : réponse complète d'un coup (le temps de la session)
async function sampleCompat(model, input, opts){
  const signal = opts.signal;
  const p = model.provider, C = COMPAT[p];
  const headers = {"content-type":"application/json"};
  if(p === "openrouter") headers["X-Title"] = "Orion AI";
  // Premier message avec ce fournisseur : on choisit un modèle dans sa liste actuelle.
  if(p !== "openrouter" && !chosen(p)){ try{ await raceAbort(freeModels(p), signal, ""); }catch(e){ if(e && e.code === "cancelled") throw e; } }
  let modelId = opts.forceModel || orModel(p);
  // « Gratuit (automatique) » peut tomber sur un modèle qui ne sait pas utiliser l'agenda ni les stats :
  // quand Orion a des outils, on prend nous-mêmes le meilleur modèle gratuit qui les gère (⚙), hors modèles saturés.
  // Même sans outils, on prend nous-mêmes le modèle gratuit le plus rapide plutôt qu'un modèle au hasard.
  if(p === "openrouter" && !opts.forceModel && modelId === "openrouter/free"){
    try{ const c = await raceAbort(orCandidates((opts.tools || []).length > 0), signal, ""); if(c[0]) modelId = c[0]; }
    catch(e){ if(e && e.code === "cancelled") throw e; }
  }
  const client = opts.tools || [];
  const byName = {}; client.forEach(t => { byName[t.name] = t; });
  let tools = client.map(t => ({type:"function", function:{name:t.name, description:t.description, parameters:t.inputSchema || {type:"object", properties:{}}}}));
  // Les petits modèles gratuits suivent mieux des consignes « système » et oublient vite la langue :
  // les règles d'Orion (1er message) deviennent le message système, et le français est rappelé à chaque tour.
  const turns = toTurns(input);
  const FR = EN ? "Always answer in English only, whatever the language of your instructions, tools or sources. Never answer in French."
    : "Réponds toujours et uniquement en français, quelle que soit la langue de tes instructions, des outils ou des sources. N'écris jamais en anglais.";
  const messages = [];
  if(turns.length > 1 && turns[0].role === "user") messages.push({role:"system", content:FR + "\n\n" + turns.shift().content});
  else messages.push({role:"system", content:FR});
  if(turns.length && turns[0].role === "assistant") turns.unshift({role:"user", content:"Bonjour."}); // certains modèles exigent que la conversation commence par l'utilisateur
  messages.push(...turns);
  const last = messages[messages.length - 1];
  if(last && last.role === "user") last.content += EN ? "\n\n(Answer in English.)" : "\n\n(Réponds en français.)";
  let text = "", truncated = false, noTools = false, needParams = p === "openrouter", ran = false;
  for(let round = 0; round < 10; round++){
    const body = {model:modelId, messages, max_tokens:C.maxTokens}, eKey = p + ":" + modelId;
    // Les modèles « réfléchissent » parfois longtemps avant de répondre : on demande partout une réflexion courte.
    if(p !== "openrouter" && !NO_EFFORT.has(eKey)) body.reasoning_effort = "low";
    if(p === "openrouter"){
      // Sur OpenRouter, en plus, l'hébergeur qui répond le plus vite est choisi.
      if(!NO_EFFORT.has(eKey)) body.reasoning = {effort:"low", exclude:true};
      body.provider = {sort:"latency"};
      if(needParams && tools.length) body.provider.require_parameters = true; // seulement des hébergeurs qui gèrent les outils
    }
    const t0 = Date.now(), limit = p === "openrouter" && !ran && !text ? 30000 : 90000;
    if(tools.length) body.tools = tools;
    // Un modèle gratuit peut rester bloqué très longtemps : on abandonne avec un message clair.
    // Sans streaming : réponse complète attendue au plus 30 s (90 s ensuite). En streaming : même délai, mais sans aucune donnée reçue.
    const slowErr = () => ({code:"upstream_error", slow:true, ran, model:modelId, message:"trop lent", text:(text ? text + "\n" : "") + `Le modèle gratuit (${modelId}) met trop de temps à répondre. Réessaie, ou choisis un autre modèle marqué ⚙ dans Réglages.`});
    let r, res;
    if(CAN_STREAM && !NO_STREAM.has(eKey)){
      // Streaming : le texte s'affiche pendant qu'il s'écrit.
      body.stream = true;
      const acc = chatStream(said => { if(opts.onText && said.trim()){ try{ opts.onText({text:(text ? text + "\n\n" : "") + said, delta:""}); }catch(e){} } });
      r = await raceAbort(streamPost(C.base + "/chat/completions", headers, body, kp(p), acc.feed, limit, slowErr, signal), signal, text);
      // Flux vide, appel impossible, modèle qui refuse le streaming ou appels d'outils illisibles : on refait ce tour sans streaming.
      if(r.status === -3 || (r.status === 200 && !acc.got && !String(r.body || "").trim())){ NO_STREAM.add(eKey); round--; continue; }
      if((r.status === 400 || r.status === 422) && /\bstream(ing)?\b/i.test(String(r.body))){ NO_STREAM.add(eKey); round--; continue; }
      if(r.status === 200 && acc.got && !acc.callsOk()){ NO_STREAM.add(eKey); round--; continue; }
      res = r.status === 200 && acc.got ? acc.result() : parse(r.body);
    }else{
      r = await raceAbort(Promise.race([http("POST", C.base + "/chat/completions", headers, body, kp(p)),
        new Promise((ok, rej) => setTimeout(() => rej(slowErr()), limit))]), signal, text);
      res = parse(r.body);
    }
    if(p === "openrouter" && r.status === 200) speed(modelId, Date.now() - t0);
    // Aucun hébergeur ne gère tous les paramètres : on réessaie une fois sans cette exigence.
    if(body.provider && body.provider.require_parameters && r.status === 404){ needParams = false; round--; continue; }
    // Modèle qui refuse le réglage de réflexion : on réessaie sans, et on s'en souvient.
    if((body.reasoning || body.reasoning_effort) && (r.status === 400 || r.status === 422) && /reason|think|effort/i.test(String(r.body))){ NO_EFFORT.add(eKey); round--; continue; }
    // Modèle sans outils (agenda, stats…) : on réessaie sans, et on le signale.
    if(tools.length && (r.status === 404 || r.status === 400 || r.status === 422) && /tool|function/i.test(String(r.body))){ tools = []; noTools = true; round--; continue; }
    if(r.status !== 200 || !res || res.error){
      const st = r.status !== 200 ? r.status : (res && res.error && Number(res.error.code)) || 500;
      const e = apiError(p, st, res && res.error ? JSON.stringify({error:res.error}) : r.body);
      e.ran = ran; e.model = modelId;
      if(text) e.text = text + (e.text ? "\n" + e.text : ""); throw e;
    }
    const ch = (res.choices || [])[0] || {};
    const msg = ch.message || {};
    const said = typeof msg.content === "string" ? msg.content : Array.isArray(msg.content) ? msg.content.map(c => c.text || "").join("") : "";
    if(said.trim()){ text = text ? text + "\n\n" + said : said; if(opts.onText){ try{ opts.onText({text, delta:said}); }catch(e){} } }
    const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    if(calls.length){
      messages.push({role:"assistant", content:said || "", tool_calls:calls});
      ran = true;
      const results = await Promise.all(calls.map(async c => {
        const f = c.function || {};
        const args = typeof f.arguments === "string" ? (parse(f.arguments || "{}") || {}) : (f.arguments || {});
        const r2 = await runTool(byName, f.name, args, signal);
        return {role:"tool", tool_call_id:c.id, content:r2.out};
      }));
      if(signal && signal.aborted) throw {code:"cancelled", message:"annulé", text};
      messages.push(...results);
      continue;
    }
    truncated = ch.finish_reason === "length";
    break;
  }
  if(!text.trim()) throw {code:"empty_completion", message:"Réponse vide du modèle gratuit : réessaie, ou choisis-en un autre dans Réglages."};
  if(noTools) text += "\n\n(Ce modèle gratuit ne sait pas utiliser l'agenda ni tes stats : choisis-en un autre dans Réglages pour ça.)";
  return {text, truncated, modelTierApplied:"default"};
}
// Liste des modèles proposés par un fournisseur (ceux d'OpenRouter : gratuits uniquement, ceux qui savent utiliser des outils d'abord).
// Liste des modèles gratuits d'OpenRouter, gardée 30 minutes.
let freeCache = null;
function freeModelsCached(){
  if(freeCache && Date.now() - freeCache.at < 1800000) return Promise.resolve(freeCache.list);
  return freeModels("openrouter").then(list => { freeCache = {at:Date.now(), list}; return list; });
}
async function freeModels(p){
  p = p || currentCompat();
  const C = COMPAT[p];
  const r = await http("GET", C.base + "/models", {}, null, p === "openrouter" ? "" : kp(p));
  const j = parse(r.body);
  const data = Array.isArray(j) ? j : j && (Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : null);
  if(r.status !== 200 || !data) throw new Error(r.status === -1 ? "Pas de connexion internet." : r.status === -2 ? "Ajoute d'abord la clé." : r.status === 401 || r.status === 403 ? "Clé refusée." : "Liste des modèles indisponible.");
  if(p === "openrouter") return data
    .filter(m => m && OR_ID.test(String(m.id)) && m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0)
    .map(m => ({id:m.id, name:String(m.name || m.id).slice(0, 80), tools:Array.isArray(m.supported_parameters) && m.supported_parameters.includes("tools")}))
    .sort((a, b) => (a.id === "openrouter/free" ? -1 : b.id === "openrouter/free" ? 1 : 0) || (b.tools - a.tools) || a.name.localeCompare(b.name));
  const ids = [...new Set(data.map(m => String((m && (m.id || m.name)) || "").replace(/^models\//, "")))]
    .filter(id => OR_ID.test(id) && !NOT_CHAT.test(id) && (!C.keep || C.keep.test(id)));
  // Les modèles conseillés d'abord (dans l'ordre de préférence, version la plus récente en tête).
  const rank = id => { const i = C.prefer.findIndex(x => x.test(id)); return i < 0 ? 99 : i; };
  ids.sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, "en", {numeric:true}));
  if(!ids.length) throw new Error("Aucun modèle de discussion dans la liste.");
  if(!chosen(p) && rank(ids[0]) < 99){ try{ localStorage.setItem(slot(p), ids[0]); }catch(e){} }
  return ids.map(id => ({id, name:id}));
}

// Vérifie qu'une clé est acceptée par son fournisseur : "ok", "refusee", "reseau" ou "inconnu" (pas vérifiable à l'avance).
async function testKey(p){
  if(p === "nvidia") return "inconnu"; // sa liste de modèles est publique
  let url, headers = {}, key = p;
  if(p === "anthropic"){ url = "https://api.anthropic.com/v1/models"; headers = {"anthropic-version":CLAUDE_HEADERS["anthropic-version"]}; }
  else if(p === "gemini" || p === "geminilibre"){ url = "https://generativelanguage.googleapis.com/v1beta/models"; key = "gemini"; }
  else if(p === "openrouter") url = COMPAT.openrouter.base + "/key";
  else if(COMPAT[p]) url = COMPAT[p].base + "/models";
  else return "inconnu";
  const r = await http("GET", url, headers, null, kp(key));
  if(r.status === 200) return "ok";
  if(r.status === -1) return "reseau";
  return r.status === 401 || r.status === 403 || (r.status === 400 && /api.?key/i.test(String(r.body))) ? "refusee" : "inconnu";
}
/* Test complet d'une clé pour l'assistant de connexion : la clé est-elle acceptée, puis un tout petit message
   (1 mot-jeton) pour repérer aussi un quota dépassé ou un crédit manquant.
   Renvoie {r, msg} avec r = ok, refusee, reseau, quota, credit ou inconnu. */
async function testKeyFull(p){
  const first = await testKey(p);
  if(first === "refusee" || first === "reseau") return {r:first, msg:""};
  let url, headers = {"content-type":"application/json"}, body, key = p;
  if(p === "anthropic"){ url = CLAUDE_API; headers = {...CLAUDE_HEADERS}; body = {model:MODELS.sonnet.id, max_tokens:1, messages:[{role:"user", content:"Hi"}]}; }
  else if(p === "gemini" || p === "geminilibre"){ url = COMPAT.geminilibre.base + "/chat/completions"; key = "gemini"; body = {model:COMPAT.geminilibre.fallback, max_tokens:1, messages:[{role:"user", content:"Hi"}]}; }
  else if(COMPAT[p]){ url = COMPAT[p].base + "/chat/completions"; body = {model:orModel(p), max_tokens:1, messages:[{role:"user", content:"Hi"}]}; }
  else return {r:first, msg:""};
  const r = await http("POST", url, headers, body, kp(key));
  if(r.status === 200) return {r:"ok", msg:""};
  if(r.status === -1) return {r:"reseau", msg:""};
  const e = apiError(p === "geminilibre" ? "geminilibre" : p, r.status, r.body), m = String((e && e.message) || "").slice(0, 200);
  if(r.status === 401 || r.status === 403 || e.code === "bad_key") return {r:"refusee", msg:m};
  if(r.status === 402 || e.code === "no_credit" || /credit|billing|balance|payment/i.test(m)) return {r:"credit", msg:m};
  if(r.status === 429 || e.code === "rate_limited") return {r:"quota", msg:m};
  // Clé acceptée par la liste des modèles mais petit message refusé pour une autre raison (modèle indisponible…) : la clé marche.
  return {r:first === "ok" ? "ok" : "inconnu", msg:m};
}
// Connexion OpenRouter en un bouton : renvoie un message d'erreur, ou "" si la clé est enregistrée.
let orWait = null;
window.__nativeOrAuth = err => { const w = orWait; orWait = null; if(w) w(String(err || "")); };
function connectOpenRouter(){
  if(N.openRouterAsync) return N.openRouterAsync(kp("openrouter"));
  return new Promise(res => { orWait = res; N.connecterOpenRouter(kp("openrouter")); });
}

/* Relais : quand une IA gratuite atteint sa limite, Orion passe à une autre IA gratuite dont le joueur a la clé.
   Une IA bloquée est mise de côté jusqu'à minuit (limite du jour) ou quelques minutes (limite par minute). */
const RELAY = ["groq", "geminilibre", "openrouter", "cohere", "mistral", "nvidia"];
const PAUSE_KEY = "systeme-ia-pause" + (PID ? "-" + PID : "");
function paused(){ try{ const o = JSON.parse(localStorage.getItem(PAUSE_KEY) || "{}"); return Object.fromEntries(Object.entries(o).filter(([, t]) => t > Date.now())); }catch(e){ return {}; } }
function pause(p, e){
  const day = /per-day|daily|per day|quota|limite.{0,25}jour/i.test(String((e && (e.text || e.message)) || "")) || (e && e.code === "no_credit");
  const until = day ? new Date(new Date().setHours(24, 0, 0, 0)).getTime() : Date.now() + 2 * 60000;
  const o = paused(); o[p] = until; try{ localStorage.setItem(PAUSE_KEY, JSON.stringify(o)); }catch(err){}
}
function relayOn(){ try{ return localStorage.getItem("systeme-relais") !== "0"; }catch(e){ return true; } }
/* Modèles gratuits d'OpenRouter saturés chez leur hébergeur : évités pendant 10 minutes. */
const SAT_KEY = "systeme-or-sature";
function saturated(){ try{ const o = JSON.parse(localStorage.getItem(SAT_KEY) || "{}"); return Object.fromEntries(Object.entries(o).filter(([, t]) => t > Date.now())); }catch(e){ return {}; } }
function saturate(id){ if(!id) return; const o = saturated(); o[id] = Date.now() + 10 * 60000; try{ localStorage.setItem(SAT_KEY, JSON.stringify(o)); }catch(e){} }
const isSaturation = e => e && e.code === "rate_limited" && /upstream|provider returned|temporar|saturé/i.test(String(e.text || e.message || ""));
// Modèles gratuits proposés, les plus solides d'abord (ceux qui gèrent les outils si besoin), hors modèles saturés.
/* Temps de réponse mesuré de chaque modèle gratuit (moyenne glissante) : Orion prend d'abord les plus rapides. */
const SPEED_KEY = "systeme-or-vitesse";
function speeds(){ try{ return JSON.parse(localStorage.getItem(SPEED_KEY) || "{}") || {}; }catch(e){ return {}; } }
function speed(id, ms){ if(!id) return; const o = speeds(); o[id] = o[id] ? Math.round(o[id] * 0.6 + ms * 0.4) : ms; try{ localStorage.setItem(SPEED_KEY, JSON.stringify(o)); }catch(e){} }
async function orCandidates(needTools){
  const sat = saturated(), sp = speeds();
  const list = (await freeModelsCached()).filter(m => m.id !== "openrouter/free" && !sat[m.id] && (!needTools || m.tools));
  // Sans mesure, on part des modèles réputés rapides (petits ou « lightning »), puis des plus solides.
  const best = [/lightning|flash|turbo|mini/i, /a3b|a4b|a10b|26b/i, /gpt-oss-120b/i, /qwen.*(235b|480b|coder)/i, /llama-3\.3-70b/i, /deepseek/i, /gemini|gemma/i, /mistral|nemotron|glm|kimi/i, /gpt-oss/i, /qwen/i, /llama/i];
  const bad = /lyria|audio|image|vl\b|-vl|omni|1\.7b|toolcall/i;
  const rank = id => { const i = best.findIndex(re => re.test(id)); return (i < 0 ? 99 : i) + (bad.test(id) ? 50 : 0); };
  const cost = id => sp[id] ? sp[id] / 1000 : 8 + rank(id) * 0.5; // secondes mesurées, ou estimation
  return list.map(m => m.id).sort((a, b) => cost(a) - cost(b));
}
// OpenRouter : si le modèle est saturé chez son hébergeur, on essaie jusqu'à 2 autres modèles gratuits.
async function sampleOpenRouter(m, input, opts){
  let e0 = null, tried = 0, force = null;
  while(true){
    try{
      const r = await sampleCompat(m, input, Object.assign({}, opts, force ? {forceModel:force} : {}));
      if(force && orModel("openrouter") !== "openrouter/free") r.text += `\n\n(Le modèle gratuit habituel était saturé ou trop lent : réponse via ${force}.)`;
      return r;
    }catch(e){
      if(e && e.slow && !e.ran) speed(e.model, 60000); // trop lent : il passe en fin de liste
      if(!(isSaturation(e) || (e && e.slow)) || e.ran || tried >= 2) throw (e0 && (isSaturation(e) || e.slow) ? e0 : e);
      e0 = e0 || e; if(!e.slow) saturate(e.model); tried++;
      let next = null; try{ next = (await orCandidates((opts.tools || []).length > 0))[0]; }catch(err){}
      if(!next) throw e0;
      force = next;
    }
  }
}
async function sampleFree(m, input, opts){
  const off = paused();
  const others = relayOn() ? RELAY.filter(p => p !== m.provider && !off[p] && N.hasKey(kp(p))) : [];
  const order = [m.provider, ...others];
  let first = null;
  for(const p of order){
    if(p === m.provider && off[p] && others.length) continue; // l'IA choisie est déjà à sa limite : on passe directement au relais
    try{
      const mp = Object.assign({}, m, {provider:p});
      const r = p === "openrouter" ? await sampleOpenRouter(mp, input, opts) : await sampleCompat(mp, input, opts);
      if(p !== m.provider) r.text += `\n\n(${COMPAT[m.provider].name} a atteint sa limite gratuite : réponse via ${COMPAT[p].name}.)`;
      return r;
    }catch(e){
      first = first || e;
      // On ne relaie pas si des actions ont déjà été faites (elles seraient refaites) ou si c'est une autre erreur.
      if(e && !e.ran && (e.code === "rate_limited" || e.code === "no_credit")){ pause(p, e); continue; }
      throw e;
    }
  }
  throw first || {code:"rate_limited", message:"Limites atteintes", text:"Toutes tes IA gratuites ont atteint leur limite pour le moment. Réessaie plus tard, ou ajoute la clé d'une autre IA gratuite dans Réglages."};
}

async function sample(input, opts){
  opts = opts || {};
  if(opts.signal && opts.signal.aborted) throw {code:"cancelled", message:"annulé"};
  const m = MODELS[modelChoice()];
  if(COMPAT[m.provider]) return sampleFree(m, input, opts);
  return m.provider === "gemini" ? sampleGemini(m, input, opts) : sampleClaude(m, input, opts);
}
sample.limits = async () => ({maxPromptBytes:262144, tools:{maxCount:40}, modelTiers:["default","quick","complex"]});
sample.json = async (input, opts) => { const r = await sample(input, opts); const m = r.text.match(/[\[{][\s\S]*[\]}]/); if(!m) throw {code:"invalid_json", message:"Pas de JSON.", text:r.text}; return JSON.parse(m[0]); };

/* ---------------- micro (reconnaissance vocale du téléphone) ---------------- */
const dh = {partial:[], final:[], state:[], level:[]};
let dState = "idle", dStart = null, dStopping = false;
const off = (arr, f) => () => { const i = arr.indexOf(f); if(i >= 0) arr.splice(i, 1); };
function setDState(s, reason){ dState = s; dh.state.forEach(f => { try{ f(reason ? {state:s, reason} : {state:s}); }catch(e){} }); }
window.__nativeDict = (type, text) => {
  if(type === "ready"){ setDState("listening"); if(dStart){ dStart.res(); dStart = null; } }
  else if(type === "partial") dh.partial.forEach(f => f({text}));
  else if(type === "final"){ dh.partial.forEach(f => f({text:""})); if(text) dh.final.forEach(f => f({text:" " + text})); }
  else if(type === "rms"){ const v = Math.min(1, Math.max(0, (parseFloat(text) + 2) / 12)); if(isFinite(v)) dh.level.forEach(f => { try{ f({level:v}); }catch(e){} }); } // volume du micro, ramené de 0 à 1
  else if(type === "end"){ const r = dStopping ? "stopped" : "viewer_stopped"; dStopping = false; setDState("idle", r); }
  else if(type === "error"){
    const reason = text === "permission" ? "dismissed" : text === "unavailable" ? "unavailable" : text === "nomatch" ? "viewer_stopped" : "upstream_error";
    if(dStart){ dStart.rej({code: reason === "viewer_stopped" ? "stopped" : reason, message:text}); dStart = null; }
    dStopping = false; setDState("idle", reason);
  }
};
const DICT = {
  start(){ return new Promise((res, rej) => { dStart = {res, rej}; dStopping = false; setDState("starting"); N.startListening(); }); },
  stop(){
    if(dState === "idle") return Promise.resolve();
    dStopping = true; N.stopListening();
    return new Promise(res => { const u = DICT.onState(e => { if(e.state === "idle"){ u(); res(); } }); setTimeout(res, 4000); });
  },
  active(){ return dState !== "idle"; },
  onPartial(f){ dh.partial.push(f); return off(dh.partial, f); },
  onFinal(f){ dh.final.push(f); return off(dh.final, f); },
  onLevel(f){ dh.level.push(f); return off(dh.level, f); }, // volume du micro (0 à 1), au plus 10 fois par seconde
  onState(f){ dh.state.push(f); return off(dh.state, f); }
};

/* ---------------- voix : la page utilise speechSynthesis, branché ici sur la voix du téléphone ---------------- */
let voices = []; const vcb = [];
let voicesAsked = 0;
function readVoices(){
  voices = (parse(N.voices()) || []).map(v => ({name:v.name, lang:String(v.lang || "").replace("_","-"), voiceURI:v.name, localService:!v.network, default:false}));
}
// Appelé par Android quand la synthèse vocale est prête : c'est le seul moment où l'on prévient la page.
window.__nativeVoices = () => { readVoices(); vcb.forEach(f => { try{ f(); }catch(e){} }); };
const speaking = {};
const synth = {
  speaking:false, pending:false, paused:false,
  // Lecture silencieuse (sans prévenir la page) et au plus une fois par seconde : évite une boucle de rafraîchissement.
  getVoices(){ if(!voices.length && Date.now() - voicesAsked > 1000){ voicesAsked = Date.now(); readVoices(); } return voices; },
  speak(u){ const id = nid(); speaking[id] = u; N.speak(id, String(u.text || ""), u.voice ? u.voice.name : "", +u.rate || 1, +u.pitch || 1); },
  cancel(){ N.stopSpeak(); Object.keys(speaking).forEach(id => window.__nativeSpeak(id, "end")); },
  pause(){}, resume(){},
  addEventListener(t, f){ if(t === "voiceschanged") vcb.push(f); }, removeEventListener(){}
};
window.__nativeSpeak = (id, ev) => {
  const u = speaking[id]; if(!u) return;
  if(ev === "start"){ synth.speaking = true; if(u.onstart) u.onstart(); }
  else { delete speaking[id]; synth.speaking = Object.keys(speaking).length > 0; if(u.onend) u.onend(); }
};
function Utter(text){ this.text = text; this.lang = EN ? "en-GB" : "fr-FR"; this.rate = 1; this.pitch = 1; this.voice = null; this.onstart = null; this.onend = null; this.onerror = null; }
if(!DESKTOP){ // sur PC, la voix de Windows est déjà disponible dans la page
  try{ Object.defineProperty(window, "speechSynthesis", {value:synth, configurable:true}); }catch(e){ window.speechSynthesis = synth; }
  try{ Object.defineProperty(window, "SpeechSynthesisUtterance", {value:Utter, configurable:true}); }catch(e){ window.SpeechSynthesisUtterance = Utter; }
}

/* ---------------- agenda du téléphone, présenté comme le connecteur Google Agenda attendu par la page ---------------- */
const calWait = {};
window.__nativeCal = (id, ok, json) => { const w = calWait[id]; if(w){ delete calWait[id]; w(ok, json); } };
function cal(fn, a, b){
  return new Promise((res, rej) => {
    const id = nid();
    calWait[id] = (ok, json) => ok ? res(parse(json)) : rej(json === "permission"
      ? {code:"approval_required", message:"Autorise l'accès à l'agenda du téléphone, puis réessaie."}
      : {code:"tool_error", message:json});
    if(b === undefined) N[fn](id, a); else N[fn](id, a, b);
  });
}
const pad2 = n => String(n).padStart(2, "0");
function localMs(s){ s = String(s || ""); if(/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T00:00:00"; return new Date(s.replace(/([+-]\d\d:\d\d|Z)$/, "")).getTime(); }
function utcDay(s){ const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2]-1, +m[3]) : NaN; }
function isoLocalDate(ms){ const d = new Date(ms); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}`; }
const watches = [];
const MCP = {
  async callTool(server, tool, input){
    if(server !== "Google Calendar") throw {code:"server_not_connected", message:"Indisponible dans l'app."};
    input = input || {};
    if(tool === "list_events"){
      const start = input.startTime ? localMs(input.startTime) : Date.now();
      const end = input.endTime ? localMs(input.endTime) : start + 7 * 864e5;
      const rows = await cal("calList", start, end) || [];
      const events = rows.map(x => Object.assign({id:x.id, editable:x.modifiable, recurring:x.repetitif}, x.journee
        ? {summary:x.titre, start:{date:isoLocalDate(x.debut)}, end:{date:isoLocalDate(x.fin)}, location:x.lieu}
        : {summary:x.titre, start:{dateTime:new Date(x.debut).toISOString()}, end:{dateTime:new Date(x.fin).toISOString()}, location:x.lieu}));
      return {content:[], payload:{events}};
    }
    if(tool === "create_event"){
      const allDay = !!input.allDay;
      let debut = allDay ? utcDay(input.startTime) : localMs(input.startTime);
      let fin = allDay ? utcDay(input.endTime) : localMs(input.endTime);
      if(!isFinite(debut)) throw {code:"tool_error", message:"Date de début illisible."};
      if(!isFinite(fin) || fin <= debut) fin = debut + (allDay ? 864e5 : 36e5);
      await cal("calInsert", JSON.stringify({titre:input.summary || "Rendez-vous", debut, fin, journee:allDay, lieu:input.location || "", notes:input.description || ""}));
      return {content:[], payload:{ok:true}};
    }
    if(tool === "update_event" || tool === "delete_event"){
      const evId = String(input.eventId || "");
      if(!/^[A-Za-z0-9:._\/-]{1,200}$/.test(evId)) throw {code:"tool_error", message:"Identifiant de rendez-vous invalide : relis l'agenda d'abord."};
      if(tool === "delete_event"){ await cal("calDelete", evId); return {content:[], payload:{ok:true}}; }
      const ch = {};
      if(input.summary != null) ch.titre = String(input.summary);
      if(input.location != null) ch.lieu = String(input.location);
      if(input.description != null) ch.notes = String(input.description);
      if(input.allDay != null) ch.journee = !!input.allDay;
      const allDay = !!input.allDay;
      if(input.startTime){ ch.debut = allDay ? utcDay(input.startTime) : localMs(input.startTime); if(!isFinite(ch.debut)) throw {code:"tool_error", message:"Date de début illisible."}; }
      if(input.endTime){ ch.fin = allDay ? utcDay(input.endTime) : localMs(input.endTime); if(!isFinite(ch.fin)) delete ch.fin; }
      await cal("calUpdate", evId, JSON.stringify(ch));
      return {content:[], payload:{ok:true}};
    }
    throw {code:"bad_request", message:"Outil inconnu."};
  },
  watchTool(server, tool, input, handler, opts){
    let stop = false;
    const run = async () => {
      if(stop) return;
      try{ const r = await MCP.callTool(server, tool, input); if(!stop) handler({type:"data", result:r}); }
      catch(e){ if(!stop) handler({type:"error", error:e}); }
    };
    run(); watches.push(run);
    const iv = setInterval(run, (opts && opts.refetchInterval) || 600000);
    return () => { stop = true; clearInterval(iv); const i = watches.indexOf(run); if(i >= 0) watches.splice(i, 1); };
  },
  async invalidate(){ watches.forEach(f => f()); },
  async listTools(){ return {servers:[{server:"Google Calendar", authStatus:"connected", tools:[{name:"list_events"},{name:"create_event"},{name:"update_event"},{name:"delete_event"}]}]}; },
  async describeTool(){ throw {code:"bad_request", message:"Pas de schéma."}; }
};
window.__nativePerm = (perm, ok) => { if(ok && /CALENDAR/.test(perm)) watches.forEach(f => f()); };

/* ---------------- synchro par compte (Supabase) ---------------- */
// Serveur de synchro : celui choisi dans Réglages, sinon celui fourni avec l'app (config.js).
const SRV_KEY = "systeme-serveur";
let custom = null; try{ custom = parse(localStorage.getItem(SRV_KEY) || "null"); }catch(e){}
const srv = custom && custom.url && custom.key ? custom : (CFG.supabaseUrl && CFG.supabaseKey ? {url:CFG.supabaseUrl, key:CFG.supabaseKey} : null);
const SUPA = srv ? {url:String(srv.url).replace(/\/$/, ""), key:srv.key, custom:!!(custom && custom.url)} : null;
function checkServer(url, key){
  url = String(url || "").trim().replace(/\/$/, ""); key = String(key || "").trim();
  if(!/^https:\/\/[a-z0-9-]{1,63}\.supabase\.co$/i.test(url)) throw new Error("L'adresse doit ressembler à https://ton-projet.supabase.co (seuls les projets Supabase sont acceptés).");
  if(/^sb_secret_/i.test(key)) throw new Error("C'est une clé secrète : ne la mets jamais dans l'app. Utilise la clé « publishable ».");
  if(/^eyJ/.test(key)){
    let role = ""; try{ role = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role; }catch(e){}
    if(role === "service_role") throw new Error("C'est la clé service_role (secrète) : utilise la clé « anon » ou « publishable ».");
  } else if(!/^sb_publishable_/.test(key)) throw new Error("La clé doit commencer par sb_publishable_ (ou être la clé « anon »).");
  return {url, key};
}
const SKEY = "systeme-session";
let session = null; try{ session = parse(localStorage.getItem(SKEY) || "null"); }catch(e){}
function saveSession(s){ session = s; try{ if(s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); }catch(e){} }
async function auth(path, body){
  const r = await http("POST", SUPA.url + "/auth/v1/" + path, {"apikey":SUPA.key, "content-type":"application/json"}, body);
  const j = parse(r.body) || {};
  if(r.status < 200 || r.status >= 300){
    const m = j.error_description || j.msg || j.message || "";
    if(r.status === -1) throw new Error("Pas de connexion internet.");
    if(/invalid login/i.test(m)) throw new Error("E-mail ou mot de passe incorrect.");
    if(/not confirmed/i.test(m)) throw new Error("Confirme d'abord ton adresse avec le lien reçu par e-mail.");
    if(/already registered/i.test(m)) throw new Error("Un compte existe déjà avec cet e-mail : connecte-toi.");
    if(/password/i.test(m)) throw new Error("Mot de passe trop court (6 caractères minimum).");
    throw new Error(m || ("Erreur " + r.status));
  }
  return j;
}
function keep(j){ saveSession({access:j.access_token, refresh:j.refresh_token, exp:Date.now() + ((j.expires_in || 3600) - 60) * 1000, uid:j.user && j.user.id, email:j.user && j.user.email}); }
async function token(){
  if(!session) return null;
  if(Date.now() > session.exp){
    try{ keep(await auth("token?grant_type=refresh_token", {refresh_token:session.refresh})); }
    catch(e){ if(!/internet/i.test(e.message)) saveSession(null); return null; }
  }
  return session.access;
}
async function rest(method, path, body){
  const t = await token();
  if(!t) throw {code:"revoked", message:"Non connecté."};
  const r = await http(method, SUPA.url + "/rest/v1/" + path, {"apikey":SUPA.key, "authorization":"Bearer " + t, "content-type":"application/json"}, body);
  if(r.status < 200 || r.status >= 300){
    const code = r.status === 401 ? "revoked" : r.status === 413 ? "quota_exceeded" : r.status === 400 ? "invalid_argument" : "unavailable";
    throw {code, message:String(r.body || r.status)};
  }
  return parse(r.body);
}
const polls = [];
const snap = row => ({exists:!!row, data:() => row ? row.data : undefined, metadata:{fromCache:false, hasPendingWrites:false}});
function docRef(path){
  const doc = String(path).split("/").pop();
  let last = null;
  const q = "etats?select=data,updated_at&doc=eq." + encodeURIComponent(doc);
  return {
    id:doc, path,
    async get(){ const rows = await rest("GET", q); return snap(rows && rows[0]); },
    set(data){ return rest("POST", "rpc/ecrire_etat", {p_doc:doc, p_data:data, p_merge:false}).then(t => { last = t; }); },
    update(data){ return rest("POST", "rpc/ecrire_etat", {p_doc:doc, p_data:data, p_merge:true}).then(t => { last = t; }); },
    onSnapshot(next, err){
      let stop = false, first = true;
      const poll = async () => {
        if(stop) return;
        try{
          const rows = await rest("GET", q); const row = rows && rows[0]; const u = row ? row.updated_at : null;
          if(first || u !== last){ first = false; last = u; next(snap(row)); }
        }catch(e){ if(e.code === "revoked" && !stop){ stop = true; if(err) err(e); } }
      };
      poll(); polls.push(poll);
      const iv = setInterval(poll, 15000);
      return () => { stop = true; clearInterval(iv); };
    }
  };
}
const DB = {doc:docRef};
const USER = {
  async id(){ return session ? session.uid : null; },
  async can(){ return true; }, async isOwner(){ return true; }, async canEdit(){ return true; },
  async me(){ return {id:session ? session.uid : null, name:"", email:session ? session.email : null, isOwner:true, canEdit:true}; }
};
window.__nativeResume = () => { polls.forEach(f => f()); watches.forEach(f => f()); };

/* ---------------- connexion avec Google (Supabase OAuth + PKCE) ----------------
   Le navigateur du téléphone fait la connexion Google, puis revient sur app.lesysteme://auth?code=…
   Ce code ne sert à rien sans le secret (code_verifier) gardé ici : une autre app ne peut pas le voler. */
const REDIRECT = "app.lesysteme://auth";
const PKCE_KEY = "systeme-pkce";
const GOOGLE_OK = !!(N.authRetour && !DESKTOP);
const b64url = bytes => btoa(String.fromCharCode.apply(null, Array.from(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function googleStart(){
  if(!SUPA) throw new Error("Aucun serveur de synchro réglé.");
  const r = await http("GET", SUPA.url + "/auth/v1/settings", {"apikey":SUPA.key});
  if(r.status === -1) throw new Error("Pas de connexion internet.");
  const st = parse(r.body) || {};
  if(!(st.external && st.external.google)) throw new Error("La connexion Google n'est pas activée sur ce serveur de synchro (Supabase › Authentication › Providers › Google).");
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  let challenge = verifier, method = "plain";
  try{ if(crypto.subtle){ challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))); method = "s256"; } }catch(e){}
  localStorage.setItem(PKCE_KEY, JSON.stringify({v:verifier, t:Date.now()}));
  N.openUrl(SUPA.url + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(REDIRECT) +
    "&code_challenge=" + encodeURIComponent(challenge) + "&code_challenge_method=" + method);
}
let authBusy = false;
async function googleFinish(){
  if(authBusy || !N.authRetour) return;
  const raw = N.authRetour();
  if(!raw) return;
  authBusy = true;
  const done = err => { authBusy = false; if(window.__systemeAuthDone) window.__systemeAuthDone(err || null); };
  try{
    const u = new URL(raw);
    const p = new URLSearchParams(u.search + "&" + u.hash.replace(/^#/, ""));
    const pk = parse(localStorage.getItem(PKCE_KEY) || "null");
    localStorage.removeItem(PKCE_KEY);
    if(p.get("error")) return done("Connexion Google annulée ou refusée" + (p.get("error_description") ? " : " + p.get("error_description").replace(/\+/g, " ") : "."));
    const code = p.get("code");
    if(!code || !pk || !pk.v || Date.now() - pk.t > 15 * 60000) return done("La connexion Google a expiré : réessaie.");
    keep(await auth("token?grant_type=pkce", {auth_code:code, code_verifier:pk.v}));
    done(null);
  }catch(e){ done((e && e.message) || String(e)); }
}
window.__nativeAuth = googleFinish;
window.addEventListener("load", () => setTimeout(googleFinish, 300));

/* ---------------- ce que la page voit ---------------- */
window.claude = {
  use: async name => {
    if(name === "sample") return N.hasKey(kp(MODELS[modelChoice()].provider)) ? sample : null;
    if(name === "dictation") return DESKTOP ? null : DICT;   // PC : dictée Windows (Win+H)
    if(name === "mcp") return DESKTOP ? null : MCP;          // PC : bouton « Ajouter à Google Agenda »
    if(name === "db") return SUPA && session ? DB : null;
    if(name === "user") return USER;
    return null; // tts, desktop… : la page utilise la voix du téléphone via speechSynthesis
  }
};
/* ---------------- sauvegarde de la partie : sélecteur de fichiers du téléphone ---------------- */
let fileWait = null;
window.__nativeFile = (etat, texte) => { const w = fileWait; fileWait = null; if(w) w({etat, texte}); };
function fileCall(go){ return new Promise(res => { if(fileWait) fileWait({etat:"cancel", texte:""}); fileWait = res; try{ go(); }catch(e){ fileWait = null; res({etat:"error", texte:""}); } }); }
window.SystemeApp = {
  native:true,
  desktop:DESKTOP,
  minimize:() => { if(N.minimize) N.minimize(); },
  quit:() => { if(N.quit) N.quit(); },
  saveFile:N.saveFile ? (name, text) => fileCall(() => N.saveFile(String(name), String(text))).then(r => r.etat) : null,
  openFile:N.openFile ? () => fileCall(() => N.openFile()) : null,
  hasKey:p => N.hasKey(kp(p || MODELS[modelChoice()].provider)),
  setKey:(p, k) => N.setKey(kp(p), String(k || "").trim()),
  clearKey:p => N.clearKey(kp(p)),
  clearKeysOf:id => { if(/^[A-Za-z0-9]{1,24}$/.test(String(id)) && id !== "principal"){ ["anthropic","gemini",...Object.keys(COMPAT)].forEach(p => N.clearKey(p + ":" + id)); try{ Object.keys(COMPAT).forEach(p => localStorage.removeItem("systeme-ia-" + p + "-" + id)); localStorage.removeItem("systeme-modele-" + id); localStorage.removeItem("systeme-or-modele-" + id); }catch(e){} } },
  models:() => Object.entries(MODELS).map(([k, m]) => ({key:k, label:m.label, provider:m.provider})),
  model:() => modelChoice(),
  modelLabel:() => { const m = MODELS[modelChoice()]; return COMPAT[m.provider] ? "un modèle gratuit via " + COMPAT[m.provider].name + " (" + orModel(m.provider) + ")" : m.label; },
  setModel:k => { if(MODELS[k]) localStorage.setItem(MODEL_KEY, k); },
  webSearch:() => !COMPAT[MODELS[modelChoice()].provider],
  orModel:() => orModel(),
  relay:() => relayOn(),
  setRelay:on => { try{ localStorage.setItem("systeme-relais", on ? "1" : "0"); }catch(e){} },
  setOrModel:id => { if(OR_ID.test(String(id))) localStorage.setItem(slot(currentCompat()), id); },
  orFreeModels:() => freeModels(),
  openUrl:u => N.openUrl(u),
  connectOpenRouter:() => connectOpenRouter(),
  pasteKey:p => String(N.collerCle(kp(p))),
  testKey:p => testKey(p),
  testKeyFull:p => testKeyFull(p),
  keyHint:p => N.cleMasquee ? String(N.cleMasquee(kp(p)) || "") : "",
  ttsSettings:N.ttsSettings ? () => N.ttsSettings() : null,
  reminders:list => { try{ N.setReminders(JSON.stringify(list || [])); }catch(e){} },
  notify:N.notifier ? (t, b) => { try{ N.notifier(String(t || "Orion AI").slice(0, 80), String(b || "").slice(0, 400)); }catch(e){} } : null,
  notifStatus:N.etatNotifs ? () => parse(N.etatNotifs()) : null,
  notifSettings:N.reglagesNotifs ? k => N.reglagesNotifs(String(k || "")) : null,
  sync:{
    configured:!!SUPA,
    email:() => session ? session.email : null,
    async signIn(email, pw){ keep(await auth("token?grant_type=password", {email, password:pw})); },
    async signUp(email, pw){ const j = await auth("signup", {email, password:pw}); if(j.access_token){ keep(j); return true; } return false; },
    signOut(){ saveSession(null); },
    // Supprime le compte et toutes ses données sur le serveur de synchro (voir installation.sql).
    async deleteAccount(){
      try{ await rest("POST", "rpc/supprimer_mon_compte", {}); }
      catch(e){
        if(e && e.code === "revoked") throw new Error("Reconnecte-toi, puis recommence.");
        if(/PGRST202|supprimer_mon_compte|404/.test(String(e && e.message))) throw new Error("Ton serveur n'a pas encore cette fonction : relance installation.sql dans le SQL Editor de Supabase.");
        throw new Error("La suppression a échoué : réessaie avec une connexion internet.");
      }
      saveSession(null);
    },
    google:GOOGLE_OK,
    signInGoogle:() => googleStart(),
    server:() => SUPA ? {host:SUPA.url.replace(/^https:\/\//, ""), custom:SUPA.custom} : null,
    hasDefault:!!(CFG.supabaseUrl && CFG.supabaseKey),
    setServer(url, key){ const s = checkServer(url, key); localStorage.setItem(SRV_KEY, JSON.stringify(s)); saveSession(null); },
    resetServer(){ localStorage.removeItem(SRV_KEY); saveSession(null); }
  }
};
})();
