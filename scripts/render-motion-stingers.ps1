$ErrorActionPreference = "Stop"
$env:Path = "C:\Program Files\nodejs;C:\Program Files\Git\cmd;$env:Path"

$Root = "C:\Projects\edit-ah"
$OutDir = Join-Path $Root "assets\motion"
$IconPng = Join-Path $Root "assets\icons-1x1\squircle\512.png"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Subtle clean synth cut-snap + warm chord audio bed (3s 48kHz stereo)
$AudioExpr = "0.24*sin(2*PI*220*t)*exp(-3.2*t)+0.16*sin(2*PI*330*t)*exp(-2.8*max(0,t-0.35))*gt(t,0.35)+0.18*sin(2*PI*440*t)*exp(-3.6*max(0,t-0.7))*gt(t,0.7)+0.12*sin(2*PI*660*t)*exp(-4.0*max(0,t-1.0))*gt(t,1.0)"

$Specs = @(
  @{ Name = "editah-logo-intro-16x9.mp4"; W = 1280; H = 720;  IconSz = 220; FontSz = 84; TextY = "h/2+108"; IconBaseY = "(H-h)/2-56"; BarH = 8;  BarY = "H-8";  BarDur = "0.45" },
  @{ Name = "editah-logo-intro-9x16.mp4"; W = 720;  H = 1280; IconSz = 260; FontSz = 88; TextY = "h/2+118"; IconBaseY = "(H-h)/2-76"; BarH = 10; BarY = "H-10"; BarDur = "0.45" },
  @{ Name = "editah-icon-loop-1x1.mp4";   W = 512;  H = 512;  IconSz = 250; FontSz = 0;  TextY = "0";       IconBaseY = "(H-h)/2";    BarH = 10; BarY = "H-10"; BarDur = "2.8" }
)

foreach ($sp in $Specs) {
  $outFile = Join-Path $OutDir $sp.Name
  $w = $sp.W; $h = $sp.H; $isz = $sp.IconSz
  $iconBaseY = $sp.IconBaseY
  $textY = $sp.TextY
  $fontSz = $sp.FontSz
  $barH = $sp.BarH
  $barY = $sp.BarY
  $barDur = $sp.BarDur

  # Animated icon entrance (magnetic ease-out rise + subtle micro settle) + sliding tangerine progress bar
  $iconYExpr = "${iconBaseY}+42*pow(max(0,1-t/0.45),3)-8*sin(min(1,t/0.7)*PI)*gt(t,0.35)*lt(t,0.7)"
  $barXExpr = "-w+w*min(1,t/${barDur})"

  $fc = "[0:v]format=rgba[bg];" +
        "[1:v]scale=${isz}:${isz},format=rgba,fade=t=in:st=0.04:d=0.32:alpha=1[ic];" +
        "[2:v]format=rgba[bar];" +
        "[bg][ic]overlay=x='(W-w)/2':y='${iconYExpr}'[v1];" +
        "[v1][bar]overlay=x='${barXExpr}':y='${barY}'[v2];"

  if ($fontSz -gt 0) {
    $fc += "[v2]drawtext=fontfile='C\:/Windows/Fonts/arialbd.ttf':text='EditAh!':fontsize=${fontSz}:fontcolor=0xFFFDF9:x='(w-text_w)/2':y='${textY}':alpha='if(lt(t,0.32),0,min(1,(t-0.32)/0.34))',format=nv12[vout]"
  } else {
    $fc += "[v2]format=nv12[vout]"
  }

  & ffmpeg -y -hide_banner -loglevel error `
    -f lavfi -i "color=c=0x111318:s=${w}x${h}:r=30:d=3" `
    -loop 1 -t 3 -i $IconPng `
    -f lavfi -i "color=c=0xFF6B1A:s=${w}x${barH}:r=30:d=3" `
    -f lavfi -i "aevalsrc='${AudioExpr}':s=48000:d=3" `
    -filter_complex $fc `
    -map "[vout]" -map 3:a `
    -c:v h264_qsv -b:v 2200k -g 30 `
    -c:a aac -ar 48000 -ac 2 -b:a 160k `
    -t 3 -movflags +faststart $outFile

  if ($LASTEXITCODE -ne 0) {
    Write-Output ("QSV failed for " + $sp.Name + ", falling back to libx264...")
    & ffmpeg -y -hide_banner -loglevel error `
      -f lavfi -i "color=c=0x111318:s=${w}x${h}:r=30:d=3" `
      -loop 1 -t 3 -i $IconPng `
      -f lavfi -i "color=c=0xFF6B1A:s=${w}x${barH}:r=30:d=3" `
      -f lavfi -i "aevalsrc='${AudioExpr}':s=48000:d=3" `
      -filter_complex ($fc -replace "format=nv12","format=yuv420p") `
      -map "[vout]" -map 3:a `
      -c:v libx264 -preset veryfast -crf 20 -g 30 `
      -c:a aac -ar 48000 -ac 2 -b:a 160k `
      -t 3 -movflags +faststart $outFile
  }

  if ($LASTEXITCODE -ne 0) {
    throw ("FFmpeg failed for " + $sp.Name)
  }

  $size = (Get-Item $outFile).Length
  $dur = & ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 $outFile
  $streams = & ffprobe -v error -show_entries stream=codec_type,codec_name,width,height -of csv=p=0 $outFile
  Write-Output ("RENDERED: " + $sp.Name + " | " + $size + " bytes | dur=" + $dur + "s | " + ($streams -join "; "))
}
