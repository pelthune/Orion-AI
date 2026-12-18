# Fabrique la version PC d’Orion AI : un dossier « Orion AI » avec « LANCER ORION AI.exe ».
# Moteur Electron (Windows x64), cherché dans cet ordre :
#   1. le paramètre -runtime "C:\chemin\vers\un\dossier\Electron"
#   2. la variable d'environnement SYSTEME_ELECTRON
#   3. pc\node_modules\electron\dist   (après « npm install » dans le dossier pc : version tenue à jour)
#   4. pc\runtime\              (ancienne copie locale, non publiée)
# -public : version à partager, SANS le serveur de supabase.json (résultat : pc\public\OrionAI-Windows.zip)
param([string]$runtime = "", [switch]$public)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$proj = Split-Path $root
$out  = if ($public) { Join-Path $root "public\Orion AI" } else { Join-Path $root "Orion AI" }
$appDir = Join-Path $out "resources\app"
$utf8 = New-Object System.Text.UTF8Encoding $false

$candidats = @($runtime, $env:SYSTEME_ELECTRON, (Join-Path $root "node_modules\electron\dist"), (Join-Path $root "runtime")) | Where-Object { $_ }
$runtime = $candidats | Where-Object { (Test-Path (Join-Path $_ "resources")) -and (Get-ChildItem $_ -Filter *.exe -ErrorAction SilentlyContinue) } | Select-Object -First 1
if (-not $runtime) { throw "Moteur Electron introuvable. Dans le dossier pc, lance « npm install » (Electron 44.12.2), ou indique un dossier avec -runtime." }
"Moteur : $runtime"

"1/5 Moteur Electron (copie locale)"
if (Test-Path $out) { python -I -c "import shutil, sys; shutil.rmtree(sys.argv[1])" $out; if (Test-Path $out) { throw "Impossible d'effacer $out : ferme le logiciel s'il est ouvert." } }
New-Item -ItemType Directory -Force $out | Out-Null
robocopy $runtime $out /E /XD (Join-Path $runtime "resources\app") (Join-Path $runtime ".vs") /NFL /NDL /NJH /NJS /NP | Out-Null
Get-ChildItem (Join-Path $out "locales") -File | Where-Object { $_.Name -notin @("fr.pak", "en-US.pak") } | Remove-Item -Force
$exeSrc = Get-ChildItem $out -Filter *.exe | Select-Object -First 1
$exe = Join-Path $out "LANCER ORION AI.exe"
Rename-Item $exeSrc.FullName (Split-Path $exe -Leaf)

"2/5 Application"
New-Item -ItemType Directory -Force $appDir | Out-Null
Copy-Item (Join-Path $root "app\main.js"), (Join-Path $root "app\preload.js"), (Join-Path $root "app\package.json") $appDir
Copy-Item (Join-Path $proj "app-android\icone-512.png") (Join-Path $appDir "icon.png")
Copy-Item (Join-Path $proj "app-android\web\native.js") (Join-Path $appDir "native.js")
$cfgFile = Join-Path $proj "app-android\supabase\supabase.json"
if ((Test-Path $cfgFile) -and -not $public) {
  $cfg = Get-Content $cfgFile -Raw | ConvertFrom-Json
  $cfgJs = "window.SYSTEME_CONFIG = " + (@{ supabaseUrl = $cfg.supabaseUrl; supabaseKey = $cfg.supabaseKey } | ConvertTo-Json -Compress) + ";"
  "   synchro : $($cfg.supabaseUrl)"
} else { $cfgJs = "window.SYSTEME_CONFIG = {};"; "   synchro : aucun serveur par défaut" }
$cfgJs += ' window.ORION_VERSION = "3.17";'
[IO.File]::WriteAllText((Join-Path $appDir "config.js"), $cfgJs, $utf8)
# Marque la version publique : main.js y refuse alors le débogage à distance.
[IO.File]::WriteAllText((Join-Path $appDir "build.json"), $(if ($public) { '{"public":true}' } else { '{"public":false}' }), $utf8)
$page = [IO.File]::ReadAllText((Join-Path $proj "systeme.html"), $utf8)
# Le mode test (entre /*TEST:DEBUT*/ et /*TEST:FIN*/) n'existe que dans l'APK perso : retiré de la version PC,
# et /*PUBLIC: … */ le remplace par des valeurs neutres. On s'arrête s'il en reste une trace.
$page = [regex]::Replace($page, '(?s)/\*TEST:DEBUT\*/.*?/\*TEST:FIN\*/', '')
$page = [regex]::Replace($page, '/\*PUBLIC:(.*?)\*/', '$1')
foreach ($trace in "TEST:DEBUT", "TEST:FIN", "OrionDebug", "openArchiDebug", "archiDebugAct", "ORION_DEBUG", "/debug") {
  if ($page.Contains($trace)) { throw "Version PC : « $trace » est encore dans la page." }
}
# Politique de sécurité (CSP) : mêmes règles que l'app Android (aucune connexion directe depuis la page).
$csp = "default-src 'none'; script-src 'self' file: 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' file: data: blob:; media-src 'self' data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
$head = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + $csp + '"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">' +
        '<script src="config.js"></script><script src="img/art.js"></script><script src="native.js"></script></head><body style="margin:0">'
