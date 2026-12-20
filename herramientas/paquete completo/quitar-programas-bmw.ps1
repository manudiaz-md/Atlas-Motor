param([switch]$SoloFunciones,[switch]$QuitarElevado,[string]$OrigenAprobado)
$ErrorActionPreference = 'Stop'
function Obtener-RutasBMW {
  [ordered]@{
    EDIABAS = 'C:\EDIABAS'; INPA = 'C:\EC-APPS\INPA'; NFS = 'C:\EC-APPS\NFS'; NCSEXPER = 'C:\NCSEXPER'
  }
}
function Asegurar-RutaLocal([string]$Ruta) {
  $p = [IO.Path]::GetFullPath($Ruta)
  if ($p -notmatch '^[A-Za-z]:\\' -or $p.Substring(2).Contains(':')) { throw 'Se requiere una ruta local sin flujos alternativos.' }
  $q = $p
  while ($q) {
    if (Test-Path -LiteralPath $q) {
      $item = Get-Item -LiteralPath $q -Force
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Vínculo o punto de reanálisis: operación cancelada.' }
    }
    $parent = [IO.Path]::GetDirectoryName($q)
    if (!$parent -or $parent -eq $q) { break }
    $q = $parent
  }
  $p
}
function Ruta-HijaBMW([string]$Raiz,[string]$Relativa) {
  if ([string]::IsNullOrWhiteSpace($Relativa)) { throw 'Ruta relativa vacía.' }
  foreach ($parte in ($Relativa -split '[/\\]')) {
    if (!$parte -or $parte -in '.','..' -or $parte -match '[:*?"<>|\x00-\x1f]|[. ]$|^(?i:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)') { throw 'Nombre local no admitido.' }
  }
  $base = (Asegurar-RutaLocal $Raiz).TrimEnd('\') + '\'
  $p = Asegurar-RutaLocal (Join-Path $base $Relativa)
  if (!$p.StartsWith($base,[StringComparison]::OrdinalIgnoreCase)) { throw 'La ruta sale de la carpeta prevista.' }
  $p
}
function Huella-BMW([string]$Ruta) { (Get-FileHash -LiteralPath (Asegurar-RutaLocal $Ruta) -Algorithm SHA256).Hash }
function Entrada-BMW([string]$Ruta,[string]$Relativa) {
  $f = Get-Item -LiteralPath (Asegurar-RutaLocal $Ruta) -Force
  if ($f.PSIsContainer) { throw 'Se esperaba un archivo normal.' }
  [pscustomobject]@{ruta=$Relativa;tamano=[long]$f.Length;sha256=(Huella-BMW $f.FullName)}
}
function Inventario-BMW([string]$Raiz) {
  $base = (Asegurar-RutaLocal $Raiz).TrimEnd('\')
  if (!(Test-Path -LiteralPath $base -PathType Container)) { throw 'Falta una carpeta requerida.' }
  $pend = New-Object 'System.Collections.Generic.Stack[string]'
  $archivos = New-Object 'System.Collections.Generic.List[object]'
  $directorios = New-Object 'System.Collections.Generic.List[string]'
  $pend.Push($base)
  while ($pend.Count) {
    foreach ($f in (Get-ChildItem -LiteralPath ($pend.Pop()) -Force)) {
      if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'La carpeta contiene un vínculo; no se copia ni modifica.' }
      $rel = $f.FullName.Substring($base.Length+1).Replace('\','/')
      [void](Ruta-HijaBMW $base $rel)
      if ($f.PSIsContainer) { $directorios.Add($rel); $pend.Push($f.FullName) }
      else { $archivos.Add((Entrada-BMW $f.FullName $rel)) }
    }
  }
  [pscustomobject]@{directorios=@($directorios | Sort-Object);archivos=@($archivos | Sort-Object ruta)}
}
function Verificar-InventarioBMW([string]$Raiz,$Esperado) {
  if ($null -eq $Esperado -or !$Esperado.PSObject.Properties['archivos'] -or !$Esperado.PSObject.Properties['directorios']) { throw 'Inventario de respaldo no válido.' }
  $actual = Inventario-BMW $Raiz
  if (@($actual.archivos).Count -ne @($Esperado.archivos).Count -or @($actual.directorios).Count -ne @($Esperado.directorios).Count) { throw 'Inventario de respaldo distinto.' }
  $idx = @{}
  foreach ($e in $Esperado.archivos) {
    if (!$e -or $e.ruta -isnot [string] -or $e.sha256 -notmatch '\A[0-9A-Fa-f]{64}\z' -or
       ($e.tamano -isnot [int] -and $e.tamano -isnot [long]) -or $e.tamano -lt 0 -or $idx.ContainsKey($e.ruta)) { throw 'Entrada de respaldo inválida.' }
    [void](Ruta-HijaBMW $Raiz $e.ruta); $idx[$e.ruta] = $e
  }
  foreach ($e in $actual.archivos) {
    if (!$idx.ContainsKey($e.ruta) -or $idx[$e.ruta].tamano -ne $e.tamano -or $idx[$e.ruta].sha256 -ine $e.sha256) { throw 'Falló la verificación de una copia.' }
  }
  $dirs = @{}
  foreach($d in $Esperado.directorios) {
    if ($d -isnot [string] -or $dirs.ContainsKey($d)) { throw 'Carpeta de respaldo inválida.' }
    [void](Ruta-HijaBMW $Raiz $d); $dirs[$d]=$true
  }
  foreach($d in $actual.directorios) { if (!$dirs.ContainsKey($d)) { throw 'Carpeta de respaldo distinta.' } }
}
function Copiar-ArchivoBMW([string]$Origen,[string]$Destino,$Entrada) {
  $src=Asegurar-RutaLocal $Origen; $dst=Asegurar-RutaLocal $Destino
  if (Test-Path -LiteralPath $dst) { throw 'El destino de la copia ya existe.' }
  [void][IO.Directory]::CreateDirectory(([IO.Path]::GetDirectoryName($dst)))
  [IO.File]::Copy($src,$dst,$false)
  $got = Entrada-BMW $dst 'copia'
  if ($got.tamano -ne $Entrada.tamano -or $got.sha256 -ine $Entrada.sha256) { throw 'La copia de archivo no coincide.' }
}
function Copiar-ArbolBMW([string]$Origen,[string]$Destino,$Esperado) {
  if ($null -eq $Esperado) { $Esperado=Inventario-BMW $Origen }
  $dst=Asegurar-RutaLocal $Destino
  if (Test-Path -LiteralPath $dst) { throw 'La carpeta de destino de la copia ya existe.' }
  [void][IO.Directory]::CreateDirectory($dst)
  foreach ($d in $Esperado.directorios) { [void][IO.Directory]::CreateDirectory((Ruta-HijaBMW $dst $d)) }
  foreach ($e in $Esperado.archivos) { Copiar-ArchivoBMW (Ruta-HijaBMW $Origen $e.ruta) (Ruta-HijaBMW $dst $e.ruta) $e }
  Verificar-InventarioBMW $dst $Esperado
  $Esperado
}
function Mover-SinSobrescribirBMW([string]$Origen,[string]$Destino) {
  $src=Asegurar-RutaLocal $Origen; $dst=Asegurar-RutaLocal $Destino
  if ($src.Substring(0,2) -ine $dst.Substring(0,2) -or (Test-Path -LiteralPath $dst)) { throw 'El movimiento no es seguro o el destino existe.' }
  [void][IO.Directory]::CreateDirectory(([IO.Path]::GetDirectoryName($dst)))
  if (Test-Path -LiteralPath $src -PathType Container) { [IO.Directory]::Move($src,$dst) }
  elseif (Test-Path -LiteralPath $src -PathType Leaf) { [IO.File]::Move($src,$dst) }
  else { throw 'Falta el objeto que debe conservarse.' }
}
function Identidad-AdministradorBMW {
  $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
  (New-Object Security.Principal.WindowsPrincipal($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Asegurar-SinHerramientasBMW {
  $activos=@(Get-Process -Name TITAN,INPALOAD,Tool32,NCSEXPER,winkfpt,WinKFP -ErrorAction SilentlyContinue)
  if ($activos.Count) { throw 'Cierra TITÁN y las herramientas BMW antes de continuar. No se cerrará ningún proceso automáticamente.' }
}
function Carpeta-RespaldoBMW([string]$Nombre) {
  if($Nombre -notmatch '\A(?:(?:Instalacion|Retirada) )?\d{4}-\d\d-\d\d \d{6} [0-9a-f]{8}\z') { throw 'Nombre de respaldo no reconocido.' }
  Ruta-HijaBMW 'C:\TITAN respaldos' $Nombre
}
function Escribir-JSONBMW([string]$Ruta,$Valor) {
  $p=Asegurar-RutaLocal $Ruta
  if (Test-Path -LiteralPath $p) { throw 'El registro ya existe.' }
  [IO.File]::WriteAllText($p,($Valor | ConvertTo-Json -Depth 14), (New-Object Text.UTF8Encoding($false)))
}
function Leer-JSONBMW([string]$Ruta) {
  $p=Asegurar-RutaLocal $Ruta
  $f=Get-Item -LiteralPath $p
  if ($f.PSIsContainer -or $f.Length -gt 24MB) { throw 'Metadatos no válidos.' }
  [IO.File]::ReadAllText($p,[Text.Encoding]::UTF8) | ConvertFrom-Json
}
if ($SoloFunciones) { return }
try {
  $aplicacion=Join-Path $env:LOCALAPPDATA 'Programs\TITAN'
  if ($QuitarElevado) { if (!$OrigenAprobado -or (Asegurar-RutaLocal $PSScriptRoot) -ine (Asegurar-RutaLocal $OrigenAprobado)) { throw 'El origen de la utilidad elevada no coincide.' } }
  elseif ((Asegurar-RutaLocal $PSScriptRoot) -ine (Asegurar-RutaLocal $aplicacion)) { throw 'Abre Quitar programas BMW.cmd desde la instalación personal de TITÁN.' }
  if (!$QuitarElevado -and !(Identidad-AdministradorBMW)) {
    $winps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $p=Start-Process -FilePath $winps -Verb RunAs -Wait -PassThru -ArgumentList ('-NoProfile -File "{0}" -QuitarElevado -OrigenAprobado "{1}"' -f $PSCommandPath,$PSScriptRoot)
    exit $p.ExitCode
  }
  if (!(Identidad-AdministradorBMW)) { throw 'No se concedieron permisos de administrador.' }
  Asegurar-SinHerramientasBMW
  $nombre='Retirada '+(Get-Date -Format 'yyyy-MM-dd HHmmss')+' '+[guid]::NewGuid().ToString('N').Substring(0,8)
  $retirada=Carpeta-RespaldoBMW $nombre
  $rutas=Obtener-RutasBMW
  foreach ($id in $rutas.Keys) {
    $dest=Asegurar-RutaLocal $rutas[$id]
    if (!(Test-Path -LiteralPath $dest)) { continue }
    Write-Host "Se retirará de su ubicación $id y se conservará en una carpeta de respaldo."
    if ((Read-Host "Escribe QUITAR $id para confirmarlo") -cne "QUITAR $id") { continue }
    if (!(Test-Path -LiteralPath $dest -PathType Container)) { throw 'El destino no es una carpeta normal.' }
    $inv=Inventario-BMW $dest
    [void][IO.Directory]::CreateDirectory($retirada)
    Escribir-JSONBMW (Ruta-HijaBMW $retirada "$id.json") $inv
    Mover-SinSobrescribirBMW $dest (Ruta-HijaBMW $retirada $id)
    Verificar-InventarioBMW (Ruta-HijaBMW $retirada $id) $inv
    Write-Host "$id retirado y conservado."
  }
  $backRoot=Asegurar-RutaLocal 'C:\TITAN respaldos'
  if (Test-Path -LiteralPath $backRoot -PathType Container) {
    $dirs=@(Get-ChildItem -LiteralPath $backRoot -Directory | Where-Object {
      $_.Name -match '\AInstalacion \d{4}-\d\d-\d\d \d{6} [0-9a-f]{8}\z' -and !($_.Attributes -band [IO.FileAttributes]::ReparsePoint)
    } | Sort-Object Name -Descending | Select-Object -First 12)
    if ($dirs.Count -and (Read-Host '¿Quieres restaurar alguno de los respaldos previos? Escribe RESTAURAR') -ceq 'RESTAURAR') {
      for($i=0;$i -lt $dirs.Count;$i++){Write-Host ("{0}. {1}" -f ($i+1),$dirs[$i].Name)}
      $n=0
      if (![int]::TryParse((Read-Host 'Número del respaldo'),[ref]$n) -or $n -lt 1 -or $n -gt $dirs.Count) { throw 'Selección no válida.' }
      $bk=Carpeta-RespaldoBMW $dirs[$n-1].Name
      $data=Leer-JSONBMW (Ruta-HijaBMW $bk 'Respaldo.json')
      if ($data.formato -cne 'titan-respaldo-bmw/1') { throw 'Respaldo no reconocido.' }
      foreach($id in $rutas.Keys) {
        $dest=Asegurar-RutaLocal $rutas[$id]
        if (Test-Path -LiteralPath $dest) { Write-Warning "$id sigue instalado; no se sobrescribe."; continue }
        $prop=$data.restaurables.PSObject.Properties[$id]
        if (!$prop) { continue }
        $rel=if($id -in 'INPA','NFS'){"Anterior/EC-APPS/$id"}else{"Anterior/$id"}
        $src=Ruta-HijaBMW $bk $rel
        if ((Read-Host "Escribe RESTAURAR $id para confirmarlo") -cne "RESTAURAR $id") { continue }
        Verificar-InventarioBMW $src $prop.Value
        $work=Ruta-HijaBMW $retirada ("Restaurar "+$id)
        [void](Copiar-ArbolBMW $src $work $prop.Value)
        Mover-SinSobrescribirBMW $work $dest
        Write-Host "$id restaurado sin sobrescribir."
      }
    }
  }
  Write-Host 'No se ha cambiado el PATH, el controlador ni la configuración de puertos. Los respaldos se conservan.'
  exit 0
} catch { Write-Error $_.Exception.Message -ErrorAction Continue; exit 1 }
