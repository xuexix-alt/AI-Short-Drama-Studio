@echo off
setlocal
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
set "VITE_DEV_SERVER_URL="
start "" "%~dp0node_modules\electron\dist\electron.exe" .
