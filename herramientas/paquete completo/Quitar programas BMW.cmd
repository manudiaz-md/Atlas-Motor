@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -File "%~dp0quitar-programas-bmw.ps1"
set "rc=%ERRORLEVEL%"
if not "%rc%"=="0" echo Operacion detenida. No se ha cambiado ninguna politica de PowerShell.
pause
exit /b %rc%
