@echo off
cd /d "%~dp0"
if not exist "dist-electron\electron\main.js" (
  call npm.cmd run build
)
start "" ".\node_modules\electron\dist\electron.exe" .
