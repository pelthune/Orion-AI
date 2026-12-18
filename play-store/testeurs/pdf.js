// Fabrique les PDF de ce dossier (lancer avec l'Electron du dossier pc).
const { app, BrowserWindow } = require("electron"); const path = require("path"), fs = require("fs"), url = require("url");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  for (const [src, out] of [["presentation.html", "Orion-AI-presentation.pdf"], ["testeurs.html", "Orion-AI-testeurs.pdf"]]) {
    await w.loadURL(url.pathToFileURL(path.join(__dirname, src)).href);
    await w.webContents.executeJavaScript("Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => document.fonts.ready).then(() => 1)");
    const pdf = await w.webContents.printToPDF({ pageSize: "A4", printBackground: true, margins: { marginType: "none" }, preferCSSPageSize: true });
    fs.writeFileSync(path.join(__dirname, out), pdf); console.log(out, Math.round(pdf.length / 1024) + " Ko");
  }
  app.quit();
});
