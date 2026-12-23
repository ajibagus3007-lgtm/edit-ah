$ErrorActionPreference = "Stop"

$Root = "C:\Projects\edit-ah"
$AndroidDir = Join-Path $Root "apps\mobile-android"
$OutDir = Join-Path $Root "dist\installers"

Write-Output "=== EditAh! Android APK Builder ==="

$javaCmd = Get-Command java -ErrorAction SilentlyContinue
$gradleCmd = Get-Command gradle -ErrorAction SilentlyContinue
$androidHome = $env:ANDROID_HOME
if (-not $androidHome) { $androidHome = $env:ANDROID_SDK_ROOT }

$missing = @()
if (-not $javaCmd) { $missing += "JDK 17 (java)" }
if (-not $gradleCmd) { $missing += "Gradle 8.7+" }
if (-not $androidHome -or -not (Test-Path $androidHome)) { $missing += "Android SDK (ANDROID_HOME)" }

if ($missing.Count -gt 0) {
  Write-Warning ("Toolchain Android belum terpasang di laptop ini: " + ($missing -join ", "))
  Write-Output ""
  Write-Output "Opsi 1 (Rekomendasi, 0 MB ruang disk di laptop):"
  Write-Output "  Push repo ini ke GitHub lalu jalankan workflow:"
  Write-Output "  .github/workflows/build-android-apk.yml"
  Write-Output "  File EditAh-Mobile-v1.0.apk siap diunduh dari tab Actions."
  Write-Output ""
  Write-Output "Opsi 2 (Build lokal via winget):"
  Write-Output "  winget install EclipseAdoptium.Temurin.17.JDK"
  Write-Output "  winget install Gradle.Gradle"
  Write-Output "  winget install Google.AndroidStudio (atau Android Commandline Tools)"
  Write-Output "  Set ANDROID_HOME lalu jalankan ulang script ini."
  exit 2
}

Set-Location $AndroidDir
& gradle assembleDebug --no-daemon
if ($LASTEXITCODE -ne 0) { throw "Gradle build failed" }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$SrcApk = Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"
$DstApk = Join-Path $OutDir "EditAh-Mobile-v1.0.apk"
Copy-Item $SrcApk -Destination $DstApk -Force

$size = (Get-Item $DstApk).Length
Write-Output ("APK_BUILT: " + $DstApk + " | " + $size + " bytes")
