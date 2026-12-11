@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-windows.ps1"
if errorlevel 1 (
  echo.
  echo Kelnix setup did not complete. Read the error above.
  pause
  exit /b 1
)
echo.
echo Kelnix setup is complete. Edit .env.local, then double-click start-kelnix.bat.
pause
