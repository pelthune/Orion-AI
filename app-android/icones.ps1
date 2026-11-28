# Dessine l'icône de l'app (fond bleu, « O » blanc et petit nuage au milieu) à toutes les densités Android.
Add-Type -AssemblyName System.Drawing
$res = Join-Path $PSScriptRoot "res"

function Draw-Icon([int]$size, [bool]$withBackground, [double]$scale, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = "AntiAlias"; $g.TextRenderingHint = "AntiAliasGridFit"
  $g.Clear([System.Drawing.Color]::Transparent)
  if ($withBackground) {
    # Fond bleu : plus clair en haut, plus profond en bas.
    $rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
    $fond = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(255, 56, 152, 255), [System.Drawing.Color]::FromArgb(255, 13, 62, 158), 90)
    $g.FillRectangle($fond, $rect)
  }
  # Position et taille en fractions de l'image, agrandies ou réduites autour du centre.
  function P([double]$v) { [float]($size * (0.5 + ($v - 0.5) * $scale)) }
  function L([double]$v) { [float]($size * $v * $scale) }
  # Le « O » : un anneau blanc avec un léger halo.
  foreach ($h in @(0.15, 0.125)) {
    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(38, 190, 228, 255)), (L $h)
    $g.DrawEllipse($pen, (P 0.17), (P 0.17), (L 0.66), (L 0.66))
  }
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (L 0.095)
  $g.DrawEllipse($pen, (P 0.17), (P 0.17), (L 0.66), (L 0.66))
  # Le petit nuage au milieu : trois ronds et une base plate.
  $blanc = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
  foreach ($rond in @(@(0.430, 0.533, 0.062), @(0.500, 0.490, 0.087), @(0.573, 0.537, 0.058))) {
    $g.FillEllipse($blanc, (P ($rond[0] - $rond[2])), (P ($rond[1] - $rond[2])), (L (2 * $rond[2])), (L (2 * $rond[2])))
  }
  $g.FillRectangle($blanc, (P 0.430), (P 0.533), (L 0.143), (L 0.062))
  New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
  $ms = New-Object IO.MemoryStream; $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  [IO.File]::WriteAllBytes($path, $ms.ToArray()); $ms.Dispose()
  $g.Dispose(); $bmp.Dispose()
}

$densities = @{ "mdpi" = 1.0; "hdpi" = 1.5; "xhdpi" = 2.0; "xxhdpi" = 3.0; "xxxhdpi" = 4.0 }
foreach ($d in $densities.Keys) {
  $k = $densities[$d]
  Draw-Icon ([int](48 * $k)) $true 1.0 "$res\mipmap-$d\ic_launcher.png"
  # Icône adaptative (Android 8+) : 108 dp, motif dans la zone sûre centrale de 66 dp
  Draw-Icon ([int](108 * $k)) $false 0.76 "$res\mipmap-$d\ic_launcher_fg.png"
}
Draw-Icon 512 $true 1.0 (Join-Path $PSScriptRoot "icone-512.png")
"icônes OK"
