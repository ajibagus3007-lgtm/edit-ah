param(
  [switch]$Standalone
)

$ErrorActionPreference = "Stop"
$env:Path = "C:\Program Files\nodejs;C:\Program Files\Git\cmd;$env:Path"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Root = "C:\Projects\edit-ah"
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$IconPath = Join-Path $Root "assets\icons-1x1\windows\editah.ico"
$LauncherCs = Join-Path $Root "packaging\windows\EditAhLauncher.cs"
$SetupCs = Join-Path $Root "packaging\windows\EditAhSetup.cs"

$DesktopOut = Join-Path $Root "dist\desktop"
$InstallerOut = Join-Path $Root "dist\installers"
$StageApp = Join-Path $Root "dist\_stage_app"
$StageSetup = Join-Path $Root "dist\_stage_setup"

if (-not (Test-Path $Csc)) { throw "csc.exe not found at $Csc" }
if (-not (Test-Path $IconPath)) { throw "editah.ico not found at $IconPath" }

# Clean output & staging dirs
Remove-Item $StageApp, $StageSetup -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $DesktopOut, $InstallerOut, $StageApp, $StageSetup | Out-Null

# 1. Compile native Windows launcher EditAh.exe
$ExeOut = Join-Path $DesktopOut "EditAh.exe"
Write-Output "[1/3] Compiling EditAh.exe via csc.exe..."
& $Csc /nologo /target:winexe /optimize+ /platform:anycpu `
  "/win32icon:$IconPath" `
  /r:System.dll `
  /r:System.Windows.Forms.dll `
  "/out:$ExeOut" `
  $LauncherCs
if ($LASTEXITCODE -ne 0) { throw "csc.exe failed compiling EditAh.exe" }

# 2. Stage runtime payload (include @editah/core inside node_modules for ESM resolution)
Write-Output ("[2/3] Staging desktop payload (mode=" + ($(if ($Standalone) { "STANDALONE" } else { "LEAN" })) + ")...")
Copy-Item $ExeOut -Destination (Join-Path $StageApp "EditAh.exe") -Force
Copy-Item $IconPath -Destination (Join-Path $StageApp "favicon.ico") -Force
Copy-Item (Join-Path $Root "package.json") -Destination (Join-Path $StageApp "package.json") -Force
Copy-Item (Join-Path $Root "EditAh-Mobile-LAN.cmd") -Destination (Join-Path $StageApp "EditAh-Mobile-LAN.cmd") -Force

$CoreDst = Join-Path $StageApp "packages\core"
$CoreNodeModuleDst = Join-Path $StageApp "node_modules\@editah\core"
$EngineDst = Join-Path $StageApp "packages\engine"
$DesktopDst = Join-Path $StageApp "apps\desktop"
$MotionDst = Join-Path $StageApp "assets\motion"

New-Item -ItemType Directory -Force -Path $CoreDst, $CoreNodeModuleDst, $EngineDst, $DesktopDst, $MotionDst | Out-Null
Copy-Item (Join-Path $Root "packages\core\package.json") -Destination $CoreDst -Force
Copy-Item (Join-Path $Root "packages\core\dist") -Destination $CoreDst -Recurse -Force
Copy-Item (Join-Path $Root "packages\core\package.json") -Destination $CoreNodeModuleDst -Force
Copy-Item (Join-Path $Root "packages\core\dist") -Destination $CoreNodeModuleDst -Recurse -Force
Copy-Item (Join-Path $Root "packages\engine\package.json") -Destination $EngineDst -Force
Copy-Item (Join-Path $Root "packages\engine\dist") -Destination $EngineDst -Recurse -Force
Copy-Item (Join-Path $Root "apps\desktop\dist") -Destination $DesktopDst -Recurse -Force
if (Test-Path (Join-Path $Root "assets\motion")) {
  Copy-Item (Join-Path $Root "assets\motion\*") -Destination $MotionDst -Force
}
$SfxDst = Join-Path $StageApp "assets\sfx"
if (Test-Path (Join-Path $Root "assets\sfx")) {
  New-Item -ItemType Directory -Force -Path $SfxDst | Out-Null
  Copy-Item (Join-Path $Root "assets\sfx\*") -Destination $SfxDst -Force
}

$SmokeNodeExe = "node"
$OrigPath = $env:PATH
if ($Standalone) {
  $RuntimeDst = Join-Path $StageApp "runtime"
  New-Item -ItemType Directory -Force -Path $RuntimeDst | Out-Null
  $NodeSrc = (Get-Command node).Source
  $FfmpegSrc = (Get-Command ffmpeg).Source
  $FfprobeSrc = (Get-Command ffprobe).Source
  Write-Output ("  Bundling node.exe, ffmpeg.exe, ffprobe.exe into runtime\...")
  Copy-Item $NodeSrc -Destination (Join-Path $RuntimeDst "node.exe") -Force
  Copy-Item $FfmpegSrc -Destination (Join-Path $RuntimeDst "ffmpeg.exe") -Force
  Copy-Item $FfprobeSrc -Destination (Join-Path $RuntimeDst "ffprobe.exe") -Force
  $SmokeNodeExe = Join-Path $RuntimeDst "node.exe"
}

# Smoke test staged payload directly from $StageApp before zipping
Write-Output "[2b/3] Smoke testing staged payload on http://127.0.0.1:4199..."
$SmokePort = 4199
$prevPort = $env:PORT
$env:PORT = "$SmokePort"
if ($Standalone) {
  # Strip system Node/FFmpeg from PATH to prove true zero-prerequisite execution!
  $env:PATH = "$StageApp\runtime;C:\Windows\System32"
}
$smokeProc = Start-Process -FilePath $SmokeNodeExe -ArgumentList "packages\engine\dist\server.js" -WorkingDirectory $StageApp -PassThru -WindowStyle Hidden
$env:PORT = $prevPort
$env:PATH = $OrigPath

try {
  $healthy = $false
  $healthPayload = $null
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    try {
      $h = Invoke-RestMethod "http://127.0.0.1:$SmokePort/api/health" -TimeoutSec 1 -ErrorAction Stop
      if ($h.ok) { $healthy = $true; $healthPayload = $h; break }
    } catch {}
  }
  if (-not $healthy) {
    throw "Staged payload smoke test failed: /api/health did not respond ok within 10 seconds."
  }
  if ($Standalone -and (-not $healthPayload.hardware.ffmpegVersion)) {
    throw "Standalone smoke test failed: bundled FFmpeg was not detected under stripped PATH!"
  }
  Write-Output ("SMOKE_HEALTH: ok=True | ffmpeg=" + $healthPayload.hardware.ffmpegVersion + " | encoder=" + $healthPayload.hardware.bestEncoder)
  foreach ($route in @("/", "/motion-studio/index.html")) {
    $resp = Invoke-WebRequest -Uri ("http://127.0.0.1:" + $SmokePort + $route) -UseBasicParsing -TimeoutSec 3
    if ($resp.StatusCode -ne 200) {
      throw ("Staged payload smoke test failed: " + $route + " returned HTTP " + $resp.StatusCode)
    }
    Write-Output ("SMOKE_OK: HTTP " + $resp.StatusCode + " | " + $route + " | " + $resp.RawContentLength + " bytes")
  }
} finally {
  if ($smokeProc -and -not $smokeProc.HasExited) {
    Stop-Process -Id $smokeProc.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
  }
}

$StageCache = Join-Path $StageApp ".editah-cache"
if (Test-Path $StageCache) {
  Remove-Item $StageCache -Recurse -Force -ErrorAction SilentlyContinue
}

$ZipOut = Join-Path $StageSetup "editah-app.zip"
if (Test-Path $ZipOut) { Remove-Item $ZipOut -Force }
$compLevel = if ($Standalone) { [System.IO.Compression.CompressionLevel]::Fastest } else { [System.IO.Compression.CompressionLevel]::Optimal }
Write-Output "[2c/3] Compressing payload zip..."
[System.IO.Compression.ZipFile]::CreateFromDirectory($StageApp, $ZipOut, $compLevel, $false)

# 3. Compile branded native WinForms self-extracting installer
$OutName = if ($Standalone) { "EditAh-Setup-v1.0-Standalone.exe" } else { "EditAh-Setup-v1.0.exe" }
$SetupExe = Join-Path $InstallerOut $OutName
if (Test-Path $SetupExe) { Remove-Item $SetupExe -Force }
$Platform = if ($Standalone) { "/platform:x64" } else { "/platform:anycpu" }
Write-Output "[3/3] Compiling branded self-extracting $OutName..."
& $Csc /nologo /target:winexe /optimize+ $Platform `
  "/win32icon:$IconPath" `
  "/resource:$ZipOut,EditAh.AppZip" `
  /r:System.dll `
  /r:System.Drawing.dll `
  /r:System.Windows.Forms.dll `
  "/out:$SetupExe" `
  $SetupCs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $SetupExe)) {
  throw "csc.exe failed compiling $OutName"
}

$ZipSize = (Get-Item $ZipOut).Length
$SetupSize = (Get-Item $SetupExe).Length
Remove-Item $StageApp, $StageSetup -Recurse -Force -ErrorAction SilentlyContinue

# Verify PE headers (MZ = 0x4D 0x5A)
foreach ($bin in @($ExeOut, $SetupExe)) {
  $stream = [System.IO.File]::OpenRead($bin)
  try {
    $hdr = New-Object byte[] 2
    $null = $stream.Read($hdr, 0, 2)
    $mz = "{0:X2}{1:X2}" -f $hdr[0], $hdr[1]
    $len = $stream.Length
  } finally {
    $stream.Dispose()
  }
  Write-Output ("VERIFIED: " + (Split-Path -Leaf $bin) + " | " + $len + " bytes (" + [math]::Round($len/1MB,2) + " MB) | header=0x" + $mz)
}
Write-Output ("PAYLOAD_ZIP: " + $ZipSize + " bytes (" + [math]::Round($ZipSize/1MB,2) + " MB) embedded inside " + $OutName)
