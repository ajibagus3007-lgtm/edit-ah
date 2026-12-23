@echo off
title Edit Ah! Desktop Launcher
cd /d "%~dp0"
set PATH=C:\Program Files\nodejs;C:\Program Files\Git\cmd;%PATH%

where node >nul 2>&1
if errorlevel 1 (
  echo [Edit Ah!] Node.js tidak ditemukan di PATH.
  pause
  exit /b 1
)

where ffmpeg >nul 2>&1
if errorlevel 1 (
  echo [Edit Ah!] Peringatan: FFmpeg tidak ditemukan di PATH. Fitur proxy/export membutuhkan FFmpeg.
)

if not exist "apps\desktop\dist\index.html" (
  echo Membangun Edit Ah! untuk pertama kali...
  call npm.cmd run build
  if errorlevel 1 (
    echo Build gagal. Tekan tombol apa saja untuk keluar.
    pause >nul
    exit /b 1
  )
)

rem Single-instance health check: hindari duplikat server (EADDRINUSE) saat dibuka dua kali
powershell -NoProfile -Command "try { $r = Invoke-RestMethod 'http://127.0.0.1:4174/api/health' -TimeoutSec 1; if ($r.ok) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  echo Menjalankan Edit Ah! Engine (Intel QSV Ready)...
  start "Edit Ah! Engine" /min cmd /c "node packages\engine\dist\server.js"
  timeout /t 2 /nobreak >nul
) else (
  echo Edit Ah! Engine sudah aktif di port 4174.
)

set EDGE="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist %EDGE% set EDGE="C:\Program Files\Microsoft\Edge\Application\msedge.exe"

if exist %EDGE% (
  start "" %EDGE% --app=http://127.0.0.1:4174 --window-size=1280,760
) else (
  start "" http://127.0.0.1:4174
)
