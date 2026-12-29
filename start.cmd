@echo off
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
if exist "%~dp0runtime\node\node.exe" set "NODE=%~dp0runtime\node\node.exe"
"%NODE%" -e "if(Number(process.versions.node.split('.')[0])<24) process.exit(1);require('node:sqlite')"
if errorlevel 1 (
  echo Install Node.js 24 LTS or use the Windows portable kit.
  pause
  exit /b 1
)
set "OPEN=--open"
if defined KIT_NO_OPEN set "OPEN="
"%NODE%" workbench\server.mjs %OPEN% %1
if errorlevel 1 pause
