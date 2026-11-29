@echo off
title AB Live GizSmart (test without building)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 ( echo Install Node.js from nodejs.org first. & start https://nodejs.org & pause & exit /b 1 )
start "" http://localhost:4848/v2
node server.js
pause
