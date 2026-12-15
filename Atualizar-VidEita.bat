@echo off
setlocal
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\iniciar-videita.ps1" -Rebuild %*
echo.
pause
