@echo off
chcp 65001 >nul
title AL TAYEB Server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js غير مثبت. حمّله من https://nodejs.org ^(نسخة LTS^) ثم شغّل هذا الملف مرة أخرى.
  start https://nodejs.org
  pause
  exit /b
)
start "" "http://localhost:1998"
node server.js
pause
