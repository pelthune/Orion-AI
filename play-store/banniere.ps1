# Fabrique la bannière Google Play (1024 x 500) à partir de l'icône de l'application.
Add-Type -AssemblyName System.Drawing
$w = 1024; $h = 500
$img = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($img)
$g.SmoothingMode = "AntiAlias"; $g.InterpolationMode = "HighQualityBicubic"; $g.TextRenderingHint = "AntiAliasGridFit"
$fond = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Rectangle 0, 0, $w, $h), [System.Drawing.Color]::FromArgb(255, 18, 40, 82), [System.Drawing.Color]::FromArgb(255, 3, 6, 14), 35)
$g.FillRectangle($fond, 0, 0, $w, $h)
$trait = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(28, 88, 184, 255)), 1
for ($x = 0; $x -le $w; $x += 40) { $g.DrawLine($trait, $x, 0, $x, $h) }
for ($y = 0; $y -le $h; $y += 40) { $g.DrawLine($trait, 0, $y, $w, $y) }
$icone = [System.Drawing.Image]::FromFile((Join-Path $PSScriptRoot "..\app-android\icone-512.png"))
$g.DrawImage($icone, 80, 110, 280, 280); $icone.Dispose()
$blanc = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 235, 244, 255))
$bleu = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 110, 196, 255))
$titre = New-Object System.Drawing.Font "Segoe UI", 70, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$sous = New-Object System.Drawing.Font "Segoe UI", 30, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$g.DrawString("LE SYSTÈME", $titre, $blanc, 410, 150)
$g.DrawString("Tes habitudes deviennent des quêtes.", $sous, $bleu, 416, 258)
$g.DrawString("Monte en rang. Deviens meilleur.", $sous, $bleu, 416, 304)
$g.Dispose()
$sortie = Join-Path $PSScriptRoot "banniere.png"
$img.Save($sortie, [System.Drawing.Imaging.ImageFormat]::Png); $img.Dispose()
"Bannière : $sortie"
