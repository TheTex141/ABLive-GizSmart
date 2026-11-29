@echo off
title Build AB Live GizSmart
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-exe.ps1"
