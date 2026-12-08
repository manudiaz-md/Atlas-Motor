@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0escritorio\instalar.ps1"
if errorlevel 1 (
  echo.
  echo No se pudo instalar TITAN. Revisa el mensaje anterior.
  pause
  exit /b 1
)
