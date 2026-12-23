$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$Root = "C:\Projects\edit-ah"
$KitPng = Join-Path $Root "assets\brand-kit\logo-png"
$KitSvg = Join-Path $Root "assets\brand-kit\logo-svg"
$OutRoot = Join-Path $Root "assets\icons-1x1"

# Source high-res official PNGs uploaded by Ajie
$IconAppPath = Join-Path $KitPng "icon-app.png"
$IconStorePath = Join-Path $KitPng "icon-square-store.png"
$IconGlyphCreamPath = Join-Path $KitPng "icon-glyph-cream.png"
$IconMonoPath = Join-Path $KitPng "icon-mono.png"

foreach ($p in @($IconAppPath, $IconStorePath, $IconGlyphCreamPath, $IconMonoPath)) {
  if (-not (Test-Path $p)) { throw "Missing source brand PNG: $p" }
}

function New-HqBitmap {
  param([int]$Width, [int]$Height)
  $bmp = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  return @{ Bitmap = $bmp; Graphics = $g }
}

function New-RoundedRectPath {
  param([float]$X, [float]$Y, [float]$W, [float]$H, [float]$R)
  $d = $R * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($X, $Y, $d, $d, 180, 90)
  $path.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
  $path.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
  $path.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function Save-ResizedPng {
  param([System.Drawing.Image]$Source, [int]$Size, [string]$OutPath)
  $ctx = New-HqBitmap -Width $Size -Height $Size
  try {
    $ctx.Graphics.Clear([System.Drawing.Color]::Transparent)
    $ctx.Graphics.DrawImage($Source, (New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)))
    $dir = Split-Path $OutPath -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $ctx.Bitmap.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $ctx.Graphics.Dispose()
    $ctx.Bitmap.Dispose()
  }
}

