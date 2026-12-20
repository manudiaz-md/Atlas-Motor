@echo off
setlocal
rem TITAN - Compilador offline. Usa -SinControlador para compilar sin elevar.
cd /d "%~dp0" || exit /b 1
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0compilar.ps1" %*
set "resultado=%errorlevel%"
echo.
pause
exit /b %resultado%
