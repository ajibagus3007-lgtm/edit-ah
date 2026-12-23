$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.IO.Compression.FileSystem

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ZipPath = Join-Path $ScriptDir "editah-app.zip"
$InstallDir = Join-Path $env:LOCALAPPDATA "EditAh"

if (-not (Test-Path $ZipPath)) {
  [System.Windows.Forms.MessageBox]::Show(
    "Paket editah-app.zip tidak ditemukan di installer.",
    "EditAh! Setup",
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Error
  ) | Out-Null
  exit 1
}

try {
  if (-not (Test-Path $InstallDir)) {
    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  }

  # Extract cleanly over existing files
  $tempExtract = Join-Path $env:TEMP ("editah-extract-" + [Guid]::NewGuid().ToString("N"))
  [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $tempExtract)
  Copy-Item -Path (Join-Path $tempExtract "*") -Destination $InstallDir -Recurse -Force
  Remove-Item -Path $tempExtract -Recurse -Force -ErrorAction SilentlyContinue

  $ExePath = Join-Path $InstallDir "EditAh.exe"
  $IconPath = Join-Path $InstallDir "favicon.ico"
  $WshShell = New-Object -ComObject WScript.Shell

  # Desktop Shortcut
  $DesktopPath = [Environment]::GetFolderPath("Desktop")
  $DesktopLnk = $WshShell.CreateShortcut((Join-Path $DesktopPath "EditAh!.lnk"))
  $DesktopLnk.TargetPath = $ExePath
  $DesktopLnk.WorkingDirectory = $InstallDir
  $DesktopLnk.IconLocation = $IconPath
  $DesktopLnk.Description = "EditAh! Desktop Video Editor"
  $DesktopLnk.Save()

  # Start Menu Shortcut
  $StartMenuDir = Join-Path ([Environment]::GetFolderPath("Programs")) "EditAh!"
  if (-not (Test-Path $StartMenuDir)) {
    New-Item -ItemType Directory -Force -Path $StartMenuDir | Out-Null
  }
  $StartLnk = $WshShell.CreateShortcut((Join-Path $StartMenuDir "EditAh!.lnk"))
  $StartLnk.TargetPath = $ExePath
  $StartLnk.WorkingDirectory = $InstallDir
  $StartLnk.IconLocation = $IconPath
  $StartLnk.Description = "EditAh! Desktop Video Editor"
  $StartLnk.Save()

  $msg = "EditAh! v1.0 berhasil dipasang di:`n$InstallDir`n`nShortcut sudah dibuat di Desktop dan Start Menu.`nJalankan EditAh! sekarang?"
  $choice = [System.Windows.Forms.MessageBox]::Show(
    $msg,
    "EditAh! Setup Selesai",
    [System.Windows.Forms.MessageBoxButtons]::YesNo,
    [System.Windows.Forms.MessageBoxIcon]::Information
  )

  if ($choice -eq [System.Windows.Forms.DialogResult]::Yes) {
    Start-Process -FilePath $ExePath -WorkingDirectory $InstallDir
  }
} catch {
  [System.Windows.Forms.MessageBox]::Show(
    ("Instalasi gagal: " + $_.Exception.Message),
    "EditAh! Setup Error",
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Error
  ) | Out-Null
  exit 1
}
