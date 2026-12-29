@echo off
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
if exist "%~dp0runtime\node\node.exe" set "NODE=%~dp0runtime\node\node.exe"
"%NODE%" workbench\backup.mjs
if errorlevel 1 (pause & exit /b 1)
pause
