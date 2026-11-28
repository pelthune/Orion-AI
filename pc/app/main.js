// Orion AI · version PC (Electron)
// La fenêtre affiche la même page que l'app Android. Ce fichier fait le travail « système » :
// clés API chiffrées par Windows, appels réseau, rappels en notification, liens externes.
"use strict";
const { app, BrowserWindow, ipcMain, shell, safeStorage, Notification, net, Menu, session } = require("electron");
const path = require("path");
const fs = require("fs");

app.setAppUserModelId("app.lesysteme.pc");
// L'application a changé de nom : les données restent dans leur dossier d'origine pour ne rien perdre.
// (Un dossier demandé au lancement avec --user-data-dir reste prioritaire.)
if (!app.commandLine.hasSwitch("user-data-dir")) app.setPath("userData", path.join(app.getPath("appData"), "Le Système"));
if (!app.requestSingleInstanceLock()) { app.quit(); }

const ICON = path.join(__dirname, "icon.png");
const PAGE = path.join(__dirname, "index.html");
// Chaque clé ne peut partir que vers le serveur officiel de son fournisseur.
const PROVIDERS = {
  anthropic: { host: "api.anthropic.com", header: "x-api-key" },
  gemini: { host: "generativelanguage.googleapis.com", header: "x-goog-api-key" },
  openrouter: { host: "openrouter.ai", header: "Authorization", prefix: "Bearer " }
};
// Seuls serveurs que le logiciel a le droit de contacter : les fournisseurs d'IA et les projets Supabase (synchro).
const hostAllowed = h => ["api.anthropic.com", "generativelanguage.googleapis.com", "openrouter.ai"].includes(h) || /^[a-z0-9-]{1,63}\.supabase\.co$/.test(h);
let win = null;

/* ---------------- clés API : chiffrées avec le compte Windows (DPAPI) ---------------- */
const keysFile = () => path.join(app.getPath("userData"), "cles.json");
function readKeys() { try { return JSON.parse(fs.readFileSync(keysFile(), "utf8")); } catch (e) { return {}; } }
function getKey(p) {
  const enc = readKeys()[p];
  if (!enc) return "";
  try { return safeStorage.decryptString(Buffer.from(enc, "base64")); } catch (e) { return ""; }
}
/* « anthropic:ab12cd » = clé Anthropic du profil ab12cd : chaque profil a ses propres clés. */
function providerOf(p) {
  const m = /^(anthropic|gemini|openrouter)(?::([A-Za-z0-9]{1,24}))?$/.exec(String(p || ""));
  return m ? PROVIDERS[m[1]] : null;
}
function setKey(p, value) {
  if (!providerOf(p)) return;
  const all = readKeys();
  if (value) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Chiffrement Windows indisponible");
    all[p] = safeStorage.encryptString(value).toString("base64");
  } else delete all[p];
  fs.mkdirSync(path.dirname(keysFile()), { recursive: true });
  fs.writeFileSync(keysFile(), JSON.stringify(all));
}

/* Seule notre page (fichier local) a le droit de parler à ce processus. */
const fromOurPage = e => {
  const u = (e.senderFrame && e.senderFrame.url) || "";
  return u.startsWith("file:") && decodeURIComponent(u).replace(/\\/g, "/").includes(__dirname.replace(/\\/g, "/"));
};

ipcMain.on("hasKey", (e, p) => { e.returnValue = fromOurPage(e) && !!providerOf(p) && !!getKey(p); });
ipcMain.on("setKey", (e, p, k) => {
  if (!fromOurPage(e)) { e.returnValue = false; return; }
  try { setKey(String(p), String(k || "").trim()); e.returnValue = true; } catch (err) { e.returnValue = false; }
});

/* ---------------- réseau ---------------- */
ipcMain.handle("http", async (e, req) => {
  if (!fromOurPage(e)) return { status: -1, body: "refusé" };
  try {
    const u = new URL(String(req.url));
    if (u.protocol !== "https:") return { status: -1, body: "https uniquement" };
    if (!hostAllowed(u.hostname)) return { status: -1, body: "serveur non autorisé : " + u.hostname };
    const headers = Object.assign({}, req.headers || {});
    if (req.keyProvider) {
      const pr = providerOf(req.keyProvider);
      if (!pr || u.hostname !== pr.host) return { status: -1, body: "clé réservée au serveur officiel" };
      const key = getKey(req.keyProvider);
      if (!key) return { status: -2, body: "no_key" };
      headers[pr.header] = (pr.prefix || "") + key;
    }
    const res = await net.fetch(u.toString(), { method: req.method || "GET", headers, body: req.body ? req.body : undefined });
    return { status: res.status, body: await res.text() };
  } catch (err) {
    return { status: -1, body: String((err && err.message) || err) };
  }
});

/* ---------------- rappels (pendant que le logiciel est ouvert) ---------------- */
let timers = [];
const DAY = 24 * 60 * 60 * 1000;
function schedule(r) {
  const delay = r.at - Date.now();
  if (!(delay > 0) || delay > 2147483647) return;
  timers.push(setTimeout(() => {
    if (Notification.isSupported()) new Notification({ title: String(r.title || "Orion AI"), body: String(r.body || ""), icon: ICON }).show();
    if (r.repeat) schedule(Object.assign({}, r, { at: r.at + DAY }));
  }, delay));
}
ipcMain.on("setReminders", (e, json) => {
  if (!fromOurPage(e)) return;
  timers.forEach(clearTimeout); timers = [];
  let list = [];
  try { list = JSON.parse(String(json)); } catch (err) { return; }
  if (Array.isArray(list)) list.slice(0, 50).forEach(schedule);
});

/* ---------------- plein écran : réduire, quitter (boutons discrets dans la page, F11 pour basculer) ---------------- */
ipcMain.on("minimize", e => { if (fromOurPage(e) && win) win.minimize(); });
ipcMain.on("quit", e => { if (fromOurPage(e)) app.quit(); });

ipcMain.on("openUrl", (e, url) => {
  if (fromOurPage(e) && /^https:\/\//.test(String(url))) shell.openExternal(String(url));
});

/* ---------------- fenêtre ---------------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 880, minWidth: 380, minHeight: 600,
    backgroundColor: "#04060c", icon: ICON, title: "Orion AI", show: false,
    autoHideMenuBar: true, fullscreen: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      webviewTag: false, navigateOnDragDrop: false,
      devTools: !app.isPackaged && process.env.SYSTEME_DEVTOOLS === "1" // outils de développement fermés (sauf demande explicite)
    }
  });
  win.webContents.on("will-attach-webview", e => e.preventDefault());
  // Les liens externes (Google, YouTube, Google Agenda…) s'ouvrent dans le navigateur, jamais dans le logiciel.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    // La fenêtre n'affiche que la page d'Orion AI : tout autre lien part dans le navigateur.
    e.preventDefault();
    if (/^https:\/\//.test(url)) shell.openExternal(url);
  });
  // F11 : passer du plein écran à une fenêtre normale, et inversement.
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "F11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.once("ready-to-show", () => win.show());
  win.loadFile(PAGE);
}

app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // La page n'a besoin d'aucune autorisation du navigateur (caméra, position…) : tout est refusé.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  createWindow();
});
app.on("window-all-closed", () => app.quit());
