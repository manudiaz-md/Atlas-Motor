@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop';if(!(Test-Path -LiteralPath '.\runtime\node.exe' -PathType Leaf)){Write-Host 'Falta runtime\node.exe. TITAN detenido.';exit 2};try{$c=Get-Content -Raw -Encoding UTF8 -LiteralPath '.\escritorio\config.json'|ConvertFrom-Json;if($c.version -ne 1 -or $c.node.sha256 -cnotmatch '\A[0-9A-F]{64}\z' -or (Get-FileHash -Algorithm SHA256 -LiteralPath '.\runtime\node.exe').Hash -cne $c.node.sha256){throw 'huella'}}catch{Write-Host 'Integridad de Node o configuracion incorrecta. TITAN detenido.';exit 3}"
if errorlevel 1 goto fail
"%~dp0runtime\node.exe" "%~dp0app\iniciar.cjs" --agente-demo
if not errorlevel 1 exit /b 0
:fail
echo No se pudo iniciar TITAN con el runtime verificado.
pause
exit /b 1