[IO.File]::WriteAllText((Join-Path $appDir "index.html"), $head + $page + "</body></html>", $utf8)
# Images du jeu (avatars, décors, salles…), copiées par Python.
$web = Join-Path $proj "graphismes\web\img"
python -I -c "import shutil, sys; shutil.copytree(sys.argv[1], sys.argv[2])" $web (Join-Path $appDir "img")
if (-not (Test-Path (Join-Path $appDir "img\art.js"))) { throw "Images introuvables : lance d'abord graphismes\preparer-images.ps1" }
# Version publique : sans le portrait avatar-01, trop proche d'un personnage existant (droits).
if ($public) {
  Get-ChildItem (Join-Path $appDir "img") -File | Where-Object { $_.Name -match '^avatar-01[.-]' } | Remove-Item -Force
  $artPath = Join-Path $appDir "img\art.js"
  [IO.File]::WriteAllText($artPath, ([IO.File]::ReadAllText($artPath, $utf8) -replace '"avatar-01(-dos)?":"[^"]*",?', ''), $utf8)
}

"3/5 Icône"
Add-Type -AssemblyName System.Drawing
$ico = Join-Path $appDir "icon.ico"
$src = [System.Drawing.Image]::FromFile((Join-Path $appDir "icon.png"))
$pngs = @()
foreach ($s in 256, 64, 48, 32, 16) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = "HighQualityBicubic"; $g.DrawImage($src, 0, 0, $s, $s); $g.Dispose()
  $ms = New-Object IO.MemoryStream; $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  $pngs += ,@($s, $ms.ToArray())
}
$src.Dispose()
# Fichier .ico (images PNG) : en-tête, répertoire, puis les images.
$f = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $f
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$pngs.Count)
$offset = 6 + 16 * $pngs.Count
foreach ($p in $pngs) { $sz = if ($p[0] -ge 256) { 0 } else { $p[0] }; $w.Write([byte]$sz); $w.Write([byte]$sz); $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$p[1].Length); $w.Write([uint32]$offset); $offset += $p[1].Length }
foreach ($p in $pngs) { $w.Write($p[1]) }
$w.Flush(); [IO.File]::WriteAllBytes($ico, $f.ToArray()); $w.Dispose()

