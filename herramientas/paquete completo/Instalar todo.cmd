@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -File "%~dp0instalar-todo.ps1"
set "rc=%ERRORLEVEL%"
if not "%rc%"=="0" echo Instalacion detenida. Si PowerShell bloquea el script, no se ha cambiado ninguna politica. Consulta LEEME.txt.
pause
exit /b %rc%
