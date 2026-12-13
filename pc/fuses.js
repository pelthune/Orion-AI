// Coupe les « fuses » dangereux de l'exe Electron (appelé par build-pc.ps1).
// RunAsNode : empêche ELECTRON_RUN_AS_NODE de transformer l'exe en Node.
// NodeOptions / NodeCliInspect : ignore NODE_OPTIONS et --inspect (pas de débogage du processus principal).
const { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options } = require("@electron/fuses");
const exe = process.argv[2];
(async () => {
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
  });
  const w = await getCurrentFuseWire(exe);
  const etat = Object.entries(w).filter(([k]) => isNaN(+k) === false).map(([k, v]) => `${FuseV1Options[k]}=${v === "1" || v === 49 ? "on" : v === "0" || v === 48 ? "off" : v}`);
  console.log("   interrupteurs : " + etat.join(", "));
})().catch(e => { console.error(e); process.exit(1); });
