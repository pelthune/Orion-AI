// Planche d'aperçu (petit format) des 6 affiches.
const { app, BrowserWindow } = require("electron"); const path = require("path"), fs = require("fs"), url = require("url");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, frame: false, enableLargerThanScreen: true, webPreferences: { offscreen: true } }); w.setContentSize(1500, 1170);
  const imgs = fs.readdirSync(path.join(__dirname, "final")).filter(f => f.endsWith(".png")).sort().map(f => `<img src="${url.pathToFileURL(path.join(__dirname, "final", f)).href}">`).join("");
  const f = path.join(__dirname, "final", "_planche.html"); fs.writeFileSync(f, `<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(3,500px)">${imgs}<style>img{width:390px;height:585px;margin:0 55px}</style></body>`); await w.loadURL(url.pathToFileURL(f).href);
  await new Promise(r => setTimeout(r, 1500));
  fs.writeFileSync(process.argv[2], (await w.webContents.capturePage()).toJPEG(85)); app.quit();
});
