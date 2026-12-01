// Pont entre la page et le logiciel : la page ne voit jamais les clés, seulement ces quelques fonctions.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("SystemeNative", {
  desktop: true,
  hasKey: p => ipcRenderer.sendSync("hasKey", String(p)),
  setKey: (p, k) => ipcRenderer.sendSync("setKey", String(p), String(k || "")),
  clearKey: p => ipcRenderer.sendSync("setKey", String(p), ""),
  collerCle: p => ipcRenderer.sendSync("pasteKey", String(p)),
  openRouterAsync: p => ipcRenderer.invoke("orConnect", String(p)),
  httpAsync: (method, url, headers, body, keyProvider) => ipcRenderer.invoke("http", {
    method: String(method || "GET"), url: String(url), headers: headers || {},
    body: body == null ? "" : String(body), keyProvider: String(keyProvider || "")
  }),
  setReminders: json => ipcRenderer.send("setReminders", String(json)),
  notifier: (t, b) => ipcRenderer.send("notifyNow", String(t || ""), String(b || "")),
  openUrl: url => ipcRenderer.send("openUrl", String(url)),
  minimize: () => ipcRenderer.send("minimize"),
  quit: () => ipcRenderer.send("quit")
});
