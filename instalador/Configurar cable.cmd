@echo off
setlocal
rem TITAN - Configurar cable.cmd. Pide permisos de administrador si hace falta y ejecuta configurar-cable.ps1 sin conexion a internet.
net session >nul 2>&1
if errorlevel 1 (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d %~dp0
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0configurar-cable.ps1" %*
echo.
pause