# Solo para preparar una copia de desarrollo. El lanzador nunca descarga archivos.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$config=Get-Content -Raw -Encoding UTF8 -LiteralPath 'escritorio/config.json' | ConvertFrom-Json
if($config.version -ne 1 -or $config.node.sha256 -cnotmatch '\A[0-9A-F]{64}\z' -or
  $config.node.zipSha256 -cnotmatch '\A[0-9A-F]{64}\z' -or $config.node.version -cnotmatch '\A\d+\.\d+\.\d+\z' -or
  $config.node.paquete -cnotmatch '\A[a-z0-9-]+\z'){throw 'Configuracion de Node no valida'}
$release="v$($config.node.version)"
$carpeta="node-$release-$($config.node.paquete)"
if(Test-Path runtime\node.exe){throw 'Ya existe el runtime'}
$zip=Join-Path $env:TEMP ([guid]::NewGuid().ToString()+'.zip')
Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$release/$carpeta.zip" -OutFile $zip
if((Get-FileHash $zip).Hash -cne $config.node.zipSha256){throw 'ZIP no verificado'}
if(!(Test-Path runtime)){New-Item -ItemType Directory runtime}
& "$env:SystemRoot\System32\tar.exe" -xf $zip -C runtime --strip-components 1 "$carpeta/node.exe" "$carpeta/LICENSE"
if($LASTEXITCODE -or !(Test-Path runtime\LICENSE) -or (Get-FileHash runtime\node.exe).Hash -cne $config.node.sha256){throw 'Runtime incompleto'}
Remove-Item -LiteralPath $zip
