@echo off
setlocal
rem TITAN - Comprobacion sin permisos de administrador ni cambios de politica.
cd /d "%~dp0" || exit /b 1
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0comprobar.ps1" %*
set "resultado=%errorlevel%"
echo.
pause
exit /b %resultado%
