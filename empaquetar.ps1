# Solo para preparar una copia de desarrollo. El lanzador nunca descarga archivos.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
if(Test-Path runtime\node.exe){throw 'Ya existe el runtime'}
$zip=Join-Path $env:TEMP ([guid]::NewGuid().ToString()+'.zip')
Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip' -OutFile $zip
if((Get-FileHash $zip).Hash -ne '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'){throw 'ZIP no verificado'}
if(!(Test-Path runtime)){New-Item -ItemType Directory runtime}
& "$env:SystemRoot\System32\tar.exe" -xf $zip -C runtime --strip-components 1 node-v22.24.0-win-x64/node.exe node-v22.24.0-win-x64/LICENSE
if($LASTEXITCODE -or !(Test-Path runtime\LICENSE) -or (Get-FileHash runtime\node.exe).Hash -ne 'f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825'){throw 'Runtime incompleto'}
Remove-Item -LiteralPath $zip
