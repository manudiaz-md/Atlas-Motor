# Comprueba la instalación de TITÁN y de EDIABAS sin tocar el coche y genera un
# informe en el escritorio. No cambia nada.
. (Join-Path $PSScriptRoot 'comun.ps1')
# Dentro de C:\TITAN\instalador comprueba esa copia; desde la carpeta del paquete, la instalada.
$raiz = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path -LiteralPath (Join-Path $raiz 'iniciar.cjs'))) { $raiz = $DestinoTitan }
$resultados = New-Object System.Collections.Generic.List[object]
function Anotar([string]$Que, [string]$Estado, [string]$Detalle) {
  $resultados.Add([pscustomobject]@{ Que = $Que; Estado = $Estado; Detalle = $Detalle })
  $color = @{ 'bien' = 'Green'; 'aviso' = 'Yellow'; 'fallo' = 'Red' }[$Estado]
  Write-Host ("   [{0}] {1}: {2}" -f $Estado.ToUpper(), $Que, $Detalle) -ForegroundColor $color
}
function Comprobar-Archivo([string]$Que, [string]$Ruta, [string]$HuellaEsperada) {
  if (-not (Test-Path -LiteralPath $Ruta)) { Anotar $Que 'fallo' "No existe $Ruta"; return }
  if ((Huella $Ruta) -ne $HuellaEsperada.ToUpper()) { Anotar $Que 'fallo' "$Ruta no coincide con la huella fijada en TITÁN"; return }
  Anotar $Que 'bien' $Ruta
}

Paso 'TITÁN'
Comprobar-Archivo 'Node propio' (Join-Path $raiz 'runtime\node.exe') $HuellaNode

Paso 'EDIABAS'
$ediabasIni = 'C:\EDIABAS\BIN\EDIABAS.INI'
if (Test-Path -LiteralPath $ediabasIni) {
  $t = [IO.File]::ReadAllLines($ediabasIni, [Text.Encoding]::GetEncoding(1252))
  if ($t -match '^\s*Interface\s*=\s*STD:OBD\s*$') { Anotar 'Interfaz EDIABAS' 'bien' 'STD:OBD' } else { Anotar 'Interfaz EDIABAS' 'fallo' 'EDIABAS.INI no indica Interface = STD:OBD' }
  if ($t -match '^\s*EcuPath\s*=\s*C:\\EDIABAS\\ECU\s*$') { Anotar 'Carpeta de SGBD' 'bien' 'C:\EDIABAS\ECU' } else { Anotar 'Carpeta de SGBD' 'fallo' 'EDIABAS.INI no indica EcuPath = C:\EDIABAS\ECU' }
  if ($t -match '^\s*Simulation\s*=\s*1') { Anotar 'Simulación' 'fallo' 'EDIABAS está en modo simulación' } else { Anotar 'Simulación' 'bien' 'Desactivada' }
} else { Anotar 'EDIABAS.INI' 'fallo' "No existe $ediabasIni" }

$obd = 'C:\EDIABAS\BIN\OBD.INI'
if (Test-Path -LiteralPath $obd) {
  $ini = Leer-Ini $obd
  if ($ini['OBD'] -and $ini['OBD']['PORT'] -ieq 'COM1' -and $ini['OBD']['HARDWARE'] -ieq 'USB') { Anotar 'OBD.INI' 'bien' 'COM1 y USB' }
  else { Anotar 'OBD.INI' 'fallo' 'La sección [OBD] debe indicar Port=Com1 y Hardware=USB' }
} else { Anotar 'OBD.INI' 'fallo' "No existe $obd" }

$path = [Environment]::GetEnvironmentVariable('Path', 'Machine') -split ';'
if ($path -contains 'C:\EDIABAS\BIN') { Anotar 'PATH' 'bien' 'Incluye C:\EDIABAS\BIN' } else { Anotar 'PATH' 'fallo' 'Falta C:\EDIABAS\BIN en el PATH del sistema' }

# Huellas fijadas en TITÁN (deben coincidir con escritorio\bridge.cjs, inpa.cjs y utilidades.cjs).
Comprobar-Archivo 'apiNET32' 'C:\EDIABAS\BIN\apiNET32.dll' '2CE5C2ECC6298C259EE81011FB6C8DD2042D870A98EA8E2B6DBB5F96DFEF5B53'
Comprobar-Archivo 'Tool32' 'C:\EDIABAS\Bin\Tool32.exe' 'c1f7db786c5c2df16a17749fdd61756f68f30258a617bd3826f7b9f7cd7ccc3f'
Comprobar-Archivo 'INPA' 'C:\EC-APPS\INPA\BIN\INPALOAD.exe' '41add167c149db9c10162f8813d47210b0c8afcdb5cf1683bd023623d294a753'
Comprobar-Archivo 'NCS Expert' 'C:\NCSEXPER\BIN\NCSEXPER.exe' '3b88b0ba54cc9190394d0c7910529547eb805389d234532cfa876f261ccc894c'
Comprobar-Archivo 'WinKFP' 'C:\EC-APPS\NFS\BIN\winkfpt.exe' 'd19106c4aca96aa9eb455ae3d457a16b460e2d3225578cbad3ff9fd0d52eca6b'

