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
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop';try{$c=Get-Content -Raw -Encoding UTF8 -LiteralPath '.\escritorio\config.json'|ConvertFrom-Json;if($c.version -ne 1 -or $c.node.sha256 -cnotmatch '\A[0-9A-F]{64}\z' -or (Get-FileHash -Algorithm SHA256 -LiteralPath '.\runtime\node.exe').Hash -cne $c.node.sha256){throw 'huella'}}catch{Write-Host 'Integridad incorrecta de Node o configuracion. No se ha modificado Claude.';exit 3}"
if errorlevel 1 exit /b 3
".\runtime\node.exe" ".\herramientas\agente-claude-windows.cjs" "%~1"
exit /b %errorlevel%
