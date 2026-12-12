# Prépare les images générées (dossier a-integrer) pour l'appli (dossier web\img) :
#   - avatars de face et décors : JPEG (léger, le fond bleu nuit reste) ;
#   - monstres, avatars de dos, salles et insignes : PNG avec le fond bleu nuit retiré (transparent).
# Écrit aussi web\img\art.js : la liste des images disponibles, lue par l'appli.
# Usage : powershell -ExecutionPolicy Bypass -File graphismes\preparer-images.ps1
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName PresentationCore, WindowsBase
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
public static class Detourage {
    // Rend transparent le fond uni relié aux bords (flood fill), avec un bord adouci.
    public static void Retirer(byte[] px, int w, int h, double fort, double doux, double poches) {
        int n = w * h;
        // couleur du fond : moyenne des pixels des 4 coins
        int[] coins = { 0, w - 1, (h - 1) * w, n - 1 };
        double br = 0, bg = 0, bb = 0;
        foreach (int c in coins) { bb += px[c * 4]; bg += px[c * 4 + 1]; br += px[c * 4 + 2]; }
        bb /= 4; bg /= 4; br /= 4;
        bool[] vu = new bool[n];
        var file = new Queue<int>();
        for (int x = 0; x < w; x++) { file.Enqueue(x); file.Enqueue((h - 1) * w + x); }
        for (int y = 0; y < h; y++) { file.Enqueue(y * w); file.Enqueue(y * w + w - 1); }
        while (file.Count > 0) {
            int i = file.Dequeue();
            if (vu[i]) continue;
            double db = px[i * 4] - bb, dg = px[i * 4 + 1] - bg, dr = px[i * 4 + 2] - br;
            double d = Math.Sqrt(db * db + dg * dg + dr * dr);
            if (d > fort) continue;
            vu[i] = true;
            double a = d <= doux ? 0 : (d - doux) / (fort - doux);
            px[i * 4 + 3] = (byte)Math.Round(255 * a * a);
            int x0 = i % w, y0 = i / w;
            if (x0 > 0) file.Enqueue(i - 1);
            if (x0 < w - 1) file.Enqueue(i + 1);
            if (y0 > 0) file.Enqueue(i - w);
            if (y0 < h - 1) file.Enqueue(i + w);
        }
        // Poches de fond enfermées (entre les pattes, sous les ailes) : seulement la couleur exacte du fond.
        if (poches > 0) {
            for (int i = 0; i < n; i++) {
                if (vu[i]) continue;
                double db = px[i * 4] - bb, dg = px[i * 4 + 1] - bg, dr = px[i * 4 + 2] - br;
                double d = Math.Sqrt(db * db + dg * dg + dr * dr);
                if (d < poches) px[i * 4 + 3] = (byte)Math.Round(255 * Math.Pow(d / poches, 2));
            }
        }
    }
}
"@
$racine = $PSScriptRoot
$entree = Join-Path $racine "a-integrer"
$final = Join-Path $racine "web\img"
# Les images sont d'abord écrites dans un dossier temporaire, puis Python les copie dans le projet :
# certains antivirus (Norton) empêchent PowerShell de remplacer des images existantes dans Documents.
$sortie = Join-Path $env:TEMP ("orion-images-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force $sortie | Out-Null

function Lire($chemin) {
    $s = [IO.File]::OpenRead($chemin)
    $f = [System.Windows.Media.Imaging.BitmapDecoder]::Create($s, 'PreservePixelFormat', 'OnLoad').Frames[0]
    $s.Close()
    New-Object System.Windows.Media.Imaging.FormatConvertedBitmap $f, ([System.Windows.Media.PixelFormats]::Bgra32), $null, 0
}
# Réduit l'image si son plus grand côté dépasse $max pixels.
function Reduire($img, [int]$max) {
    $grand = [Math]::Max($img.PixelWidth, $img.PixelHeight)
    if ($grand -le $max) { return $img }
    $k = $max / $grand
    New-Object System.Windows.Media.Imaging.TransformedBitmap $img, (New-Object System.Windows.Media.ScaleTransform $k, $k)
}
function Ecrire($img, $chemin, [bool]$jpeg) {
    $e = if ($jpeg) { $j = New-Object System.Windows.Media.Imaging.JpegBitmapEncoder; $j.QualityLevel = 80; $j } else { New-Object System.Windows.Media.Imaging.PngBitmapEncoder }
    $e.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($img))
    $fs = [IO.File]::Create($chemin); $e.Save($fs); $fs.Close()
}

$liste = [ordered]@{}
foreach ($f in Get-ChildItem $entree -File | Where-Object { $_.Extension -match '^\.(png|jpe?g|webp)$' } | Sort-Object Name) {
    $nom = [IO.Path]::GetFileNameWithoutExtension($f.Name).ToLower()
    if ($nom -notmatch '^(avatar|monstre|decor|salle|rang)-[a-z0-9-]+$') { "ignoré (nom inattendu) : $($f.Name)"; continue }
    $img = Lire $f.FullName
    $plein = $nom -match '^decor-' -or ($nom -match '^avatar-' -and $nom -notmatch '-dos$')
    if ($plein) {
        $img = Reduire $img ($(if ($nom -match '^decor-') { 1024 } else { 512 }))
        $fichier = "$nom.jpg"; Ecrire $img (Join-Path $sortie $fichier) $true
    } else {
        # Taille utile à l'écran (téléphones à haute densité compris) : insigne 200 px, salle 320 px, monstre et dos 380 px.
        $img = Reduire $img ($(if ($nom -match '^rang-') { 200 } elseif ($nom -match '^salle-') { 320 } else { 380 }))
        $w = $img.PixelWidth; $h = $img.PixelHeight; $stride = $w * 4
        $px = New-Object byte[] ($stride * $h)
        $img.CopyPixels($px, $stride, 0)
        # Seuil strict pour les monstres et les dos (souvent sombres, proches du fond), plus large pour les objets lumineux.
        if ($nom -match '^(monstre|avatar)-') { [Detourage]::Retirer($px, $w, $h, 20, 7, 12) } else { [Detourage]::Retirer($px, $w, $h, 64, 22, 0) }
        $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Bgra32, $null, $px, $stride)
        $fichier = "$nom.png"; Ecrire $bmp (Join-Path $sortie $fichier) $false
    }
    $liste[$nom] = "img/$fichier"
    "{0,-34} {1,6} Ko" -f $fichier, [Math]::Round((Get-Item (Join-Path $sortie $fichier)).Length / 1KB)
}
$js = "window.ORION_ART = " + ($liste | ConvertTo-Json -Compress) + ";"
[IO.File]::WriteAllText((Join-Path $sortie "art.js"), $js, (New-Object System.Text.UTF8Encoding $false))
$copie = "import os, shutil, sys`nsrc, dst = sys.argv[1], sys.argv[2]`nos.makedirs(dst, exist_ok=True)`nfor f in os.listdir(dst):`n    if f.endswith(('.png', '.jpg', '.js')): os.remove(os.path.join(dst, f))`nfor f in os.listdir(src): shutil.copyfile(os.path.join(src, f), os.path.join(dst, f))`nshutil.rmtree(src)"
python -I -c $copie $sortie $final
if ($LASTEXITCODE -ne 0) { throw "Copie vers $final impossible (Python est-il installé ?)" }
$sortie = $final
"Total : {0} images, {1} Ko" -f $liste.Count, [Math]::Round(((Get-ChildItem $sortie -File | Measure-Object Length -Sum).Sum) / 1KB)
