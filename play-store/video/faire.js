// Lancement : ../../pc/node_modules/electron/dist/electron.exe faire.js [apercu|video]
// apercu : images-clés dans apercu/ ; video : enregistre orion-ai-30s.(mp4|webm)
const { app, BrowserWindow } = require("electron");
const fs = require("fs"), path = require("path");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
const mode = process.argv[process.argv.length - 1];
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1920, height: 1080, show: false, enableLargerThanScreen: true, useContentSize: true,
    webPreferences: { backgroundThrottling: false, offscreen: mode === "apercu" } });
  w.setContentSize(1920, 1080);
  await w.loadFile(path.join(__dirname, "video.html"));
  await w.webContents.executeJavaScript("window.PRET");
  if (mode === "apercu") {
    const dir = path.join(__dirname, "apercu"); fs.mkdirSync(dir, { recursive: true });
    for (const t of [1, 3.2, 5, 8.5, 9.8, 12.5, 14.5, 16, 18.5, 22, 23.5, 25, 27, 29]) {
      await w.webContents.executeJavaScript(`apercu(${t})`);
      await new Promise(r => setTimeout(r, 120));
      const im = await w.webContents.capturePage({ x: 0, y: 0, width: 1920, height: 1080 });
      fs.writeFileSync(path.join(dir, "t" + String(t).replace(".", "_") + ".jpg"), im.resize({ width: 960 }).toJPEG(80));
    }
  } else {
    w.showInactive(); w.setPosition(-3000, 0);
    const type = await w.webContents.executeJavaScript("enregistrer()");
    const b64 = await w.webContents.executeJavaScript("window.RESULTAT");
    const ext = type.startsWith("video/mp4") ? "mp4" : "webm";
    const f = path.join(__dirname, "orion-ai-30s." + ext); fs.writeFileSync(f, Buffer.from(b64, "base64"));
    console.log("OK", type, f, fs.statSync(f).size);
  }
  const err = await w.webContents.executeJavaScript("1");
  app.quit();
});
