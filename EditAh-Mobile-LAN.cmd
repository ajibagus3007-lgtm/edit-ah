@echo off
title EditAh! Mobile LAN Companion
cd /d "%~dp0"
set PATH=C:\Program Files\nodejs;C:\Program Files\Git\cmd;%PATH%
set EDITAH_LAN=1

if not exist "apps\desktop\dist\index.html" (
  echo Membangun EditAh! terlebih dahulu...
  call npm.cmd run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo ========================================================
echo  EditAh! Mobile V2 Companion (Wi-Fi LAN Lokal)
echo  Buka URL LAN yang muncul di bawah lewat browser HP kamu
echo  (Chrome Android / Safari iOS) dalam 1 jaringan Wi-Fi!
echo  Tidak ada file video yang diunggah ke cloud.
echo ========================================================
node packages\engine\dist\server.js
pause
