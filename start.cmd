@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not available. Please ask Codex for help.
  pause
  exit /b 1
)
node server.js --open
pause
