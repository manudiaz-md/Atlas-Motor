# Construye el paquete integral a partir de los archivos versionados del repositorio.
param(
  [Parameter(Mandatory)][string]$Git,
  [Parameter(Mandatory)][string]$Iscc,
  [Parameter(Mandatory)][string]$Lanzador,
  [Parameter(Mandatory)][string]$Ftdi,
  [Parameter(Mandatory)][string]$Trabajo,
  [Parameter(Mandatory)][string]$Salida,
  # Copia propia con EDIABAS, INPA, NCSEXPER y NFS. El paquete resultante es solo para uso local.
  [string]$Bmw
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$stage = Join-Path $Trabajo ('staging-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force $stage, $Salida | Out-Null

function Copy-Rel($rel, $destino) {
  if (!$destino) { $destino = $rel }
  $d = Join-Path $stage $destino
  New-Item -ItemType Directory -Force (Split-Path -Parent $d) | Out-Null
  Copy-Item -LiteralPath (Join-Path $repo $rel) -Destination $d
}
$fuera = '^(\.|pruebas/|ia/pruebas/|herramientas/|instalador/|lanzador/|pruebas de banco/|agente-chatgpt/|AGENTS\.md|CLAUDE\.md|GEMINI\.md|empaquetar\.ps1|docs/equipo)'
& $Git -C $repo -c core.quotepath=false ls-files | Where-Object { $_ -notmatch $fuera } | ForEach-Object { Copy-Rel $_ }

# Dependencias de Node, fijadas por package-lock.json.
Copy-Item -Recurse -LiteralPath (Join-Path $repo 'ia\node_modules') -Destination (Join-Path $stage 'ia\node_modules')

$config = Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'escritorio\config.json') | ConvertFrom-Json
$node = Join-Path $repo 'runtime\node.exe'
if ((Get-FileHash $node).Hash -cne $config.node.sha256) { throw 'runtime\node.exe no coincide con config.json' }
Copy-Rel 'runtime\node.exe'
Copy-Item -LiteralPath $Lanzador -Destination (Join-Path $stage 'TITAN.exe')

foreach ($f in Get-ChildItem -LiteralPath $Ftdi -Recurse -File) {
  if ($f.Extension -in '.sys', '.dll', '.cat' -and (Get-AuthenticodeSignature $f.FullName).Status -ne 'Valid') { throw "Firma no valida: $($f.Name)" }
}
New-Item -ItemType Directory -Force (Join-Path $stage 'controladores') | Out-Null
Copy-Item -Recurse -LiteralPath $Ftdi -Destination (Join-Path $stage 'controladores\FTDI')
New-Item -ItemType Directory -Force (Join-Path $stage 'asistente-bmw') | Out-Null
Copy-Rel 'instalador\asistente-bmw.ps1' 'asistente-bmw\asistente-bmw.ps1'

$extra = @()
if ($Bmw) {
  $origen = @{ inpa = 'INPA\BIN\INPALOAD.exe'; ncs = 'NCSEXPER\BIN\NCSEXPER.exe'; winkfp = 'NFS\BIN\winkfpt.exe'; tool32 = 'EDIABAS\Bin\Tool32.exe'; apiNet32 = 'EDIABAS\Bin\apiNET32.dll' }
  foreach ($n in $origen.Keys) {
    if ((Get-FileHash -LiteralPath (Join-Path $Bmw $origen[$n])).Hash -cne $config.bmw.programas.$n.sha256) { throw "$n no coincide con config.json" }
  }
  $extra += "/DBmw=$Bmw"
}
& $Iscc "/DStaging=$stage" "/DOutput=$Salida" @extra /Q (Join-Path $PSScriptRoot 'TITAN-Integral.iss')
if ($LASTEXITCODE) { throw "ISCC fallo: $LASTEXITCODE" }
$stage
