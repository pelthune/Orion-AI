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
    static double Dist(byte[] px, int i, double bb, double bg, double br) {
        double db = px[i * 4] - bb, dg = px[i * 4 + 1] - bg, dr = px[i * 4 + 2] - br;
        return Math.Sqrt(db * db + dg * dg + dr * dr);
    }
    public static void Retirer(byte[] px, int w, int h, double fort, double doux, double poches) {
        int n = w * h;
        // couleur du fond : médiane des pixels du bord (les coins peuvent toucher le personnage, ex. vues de dos coupées en bas)
        var cb = new List<int>(); var cg = new List<int>(); var cr = new List<int>();
        for (int x = 0; x < w; x++) { foreach (int i in new[] { x, (h - 1) * w + x }) { cb.Add(px[i * 4]); cg.Add(px[i * 4 + 1]); cr.Add(px[i * 4 + 2]); } }
        for (int y = 0; y < h; y++) { foreach (int i in new[] { y * w, y * w + w - 1 }) { cb.Add(px[i * 4]); cg.Add(px[i * 4 + 1]); cr.Add(px[i * 4 + 2]); } }
        cb.Sort(); cg.Sort(); cr.Sort();
        double bb = cb[cb.Count / 2], bg = cg[cg.Count / 2], br = cr[cr.Count / 2];
        // Seuil adapté au fond de chaque image : un fond un peu irrégulier (planches) demande plus de marge.
        if (fort < 0) {
            var bords = new List<double>();
            for (int x = 0; x < w; x += 2) { bords.Add(Dist(px, x, bb, bg, br)); bords.Add(Dist(px, (h - 1) * w + x, bb, bg, br)); }
            for (int y = 0; y < h; y += 2) { bords.Add(Dist(px, y * w, bb, bg, br)); bords.Add(Dist(px, y * w + w - 1, bb, bg, br)); }
            bords.Sort();
            double p = bords[(int)(bords.Count * 0.6)];
            fort = Math.Max(20, Math.Min(48, p * 1.6 + 12));
            doux = fort * 0.35;
            poches = Math.Max(poches, Math.Min(18, p + 8));
        }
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
    # Les portraits DALL·E de face servent au profil ; en combat, c'est l'avatar LPC (dessiné dans l'appli) : les vues de dos ne servent plus.
    # avatar-01 reste ici pour la version perso ; les versions publiques le retirent à la construction (droits).
    if ($nom -match '^avatar-.*-dos$') { "ignoré (combat en avatar LPC) : $($f.Name)"; continue }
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
        if ($nom -match '^(monstre|avatar)-') { [Detourage]::Retirer($px, $w, $h, -1, 0, 12) } else { [Detourage]::Retirer($px, $w, $h, 64, 22, 0) }
        $bmp = [System.Windows.Media.Imaging.BitmapSource]::Create($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Bgra32, $null, $px, $stride)
        $fichier = "$nom.png"; Ecrire $bmp (Join-Path $sortie $fichier) $false
    }
    $liste[$nom] = "img/$fichier"
    "{0,-34} {1,6} Ko" -f $fichier, [Math]::Round((Get-Item (Join-Path $sortie $fichier)).Length / 1KB)
}
# Images déjà en webp (3.17 : set de l'Architecte, butin, nouveaux gardiens), préparées à part : gardées et listées.
foreach ($f in Get-ChildItem $final -Filter *.webp -File -ErrorAction SilentlyContinue | Sort-Object Name) {
    $nom = [IO.Path]::GetFileNameWithoutExtension($f.Name).ToLower()
    if (-not $liste.Contains($nom)) { $liste[$nom] = "img/$($f.Name)" }
}
$js = "window.ORION_ART = " + ($liste | ConvertTo-Json -Compress) + ";"
[IO.File]::WriteAllText((Join-Path $sortie "art.js"), $js, (New-Object System.Text.UTF8Encoding $false))
$copie = "import os, shutil, sys`nsrc, dst = sys.argv[1], sys.argv[2]`nos.makedirs(dst, exist_ok=True)`nfor f in os.listdir(dst):`n    if f.endswith(('.png', '.jpg', '.js')): os.remove(os.path.join(dst, f))`nfor f in os.listdir(src): shutil.copyfile(os.path.join(src, f), os.path.join(dst, f))`nshutil.rmtree(src)"
python -I -c $copie $sortie $final
if ($LASTEXITCODE -ne 0) { throw "Copie vers $final impossible (Python est-il installé ?)" }
$sortie = $final
"Total : {0} images, {1} Ko" -f $liste.Count, [Math]::Round(((Get-ChildItem $sortie -File | Measure-Object Length -Sum).Sum) / 1KB)
