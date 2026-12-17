// Bannière Play Store 1024 × 500 (lancer depuis play-store avec l'Electron du dossier pc).
const { app, BrowserWindow } = require("electron"); const path = require("path"), fs = require("fs"), url = require("url");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, frame: false, enableLargerThanScreen: true, webPreferences: { offscreen: true } }); w.setContentSize(1024, 500);
  await w.loadURL(url.pathToFileURL(path.join(__dirname, "banniere.html")).href);
  for (let t = 0; t < 50 && (await w.webContents.executeJavaScript("document.title")) !== "pret"; t++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 300));
  const img = await w.webContents.capturePage(); fs.writeFileSync(path.join(__dirname, "banniere.png"), img.toPNG()); console.log(img.getSize()); app.quit();
});