Paso 'SGBD del catálogo'
$catalogo = Join-Path $raiz 'escritorio\catalogo-e46.json'
if (Test-Path -LiteralPath $catalogo) {
  $c = [IO.File]::ReadAllText($catalogo) | ConvertFrom-Json
  foreach ($mod in $c.modulos.PSObject.Properties) {
    foreach ($v in @($mod.Value.variantes)) {
      if ($v.sgbd -and $v.sha256) { Comprobar-Archivo "$($mod.Value.nombre) · $($v.sgbd)" "C:\EDIABAS\ECU\$($v.sgbd).PRG" $v.sha256 }
    }
  }
} else { Anotar 'Catálogo' 'aviso' 'No se encontró escritorio\catalogo-e46.json' }

Paso 'Datos de NCS'
if (Test-Path -LiteralPath 'C:\NCSEXPER\DATEN\E46') { Anotar 'Datos de NCS del E46' 'bien' 'C:\NCSEXPER\DATEN\E46' } else { Anotar 'Datos de NCS del E46' 'fallo' 'Falta C:\NCSEXPER\DATEN\E46' }

Paso 'Cable K+DCAN'
$ftdi = Adaptadores-FTDI
if (-not $ftdi.Count) { Anotar 'Cable' 'aviso' 'No está enchufado. Conéctalo y vuelve a comprobar.' }
elseif ($ftdi.Count -gt 1) { Anotar 'Cable' 'fallo' 'Hay más de un adaptador FTDI conectado' }
else {
  $p = Puerto-De $ftdi[0]
  if ($p -eq 'COM1') { Anotar 'Cable' 'bien' "$($ftdi[0].Name)" } else { Anotar 'Cable' 'fallo' "Está en $p. Abre Configurar cable.cmd." }
  $clave = "HKLM:\SYSTEM\CurrentControlSet\Enum\$($ftdi[0].PNPDeviceID)\Device Parameters"
  $lat = (Get-ItemProperty -LiteralPath $clave -Name LatencyTimer -ErrorAction SilentlyContinue).LatencyTimer
  if ($lat -eq 1) { Anotar 'Latencia del cable' 'bien' '1 ms' } else { Anotar 'Latencia del cable' 'aviso' "$lat ms. Abre Configurar cable.cmd." }
}

Paso 'Pruebas de TITÁN (sin coche)'
$node = Join-Path $raiz 'runtime\node.exe'
if (Test-Path -LiteralPath $node) {
  Push-Location -LiteralPath $raiz
  try { $salida = & $node --test 'pruebas\' 2>&1 | Out-String } finally { Pop-Location }
  $global:LASTEXITCODE = 0
  $pasan = if ($salida -match '# pass (\d+)') { [int]$Matches[1] } else { 0 }
  $fallan = if ($salida -match '# fail (\d+)') { [int]$Matches[1] } else { -1 }
  if ($fallan -eq 0 -and $pasan -gt 0) { Anotar 'Pruebas' 'bien' "$pasan correctas" }
  else { Anotar 'Pruebas' 'fallo' "$pasan correctas, $fallan con fallo" }
}

$fallos = @($resultados | Where-Object Estado -eq 'fallo').Count
$avisos = @($resultados | Where-Object Estado -eq 'aviso').Count
$filas = ($resultados | ForEach-Object {
  $col = @{ 'bien' = '#1f8f4e'; 'aviso' = '#b7791f'; 'fallo' = '#c0392b' }[$_.Estado]
  "<tr><td>$([Net.WebUtility]::HtmlEncode($_.Que))</td><td style='color:$col;font-weight:700'>$($_.Estado)</td><td>$([Net.WebUtility]::HtmlEncode($_.Detalle))</td></tr>"
}) -join "`n"
$resumen = if ($fallos) { "$fallos fallos y $avisos avisos" } elseif ($avisos) { "Todo correcto salvo $avisos avisos" } else { 'Todo correcto' }
$html = @"
<!doctype html><html lang="es"><meta charset="utf-8"><title>Comprobación de TITÁN</title>
<style>body{font:15px/1.5 system-ui;background:#0b1524;color:#e7f2ff;margin:30px auto;max-width:960px;padding:0 20px}table{width:100%;border-collapse:collapse}td,th{padding:7px 9px;border-bottom:1px solid #345170;text-align:left;vertical-align:top}th{color:#98d6ff}td:nth-child(2){color:#fff}</style>
<h1>Comprobación de TITÁN</h1><p>$((Get-Date).ToString('dd/MM/yyyy HH:mm')) · $env:COMPUTERNAME · <b>$resumen</b></p>
<table><tr><th>Qué</th><th>Estado</th><th>Detalle</th></tr>
$filas
</table></html>
"@
$informe = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Comprobacion TITAN.html'
[IO.File]::WriteAllText($informe, $html, (New-Object Text.UTF8Encoding($false)))
Paso $resumen
Write-Host "   Informe: $informe"
Start-Process $informe
