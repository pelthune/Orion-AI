// Fabrique les affiches en PNG haute résolution (2048 × 3072) avec Electron.
// Lancer depuis ce dossier : ..\..\pc\node_modules\electron\dist\electron.exe fabriquer.js
const { app, BrowserWindow } = require("electron");
const path = require("path"), fs = require("fs"), url = require("url");
app.whenReady().then(async () => {
  fs.mkdirSync(path.join(__dirname, "final"), { recursive: true });
  const w = new BrowserWindow({ show: false, frame: false, enableLargerThanScreen: true, webPreferences: { offscreen: true } });
  w.setContentSize(2048, 3072);
  const base = url.pathToFileURL(path.join(__dirname, "affiche.html")).href;
  for (let i = 0; i < 6; i++) {
    await w.loadURL(base + "?n=" + i + "&zoom=2");
    for (let t = 0; t < 80 && (await w.webContents.executeJavaScript("document.title")) !== "pret"; t++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 600));
    const [nom, deb] = await w.webContents.executeJavaScript("[A.nom, window.DEBORDE]");
    const img = await w.webContents.capturePage();
    fs.writeFileSync(path.join(__dirname, "final", nom + ".png"), img.toPNG());
    console.log(nom, img.getSize().width + "x" + img.getSize().height, deb > 0 ? "TEXTE SUR LE DESSIN de " + deb + " px" : "ok (marge " + (-deb) + " px)");
  }
  app.quit();
});