# Remplace l'icône du .exe (ressources Windows) pour qu'il affiche l'icône d'Orion AI.
Add-Type -TypeDefinition @"
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices;
public static class IconeExe {
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern IntPtr BeginUpdateResource(string f, bool del);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint size);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool EndUpdateResource(IntPtr h, bool discard);
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string f, IntPtr h, uint flags);
  [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr h);
  delegate bool EnumNames(IntPtr m, IntPtr t, IntPtr n, IntPtr p);
  [DllImport("kernel32.dll")] static extern bool EnumResourceNames(IntPtr m, IntPtr t, EnumNames cb, IntPtr p);
  public static string Poser(string exe, string ico) {
    // Nom du groupe d'icônes déjà présent dans le .exe (on le remplace, pour que Windows l'affiche).
    IntPtr groupe = (IntPtr)1;
    IntPtr mod = LoadLibraryEx(exe, IntPtr.Zero, 0x2 | 0x20);
    if (mod != IntPtr.Zero) { bool premier = true; EnumResourceNames(mod, (IntPtr)14, (m, t, n, p) => { if (premier) { groupe = ((long)n >> 16) == 0 ? n : (IntPtr)1; premier = false; } return false; }, IntPtr.Zero); FreeLibrary(mod); }
    byte[] f = File.ReadAllBytes(ico); int count = BitConverter.ToUInt16(f, 4);
    IntPtr h = BeginUpdateResource(exe, false); if (h == IntPtr.Zero) return "BeginUpdateResource " + Marshal.GetLastWin32Error();
    var grp = new MemoryStream(); var gw = new BinaryWriter(grp); gw.Write((ushort)0); gw.Write((ushort)1); gw.Write((ushort)count);
    for (int i = 0; i < count; i++) {
      int e = 6 + 16 * i; uint size = BitConverter.ToUInt32(f, e + 8); uint off = BitConverter.ToUInt32(f, e + 12);
      byte[] img = new byte[size]; Array.Copy(f, off, img, 0, size); ushort id = (ushort)(201 + i);
      if (!UpdateResource(h, (IntPtr)3, (IntPtr)id, 1033, img, size)) return "UpdateResource icone " + Marshal.GetLastWin32Error();
      gw.Write(f, e, 12); gw.Write(id);
    }
    byte[] g = grp.ToArray();
    if (!UpdateResource(h, (IntPtr)14, groupe, 1033, g, (uint)g.Length)) return "UpdateResource groupe " + Marshal.GetLastWin32Error();
    if (!EndUpdateResource(h, false)) return "EndUpdateResource " + Marshal.GetLastWin32Error();
    return "ok (groupe " + groupe + ")";
  }
}
"@
"   icône du .exe : " + [IconeExe]::Poser($exe, $ico)

# Interrupteurs d'Electron (« fuses ») : l'exe ne peut plus servir à lancer du code Node ni s'ouvrir en mode inspection.
$fuses = Join-Path $root "node_modules\@electron\fuses"
if (-not (Test-Path $fuses)) { throw "Outil @electron/fuses introuvable : lance « npm install » dans le dossier pc." }
node (Join-Path $root "fuses.js") $exe
if ($LASTEXITCODE -ne 0) { throw "Échec du réglage des interrupteurs Electron." }

"4/5 Raccourci"
$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut((Join-Path $out "Orion AI.lnk"))
$lnk.TargetPath = $exe; $lnk.WorkingDirectory = $out; $lnk.IconLocation = "$ico,0"; $lnk.Description = "Orion AI"
$lnk.Save()

"5/5 Terminé"
"Logiciel prêt : $out ({0:N0} Mo)" -f ((Get-ChildItem $out -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)
if ($public) {
  # Un seul fichier à mettre sur GitHub. Le raccourci .lnk contient un chemin de ce PC : il n'est pas inclus.
  Remove-Item (Join-Path $out "Orion AI.lnk") -Force
  $zip = Join-Path $root "public\OrionAI-Windows.zip"
  if (Test-Path $zip) { Remove-Item $zip -Force }
  Compress-Archive -Path $out -DestinationPath $zip -CompressionLevel Optimal
  "À publier : $zip ({0:N0} Mo)" -f ((Get-Item $zip).Length / 1MB)
}
