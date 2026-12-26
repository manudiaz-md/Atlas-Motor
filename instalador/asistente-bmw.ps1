# Asistente de herramientas BMW. TITAN no las incluye: se instalan desde un soporte propio.
# Sin parametros solo comprueba. -Carpeta lista instaladores propios. -ConfigurarEdiabas ajusta los INI con copia previa.
param([string]$Carpeta, [switch]$ConfigurarEdiabas, [ValidatePattern('^COM[1-9]\d{0,2}$')][string]$Puerto = 'COM1')
$ErrorActionPreference = 'Stop'

$rutas = [ordered]@{
  'EDIABAS (apiNET32.dll)' = 'C:\EDIABAS\BIN\apiNET32.dll'
  'Tool32'                 = 'C:\EDIABAS\Bin\Tool32.exe'
  'INPA'                   = 'C:\EC-APPS\INPA\BIN\INPALOAD.exe'
  'NCS Expert'             = 'C:\NCSEXPER\BIN\NCSEXPER.exe'
  'WinKFP'                 = 'C:\EC-APPS\NFS\BIN\winkfpt.exe'
  'NCS Dummy (opcional)'   = 'C:\NCS Dummy\NcsDummy.exe'
  'SP-Daten NCS E46'       = 'C:\NCSEXPER\DATEN\E46'
  'SGBD (C:\EDIABAS\ECU)'  = 'C:\EDIABAS\ECU'
}
Write-Host "`nHerramientas BMW en este equipo:"
foreach ($n in $rutas.Keys) { Write-Host ('  [{0}] {1}  {2}' -f $(if (Test-Path -LiteralPath $rutas[$n]) { 'SI' } else { 'NO' }), $n, $rutas[$n]) }

if ($Carpeta) {
  if (!(Test-Path -LiteralPath $Carpeta -PathType Container)) { throw "No existe la carpeta $Carpeta" }
  $instaladores = @(Get-ChildItem -LiteralPath $Carpeta -File | Where-Object { $_.Extension -in '.exe', '.msi' })
  if (!$instaladores) { Write-Host "`nNo hay instaladores .exe o .msi en esa carpeta." }
  $i = 0
  foreach ($f in $instaladores) {
    $i++
    $firma = Get-AuthenticodeSignature -LiteralPath $f.FullName
    Write-Host "`n$i) $($f.Name)"
    Write-Host "   SHA-256: $((Get-FileHash -LiteralPath $f.FullName).Hash)"
    Write-Host "   Firma:   $($firma.Status) $($firma.SignerCertificate.Subject)"
  }
  if ($instaladores) {
    $n = Read-Host "`nNumero del instalador que quieres ejecutar (Intro para ninguno)"
    if ($n -match '^\d+$' -and [int]$n -ge 1 -and [int]$n -le $instaladores.Count) {
      $elegido = $instaladores[[int]$n - 1]
      $defender = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe"
      if (Test-Path $defender) {
        & $defender -Scan -ScanType 3 -File $elegido.FullName -DisableRemediation
        if ($LASTEXITCODE -ne 0) { throw 'Windows Defender no ha dado el archivo por limpio. No se ejecuta.' }
      }
      if ((Read-Host "Confirma que tienes derecho a usar $($elegido.Name) (escribe SI)") -ceq 'SI') {
        Start-Process -FilePath $elegido.FullName -Wait
      }
    }
  }
}

if ($ConfigurarEdiabas) {
  $ini = 'C:\EDIABAS\BIN\EDIABAS.INI'
  $obd = 'C:\EDIABAS\BIN\OBD.INI'
  if (!(Test-Path $ini)) { throw 'No existe EDIABAS.INI: instala EDIABAS primero.' }
  $sello = Get-Date -Format 'yyyyMMdd-HHmmss'
  foreach ($f in $ini, $obd) { if (Test-Path $f) { Copy-Item -LiteralPath $f -Destination "$f.titan-$sello.bak" } }
  $t = [IO.File]::ReadAllText($ini, [Text.Encoding]::Default)
  foreach ($par in @(@('Interface', 'STD:OBD'), @('Simulation', '0'))) {
    $re = "(?im)^($($par[0])\s*=)[^\r\n]*"
    if ($t -notmatch $re) { throw "EDIABAS.INI no tiene la clave $($par[0]). No se ha cambiado nada." }
    $t = $t -replace $re, "`${1} $($par[1])"
  }
  [IO.File]::WriteAllText($ini, $t, [Text.Encoding]::Default)
  if (Test-Path $obd) {
    $o = [IO.File]::ReadAllText($obd, [Text.Encoding]::Default) -replace '(?im)^(Port\s*=)[^\r\n]*', "`${1}$($Puerto -replace 'COM','Com')"
    [IO.File]::WriteAllText($obd, $o, [Text.Encoding]::Default)
  }
  Write-Host "`nEDIABAS configurado. Copias previas: *.titan-$sello.bak"
}
Write-Host "`nDespues de instalar, ejecuta el Autodiagnostico de TITAN."
