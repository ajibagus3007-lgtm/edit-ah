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

# 2. Stage lean runtime payload (include @editah/core inside node_modules for ESM resolution)
Write-Output "[2/3] Staging lean desktop payload..."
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

# Smoke test staged payload directly from $StageApp before zipping
Write-Output "[2b/3] Smoke testing staged payload on http://127.0.0.1:4174..."
try {
  $existing = Invoke-RestMethod "http://127.0.0.1:4174/api/health" -TimeoutSec 1 -ErrorAction Stop
  if ($existing) {
    throw "Port 4174 is already in use. Stop the running EditAh server first."
  }
} catch {
  if ($_.Exception.Message -like "Port 4174 is already in use*") {
    throw
  }
}

$smokeProc = Start-Process -FilePath "node" -ArgumentList "packages\engine\dist\server.js" -WorkingDirectory $StageApp -PassThru -WindowStyle Hidden
try {
  $healthy = $false
  for ($i = 0; $i -lt 32; $i++) {
    Start-Sleep -Milliseconds 250
    try {
      $h = Invoke-RestMethod "http://127.0.0.1:4174/api/health" -TimeoutSec 1 -ErrorAction Stop
      if ($h.ok) { $healthy = $true; break }
    } catch {}
  }
  if (-not $healthy) {
    throw "Staged payload smoke test failed: /api/health did not respond ok within 8 seconds."
  }
  foreach ($route in @("/", "/motion-studio/index.html")) {
    $resp = Invoke-WebRequest -Uri ("http://127.0.0.1:4174" + $route) -UseBasicParsing -TimeoutSec 3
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
[System.IO.Compression.ZipFile]::CreateFromDirectory($StageApp, $ZipOut, [System.IO.Compression.CompressionLevel]::Optimal, $false)

# 3. Compile branded native WinForms self-extracting installer EditAh-Setup-v1.0.exe
$SetupExe = Join-Path $InstallerOut "EditAh-Setup-v1.0.exe"
if (Test-Path $SetupExe) { Remove-Item $SetupExe -Force }
Write-Output "[3/3] Compiling branded self-extracting EditAh-Setup-v1.0.exe..."
& $Csc /nologo /target:winexe /optimize+ /platform:anycpu `
  "/win32icon:$IconPath" `
  "/resource:$ZipOut,EditAh.AppZip" `
  /r:System.dll `
  /r:System.Drawing.dll `
  /r:System.Windows.Forms.dll `
  "/out:$SetupExe" `
  $SetupCs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $SetupExe)) {
  throw "csc.exe failed compiling EditAh-Setup-v1.0.exe"
}

$ZipSize = (Get-Item $ZipOut).Length
# Cleanup staging
Remove-Item $StageApp, $StageSetup -Recurse -Force -ErrorAction SilentlyContinue

# Verify PE headers (MZ = 0x4D 0x5A)
foreach ($bin in @($ExeOut, $SetupExe)) {
  $bytes = [System.IO.File]::ReadAllBytes($bin)
  $mz = "{0:X2}{1:X2}" -f $bytes[0], $bytes[1]
  Write-Output ("VERIFIED: " + (Split-Path -Leaf $bin) + " | " + $bytes.Length + " bytes | header=0x" + $mz)
}
Write-Output ("PAYLOAD_ZIP: " + $ZipSize + " bytes (embedded inside EditAh-Setup-v1.0.exe)")
