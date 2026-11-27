# Dessine l'icône de l'app (hexagone bleu lumineux + « S ») à toutes les densités Android.
Add-Type -AssemblyName System.Drawing
$res = Join-Path $PSScriptRoot "res"

function Draw-Icon([int]$size, [bool]$withBackground, [double]$scale, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = "AntiAlias"; $g.TextRenderingHint = "AntiAliasGridFit"
  $g.Clear([System.Drawing.Color]::Transparent)
  $c = $size / 2.0
  if ($withBackground) {
    $rect = New-Object System.Drawing.RectangleF 0, 0, $size, $size
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath; $gp.AddEllipse(-$size*0.3, -$size*0.45, $size*1.6, $size*1.6)
    $g.Clear([System.Drawing.Color]::FromArgb(255, 4, 6, 12))
    $pb = New-Object System.Drawing.Drawing2D.PathGradientBrush $gp
    $pb.CenterColor = [System.Drawing.Color]::FromArgb(255, 18, 58, 122)
    $pb.SurroundColors = @([System.Drawing.Color]::FromArgb(255, 4, 6, 12))
    $g.FillRectangle($pb, $rect)
  }
  $r = $size * 0.38 * $scale
  $pts = 0..5 | ForEach-Object { $a = [Math]::PI / 3 * $_ - [Math]::PI / 2; New-Object System.Drawing.PointF ([float]($c + $r * [Math]::Cos($a))), ([float]($c + $r * [Math]::Sin($a))) }
  # halo
  foreach ($w in @(0.16, 0.11, 0.07)) {
    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(45, 88, 184, 255)), ([float]($size * $w * $scale))
    $pen.LineJoin = "Round"; $g.DrawPolygon($pen, $pts)
  }
  $fill = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(50, 88, 184, 255))
  $g.FillPolygon($fill, $pts)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 88, 184, 255)), ([float]($size * 0.04 * $scale))
  $pen.LineJoin = "Round"; $g.DrawPolygon($pen, $pts)
  $font = New-Object System.Drawing.Font "Segoe UI", ([float]($size * 0.42 * $scale)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat; $sf.Alignment = "Center"; $sf.LineAlignment = "Center"
  $glow = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(90, 88, 184, 255))
  foreach ($d in @(-2, 2)) { $g.DrawString("S", $font, $glow, (New-Object System.Drawing.RectangleF ([float]$d), ([float]($size * 0.02)), $size, $size), $sf) }
  $g.DrawString("S", $font, (New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 220, 239, 255))), (New-Object System.Drawing.RectangleF 0, ([float]($size * 0.02)), $size, $size), $sf)
  New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

$densities = @{ "mdpi" = 1.0; "hdpi" = 1.5; "xhdpi" = 2.0; "xxhdpi" = 3.0; "xxxhdpi" = 4.0 }
foreach ($d in $densities.Keys) {
  $k = $densities[$d]
  Draw-Icon ([int](48 * $k)) $true 1.0 "$res\mipmap-$d\ic_launcher.png"
  # Icône adaptative (Android 8+) : 108 dp, motif dans la zone sûre centrale de 66 dp
  Draw-Icon ([int](108 * $k)) $false 0.62 "$res\mipmap-$d\ic_launcher_fg.png"
}
Draw-Icon 512 $true 1.0 (Join-Path $PSScriptRoot "icone-512.png")
"icônes OK"
