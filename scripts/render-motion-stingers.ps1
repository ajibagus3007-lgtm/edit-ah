$ErrorActionPreference = "Stop"

# EditAh! Motion Logo Stingers: "Blade Slice & Magnetic Snap"
# Renders frame-accurate PNG sequences with a native GDI+ renderer, then muxes with FFmpeg.

$Root = "C:\Projects\edit-ah"
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$Src = Join-Path $Root "packaging\motion\EditAhMotionRenderer.cs"
$BinDir = Join-Path $Root "packaging\motion\bin"
$Exe = Join-Path $BinDir "EditAhMotionRenderer.exe"
$OutDir = Join-Path $Root "assets\motion"
$Work = Join-Path $env:TEMP "editah-motion-frames"
$Font = "C:\Windows\Fonts\Nunito-Bold.ttf"
$Fps = 60

New-Item -ItemType Directory -Force -Path $BinDir, $OutDir | Out-Null

& $Csc /nologo /optimize+ /target:exe /r:System.Drawing.dll "/out:$Exe" $Src
if ($LASTEXITCODE -ne 0) { throw "Renderer compile failed" }

$Jobs = @(
  @{ Mode = "wide";   Name = "editah-logo-intro-16x9.mp4" },
  @{ Mode = "tall";   Name = "editah-logo-intro-9x16.mp4" },
  @{ Mode = "square"; Name = "editah-icon-reveal-1x1.mp4" }
)

foreach ($j in $Jobs) {
  $frames = Join-Path $Work $j.Mode
  Remove-Item $frames -Recurse -Force -ErrorAction SilentlyContinue
  & $Exe $j.Mode $frames $Font $Fps
  if ($LASTEXITCODE -ne 0) { throw ("Render failed: " + $j.Mode) }

  $outFile = Join-Path $OutDir $j.Name
  & ffmpeg -y -hide_banner -loglevel error -framerate $Fps -i (Join-Path $frames "f%04d.png") -i (Join-Path $frames "audio.wav") `
    -vf "format=nv12" -c:v h264_qsv -b:v 8M -g 60 -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart $outFile
  if ($LASTEXITCODE -ne 0) {
    Write-Output ("QSV failed for " + $j.Name + ", using libx264")
    & ffmpeg -y -hide_banner -loglevel error -framerate $Fps -i (Join-Path $frames "f%04d.png") -i (Join-Path $frames "audio.wav") `
      -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -g 60 -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart $outFile
    if ($LASTEXITCODE -ne 0) { throw ("FFmpeg failed: " + $j.Name) }
  }

  $size = (Get-Item $outFile).Length
  $dur = & ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 $outFile
  $streams = & ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate -of csv=p=0 $outFile
  Write-Output ("RENDERED: " + $j.Name + " | " + $size + " bytes | dur=" + $dur + "s | " + ($streams -join "; "))
}

# Remove superseded plain loop file from the first draft
$old = Join-Path $OutDir "editah-icon-loop-1x1.mp4"
if (Test-Path $old) { Remove-Item $old -Force }
Remove-Item $Work -Recurse -Force -ErrorAction SilentlyContinue
