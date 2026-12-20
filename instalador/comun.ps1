# Funciones comunes de la comprobación y del cable de TITÁN. Sin conexión a internet en ningún paso.
$ErrorActionPreference = 'Stop'

$Script:DestinoTitan   = 'C:\TITAN'
# Debe coincidir con "Abrir TITAN.cmd" y con lanzador\TITAN.cs.
$Script:HuellaNode = 'F691BE7921D1E32D13307F3ED4EF16958D2EA36B69586C5A51043CBD220CA825'

function Paso([string]$Texto)  { Write-Host ''; Write-Host "== $Texto" -ForegroundColor Cyan }
function Bien([string]$Texto)  { Write-Host "   $Texto" -ForegroundColor Green }
function Aviso([string]$Texto) { Write-Host "   AVISO: $Texto" -ForegroundColor Yellow }
function Fallo([string]$Texto) { Write-Host "   ERROR: $Texto" -ForegroundColor Red; throw $Texto }

function Exigir-Administrador {
  $p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  if (-not $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Fallo 'Este paso necesita permisos de administrador. Ábrelo con su archivo .cmd, que los pide solo.'
  }
}

function Huella([string]$Ruta) { (Get-FileHash -Algorithm SHA256 -LiteralPath $Ruta).Hash }

function Leer-Ini([string]$Ruta) {
  $ini = @{}; $seccion = ''
  foreach ($linea in [IO.File]::ReadAllLines($Ruta, [Text.Encoding]::GetEncoding(1252))) {
    $l = $linea.Trim()
    if ($l -eq '' -or $l.StartsWith(';')) { continue }
    if ($l -match '^\[(.+)\]$') { $seccion = $Matches[1].Trim().ToUpper(); if (-not $ini[$seccion]) { $ini[$seccion] = @{} }; continue }
    if ($l -match '^([^=]+)=(.*)$') {
      if (-not $ini[$seccion]) { $ini[$seccion] = @{} }
      $ini[$seccion][$Matches[1].Trim().ToUpper()] = ($Matches[2] -replace '\s*;.*$', '').Trim()
    }
  }
  return $ini
}

function Adaptadores-FTDI {
  @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.Present -and $_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS\\' })
}

function Puerto-De($Dispositivo) { if ($Dispositivo.Name -match '\((COM\d+)\)') { return $Matches[1] }; return $null }
