# Deja el cable K+DCAN (FTDI) en COM1 con latencia de 1 ms, que es lo que esperan
# EDIABAS (OBD.INI) y TITÁN. Se puede repetir sin riesgo.
. (Join-Path $PSScriptRoot 'comun.ps1')
Exigir-Administrador

$ftdi = Adaptadores-FTDI
if (-not $ftdi.Count) {
  Aviso 'El cable K+DCAN no está enchufado. Cuando lo conectes, abre "Configurar cable.cmd".'
  return
}
if ($ftdi.Count -gt 1) { Fallo 'Hay más de un adaptador FTDI conectado. Deja solo el K+DCAN y repite.' }
$cable = $ftdi[0]
$puerto = Puerto-De $cable
Bien "Cable detectado: $($cable.Name)."

$otro = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.Present -and $_.Name -match '\(COM1\)' -and $_.PNPDeviceID -ne $cable.PNPDeviceID })
if ($otro.Count) {
  Fallo "COM1 lo usa otro dispositivo ($($otro[0].Name)). EDIABAS y TITÁN necesitan el cable en COM1: cambia de puerto ese dispositivo en el Administrador de dispositivos y repite."
}

$clave = "HKLM:\SYSTEM\CurrentControlSet\Enum\$($cable.PNPDeviceID)\Device Parameters"
if (-not (Test-Path -LiteralPath $clave)) { Fallo "No se encontró la configuración del puerto en el registro ($clave)." }
$cambios = $false
if ($puerto -ne 'COM1') {
  Set-ItemProperty -LiteralPath $clave -Name PortName -Value 'COM1'
  $cambios = $true; Bien "Puerto cambiado de $puerto a COM1."
}
$latencia = (Get-ItemProperty -LiteralPath $clave -Name LatencyTimer -ErrorAction SilentlyContinue).LatencyTimer
if ($latencia -ne 1) {
  Set-ItemProperty -LiteralPath $clave -Name LatencyTimer -Value 1 -Type DWord
  $cambios = $true; Bien 'Latencia ajustada a 1 ms.'
}
if ($cambios) {
  & pnputil.exe /restart-device "$($cable.PNPDeviceID)" | Out-Null
  $c = $LASTEXITCODE; $global:LASTEXITCODE = 0
  if ($c) { Aviso 'Desenchufa el cable y vuelve a enchufarlo para aplicar el cambio.' }
  else { Bien 'Cable reiniciado con la nueva configuración.' }
} else { Bien 'Ya estaba en COM1 con latencia de 1 ms.' }

$obd = 'C:\EDIABAS\BIN\OBD.INI'
if (Test-Path -LiteralPath $obd) {
  $ini = Leer-Ini $obd
  if ($ini['OBD'] -and $ini['OBD']['PORT'] -ieq 'COM1' -and $ini['OBD']['HARDWARE'] -ieq 'USB') { Bien 'OBD.INI indica COM1 y USB.' }
  else { Aviso 'OBD.INI no indica Port=Com1 y Hardware=USB en la sección [OBD]. Revísalo antes de usar EDIABAS.' }
} else { Aviso 'No existe C:\EDIABAS\BIN\OBD.INI.' }
