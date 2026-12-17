// Fabrique les captures d'écran de la fiche Play Store (1080 × 1920), en français et en anglais.
// Lancer depuis play-store : ..\pc\node_modules\electron\dist\electron.exe captures.js
const { app, BrowserWindow } = require("electron"); const path = require("path"), fs = require("fs"), url = require("url");
app.whenReady().then(async () => {
  const out = path.join(__dirname, "captures"); fs.mkdirSync(out, { recursive: true });
  const w = new BrowserWindow({ show: false, frame: false, enableLargerThanScreen: true, webPreferences: { offscreen: true } }); w.setContentSize(1080, 1920);
  for (const l of ["fr", "en"]) for (let n = 0; n < 5; n++) {
    await w.loadURL(url.pathToFileURL(path.join(__dirname, "captures.html")).href + `?l=${l}&n=${n}`);
    for (let t = 0; t < 50 && (await w.webContents.executeJavaScript("document.title")) !== "pret"; t++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    const nom = await w.webContents.executeJavaScript("NOM"), img = await w.webContents.capturePage();
    fs.writeFileSync(path.join(out, nom + ".png"), img.toPNG()); console.log(nom, img.getSize().width + "x" + img.getSize().height);
  }
  app.quit();
});
