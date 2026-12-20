@echo off
setlocal
cd /d "%~dp0.." || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
if not exist ".\runtime\node.exe" (
  echo Falta runtime\node.exe. No se ha modificado Claude.
  exit /b 2
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop';if((Get-FileHash -Algorithm SHA256 -LiteralPath '.\runtime\node.exe').Hash -ne 'f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825'){Write-Host 'Integridad incorrecta de Node. No se ha modificado Claude.';exit 3}"
if errorlevel 1 exit /b 3
".\runtime\node.exe" ".\herramientas\agente claude windows.cjs" "%~1"
exit /b %errorlevel%
