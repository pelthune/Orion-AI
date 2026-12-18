# Compile et signe l’APK (et, avec -play, le fichier .aab pour Google Play), sans Gradle : page web -> aapt2 -> javac -> d8 -> zipalign -> apksigner.
# La page de l'app est ..\systeme.html, complétée par web\native.js (pont avec le téléphone)
# et par la configuration de synchro de supabase\supabase.json si ce fichier existe.
#
# Outils trouvés automatiquement (ou indiqués en paramètre) :
#   -jdk  : un JDK 17+ (sinon JAVA_HOME, sinon les dossiers d'installation habituels)
#   -sdk  : le SDK Android (sinon ANDROID_HOME / ANDROID_SDK_ROOT, sinon %LOCALAPPDATA%\Android\Sdk)
#           avec build-tools 35+ et platforms;android-36+
#   -public : APK à partager publiquement, SANS le serveur de supabase.json (résultat : public\orionai.apk)
#   -play   : fichier pour Google Play, toujours sans serveur (résultat : play\orionai.aab), paquet app.lesysteme.play,
#             signé avec la clé d'envoi de signature-play\ (Google signe l'appli avec sa propre clé)
#             demande bundletool dans outils\bundletool\ (github.com/google/bundletool/releases)
param([string]$jdk = "", [string]$sdk = "", [switch]$public, [switch]$play, [switch]$diag)
# -diag   : version publique de diagnostic des images (résultat : public\orionai-diag.apk)
$ErrorActionPreference = "Stop"
if ($play -or $diag) { $public = [switch]$true }
$root  = $PSScriptRoot

