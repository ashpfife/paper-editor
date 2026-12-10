@echo off
rem Double-click to start Paper Editor. Keep the window open while you write.
title Paper Editor
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Paper Editor needs Node.js, which is not installed yet.
  echo   Opening https://nodejs.org - install the LTS version, then double-click this file again.
  echo.
  start "" https://nodejs.org/
  pause
  exit /b 1
)
node scripts\start.mjs
if errorlevel 1 pause
