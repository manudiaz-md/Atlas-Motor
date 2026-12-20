@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0crear-zip-completo.ps1" %*
set "resultado=%errorlevel%"
echo.
pause
exit /b %resultado%