function Trouver-Jdk {
  $candidats = @($jdk, $env:JAVA_HOME) + @(
    "$env:ProgramFiles\Android\openjdk\*", "$env:ProgramFiles\Android\Android Studio\jbr",
    "$env:ProgramFiles\Eclipse Adoptium\*", "$env:ProgramFiles\Microsoft\jdk-*", "$env:ProgramFiles\Java\*") |
    Where-Object { $_ } | ForEach-Object { Get-Item $_ -ErrorAction SilentlyContinue } | Sort-Object FullName -Descending
  foreach ($c in $candidats) { if (Test-Path (Join-Path $c.FullName "bin\javac.exe")) { return $c.FullName } }
  throw "JDK introuvable : installe un JDK 17 ou plus récent, ou indique-le avec -jdk ""C:\chemin\vers\jdk""."
}
function Trouver-Sdk {
  $liste = @($sdk, $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk", "${env:ProgramFiles(x86)}\Android\android-sdk") |
    Where-Object { $_ -and (Test-Path (Join-Path $_ "build-tools")) }
  # De préférence un SDK qui contient Android 16 (API 36), demandé par Google Play.
  foreach ($c in $liste) { if (Test-Path (Join-Path $c "platforms\android-36\android.jar")) { return $c } }
  foreach ($c in $liste) { return $c }
  throw "SDK Android introuvable : installe-le (build-tools et platforms;android-35), ou indique-le avec -sdk ""C:\chemin\vers\Sdk""."
}
$jdk = Trouver-Jdk
$sdk = Trouver-Sdk
$bt = (Get-ChildItem "$sdk\build-tools" -Directory | Where-Object { Test-Path "$($_.FullName)\aapt2.exe" } | Sort-Object { [version]($_.Name -replace '[^0-9.].*$', '') } -Descending | Select-Object -First 1).FullName
$plat = Get-ChildItem "$sdk\platforms" -Directory -Filter "android-*" | Where-Object { Test-Path "$($_.FullName)\android.jar" } | Sort-Object { [int]($_.Name -replace '\D', '') } -Descending | Select-Object -First 1
if (-not $bt -or -not $plat -or [int]($plat.Name -replace '\D', '') -lt 36) { throw "Il manque build-tools ou platforms;android-36 dans le SDK : $sdk" }
$jar = Join-Path $plat.FullName "android.jar"
"Outils : JDK $jdk · build-tools $(Split-Path $bt -Leaf) · $($plat.Name)"
$out   = Join-Path $root "build"
$versionCode = "35"
$versionName = "3.17"
$env:JAVA_HOME = $jdk
$env:Path = "$jdk\bin;$env:Path"
$utf8 = New-Object System.Text.UTF8Encoding $false

# En cas d'échec, la commande est affichée sans les mots de passe (pass:…, -storepass, -keypass).
function Run($exe, [string[]]$a) { & $exe @a; if ($LASTEXITCODE -ne 0) {
  $vu = @(); $cache = $false
  foreach ($x in $a) { if ($cache) { $vu += "***"; $cache = $false } elseif ($x -in "-storepass", "-keypass") { $vu += $x; $cache = $true } elseif ($x -like "pass:*") { $vu += "pass:***" } else { $vu += $x } }
  throw "Échec : $exe $($vu -join ' ')" } }

if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force "$out\classes", "$out\dex", "$out\gen", "$out\assets" | Out-Null

"1/7 Page de l'app"
$page = [IO.File]::ReadAllText((Join-Path $root "..\systeme.html"), $utf8)
if ($public) {
  # Version publiée : le code du mode test (entre /*TEST:DEBUT*/ et /*TEST:FIN*/) est retiré de la page,
  # et /*PUBLIC: … */ le remplace par des valeurs neutres. On s'arrête s'il en reste une trace.
  $avant = $page.Length
  $page = [regex]::Replace($page, '(?s)/\*TEST:DEBUT\*/.*?/\*TEST:FIN\*/', '')
  $page = [regex]::Replace($page, '/\*PUBLIC:(.*?)\*/', '$1')
  foreach ($trace in "TEST:DEBUT", "TEST:FIN", "OrionDebug", "openArchiDebug", "archiDebugAct", "ORION_DEBUG", "/debug") {
    if ($page.Contains($trace)) { throw "Version publique : « $trace » est encore dans la page." }
  }
  "   mode test retiré de la page ($([math]::Round(($avant - $page.Length) / 1KB)) Ko)"
}
$cfgFile = Join-Path $root "supabase\supabase.json"
if ((Test-Path $cfgFile) -and -not $public) {
  $cfg = Get-Content $cfgFile -Raw | ConvertFrom-Json
  $cfgJs = "window.SYSTEME_CONFIG = " + (@{ supabaseUrl = $cfg.supabaseUrl; supabaseKey = $cfg.supabaseKey } | ConvertTo-Json -Compress) + ";"
  "   synchro : $($cfg.supabaseUrl)"
} else {
  $cfgJs = "window.SYSTEME_CONFIG = {};"
  "   synchro : pas de supabase.json, l'app gardera les données sur le téléphone"
}
$cfgJs += " window.ORION_VERSION = ""$versionName""; window.ORION_ART_BASE = ""https://appassets.androidplatform.net/"";"
if ($diag) { $cfgJs += " window.ORION_DIAG = true;" }
# Mode test : APK perso seulement, jamais avec -public.
if (-not $public) { $cfgJs += " window.ORION_DEBUG = true;" }
[IO.File]::WriteAllText("$out\assets\config.js", $cfgJs, $utf8)
# Images du jeu (avatars, décors, salles…) : dossier graphismes\web\img, préparé par graphismes\preparer-images.ps1.
# La liste des images (art.js) est mise directement dans la page : un fichier de moins à charger.
$web = Join-Path (Split-Path $root) "graphismes\web"
if (-not (Test-Path (Join-Path $web "img\art.js"))) { throw "Images introuvables : lance d'abord graphismes\preparer-images.ps1" }
$artJs = [IO.File]::ReadAllText((Join-Path $web "img\art.js"), $utf8)
# Versions publiques (APK, Google Play) : sans le portrait avatar-01, trop proche d'un personnage existant (droits).
if ($public) {
  $pubWeb = Join-Path $out "web-public"
  if (Test-Path $pubWeb) { Remove-Item -Recurse -Force $pubWeb }
  New-Item -ItemType Directory -Force (Join-Path $pubWeb "img") | Out-Null
  Get-ChildItem (Join-Path $web "img") -File | Where-Object { $_.Name -notmatch '^avatar-01[.-]' } | Copy-Item -Destination (Join-Path $pubWeb "img")
  $artJs = $artJs -replace '"avatar-01(-dos)?":"[^"]*",?', ''
  [IO.File]::WriteAllText((Join-Path $pubWeb "img\art.js"), $artJs, $utf8)
  $web = $pubWeb
  "   images : avatar-01 retiré (version publique)"
}
Copy-Item (Join-Path $root "web\native.js") "$out\assets\native.js"
# Politique de sécurité (CSP) : la page ne peut charger que ses propres scripts et les polices Google,
# et ne peut contacter aucun serveur elle-même (tout passe par le pont natif, qui filtre les serveurs).
$csp = "default-src 'none'; script-src 'self' file: 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' file: data: blob: https://appassets.androidplatform.net; media-src 'self' data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
$head = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + $csp + '"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="dark">' +
        '<script src="config.js"></script><script>' + $artJs + '</script><script src="native.js"></script></head><body style="margin:0">'
[IO.File]::WriteAllText("$out\assets\index.html", $head + $page + "</body></html>", $utf8)
"2/7 Ressources"
Run "$bt\aapt2.exe" @("compile", "--dir", "$root\res", "-o", "$out\res.zip")
Run "$bt\aapt2.exe" @("link", "-o", "$out\base.apk", "-I", $jar, "--manifest", "$root\AndroidManifest.xml",
  "-A", "$out\assets", "--java", "$out\gen", "--proguard", "$out\aapt-rules.pro", "--min-sdk-version", "26", "--target-sdk-version", "36",
  "--version-code", $versionCode, "--version-name", $versionName, "$out\res.zip")

"Clé de signature"
$ks = Join-Path $root "signature\le-systeme.jks"
$pwFile = Join-Path $root "signature\mot-de-passe.txt"
if (-not (Test-Path $ks)) {
  New-Item -ItemType Directory -Force (Split-Path $ks) | Out-Null
  $pw = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
  Set-Content -Path $pwFile -Value $pw -Encoding ascii -NoNewline
  Run "$jdk\bin\keytool.exe" @("-genkeypair", "-keystore", $ks, "-alias", "systeme", "-keyalg", "RSA", "-keysize", "2048",
    "-validity", "10000", "-storepass", $pw, "-keypass", $pw, "-dname", "CN=Le Systeme")
}
$pw = (Get-Content $pwFile -Raw).Trim()

# Empreinte du certificat : l'app vérifie au démarrage qu'elle n'a pas été re-signée par quelqu'un d'autre.
$liste = & "$jdk\bin\keytool.exe" -list -v -keystore $ks -alias systeme -storepass $pw 2>$null
$emp = (($liste | Select-String "SHA[ -]?256\s*:\s*([0-9A-F:]+)").Matches[0].Groups[1].Value) -replace ":", ""
if ($emp.Length -ne 64) { throw "Empreinte du certificat introuvable." }
New-Item -ItemType Directory -Force "$out\gen\app\lesysteme" | Out-Null
[IO.File]::WriteAllText("$out\gen\app\lesysteme\Cle.java", "package app.lesysteme;`nfinal class Cle { static final String EMPREINTE = `"$emp`"; static final boolean DIAG = $(if ($diag) { 'true' } else { 'false' }); }`n", $utf8)

"3/7 Java"
$src = @(Get-ChildItem "$root\src" -Recurse -Filter *.java | ForEach-Object FullName) + @(Get-ChildItem "$out\gen" -Recurse -Filter *.java | ForEach-Object FullName)
Run "$jdk\bin\javac.exe" (@("--release", "11", "-classpath", $jar, "-d", "$out\classes", "-encoding", "UTF-8", "-Xlint:-options") + $src)

"4/7 Dex (R8 : code Java brouillé)"
$classes = Get-ChildItem "$out\classes" -Recurse -Filter *.class | ForEach-Object FullName
@"
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keepattributes JavascriptInterface,*Annotation*
-repackageclasses ''
-allowaccessmodification
-dontwarn **
"@ | Set-Content "$out\orion-rules.pro" -Encoding ascii
New-Item -ItemType Directory -Force "$out\dex" | Out-Null
Run "$jdk\bin\java.exe" (@("-cp", "$bt\lib\d8.jar", "com.android.tools.r8.R8", "--release", "--min-api", "26", "--lib", $jar, "--output", "$out\dex",
  "--pg-conf", "$out\aapt-rules.pro", "--pg-conf", "$root\proguard.pro", "--pg-conf", "$out\orion-rules.pro", "--pg-map-output", "$out\mapping.txt") + $classes)

"5/7 Assemblage"
Copy-Item "$out\base.apk" "$out\unsigned.apk"
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::Open("$out\unsigned.apk", "Update")
[void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, "$out\dex\classes.dex", "classes.dex")
# Images ajoutées ici, avec des barres « / » : aapt2 sous Windows écrit « assets/img\fichier »,
# un nom qu'Android ne trouve pas (images cassées sur téléphone).
foreach ($f in Get-ChildItem (Join-Path $web "img") -File) {
  [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $f.FullName, "assets/img/" + $f.Name, [System.IO.Compression.CompressionLevel]::NoCompression)
}
$z.Dispose()
Run "$bt\zipalign.exe" @("-f", "-p", "4", "$out\unsigned.apk", "$out\aligned.apk")

"7/7 Signature"
$apk = Join-Path $root "orionai-perso.apk"
if ($public) { New-Item -ItemType Directory -Force (Join-Path $root "public") | Out-Null; $apk = Join-Path $root $(if ($diag) { "public\orionai-diag.apk" } else { "public\orionai.apk" }) }
Run "$bt\apksigner.bat" @("sign", "--ks", $ks, "--ks-key-alias", "systeme", "--ks-pass", "pass:$pw", "--key-pass", "pass:$pw", "--out", $apk, "$out\aligned.apk")
Run "$bt\apksigner.bat" @("verify", "--print-certs", $apk) | Select-Object -First 1
"APK prêt : $apk ($([math]::Round((Get-Item $apk).Length / 1KB)) Ko) · version $versionName"

if ($play) {
  "Google Play : fichier .aab"
  $bundletool = Get-ChildItem (Join-Path $root "outils\bundletool") -Filter "bundletool-all-*.jar" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $bundletool) { throw "bundletool introuvable : télécharge bundletool-all-*.jar dans app-android\outils\bundletool\" }
  # Version Google Play : appli à part (nom de paquet $playPkg), signée par Google avec sa propre clé.
  # L'APK public garde app.lesysteme et la clé de signature\ : les deux versions ne s'installent pas l'une sur l'autre.
  $playPkg = "app.lesysteme.play"
  Run "$bt\aapt2.exe" @("link", "--proto-format", "-o", "$out\proto.apk", "-I", $jar, "--manifest", "$root\AndroidManifest.xml",
    "--rename-manifest-package", $playPkg,
    "-A", "$out\assets", "-A", $web, "--min-sdk-version", "26", "--target-sdk-version", "36",
    "--version-code", $versionCode, "--version-name", $versionName, "$out\res.zip")
  # Module « base » au format attendu par bundletool (chemins avec des barres obliques).
  $lu = [System.IO.Compression.ZipFile]::OpenRead("$out\proto.apk")
  $mod = [System.IO.Compression.ZipFile]::Open("$out\base.zip", "Create")
  foreach ($e in $lu.Entries) {
    $nom = if ($e.FullName -eq "AndroidManifest.xml") { "manifest/AndroidManifest.xml" } else { $e.FullName.Replace("\", "/") }
    $de = $e.Open(); $vers = $mod.CreateEntry($nom).Open(); $de.CopyTo($vers); $vers.Dispose(); $de.Dispose()
  }
  [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($mod, "$out\dex\classes.dex", "dex/classes.dex")
  $mod.Dispose(); $lu.Dispose()
  New-Item -ItemType Directory -Force (Join-Path $root "play") | Out-Null
  $aab = Join-Path $root "play\orionai.aab"
  Run "$jdk\bin\java.exe" @("-jar", $bundletool.FullName, "build-bundle", "--modules=$out\base.zip", "--output=$out\unsigned.aab")
  # Clé d'envoi dédiée à Google Play (signature-play\), créée à la première compilation -play.
  # Elle sert seulement à envoyer le .aab : Google signe l'appli avec sa propre clé. Si elle se perd, Google peut la remplacer.
  $ksPlay = Join-Path $root "signature-play\envoi-play.jks"
  $pwPlayFile = Join-Path $root "signature-play\mot-de-passe.txt"
  if (-not (Test-Path $ksPlay)) {
    New-Item -ItemType Directory -Force (Split-Path $ksPlay) | Out-Null
    $pwNew = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    Set-Content -Path $pwPlayFile -Value $pwNew -Encoding ascii -NoNewline
    Run "$jdk\bin\keytool.exe" @("-genkeypair", "-keystore", $ksPlay, "-alias", "envoi", "-keyalg", "RSA", "-keysize", "2048",
      "-validity", "10000", "-storepass", $pwNew, "-keypass", $pwNew, "-dname", "CN=Orion AI envoi Play")
    "   nouvelle clé d'envoi Google Play : $ksPlay (à sauvegarder)"
  }
  $pwPlay = (Get-Content $pwPlayFile -Raw).Trim()
  Run "$jdk\bin\jarsigner.exe" @("-keystore", $ksPlay, "-storepass", $pwPlay, "-keypass", $pwPlay, "-sigalg", "SHA256withRSA", "-digestalg", "SHA-256", "-signedjar", $aab, "$out\unsigned.aab", "envoi")
  Run "$jdk\bin\java.exe" @("-jar", $bundletool.FullName, "validate", "--bundle=$aab") | Out-Null
  "AAB prêt : $aab ($([math]::Round((Get-Item $aab).Length / 1KB)) Ko) · version $versionName (code $versionCode) · paquet $playPkg"
}
