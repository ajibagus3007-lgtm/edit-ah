$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$Root = "C:\Projects\edit-ah"
$OutRoot = Join-Path $Root "assets\icons-1x1"
$Dirs = @(
  "$OutRoot\squircle",
  "$OutRoot\full-bleed",
  "$OutRoot\android-adaptive",
  "$OutRoot\reversed-dark",
  "$OutRoot\monochrome",
  "$OutRoot\windows",
  "$Root\apps\desktop\public\icons",
  "$Root\assets\logos\icon-only"
)
foreach ($d in $Dirs) { New-Item -ItemType Directory -Force -Path $d | Out-Null }

function Draw-EditAhMark {
  param(
    [int]$Size,
    [string]$Mode = "squircle", # squircle | full-bleed | foreground | dark | mono-white | mono-black
    [double]$SafeScale = 1.0
  )
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

  $tangerine = [System.Drawing.Color]::FromArgb(255, 255, 107, 26)
  $obsidian  = [System.Drawing.Color]::FromArgb(255, 17, 19, 24)
  $cream     = [System.Drawing.Color]::FromArgb(255, 255, 253, 249)
  $white     = [System.Drawing.Color]::FromArgb(255, 255, 255, 255)
  $black     = [System.Drawing.Color]::FromArgb(255, 0, 0, 0)

  $g.Clear([System.Drawing.Color]::Transparent)

  if ($Mode -eq "full-bleed") {
    $g.Clear($tangerine)
    $fgColor = $cream
    $triColor = $cream
  } elseif ($Mode -eq "foreground") {
    $g.Clear([System.Drawing.Color]::Transparent)
    $fgColor = $cream
    $triColor = $cream
  } elseif ($Mode -eq "dark") {
    $bgColor = $obsidian
    $fgColor = $cream
    $triColor = $tangerine
  } elseif ($Mode -eq "mono-white") {
    $fgColor = $white
    $triColor = $white
  } elseif ($Mode -eq "mono-black") {
    $fgColor = $black
    $triColor = $black
  } else {
    $bgColor = $tangerine
    $fgColor = $cream
    $triColor = $cream
  }

  $s = $Size / 512.0

  if ($Mode -eq "squircle" -or $Mode -eq "dark") {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = [float](204 * $s)
    $path.AddArc(0, 0, $d, $d, 180, 90)
    $path.AddArc($Size - $d, 0, $d, $d, 270, 90)
    $path.AddArc($Size - $d, $Size - $d, $d, $d, 0, 90)
    $path.AddArc(0, $Size - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    $bgBrush = New-Object System.Drawing.SolidBrush($bgColor)
    $g.FillPath($bgBrush, $path)
    $bgBrush.Dispose(); $path.Dispose()
  }

  # Center scaling for safe-zone variants (e.g. Android adaptive 66%)
  if ([math]::Abs($SafeScale - 1.0) -gt 0.001) {
    $g.TranslateTransform([float]($Size / 2.0), [float]($Size / 2.0))
    $g.ScaleTransform([float]$SafeScale, [float]$SafeScale)
    $g.TranslateTransform([float](-$Size / 2.0), [float](-$Size / 2.0))
  }

  # Playful curled E hook (HORE-inspired Opsi 1)
  $fgBrush = New-Object System.Drawing.SolidBrush($fgColor)
  $triBrush = New-Object System.Drawing.SolidBrush($triColor)
  $curlColor = if ($Mode -eq "dark") { $tangerine } else { $fgColor }
  $penCurl = New-Object System.Drawing.Pen($curlColor, [float](34 * $s))
  $penCurl.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $penCurl.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $curl = New-Object System.Drawing.Drawing2D.GraphicsPath
  # Check: clean spacing curl on left
  $curl.AddBezier([float](158*$s), [float](196*$s), [float](156*$s), [float](146*$s), [float](124*$s), [float](128*$s), [float](96*$s), [float](144*$s))
  $curl.AddBezier([float](96*$s), [float](144*$s), [float](68*$s), [float](160*$s), [float](68*$s), [float](198*$s), [float](90*$s), [float](216*$s))
  $curl.AddBezier([float](90*$s), [float](216*$s), [float](102*$s), [float](226*$s), [float](116*$s), [float](222*$s), [float](120*$s), [float](210*$s))
  $g.DrawPath($penCurl, $curl)

  # Chunky rounded E bars (crisp spacing before play triangle)
  $penThick = New-Object System.Drawing.Pen($fgColor, [float](56 * $s))
  $penThick.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $penThick.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $penMid = New-Object System.Drawing.Pen($fgColor, [float](50 * $s))
  $penMid.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $penMid.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

  $g.DrawLine($penThick, [float](162*$s), [float](156*$s), [float](258*$s), [float](156*$s))
  $g.DrawLine($penThick, [float](162*$s), [float](156*$s), [float](162*$s), [float](356*$s))
  $g.DrawLine($penMid,   [float](162*$s), [float](256*$s), [float](234*$s), [float](256*$s))
  $g.DrawLine($penThick, [float](162*$s), [float](356*$s), [float](262*$s), [float](356*$s))

  # Rounded play triangle (E ▶) with crisp breathing gap
  $triPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $triPath.AddPolygon(@(
    [System.Drawing.PointF]::new([float](326*$s), [float](194*$s)),
    [System.Drawing.PointF]::new([float](428*$s), [float](256*$s)),
    [System.Drawing.PointF]::new([float](326*$s), [float](318*$s))
  ))
  $g.FillPath($triBrush, $triPath)
  $penTri = New-Object System.Drawing.Pen($triColor, [float](22 * $s))
  $penTri.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawPath($penTri, $triPath)

  $penCurl.Dispose(); $curl.Dispose(); $penThick.Dispose(); $penMid.Dispose()
  $triPath.Dispose(); $penTri.Dispose(); $fgBrush.Dispose(); $triBrush.Dispose(); $g.Dispose()
  return $bmp
}

# 1. Squircle 1:1 pack
$sqSizes = @(1024, 512, 384, 256, 192, 180, 144, 128, 96, 72, 64, 48, 32, 16)
foreach ($sz in $sqSizes) {
  $b = Draw-EditAhMark -Size $sz -Mode "squircle"
  $b.Save("$OutRoot\squircle\$sz.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
}

# 2. Full-bleed 1:1 pack (iOS / Play Store)
foreach ($spec in @(@{n="icon-1024-fullbleed.png"; s=1024}, @{n="icon-512-fullbleed.png"; s=512}, @{n="icon-180-apple-touch.png"; s=180})) {
  $b = Draw-EditAhMark -Size $spec.s -Mode "full-bleed" -SafeScale 0.86
  $b.Save("$OutRoot\full-bleed\$($spec.n)", [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
}

# 3. Android Adaptive pack (1024 foreground 66% safe zone + solid background + mipmaps)
$fg = Draw-EditAhMark -Size 1024 -Mode "foreground" -SafeScale 0.66
$fg.Save("$OutRoot\android-adaptive\ic_launcher_foreground.png", [System.Drawing.Imaging.ImageFormat]::Png)
$fg.Dispose()

$bg = New-Object System.Drawing.Bitmap(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gbg = [System.Drawing.Graphics]::FromImage($bg)
$gbg.Clear([System.Drawing.Color]::FromArgb(255, 255, 107, 26))
$gbg.Dispose()
$bg.Save("$OutRoot\android-adaptive\ic_launcher_background.png", [System.Drawing.Imaging.ImageFormat]::Png)
$bg.Dispose()

foreach ($mm in @(48, 72, 96, 144, 192)) {
  $b = Draw-EditAhMark -Size $mm -Mode "squircle"
  $b.Save("$OutRoot\android-adaptive\ic_launcher_$mm.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
}

# 4. Reversed Dark & Monochrome
foreach ($sz in @(1024, 512)) {
  $b = Draw-EditAhMark -Size $sz -Mode "dark"
  $b.Save("$OutRoot\reversed-dark\icon-dark-$sz.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
}
$mw = Draw-EditAhMark -Size 512 -Mode "mono-white" -SafeScale 0.88
$mw.Save("$OutRoot\monochrome\icon-mono-white-512.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mw.Dispose()
$mb = Draw-EditAhMark -Size 512 -Mode "mono-black" -SafeScale 0.88
$mb.Save("$OutRoot\monochrome\icon-mono-black-512.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mb.Dispose()

# 5. Multi-frame Windows ICO (16, 32, 48, 64, 256 PNG-in-ICO)
$icoSizes = @(16, 32, 48, 64, 256)
$pngList = @()
foreach ($sz in $icoSizes) {
  $b = Draw-EditAhMark -Size $sz -Mode "squircle"
  $ms = New-Object System.IO.MemoryStream
  $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngList += ,@($sz, $ms.ToArray())
  $ms.Dispose(); $b.Dispose()
}

$icoMs = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($icoMs)
$bw.Write([uint16]0) # reserved
$bw.Write([uint16]1) # type ICO
$bw.Write([uint16]$pngList.Count)

$offset = 6 + (16 * $pngList.Count)
foreach ($entry in $pngList) {
  $sz = [int]$entry[0]
  $bytes = [byte[]]$entry[1]
  $wByte = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
  $bw.Write($wByte)
  $bw.Write($wByte)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $bytes.Length
}
foreach ($entry in $pngList) {
  $bw.Write([byte[]]$entry[1])
}
$icoBytes = $icoMs.ToArray()
$bw.Dispose(); $icoMs.Dispose()

[System.IO.File]::WriteAllBytes("$OutRoot\windows\editah.ico", $icoBytes)
[System.IO.File]::WriteAllBytes("$Root\assets\logos\icon-only\favicon.ico", $icoBytes)
[System.IO.File]::WriteAllBytes("$Root\apps\desktop\public\favicon.ico", $icoBytes)

# Sync PWA icons
Copy-Item "$OutRoot\squircle\192.png" "$Root\apps\desktop\public\icons\icon-192.png" -Force
Copy-Item "$OutRoot\squircle\512.png" "$Root\apps\desktop\public\icons\icon-512.png" -Force
Copy-Item "$OutRoot\full-bleed\icon-180-apple-touch.png" "$Root\apps\desktop\public\icons\apple-touch-icon.png" -Force

Write-Output ("ICON PACK DONE | Multi-frame editah.ico bytes: " + $icoBytes.Length + " | Files: " + (Get-ChildItem $OutRoot -Recurse -File).Count)
