@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-kelnix.ps1"
if errorlevel 1 (
  echo.
  echo Kelnix did not start. Read the error above.
  pause
  exit /b 1
)
