@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop';if(!(Test-Path -LiteralPath '.\runtime\node.exe' -PathType Leaf)){Write-Host 'Falta runtime\node.exe. TITAN detenido.';exit 2};if((Get-FileHash -Algorithm SHA256 -LiteralPath '.\runtime\node.exe').Hash -ne 'f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825'){Write-Host 'Integridad de Node incorrecta. TITAN detenido.';exit 3}"
if errorlevel 1 goto fail
"%~dp0runtime\node.exe" "%~dp0app\iniciar.cjs" --agente-demo
if not errorlevel 1 exit /b 0
:fail
echo No se pudo iniciar TITAN con el runtime verificado.
pause
exit /b 1
