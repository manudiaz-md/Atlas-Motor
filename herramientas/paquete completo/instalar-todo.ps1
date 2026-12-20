param([switch]$Elevado,[string]$HuellaEsperada)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath($PSScriptRoot)
$manifest=Join-Path $root 'Manifiesto.json'
$helper=Join-Path $root 'manifiesto-zip-completo.ps1'
$restaurarHelper=Join-Path $root 'quitar-programas-bmw.ps1'
$winps=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$pnputil=Join-Path $env:SystemRoot 'System32\pnputil.exe'
$prefijos=@('bmw/EDIABAS/','bmw/INPA/','bmw/NFS/','bmw/NCSEXPER/','controladores/FTDI/')
$fijos=@('Instalar todo.cmd','instalar-todo.ps1','Quitar programas BMW.cmd','quitar-programas-bmw.ps1','LEEME.txt','manifiesto-zip-completo.ps1',
 'titan/Instalar TITAN local 6.0.exe','titan/TITAN.exe','controladores/FTDI/Controlador.json')
function Leer-ManifiestoLocal {
  if ($root -notmatch '^[A-Za-z]:\\' -or $root.Substring(2).Contains(':')) { throw 'Descomprime el ZIP en una carpeta local.' }
  $q=$root
  while($q){
    $d=Get-Item -LiteralPath $q -Force
    if(!$d.PSIsContainer -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'La carpeta del paquete no puede ser un vínculo.'}
    $q=[IO.Path]::GetDirectoryName($q)
  }
  $item=Get-Item -LiteralPath $manifest -Force
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 24MB) { throw 'Manifiesto no válido.' }
  [IO.File]::ReadAllText($manifest,[Text.Encoding]::UTF8) | ConvertFrom-Json
}
function Validar-PaqueteDestino([string]$HuellaOriginal) {
  $m=Leer-ManifiestoLocal
  $sha=(Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash
  if($HuellaOriginal -and ($HuellaOriginal -notmatch '\A[0-9A-Fa-f]{64}\z' -or $sha -ine $HuellaOriginal)){throw 'El manifiesto cambió desde la comprobación inicial.'}
  if($m.formato -cne 'titan-completo/1' -or !$m.archivos -or @($m.archivos).Count -gt 100000){throw 'Formato de paquete no reconocido.'}
  $idx=@{}
  foreach($e in $m.archivos){
    if($e.ruta -isnot [string] -or $e.ruta.Contains('\') -or $idx.ContainsKey($e.ruta) -or
       ($e.tamano -isnot [int] -and $e.tamano -isnot [long]) -or $e.tamano -lt 0 -or $e.sha256 -notmatch '\A[0-9A-Fa-f]{64}\z'){
      throw 'Entrada del manifiesto inválida o duplicada.'
    }
    $permitida=($e.ruta -cin $fijos) -or $e.ruta -ceq 'bmw/OBD.INI' -or
      @($prefijos | Where-Object { $e.ruta.StartsWith($_,[StringComparison]::Ordinal) }).Count -gt 0
    if(!$permitida){throw 'El paquete contiene una ruta no autorizada.'}
    $idx[$e.ruta]=$e
  }
  foreach($rel in $fijos){if(!$idx.ContainsKey($rel)){throw 'Falta un archivo fijo del paquete.'}}
  foreach($p in $prefijos){if(!@($idx.Keys | Where-Object { $_.StartsWith($p,[StringComparison]::Ordinal) }).Count){throw 'Falta un árbol íntegro del paquete.'}}
  $h=Get-Item -LiteralPath $helper -Force
  $e=$idx['manifiesto-zip-completo.ps1']
  if($h.PSIsContainer -or ($h.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $h.Length -ne $e.tamano -or
    $h.Length -gt 128KB -or (Get-FileHash -LiteralPath $helper -Algorithm SHA256).Hash -ine $e.sha256){throw 'El verificador del manifiesto no coincide.'}
  . $helper
  Verificar-ManifiestoTitan -Raiz $root
  if((Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash -ine $sha){throw 'El manifiesto cambió durante la comprobación.'}
  [pscustomobject]@{sha=$sha;entradas=$idx}
}
function Preparar-CapturaAnterior([string]$bk) {
  $entradas=[ordered]@{}; $restaurables=[ordered]@{}
  foreach($id in 'EDIABAS','EC-APPS','NCSEXPER'){
    $actual=Asegurar-RutaLocal "C:\$id"
    if(!(Test-Path -LiteralPath $actual)){continue}
    if(!(Test-Path -LiteralPath $actual -PathType Container)){throw 'Un directorio BMW esperado no es una carpeta.'}
    $dest=Ruta-HijaBMW $bk "Anterior/$id"
    $entradas[$id]=Copiar-ArbolBMW $actual $dest $null
    if($id -eq 'EC-APPS'){
      foreach($x in 'INPA','NFS'){
        $anterior=Ruta-HijaBMW $dest $x
        if(Test-Path -LiteralPath $anterior -PathType Container){$restaurables[$x]=Inventario-BMW $anterior}
      }
    }else{$restaurables[$id]=$entradas[$id]}
  }
  $obd=Join-Path $env:SystemRoot 'OBD.INI'
  if(Test-Path -LiteralPath $obd){
    $entradas['OBD.INI']=Entrada-BMW $obd 'OBD.INI'
    Copiar-ArchivoBMW $obd (Ruta-HijaBMW $bk 'Anterior/OBD.INI') $entradas['OBD.INI']
  }
  $oldPath=[Environment]::GetEnvironmentVariable('Path','Machine')
  $copia=[pscustomobject]@{formato='titan-respaldo-bmw/1';fecha=[DateTime]::UtcNow.ToString('o');entradas=$entradas;restaurables=$restaurables;pathSistema=$oldPath}
  Escribir-JSONBMW (Ruta-HijaBMW $bk 'Respaldo.json') $copia
  if((Leer-JSONBMW (Ruta-HijaBMW $bk 'Respaldo.json')).formato -cne $copia.formato){throw 'No se pudo verificar el registro del respaldo.'}
  $copia
}
function Preparar-ArbolDelZIP($paquete,[string]$rel,[string]$dst) {
  $src=Ruta-HijaBMW $root $rel
  $prefix=$rel+'/'
  $arbol=Inventario-BMW $src
  $esperados=@($paquete.entradas.Values | Where-Object {$_.ruta.StartsWith($prefix,[StringComparison]::Ordinal)})
  if($esperados.Count -ne @($arbol.archivos).Count){throw 'El árbol del ZIP cambió antes de preparar la copia.'}
  $arbol.archivos=@($esperados | ForEach-Object {[pscustomobject]@{ruta=$_.ruta.Substring($prefix.Length);tamano=$_.tamano;sha256=$_.sha256}})
  Verificar-InventarioBMW $src $arbol
  [void](Copiar-ArbolBMW $src $dst $arbol)
}
function Aplicar-BMW($paquete) {
  Asegurar-SinHerramientasBMW
  $nombre='Instalacion '+(Get-Date -Format 'yyyy-MM-dd HHmmss')+' '+[guid]::NewGuid().ToString('N').Substring(0,8)
  $bk=Carpeta-RespaldoBMW $nombre
  [void][IO.Directory]::CreateDirectory($bk)
  # No se mueve ningún programa hasta completar y verificar el respaldo y la preparación.
  $copia=Preparar-CapturaAnterior $bk
  $rutas=Obtener-RutasBMW
  foreach($id in $rutas.Keys){
    $dst=Ruta-HijaBMW $bk "Preparado/$id"
    Preparar-ArbolDelZIP $paquete ("bmw/"+$id) $dst
  }
  if($paquete.entradas.ContainsKey('bmw/OBD.INI')){
    $rutas['OBD.INI']=Join-Path $env:SystemRoot 'OBD.INI'
    Copiar-ArchivoBMW (Ruta-HijaBMW $root 'bmw/OBD.INI') (Ruta-HijaBMW $bk 'Preparado/OBD.INI') $paquete.entradas['bmw/OBD.INI']
  }
  # Los originales se apartan, nunca se borran. No se toca el resto de C:\EC-APPS.
  $tocadas=New-Object 'System.Collections.Generic.List[object]'
  $pathCambiado=$false
  try {
    Asegurar-SinHerramientasBMW
    foreach($id in $rutas.Keys){
      $dest=Asegurar-RutaLocal $rutas[$id]
      $original=Ruta-HijaBMW $bk "Original inmediato/$id"
      $record=[pscustomobject]@{id=$id;dest=$dest;original=$original;apartado=$false;aplicado=$false}
      $tocadas.Add($record)
      if(Test-Path -LiteralPath $dest){
        if($id -eq 'OBD.INI'){
          $old=$copia.entradas['OBD.INI']; if(!$old -or (Huella-BMW $dest) -ine $old.sha256){throw 'OBD.INI cambió después del respaldo.'}
        }else{
          $old=$copia.restaurables[$id]; Verificar-InventarioBMW $dest $old
        }
        Mover-SinSobrescribirBMW $dest $original; $record.apartado=$true
      }
      Mover-SinSobrescribirBMW (Ruta-HijaBMW $bk "Preparado/$id") $dest; $record.aplicado=$true
    }
    $unidades=@([string]$copia.pathSistema -split ';' | ForEach-Object {$_.Trim().TrimEnd('\')})
    if($unidades -inotcontains 'C:\EDIABAS\BIN'){
      if([Environment]::GetEnvironmentVariable('Path','Machine') -cne $copia.pathSistema){throw 'El PATH del sistema cambió después del respaldo.'}
      [Environment]::SetEnvironmentVariable('Path',(([string]$copia.pathSistema).TrimEnd(';')+';C:\EDIABAS\BIN').TrimStart(';'),'Machine')
      $pathCambiado=$true
    }
  } catch {
    $detalle=$_.Exception.Message
    if($pathCambiado){try{[Environment]::SetEnvironmentVariable('Path',$copia.pathSistema,'Machine')}catch{Write-Warning 'No se pudo restaurar el PATH. Conserva el respaldo.'}}
    for($i=$tocadas.Count-1;$i -ge 0;$i--){
      $r=$tocadas[$i]
      try{
        if($r.aplicado){Mover-SinSobrescribirBMW $r.dest (Ruta-HijaBMW $bk "Interrumpido/$($r.id)")}
        if($r.apartado){Mover-SinSobrescribirBMW $r.original $r.dest}
      }catch{Write-Warning 'Una restitución necesita revisión manual. No se ha eliminado ningún dato.'}
    }
    throw "La preparación se detuvo. Se conservó el respaldo. $detalle"
  }
  Write-Host "Respaldo verificado: $bk"
}

function Preparar-ControladorFTDI($paquete) {
  $meta=Leer-JSONBMW (Ruta-HijaBMW $root 'controladores/FTDI/Controlador.json')
  if($meta.formato -cne 'titan-ftdi/1' -or $meta.hardwareId -ine 'USB\VID_0403&PID_6001' -or @($meta.infs).Count -ne 2){
    throw 'La identificación del FTDI no es inequívoca.'
  }
  $obtenidos=@{}
  foreach($rel in $meta.infs){
    if($rel -isnot [string] -or !$rel.StartsWith('controladores/FTDI/',[StringComparison]::Ordinal) -or !$paquete.entradas.ContainsKey($rel)){throw 'La ruta INF no está autorizada.'}
    $p=Ruta-HijaBMW $root $rel
    $leaf=[IO.Path]::GetFileName($p).ToLowerInvariant()
    if($leaf -notin 'ftdibus.inf','ftdiport.inf' -or $obtenidos.ContainsKey($leaf) -or (Huella-BMW $p) -ine $paquete.entradas[$rel].sha256){throw 'INF ilegible, duplicado o cambiado.'}
    $contenido=[IO.File]::ReadAllText($p,[Text.Encoding]::Default)
    if($contenido -notmatch '(?im)^\s*Provider\s*=\s*(?:%FTDI%|"?FTDI"?)\s*$' -or $contenido -notmatch '(?i)VID_0403[&+]PID_6001'){throw 'El INF no acredita FTDI 0403:6001.'}
    $catalogos=@([regex]::Matches($contenido,'(?im)^\s*CatalogFile(?:\.NTAMD64)?\s*=\s*"?([A-Za-z0-9_.-]+\.cat)"?\s*$') | ForEach-Object {$_.Groups[1].Value} | Sort-Object -Unique)
    if($catalogos.Count -ne 1){throw 'Catálogo del controlador ambiguo.'}
    $cat=Ruta-HijaBMW ([IO.Path]::GetDirectoryName($p)) $catalogos[0]
    $catRel=($rel.Substring(0,$rel.LastIndexOf('/')+1)+$catalogos[0])
    if(!$paquete.entradas.ContainsKey($catRel) -or (Huella-BMW $cat) -ine $paquete.entradas[$catRel].sha256 -or
      (Get-AuthenticodeSignature -LiteralPath $cat).Status -ne 'Valid'){throw 'El catálogo FTDI no tiene una firma de Windows válida.'}
    $obtenidos[$leaf]=$p
  }
  $obtenidos
}
function Agregar-ControladorFTDI($infs) {
  foreach($leaf in 'ftdibus.inf','ftdiport.inf'){
    # Se prepara solo el paquete exacto y firmado; PnP decide el enlace al conectar. No se fuerza la sustitución.
    & $pnputil /add-driver ($infs[$leaf]) | Out-Host
    if($LASTEXITCODE -ne 0){throw 'Windows no aceptó el controlador FTDI firmado; revisión manual.'}
  }
}
function Configurar-FTDISeguro {
  $pnp=@(Get-CimInstance Win32_PnPEntity)
  $pattern='(?i)\AFTDIBUS\\VID_0403\+PID_6001\+([A-Z0-9_-]+)\\0000\z'
  $ports=@($pnp | Where-Object {$_.Present -eq $true -and $_.PNPClass -ieq 'Ports' -and $_.PNPDeviceID -match $pattern})
  if($ports.Count -ne 1){Write-Warning 'Sin un único cable FTDI 0403:6001 listo. Enchúfalo o revisa los puertos manualmente.';return}
  $x=$ports[0];$match=[regex]::Match($x.PNPDeviceID,$pattern)
  $usbId='USB\VID_0403&PID_6001\'+$match.Groups[1].Value
  $usb=@($pnp|Where-Object {$_.Present -eq $true -and $_.PNPDeviceID -ieq $usbId})
  if($usb.Count -ne 1 -or $x.ConfigManagerErrorCode -ne 0 -or $x.Name -notmatch '\((COM\d{1,3})\)\s*$'){
    Write-Warning 'No se pudo vincular de forma inequívoca el puerto a su USB FTDI. No se cambia nada.';return
  }
  $com=$Matches[1].ToUpperInvariant()
  $registry="HKLM:\SYSTEM\CurrentControlSet\Enum\$($x.PNPDeviceID)\Device Parameters"
  $old=Get-ItemProperty -LiteralPath $registry
  if($old.PortName -ine $com -or !$old.PSObject.Properties['LatencyTimer']){
    Write-Warning 'Registro del puerto FTDI no coincide. No se cambia nada.';return
  }
  $serials=@(Get-CimInstance Win32_SerialPort)
  $nombres=@(Get-ItemProperty -LiteralPath 'HKLM:\HARDWARE\DEVICEMAP\SERIALCOMM' -ErrorAction SilentlyContinue)
  $otro=@($pnp | Where-Object {$_.PNPClass -ieq 'Ports' -and $_.Name -match '\(COM1\)\s*$' -and $_.PNPDeviceID -ine $x.PNPDeviceID}).Count -gt 0 -or
    @($serials|Where-Object {$_.DeviceID -ieq 'COM1' -and $_.PNPDeviceID -ine $x.PNPDeviceID}).Count -gt 0
  if($com -ne 'COM1'){
    $otro=$otro -or @($nombres|ForEach-Object {$_.PSObject.Properties}|Where-Object {$_.Value -ieq 'COM1'}).Count -gt 0
  }
  if($otro){Write-Warning 'COM1 está ocupado por otro dispositivo. Se mantienen puerto y latencia.';return}
  if($com -eq 'COM1' -and $old.LatencyTimer -eq 1){Write-Host 'FTDI verificado en COM1 y latencia de 1 ms.';return}
  $db=[IntPtr]::Zero;$claim=$false;$retener=$false;$tocada=$false
  try{
    if($com -ne 'COM1'){
      # API del árbitro de Windows: nunca se reclama con ForceClaim. Una reserva fantasma también bloquea.
      if(-not ('TitanComDbPrivado' -as [type])){
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TitanComDbPrivado {
 [DllImport("msports.dll")] public static extern int ComDBOpen(out IntPtr h);
 [DllImport("msports.dll")] public static extern int ComDBClaimPort(IntPtr h, uint n, [MarshalAs(UnmanagedType.Bool)] bool force, out int forced);
 [DllImport("msports.dll")] public static extern int ComDBReleasePort(IntPtr h, uint n);
 [DllImport("msports.dll")] public static extern int ComDBClose(IntPtr h);
}
'@
      }
      $forced=0
      if([TitanComDbPrivado]::ComDBOpen([ref]$db) -ne 0 -or
         [TitanComDbPrivado]::ComDBClaimPort($db,1,$false,[ref]$forced) -ne 0 -or $forced -ne 0){
        Write-Warning 'COM1 está reservado o no pudo verificarse. No se cambia puerto ni latencia.';return
      }
      $claim=$true
    }
    # Releer esta única instancia antes de escribir. No se conceden permisos ni se reinicia otro dispositivo.
    $now=@(Get-CimInstance Win32_PnPEntity|Where-Object {$_.PNPDeviceID -ieq $x.PNPDeviceID -and $_.Present -eq $true})
    if($now.Count -ne 1 -or (Get-ItemProperty -LiteralPath $registry).PortName -ine $com){throw 'El adaptador cambió durante la comprobación.'}
    $tocada=$true
    if($com -ne 'COM1'){Set-ItemProperty -LiteralPath $registry -Name 'PortName' -Value 'COM1'}
    Set-ItemProperty -LiteralPath $registry -Name 'LatencyTimer' -Value 1
    & $pnputil /restart-device ($x.PNPDeviceID) | Out-Host
    if($LASTEXITCODE -ne 0){throw 'No se pudo reactivar el único FTDI identificado.'}
    $post=Get-ItemProperty -LiteralPath $registry
    $nuevo=@(Get-CimInstance Win32_PnPEntity|Where-Object {$_.PNPDeviceID -ieq $x.PNPDeviceID -and $_.Present -eq $true -and $_.Name -match '\(COM1\)\s*$' -and $_.ConfigManagerErrorCode -eq 0})
    if($post.PortName -ine 'COM1' -or $post.LatencyTimer -ne 1 -or $nuevo.Count -ne 1){throw 'La verificación del nuevo COM1 no coincide.'}
    $retener=$true
    Write-Host 'FTDI comprobado en COM1, latencia 1 ms.'
  }catch{
    if($tocada){
      try{
        if($com -ne 'COM1'){Set-ItemProperty -LiteralPath $registry -Name 'PortName' -Value $old.PortName}
        Set-ItemProperty -LiteralPath $registry -Name 'LatencyTimer' -Value $old.LatencyTimer
        & $pnputil /restart-device ($x.PNPDeviceID) | Out-Host
        if($LASTEXITCODE -ne 0 -or (Get-ItemProperty -LiteralPath $registry).PortName -ine $com){$retener=$true;Write-Warning 'Se conserva la reserva de COM1 hasta revisar manualmente el puerto.'}
      }catch{$retener=$true;Write-Warning 'No se pudo comprobar la restitución del FTDI. Revisión manual sin liberar COM1.'}
    }
    Write-Warning 'No se pudo completar COM1 y su latencia de forma verificable.'
  }finally{
    if($claim -and !$retener){[void][TitanComDbPrivado]::ComDBReleasePort($db,1)}
    if($db -ne [IntPtr]::Zero){[void][TitanComDbPrivado]::ComDBClose($db)}
  }
}

function Informe-Destino([string]$App,$Paquete) {
  $resultados=New-Object 'System.Collections.Generic.List[object]'
  function Nota([string]$Nombre,[string]$Estado,[string]$Detalle){
    $resultados.Add([pscustomobject]@{nombre=$Nombre;estado=$Estado;detalle=$Detalle})
  }
  function Nodo-Huella([string]$Nombre,[string]$Ruta,[string]$SHA){
    try{
      if((Huella-BMW $Ruta) -ieq $SHA){Nota $Nombre 'bien' 'Coincide con la referencia.'}
      else{Nota $Nombre 'fallo' 'Huella distinta; no se ejecutó el archivo.'}
    }catch{Nota $Nombre 'fallo' 'Inaccesible o no instalado.'}
  }
  try{
    $ini=[IO.File]::ReadAllLines((Asegurar-RutaLocal 'C:\EDIABAS\BIN\EDIABAS.INI'),[Text.Encoding]::Default)
    if($ini -match '^\s*Interface\s*=\s*STD:OBD\s*(?:;.*)?$'){Nota 'EDIABAS: interfaz' 'bien' 'STD:OBD.'}else{Nota 'EDIABAS: interfaz' 'fallo' 'Falta STD:OBD.'}
    if(($ini -match '^\s*EcuPath\s*=\s*C:\\EDIABAS\\ECU\\?\s*(?:;.*)?$') -and (Test-Path -LiteralPath 'C:\EDIABAS\ECU' -PathType Container)){
       Nota 'EDIABAS: SGBD' 'bien' 'Carpeta esperada.'
    }else{Nota 'EDIABAS: SGBD' 'fallo' 'Ruta o carpeta distinta.'}
    if($ini -match '^\s*Simulation\s*=\s*1\s*(?:;.*)?$'){Nota 'EDIABAS: simulación' 'fallo' 'Está activada.'}else{Nota 'EDIABAS: simulación' 'bien' 'No figura como activada.'}
  }catch{Nota 'EDIABAS.INI' 'fallo' 'No se pudo leer.'}
  foreach($p in @('C:\EDIABAS\BIN\OBD.INI',(Join-Path $env:SystemRoot 'OBD.INI'))){
    $et=if($p -like 'C:\EDIABAS*'){'OBD.INI de EDIABAS'}else{'OBD.INI de Windows'}
    try{
      $lines=[IO.File]::ReadAllLines((Asegurar-RutaLocal $p),[Text.Encoding]::Default)
      $sec='';$port=@();$hard=@()
      foreach($line in $lines){
        if($line -match '^\s*\[(.+)\]\s*(?:;.*)?$'){$sec=$Matches[1].Trim().ToUpperInvariant();continue}
        if($sec -ne 'OBD'){continue}
        if($line -match '^\s*Port\s*=\s*([^;]+?)\s*(?:;.*)?$'){$port+=@($Matches[1].Trim())}
        if($line -match '^\s*Hardware\s*=\s*([^;]+?)\s*(?:;.*)?$'){$hard+=@($Matches[1].Trim())}
      }
      if($port.Count -eq 1 -and $hard.Count -eq 1 -and $port[0] -ieq 'COM1' -and $hard[0] -ieq 'USB'){
        Nota $et 'bien' 'COM1 y USB.'
      }else{Nota $et 'fallo' 'Se esperaba un único Port=COM1 y Hardware=USB en [OBD].'}
    }catch{Nota $et 'aviso' 'No está disponible.'}
  }
  $ps=@([Environment]::GetEnvironmentVariable('Path','Machine') -split ';' | ForEach-Object {$_.Trim().TrimEnd('\')})
  if($ps -icontains 'C:\EDIABAS\BIN'){Nota 'PATH de sistema' 'bien' 'EDIABAS incluido.'}else{Nota 'PATH de sistema' 'fallo' 'No incluye EDIABAS.'}
  foreach($x in @(
    @('apiNET32','C:\EDIABAS\BIN\apiNET32.dll','bmw/EDIABAS/BIN/apiNET32.dll'),
    @('Tool32','C:\EDIABAS\BIN\Tool32.exe','bmw/EDIABAS/BIN/Tool32.exe'),
    @('INPA','C:\EC-APPS\INPA\BIN\INPALOAD.exe','bmw/INPA/BIN/INPALOAD.exe'),
    @('NCS Expert','C:\NCSEXPER\BIN\NCSEXPER.exe','bmw/NCSEXPER/BIN/NCSEXPER.exe'),
    @('WinKFP','C:\EC-APPS\NFS\BIN\winkfpt.exe','bmw/NFS/BIN/winkfpt.exe')
  )){
    if($Paquete.entradas.ContainsKey($x[2])){Nodo-Huella $x[0] $x[1] $Paquete.entradas[$x[2]].sha256}
    else{Nota $x[0] 'fallo' 'No se encontró la referencia exacta del manifiesto.'}
  }
  try{
    $catalogo=Leer-JSONBMW (Ruta-HijaBMW $App 'escritorio/catalogo-e46.json')
    $vistos=@{}
    foreach($m in $catalogo.modulos.PSObject.Properties){
      $v=@()
      if($m.Value.variantes){$v+=@($m.Value.variantes)}
      if($m.Value.sgbd -and $m.Value.sha256){$v+=@($m.Value)}
      foreach($c in $v){
        if($c.sgbd -notmatch '\A[A-Z0-9_]{1,32}\z' -or $c.sha256 -notmatch '\A[A-Fa-f0-9]{64}\z'){continue}
        if($vistos.ContainsKey($c.sgbd)){continue};$vistos[$c.sgbd]=$true
        Nodo-Huella ("SGBD "+$c.sgbd) (Ruta-HijaBMW 'C:\EDIABAS\ECU' ($c.sgbd+'.PRG')) $c.sha256
      }
    }
    if(!$vistos.Count){Nota 'SGBD del catálogo' 'aviso' 'Sin referencias fijadas.'}
  }catch{Nota 'SGBD del catálogo' 'fallo' 'No se completó el cotejo estático.'}
  if(Test-Path -LiteralPath (Asegurar-RutaLocal 'C:\NCSEXPER\DATEN\E46') -PathType Container){
    Nota 'NCS Expert DATEN/E46' 'bien' 'Carpeta presente.'
  }else{Nota 'NCS Expert DATEN/E46' 'fallo' 'Carpeta ausente.'}
  try{
    $p=@(Get-CimInstance Win32_PnPEntity | Where-Object {$_.Present -eq $true -and $_.PNPClass -ieq 'Ports' -and $_.PNPDeviceID -match '\AFTDIBUS\\VID_0403\+PID_6001\+[A-Za-z0-9_-]+\\0000\z'})
    if($p.Count -eq 1 -and $p[0].Name -match '\(COM1\)\s*$'){
      $lat=(Get-ItemProperty -LiteralPath "HKLM:\SYSTEM\CurrentControlSet\Enum\$($p[0].PNPDeviceID)\Device Parameters").LatencyTimer
      if($lat -eq 1){Nota 'Adaptador FTDI' 'bien' 'COM1, latencia 1 ms.'}else{Nota 'Adaptador FTDI' 'aviso' 'COM1, latencia distinta de 1 ms.'}
    }else{Nota 'Adaptador FTDI' 'aviso' 'No hay un FTDI inequívoco en COM1.'}
  }catch{Nota 'Adaptador FTDI' 'aviso' 'No se pudo verificar el cable.'}
  $node=Ruta-HijaBMW $App 'runtime/node.exe'
  $nodeSha='F691BE7921D1E32D13307F3ED4EF16958D2EA36B69586C5A51043CBD220CA825'
  Nodo-Huella 'Node integrado' $node $nodeSha
  try{
    if((Huella-BMW $node) -ine $nodeSha){throw 'Node no verificado.'}
    $opts=$env:NODE_OPTIONS;$np=$env:NODE_PATH;$flag=$env:TITAN_LANZADOR
    try{
      $env:NODE_OPTIONS=$null;$env:NODE_PATH=$null;$env:TITAN_LANZADOR='1'
      Push-Location -LiteralPath $App
      try{
        if(Test-Path -LiteralPath (Join-Path $App 'pruebas\index.js')){
          $t=@(& $node --test 'pruebas\' 2>&1 | ForEach-Object {"$_"})
          if($LASTEXITCODE -ne 0){throw 'Falló la suite local.'}
          $s=$t | Where-Object {$_ -match '^# pass [0-9]+$'} | Select-Object -Last 1
          Nota 'Pruebas de TITÁN' 'bien' ("Suite local: "+($s -replace '^# pass ','')+' correctas.')
        }else{
          $smoke=@'
const {once}=require("node:events");
const init=require("./iniciar.cjs");
const s=init();
(async()=>{
 try{
  if(!s.listening) await once(s,"listening");
  const a=s.address();if(a.address!=="127.0.0.1") throw Error("No es loopback");
  const r=await fetch("http://127.0.0.1:"+a.port+"/");
  if(r.status!==200||!(await r.text()).includes("TIT")) throw Error("No responde el panel");
 }catch{process.exitCode=1}
 finally{s.close()}
})();
'@
          $smoke | & $node - | Out-Null
          if($LASTEXITCODE -ne 0){throw 'No pasó la autoprueba local.'}
          Nota 'Pruebas de TITÁN' 'bien' 'Autoprueba del panel en loopback sin trabajos BMW; la suite de desarrollo no se incluye en el instalador.'
        }
      }finally{Pop-Location}
    }finally{$env:NODE_OPTIONS=$opts;$env:NODE_PATH=$np;$env:TITAN_LANZADOR=$flag}
  }catch{Nota 'Pruebas de TITÁN' 'fallo' 'No se pudo completar la comprobación local sin coche.'}
  $desk=Asegurar-RutaLocal ([Environment]::GetFolderPath('Desktop'))
  $name='Comprobacion TITAN '+(Get-Date -Format 'yyyy-MM-dd HHmmss')+' '+[guid]::NewGuid().ToString('N').Substring(0,8)+'.html'
  $report=Ruta-HijaBMW $desk $name
  $filas=($resultados|ForEach-Object{
    "<tr><td>$([Net.WebUtility]::HtmlEncode($_.nombre))</td><td>$($_.estado)</td><td>$([Net.WebUtility]::HtmlEncode($_.detalle))</td></tr>"
  }) -join [Environment]::NewLine
  $fallos=@($resultados | Where-Object estado -eq 'fallo').Count
  $avisos=@($resultados | Where-Object estado -eq 'aviso').Count
  $html="<!doctype html><meta charset='utf-8'><title>Comprobación de TITÁN</title><h1>Comprobación de TITÁN</h1><p>$fallos fallos y $avisos avisos. Comprobación local sin coche.</p><table><tr><th>Qué</th><th>Estado</th><th>Detalle</th></tr>$filas</table>"
  [IO.File]::WriteAllText($report,$html,(New-Object Text.UTF8Encoding($false)))
  Write-Host "Informe local en el Escritorio: $name ($fallos fallos; $avisos avisos)."
}
try {
  $pack=Validar-PaqueteDestino $HuellaEsperada
  # Solo se carga el auxiliar después de verificar todos los archivos.
  . $restaurarHelper -SoloFunciones
  if ($Elevado) {
    if (!$HuellaEsperada -or !(Identidad-AdministradorBMW)) { throw 'Falta el inicio verificado y con permisos de administrador.' }
    $driver=Preparar-ControladorFTDI $pack
    Aplicar-BMW $pack
    try { Agregar-ControladorFTDI $driver; Configurar-FTDISeguro }
    catch { Write-Warning 'La instalación de BMW se conservó; revisa manualmente el controlador firmado y COM1.' }
    exit 0
  }
  if (Identidad-AdministradorBMW) { throw 'Abre Instalar todo.cmd normalmente, sin “Ejecutar como administrador”; la instalación personal de TITÁN debe quedar en tu cuenta.' }
  $build=(Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -Name CurrentBuildNumber).CurrentBuildNumber
  if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -or [int]$build -lt 22000) { throw 'Este paquete de destino requiere Windows 11 x64.' }
  Asegurar-SinHerramientasBMW
  Write-Host 'Manifiesto íntegro. Se solicitará administrador una sola vez para programas BMW, PATH y FTDI.'
  $r=Start-Process -FilePath $winps -Verb RunAs -Wait -PassThru -ArgumentList (
     '-NoProfile -File "{0}" -Elevado -HuellaEsperada {1}' -f $PSCommandPath,$pack.sha)
  if($r.ExitCode -ne 0){throw 'La fase con administrador no terminó; no se instala TITÁN.'}
  # Se vuelve a verificar desde el proceso original, nunca desde la cuenta que concedió UAC.
  $pack=Validar-PaqueteDestino $pack.sha
  $app=Asegurar-RutaLocal (Join-Path $env:LOCALAPPDATA 'Programs\TITAN')
  $exe=Ruta-HijaBMW $root 'titan/Instalar TITAN local 6.0.exe'
  if((Huella-BMW $exe) -ine $pack.entradas['titan/Instalar TITAN local 6.0.exe'].sha256){throw 'El instalador de TITÁN cambió antes de abrirse.'}
  $i=Start-Process -FilePath $exe -Wait -PassThru -ArgumentList ('/SILENT /NORESTART /DIR="{0}"' -f $app)
  if($i.ExitCode -ne 0){throw 'El instalador personal de TITÁN no finalizó correctamente. Los respaldos BMW se conservan.'}
  if((Huella-BMW (Ruta-HijaBMW $app 'TITAN.exe')) -ine $pack.entradas['titan/TITAN.exe'].sha256){throw 'El lanzador instalado no coincide con el verificado.'}
  foreach($rel in 'Quitar programas BMW.cmd','quitar-programas-bmw.ps1'){
    $dest=Ruta-HijaBMW $app $rel;$origen=Ruta-HijaBMW $root $rel
    if(Test-Path -LiteralPath $dest){
      if((Huella-BMW $dest) -ine $pack.entradas[$rel].sha256){throw 'Ya existe una utilidad BMW distinta en TITÁN y no se sobrescribe.'}
    }else{Copiar-ArchivoBMW $origen $dest $pack.entradas[$rel]}
  }
  Informe-Destino $app $pack
  exit 0
} catch { Write-Error $_.Exception.Message -ErrorAction Continue; exit 1 }