function Save-CenteredGlyph {
  param(
    [System.Drawing.Image]$Glyph,
    [int]$CanvasSize,
    [float]$MaxBoxRatio,
    [string]$OutPath,
    [Nullable[System.Drawing.Color]]$SquircleColor = $null,
    [Nullable[System.Drawing.Color]]$SolidBgColor = $null,
    [switch]$InvertToBlack
  )
  $ctx = New-HqBitmap -Width $CanvasSize -Height $CanvasSize
  try {
    if ($SolidBgColor.HasValue) {
      $ctx.Graphics.Clear($SolidBgColor.Value)
    } else {
      $ctx.Graphics.Clear([System.Drawing.Color]::Transparent)
    }

    if ($SquircleColor.HasValue) {
      $radius = [float]($CanvasSize * 0.223)
      $path = New-RoundedRectPath -X 0 -Y 0 -W $CanvasSize -H $CanvasSize -R $radius
      $brush = New-Object System.Drawing.SolidBrush($SquircleColor.Value)
      $ctx.Graphics.FillPath($brush, $path)
      $brush.Dispose()
      $path.Dispose()
    }

    $maxBox = $CanvasSize * $MaxBoxRatio
    $scale = [Math]::Min($maxBox / $Glyph.Width, $maxBox / $Glyph.Height)
    $dw = [float]($Glyph.Width * $scale)
    $dh = [float]($Glyph.Height * $scale)
    $dx = [float](($CanvasSize - $dw) / 2.0)
    $dy = [float](($CanvasSize - $dh) / 2.0)

    if ($InvertToBlack) {
      $cm = New-Object System.Drawing.Imaging.ColorMatrix
      $cm.Matrix00 = 0; $cm.Matrix11 = 0; $cm.Matrix22 = 0
      $cm.Matrix40 = 17.0 / 255.0
      $cm.Matrix41 = 19.0 / 255.0
      $cm.Matrix42 = 24.0 / 255.0
      $attr = New-Object System.Drawing.Imaging.ImageAttributes
      $attr.SetColorMatrix($cm)
      $destRect = New-Object System.Drawing.Rectangle([int][Math]::Round($dx), [int][Math]::Round($dy), [int][Math]::Round($dw), [int][Math]::Round($dh))
      $ctx.Graphics.DrawImage($Glyph, $destRect, 0, 0, $Glyph.Width, $Glyph.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
      $attr.Dispose()
    } else {
      $ctx.Graphics.DrawImage($Glyph, $dx, $dy, $dw, $dh)
    }

    $dir = Split-Path $OutPath -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $ctx.Bitmap.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $ctx.Graphics.Dispose()
    $ctx.Bitmap.Dispose()
  }
}

function Write-MultiFrameIco {
  param([string[]]$PngPaths, [int[]]$Sizes, [string]$OutIco)
  $dir = Split-Path $OutIco -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $frames = @()
  for ($i = 0; $i -lt $PngPaths.Count; $i++) {
    $bytes = [System.IO.File]::ReadAllBytes($PngPaths[$i])
    $frames += @{ Size = $Sizes[$i]; Bytes = $bytes }
  }
  $ms = New-Object System.IO.MemoryStream
  $bw = New-Object System.IO.BinaryWriter($ms)
  try {
    # ICONDIR header
    $bw.Write([uint16]0) # reserved
    $bw.Write([uint16]1) # type = ICO
    $bw.Write([uint16]$frames.Count)
    $offset = 6 + (16 * $frames.Count)
    foreach ($f in $frames) {
      $dimByte = if ($f.Size -ge 256) { [byte]0 } else { [byte]$f.Size }
      $bw.Write($dimByte)
      $bw.Write($dimByte)
      $bw.Write([byte]0) # palette
      $bw.Write([byte]0) # reserved
      $bw.Write([uint16]1) # planes
      $bw.Write([uint16]32) # bpp
      $bw.Write([uint32]$f.Bytes.Length)
      $bw.Write([uint32]$offset)
      $offset += $f.Bytes.Length
    }
    foreach ($f in $frames) {
      $bw.Write($f.Bytes)
    }
    [System.IO.File]::WriteAllBytes($OutIco, $ms.ToArray())
  } finally {
    $bw.Dispose()
    $ms.Dispose()
  }
}

$imgApp = [System.Drawing.Image]::FromFile($IconAppPath)
$imgStore = [System.Drawing.Image]::FromFile($IconStorePath)
$imgGlyph = [System.Drawing.Image]::FromFile($IconGlyphCreamPath)
$imgMono = [System.Drawing.Image]::FromFile($IconMonoPath)

try {
  # 1. Squircle icon pack (transparent outside rx=22.3%)
  $squircleSizes = @(1024, 512, 384, 256, 192, 180, 144, 128, 96, 72, 64, 48, 32, 16)
  foreach ($sz in $squircleSizes) {
    Save-ResizedPng -Source $imgApp -Size $sz -OutPath (Join-Path $OutRoot "squircle\$sz.png")
  }

  # 2. Full-bleed store & Apple touch icons
  Save-ResizedPng -Source $imgStore -Size 1024 -OutPath (Join-Path $OutRoot "full-bleed\icon-1024-fullbleed.png")
  Save-ResizedPng -Source $imgStore -Size 512  -OutPath (Join-Path $OutRoot "full-bleed\icon-512-fullbleed.png")
  Save-ResizedPng -Source $imgStore -Size 180  -OutPath (Join-Path $OutRoot "full-bleed\icon-180-apple-touch.png")

  # 3. Android Adaptive Icon (glyph scaled strictly inside 62% safe circle on 1024x1024)
  $tangerine = [System.Drawing.Color]::FromArgb(255, 255, 107, 26)
  $obsidian = [System.Drawing.Color]::FromArgb(255, 17, 19, 24)
  Save-CenteredGlyph -Glyph $imgGlyph -CanvasSize 1024 -MaxBoxRatio 0.58 -OutPath (Join-Path $OutRoot "android-adaptive\ic_launcher_foreground.png")
  $bgCtx = New-HqBitmap -Width 1024 -Height 1024
  try {
    $bgCtx.Graphics.Clear($tangerine)
    $bgDir = Join-Path $OutRoot "android-adaptive"
    if (-not (Test-Path $bgDir)) { New-Item -ItemType Directory -Force -Path $bgDir | Out-Null }
    $bgCtx.Bitmap.Save((Join-Path $bgDir "ic_launcher_background.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $bgCtx.Graphics.Dispose()
    $bgCtx.Bitmap.Dispose()
  }
  foreach ($sz in @(48, 72, 96, 144, 192)) {
    Save-ResizedPng -Source $imgApp -Size $sz -OutPath (Join-Path $OutRoot "android-adaptive\ic_launcher_$sz.png")
  }

  # 4. Reversed Dark icons (Obsidian squircle + official cream glyph)
  foreach ($sz in @(1024, 512)) {
    Save-CenteredGlyph -Glyph $imgGlyph -CanvasSize $sz -MaxBoxRatio 0.78 -SquircleColor $obsidian -OutPath (Join-Path $OutRoot "reversed-dark\icon-dark-$sz.png")
  }

  # 5. Monochrome icons (official black squircle mono + transparent cream/obsidian glyph watermarks)
  Save-ResizedPng -Source $imgMono -Size 512 -OutPath (Join-Path $OutRoot "monochrome\icon-mono-black-512.png")
  Save-CenteredGlyph -Glyph $imgGlyph -CanvasSize 512 -MaxBoxRatio 0.78 -OutPath (Join-Path $OutRoot "monochrome\icon-mono-white-512.png")
  Save-CenteredGlyph -Glyph $imgGlyph -CanvasSize 512 -MaxBoxRatio 0.78 -InvertToBlack -OutPath (Join-Path $OutRoot "monochrome\icon-glyph-obsidian-512.png")

  # 6. Multi-frame Windows & Browser ICO (16, 32, 48, 64, 256)
  $icoSizes = @(16, 32, 48, 64, 256)
  $icoPngs = $icoSizes | ForEach-Object { Join-Path $OutRoot "squircle\$_.png" }
  $icoOut = Join-Path $OutRoot "windows\editah.ico"
  Write-MultiFrameIco -PngPaths $icoPngs -Sizes $icoSizes -OutIco $icoOut
  Copy-Item $icoOut (Join-Path $Root "assets\logos\icon-only\favicon.ico") -Force

  # 7. Sync Desktop public icons
  $DesktopPub = Join-Path $Root "apps\desktop\public"
  $DesktopIcons = Join-Path $DesktopPub "icons"
  New-Item -ItemType Directory -Force -Path $DesktopIcons | Out-Null
  Copy-Item $icoOut (Join-Path $DesktopPub "favicon.ico") -Force
  Copy-Item (Join-Path $OutRoot "squircle\192.png") (Join-Path $DesktopIcons "icon-192.png") -Force
  Copy-Item (Join-Path $OutRoot "squircle\512.png") (Join-Path $DesktopIcons "icon-512.png") -Force
  Copy-Item (Join-Path $OutRoot "full-bleed\icon-180-apple-touch.png") (Join-Path $DesktopIcons "apple-touch-icon.png") -Force
  Copy-Item (Join-Path $KitSvg "icon-app.svg") (Join-Path $DesktopIcons "icon-full-color.svg") -Force
  Copy-Item (Join-Path $KitSvg "icon-glyph-cream.svg") (Join-Path $DesktopIcons "icon-reversed.svg") -Force
  Copy-Item (Join-Path $KitSvg "lockup-dark.svg") (Join-Path $DesktopIcons "lockup-dark.svg") -Force
  Copy-Item (Join-Path $KitSvg "lockup-light.svg") (Join-Path $DesktopIcons "lockup-light.svg") -Force
  Copy-Item (Join-Path $KitSvg "lockup-stacked-dark.svg") (Join-Path $DesktopIcons "lockup-stacked-dark.svg") -Force
  Copy-Item (Join-Path $KitSvg "lockup-stacked-light.svg") (Join-Path $DesktopIcons "lockup-stacked-light.svg") -Force

  # 8. Sync Web Companion public icons
  $WebPub = Join-Path $Root "apps\web\public"
  $WebIcons = Join-Path $WebPub "icons"
  New-Item -ItemType Directory -Force -Path $WebIcons | Out-Null
  Copy-Item $icoOut (Join-Path $WebPub "favicon.ico") -Force
  Copy-Item (Join-Path $OutRoot "squircle\192.png") (Join-Path $WebIcons "icon-192.png") -Force
  Copy-Item (Join-Path $OutRoot "squircle\512.png") (Join-Path $WebIcons "icon-512.png") -Force
  Copy-Item (Join-Path $OutRoot "full-bleed\icon-180-apple-touch.png") (Join-Path $WebIcons "apple-touch-icon.png") -Force
  Copy-Item (Join-Path $KitSvg "icon-app.svg") (Join-Path $WebIcons "icon-full-color.svg") -Force
  Copy-Item (Join-Path $KitSvg "lockup-dark.svg") (Join-Path $WebIcons "lockup-dark.svg") -Force
  Copy-Item (Join-Path $KitSvg "lockup-light.svg") (Join-Path $WebIcons "lockup-light.svg") -Force

  # 9. Sync Android native launcher mipmaps & adaptive foreground
  $AndroidRes = Join-Path $Root "apps\mobile-android\app\src\main\res"
  Copy-Item (Join-Path $OutRoot "android-adaptive\ic_launcher_foreground.png") (Join-Path $AndroidRes "drawable\ic_launcher_foreground.png") -Force
  $mipmapMap = @{
    "mipmap-mdpi"    = 48
    "mipmap-hdpi"    = 72
    "mipmap-xhdpi"   = 96
    "mipmap-xxhdpi"  = 144
    "mipmap-xxxhdpi" = 192
  }
  foreach ($kv in $mipmapMap.GetEnumerator()) {
    $src = Join-Path $OutRoot ("android-adaptive\ic_launcher_" + $kv.Value + ".png")
    $dstDir = Join-Path $AndroidRes $kv.Key
    Copy-Item $src (Join-Path $dstDir "ic_launcher.png") -Force
    Copy-Item $src (Join-Path $dstDir "ic_launcher_round.png") -Force
  }

  Write-Output "SYNC_ICONS_OK: editah.ico=$((Get-Item $icoOut).Length) bytes"
} finally {
  $imgApp.Dispose()
  $imgStore.Dispose()
  $imgGlyph.Dispose()
  $imgMono.Dispose()
}
