@echo off
setlocal
rem TITAN - Compilar instalador.cmd. Pide permisos de administrador y ejecuta compilar.ps1 sin conexion a internet.
net session >nul 2>&1
if errorlevel 1 (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0compilar.ps1" %*
echo.
pause
