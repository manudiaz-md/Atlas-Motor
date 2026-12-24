# Prepara el cable K+DCAN en este PC: puerto en OBD.INI y en TITÁN, y latencia de 1 ms.
# No habla con el coche. Solo pide permiso de administrador si hay que cambiar la latencia.
# -Cables es para las pruebas: lista de cables en JSON. Con ella no se toca el registro de Windows.
param([string]$ObdIni = 'C:\EDIABAS\BIN\OBD.INI', [string]$Cables, [switch]$Ventana)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false

function Get-Cable {
  if ($Cables) { return @(ConvertFrom-Json $Cables | ForEach-Object { $_ }) }
  @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.Present -and $_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS\\' } | ForEach-Object {
    if ($_.Name -match '\((COM[1-9]\d{0,2})\)') {
      $puerto = $Matches[1]
      $clave = 'HKLM:\SYSTEM\CurrentControlSet\Enum\' + $_.PNPDeviceID + '\Device Parameters'
      [pscustomobject]@{ puerto = $puerto; id = $_.PNPDeviceID; latencia = (Get-ItemProperty -LiteralPath $clave -Name LatencyTimer -ErrorAction SilentlyContinue).LatencyTimer }
    }
  })
}

function Set-Latencia($id) {
  # El identificador acaba en una orden de administrador: solo se admite la forma que usa FTDI.
  if ($id -notmatch '^FTDIBUS\\[A-Za-z0-9_+&.\\-]+$') { throw 'El cable tiene un identificador que TITÁN no reconoce.' }
  $orden = "Set-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Enum\$id\Device Parameters' -Name LatencyTimer -Value 1 -Type DWord -ErrorAction Stop; & `"`$env:SystemRoot\System32\pnputil.exe`" /restart-device '$id' | Out-Null; exit 0"
  $b64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($orden))
  try {
    $p = Start-Process "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList '-NoProfile', '-NonInteractive', '-EncodedCommand', $b64 -Verb RunAs -WindowStyle Hidden -Wait -PassThru
    return $p.ExitCode -eq 0
  } catch { return $false }
}

function Invoke-Preparacion {
  if (!$Cables -and (Get-Process -Name INPALOAD, Tool32, NCSEXPER, WinKFP, winkfpt -ErrorAction SilentlyContinue)) {
    return 'Cierra los programas BMW y vuelve a pulsar.'
  }
  $lista = @(Get-Cable)
  if (!$lista.Count) { return 'No veo el cable. Enchúfalo al PC y vuelve a pulsar.' }
  if ($lista.Count -gt 1) { return 'Hay varios cables: ' + (($lista | ForEach-Object { $_.puerto }) -join ', ') + '. Deja solo el del coche.' }
  $cable = $lista[0]
  if ($cable.puerto -notmatch '^COM[1-9]\d{0,2}$') { throw 'Puerto no válido.' }
  if (!(Test-Path -LiteralPath $ObdIni)) { return 'Falta EDIABAS en este PC. Vuelve a pasar el instalador con los programas BMW marcados.' }

  $latin = [Text.Encoding]::GetEncoding(28591)
  $texto = [IO.File]::ReadAllText($ObdIni, $latin)
  # Solo la sección [OBD]: las demás definen otras unidades.
  $re = [regex]'(?im)(^[ \t]*\[OBD\][^\[]*?^[ \t]*Port[ \t]*=[ \t]*)(COM\d+)'
  $m = $re.Match($texto)
  if (!$m.Success) { throw 'OBD.INI no tiene el puerto donde se esperaba. No se ha cambiado nada.' }
  $cambio = $false
  if ($m.Groups[2].Value -ne $cable.puerto) {
    Copy-Item -LiteralPath $ObdIni -Destination ($ObdIni + '.titan-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.bak')
    $g = $m.Groups[2]
    [IO.File]::WriteAllText($ObdIni, $texto.Substring(0, $g.Index) + $cable.puerto.Replace('COM', 'Com') + $texto.Substring($g.Index + $g.Length), $latin)
    $cambio = $true
  }

  $dir = if ($env:TITAN_IA_DIR) { $env:TITAN_IA_DIR } else { Join-Path $env:LOCALAPPDATA 'TITAN\ia' }
  $fichero = Join-Path $dir 'puerto.json'
  $actual = 'COM1'
  try { $actual = (Get-Content -Raw -LiteralPath $fichero -ErrorAction Stop | ConvertFrom-Json).puerto } catch { }
  if ($actual -ne $cable.puerto) {
    New-Item -ItemType Directory -Force $dir | Out-Null
    [IO.File]::WriteAllText($fichero, "{`"puerto`":`"$($cable.puerto)`"}")
    $cambio = $true
  }

  $r = "Cable listo en $($cable.puerto)."
  if ($cable.latencia -ne 1) {
    if (!$Cables -and (Set-Latencia $cable.id)) { $r += ' Latencia puesta en 1 ms.' }
    else { $r += ' La latencia sigue sin cambiar: funciona, pero más lento. Vuelve a pulsar y acepta el permiso.' }
  }
  if ($cambio) { $r += ' Cierra TITÁN y ábrelo otra vez.' }
  return $r
}

try { $mensaje = Invoke-Preparacion; $codigo = 0 }
catch { $mensaje = 'No se pudo preparar el cable. ' + $_.Exception.Message; $codigo = 1 }
if ($Ventana) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][Windows.Forms.MessageBox]::Show($mensaje, 'TITÁN')
}
Write-Output $mensaje
exit $codigo
