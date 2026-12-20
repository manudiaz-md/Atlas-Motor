param([string]$Salida = [Environment]::GetFolderPath('DesktopDirectory'))

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'manifiesto-zip-completo.ps1')

function Esta-DentroTitan([string]$Ruta,[string]$Padre) {
    $r = [IO.Path]::GetFullPath($Ruta).TrimEnd('\')
    $p = [IO.Path]::GetFullPath($Padre).TrimEnd('\')
    return $r.Equals($p,[StringComparison]::OrdinalIgnoreCase) -or $r.StartsWith($p+'\',[StringComparison]::OrdinalIgnoreCase)
}

function Confirmar-DestinoTitan([string]$Ruta,[string]$Repo,[string]$Perfil,[string[]]$Sincronizadas) {
    if ($Ruta -notmatch '^[A-Za-z]:\\' -or $Ruta -match '[\x00-\x1f"]') { throw 'El destino debe ser una carpeta local absoluta.' }
    $abs = [IO.Path]::GetFullPath($Ruta).TrimEnd('\')
    if ((Esta-DentroTitan $abs $Repo) -or -not (Esta-DentroTitan $abs $Perfil)) {
        throw 'El destino debe quedar fuera del repositorio y dentro de tu perfil local de Windows.'
    }
    Confirmar-RutaTitanSinEnlaces $abs
    for ($ancestro = $abs; $ancestro; $ancestro = [IO.Path]::GetDirectoryName($ancestro)) {
        if (Test-Path -LiteralPath (Join-Path $ancestro '.git')) { throw 'El destino no puede estar dentro de ningún repositorio.' }
    }
    foreach ($s in $Sincronizadas) {
        if ($s -and (Esta-DentroTitan $abs $s)) { throw 'El destino no puede estar bajo sincronización en la nube.' }
    }
    if ($abs -match '(^|\\)(OneDrive(?: - [^\\]+)?|Dropbox(?: \([^\\]+\))?|Google Drive|iCloudDrive|Box(?: Sync)?)(\\|$)') {
        throw 'El destino no puede estar bajo sincronización en la nube.'
    }
    $unidad = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($abs))
    if ($unidad.DriveType -ne [IO.DriveType]::Fixed -or $unidad.DriveFormat -ne 'NTFS' -or
        -not (Test-Path -LiteralPath $abs -PathType Container)) { throw 'Se requiere una carpeta existente en un disco local NTFS.' }
    return $abs
}

function Confirmar-ACLPrivadaTitan([string]$Ruta,[Security.Principal.SecurityIdentifier]$Sid) {
    Confirmar-RutaTitanSinEnlaces $Ruta
    $acl = Get-Acl -LiteralPath $Ruta
    $reglas = @($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
    $herencia = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
    if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $Sid.Value -or
        $reglas.Count -ne 1 -or $reglas[0].IdentityReference.Value -ne $Sid.Value -or
        $reglas[0].AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow -or
        $reglas[0].FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or $reglas[0].InheritanceFlags -ne $herencia) {
        throw 'No se pudo verificar que la carpeta del ZIP sea de acceso exclusivo para tu usuario.'
    }
}

function Nueva-CarpetaPrivadaTitan([string]$Ruta,[Security.Principal.SecurityIdentifier]$Sid) {
    if (Test-Path -LiteralPath $Ruta) { throw 'La carpeta privada elegida ya existe.' }
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true,$false)
    $acl.SetOwner($Sid)
    $herencia = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
    $regla = New-Object Security.AccessControl.FileSystemAccessRule($Sid,[Security.AccessControl.FileSystemRights]::FullControl,$herencia,
        [Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
    $acl.AddAccessRule($regla)
    if ($PSVersionTable.PSEdition -eq 'Core') {
        [void][IO.FileSystemAclExtensions]::CreateDirectory($acl,$Ruta)
    } else {
        [void][IO.Directory]::CreateDirectory($Ruta,$acl)
    }
    Confirmar-ACLPrivadaTitan $Ruta $Sid
}

function Confirmar-FirmaHerramientaTitan([string]$Ruta,[string[]]$Editores) {
    Confirmar-RutaTitanSinEnlaces $Ruta
    $firma = Get-AuthenticodeSignature -LiteralPath $Ruta
    if ($firma.Status -ne 'Valid' -or $null -eq $firma.SignerCertificate -or
        $Editores -cnotcontains $firma.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false)) {
        throw "No se puede confirmar una firma Authenticode válida del editor previsto en $([IO.Path]::GetFileName($Ruta))."
    }
}

function Seleccionar-FTDITitan {
    $puertos = @(Get-PnpDevice -PresentOnly -Class Ports | Where-Object {
        $_.Status -eq 'OK' -and $_.InstanceId -match '^FTDIBUS\\VID_0403\+PID_6001\+'
    })
    if ($puertos.Count -ne 1) { throw 'Conecta solo un cable K+DCAN FTDI compatible por USB (0403:6001), sin conectarlo al coche, y repite.' }
    $puerto = $puertos[0]
    $padre = (Get-PnpDeviceProperty -InstanceId $puerto.InstanceId -KeyName 'DEVPKEY_Device_Parent').Data
    if ($padre -notmatch '^USB\\VID_0403&PID_6001\\[^\\]+$') { throw 'No se pudo confirmar el dispositivo USB padre del puerto FTDI.' }
    $candidatos = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object {
        $_.DeviceID -ieq $puerto.InstanceId -or $_.DeviceID -ieq $padre
    })
    if ($candidatos.Count -ne 2 -or @($candidatos | Where-Object { $_.DeviceID -ieq $padre }).Count -ne 1 -or
        @($candidatos | Where-Object { $_.DeviceID -ieq $puerto.InstanceId }).Count -ne 1 -or
        @($candidatos | Where-Object {
            $_.IsSigned -ne $true -or $_.DriverProviderName -notmatch '^(FTDI|Future Technology Devices)' -or $_.InfName -notmatch '^oem[0-9]+\.inf\z'
        }).Count -ne 0) { throw 'Windows no confirma los dos paquetes OEM firmados del adaptador FTDI seleccionado.' }
    $paquetes = @($candidatos | Select-Object -ExpandProperty InfName -Unique)
    if ($paquetes.Count -ne 2) { throw 'No se pudo distinguir el controlador del bus FTDI del controlador serie.' }
    return $paquetes
}

function Es-TrazaExcluidaTitan([string]$Ruta) {
    $nombre=$Ruta.Split('/')[-1]
    if ($Ruta -match '(?i)(^|/)(DATEN|ECU|SGDAT|CFGDAT|PFL|PROFILES)(/|$)' -or
        $nombre -match '(?i)\.(?:ini|cfg|conf|config|pfl|prf|man|inf|xml|json|dat|prg|grp|ipo|ips)$') { return $false }
    if ($nombre -match '(?i)\.(?:trc|trace|log)(?:\.[0-9]+|\.[0-9]+\.gz|\.gz)?$') { return $true }
    return $nombre -match '(?i)^(?:ediabas|ifh|inpa|ncs|nfs)[ ._-]*(?:trace|trc|log|debug)(?:[ ._0-9-].*)?$' -and
        $nombre -match '(?i)\.(?:txt|csv|tmp|bak)$'
}

function Copiar-BmwTitan([string]$Origen,[string]$Destino,[string]$Nombre,[Collections.Generic.List[object]]$Excluidos) {
    $arbol = @(Obtener-ArbolTitan $Origen)
    if ($arbol.Count -eq 0) { throw 'Falta contenido en una carpeta BMW necesaria.' }
    [void][IO.Directory]::CreateDirectory($Destino)
    foreach ($archivo in $arbol) {
        $copia = Join-Path $Destino ($archivo.ruta.Replace('/','\'))
        if (-not (Esta-DentroTitan $copia $Destino)) { throw 'Un archivo BMW sale de la carpeta de preparación.' }
        if ($archivo.elemento.PSIsContainer) {
            [void][IO.Directory]::CreateDirectory($copia)
        } elseif (Es-TrazaExcluidaTitan $archivo.ruta) {
            $Excluidos.Add([ordered]@{ruta="bmw/$Nombre/$($archivo.ruta)";tamano=$archivo.elemento.Length})
        } else {
            Confirmar-RutaTitanSinEnlaces $archivo.elemento.FullName
            [IO.File]::Copy($archivo.elemento.FullName,$copia,$false)
            if ((Get-FileHash -LiteralPath $archivo.elemento.FullName -Algorithm SHA256).Hash -cne
                (Get-FileHash -LiteralPath $copia -Algorithm SHA256).Hash) { throw 'Un archivo BMW cambió durante la copia; cierra los programas BMW y repite.' }
        }
    }
}

$repo = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
$salidaBase = Confirmar-DestinoTitan $Salida $repo $env:USERPROFILE @($env:OneDrive,$env:OneDriveConsumer,$env:OneDriveCommercial)
$git = (Get-Command git.exe -CommandType Application).Source
$tar = Join-Path ([Environment]::SystemDirectory) 'tar.exe'
$pnputil = Join-Path ([Environment]::SystemDirectory) 'pnputil.exe'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$iscc = @(${env:ProgramFiles(x86)},$env:ProgramFiles,$env:LOCALAPPDATA) |
    Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Inno Setup 6\ISCC.exe'; Join-Path $_ 'Programs\Inno Setup 6\ISCC.exe' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $iscc) { throw 'Falta Inno Setup 6 en este Windows. No se ha leído ni copiado software BMW ni solicitado elevación.' }
foreach ($herramienta in $tar,$pnputil,$csc,$iscc) { Confirmar-RutaTitanSinEnlaces $herramienta }
Confirmar-FirmaHerramientaTitan $csc @('Microsoft Windows','Microsoft Corporation')
Confirmar-FirmaHerramientaTitan $iscc @('Pyrsys B.V.','Open Source Developer, Martijn Laan')
$commit = & $git -C $repo rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[a-f0-9]{40}\z') { throw 'No se ha identificado el commit de TITÁN.' }
$cambios = @(& $git -C $repo status --porcelain --untracked-files=normal)
if ($LASTEXITCODE -ne 0 -or $cambios.Count -ne 0) { throw 'La copia de trabajo debe estar limpia y los scripts deben pertenecer al mismo commit.' }
$paquetesFtdi = @(Seleccionar-FTDITitan)
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$id = [Guid]::NewGuid().ToString('N')
$privada = Join-Path $salidaBase ('TITAN privado '+$id)
$trabajo = Join-Path $privada ('Preparacion '+$id)
$paquete = Join-Path $trabajo 'Paquete'
$staging = Join-Path $trabajo 'Fuente'
Nueva-CarpetaPrivadaTitan $privada $sid
[void][IO.Directory]::CreateDirectory($trabajo)

try {
    [void][IO.Directory]::CreateDirectory($staging)
    [void][IO.Directory]::CreateDirectory($paquete)
    $fuentes = Join-Path $trabajo 'Fuentes.zip'
    & $git -C $repo archive --format=zip "--output=$fuentes" $commit
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el código del commit.' }
    & $tar -xf $fuentes -C $staging
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo extraer el código del commit.' }
    $null = @(Obtener-ArbolTitan $staging)

    $rutaCSharp = Join-Path $staging 'lanzador\TITAN.cs'
    $texto = Get-Content -LiteralPath $rutaCSharp -Raw -Encoding UTF8
    if ($texto -notmatch 'HuellaNode = "([A-F0-9]{64})"') { throw 'No consta la huella de Node en el lanzador.' }
    $huellaNode = $Matches[1]
    $node = Join-Path $repo 'runtime\node.exe'
    Confirmar-RutaTitanSinEnlaces $node
    if ((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -cne $huellaNode) { throw 'El runtime Node local no coincide con la huella fijada.' }
    $nodePreparado = Join-Path $staging 'runtime\node.exe'
    [IO.File]::Copy($node,$nodePreparado,$false)
    if ((Get-FileHash -LiteralPath $nodePreparado -Algorithm SHA256).Hash -cne $huellaNode) { throw 'La copia de Node no coincide con la huella fijada.' }

    $artefactos = Join-Path $paquete 'titan'
    [void][IO.Directory]::CreateDirectory($artefactos)
    $launcher = Join-Path $artefactos 'TITAN.exe'
    $opcionesCsc = @('/nologo','/target:winexe','/optimize+','/codepage:65001',"/out:$launcher",
        "/win32icon:$(Join-Path $staging 'lanzador\titan.ico')",'/r:System.Windows.Forms.dll','/r:System.Drawing.dll',$rutaCSharp)
    & $csc @opcionesCsc
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $launcher -PathType Leaf) -or
        [Reflection.AssemblyName]::GetAssemblyName($launcher).Name -cne 'TITAN') { throw 'TITAN.exe no superó la verificación de compilación.' }
    $pruebaLauncher = Start-Process -FilePath $launcher -ArgumentList '--verificar' -WindowStyle Hidden -Wait -PassThru
    if ($pruebaLauncher.ExitCode -ne 0) { throw 'El lanzador no superó su autoprueba local.' }
    $huellaLauncher = (Get-FileHash -LiteralPath $launcher -Algorithm SHA256).Hash
    & $iscc /Qp "/DStaging=$staging" "/DLauncher=$launcher" "/DOutput=$artefactos" (Join-Path $staging 'instalador\TITAN.iss')
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $artefactos 'Instalar TITAN local 6.0.exe') -PathType Leaf) -or
        (Get-FileHash -LiteralPath $launcher -Algorithm SHA256).Hash -cne $huellaLauncher) { throw 'No se produjo el instalador previsto o cambió el lanzador.' }

    $scripts = Join-Path $staging 'herramientas\paquete completo'
    foreach ($nombre in 'Instalar todo.cmd','instalar-todo.ps1','Quitar programas BMW.cmd','quitar-programas-bmw.ps1','LEEME.txt') {
        [IO.File]::Copy((Join-Path $scripts $nombre),(Join-Path $paquete $nombre),$false)
    }
    [IO.File]::Copy((Join-Path $staging 'herramientas\manifiesto-zip-completo.ps1'),(Join-Path $paquete 'manifiesto-zip-completo.ps1'),$false)

    # Solo se eleva el ejecutable de sistema y el verbo exacto de exportación, nunca el script.
    # Los dos INF oemN.inf proceden del único dispositivo presente y su padre USB comprobado.
    $drivers = Join-Path $paquete 'controladores\FTDI'
    [void][IO.Directory]::CreateDirectory($drivers)
    foreach ($inf in $paquetesFtdi) {
        Confirmar-ACLPrivadaTitan $privada $sid
        Confirmar-RutaTitanSinEnlaces $drivers
        $argumentos = '/export-driver {0} "{1}"' -f $inf,$drivers
        $proceso = Start-Process -FilePath $pnputil -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList $argumentos
        if ($proceso.ExitCode -ne 0) { throw 'Windows no pudo exportar uno de los paquetes FTDI seleccionados.' }
    }
    $infs = @(Obtener-ArbolTitan $drivers | Where-Object { -not $_.elemento.PSIsContainer -and $_.ruta -match '\.inf\z' })
    if ($infs.Count -ne 2 -or @($infs | Where-Object { $_.elemento.Name -ieq 'ftdibus.inf' }).Count -ne 1 -or
        @($infs | Where-Object { $_.elemento.Name -ieq 'ftdiport.inf' }).Count -ne 1) { throw 'La exportación no trajo exactamente los dos INF de FTDI previstos.' }
    foreach ($inf in $infs) {
        $textoInf = Get-Content -LiteralPath $inf.elemento.FullName -Raw
        $versionInf = [regex]::Match($textoInf,'(?ims)^[ \t]*\[Version\][ \t]*\r?\n(.*?)(?=^[ \t]*\[|\z)')
        $declara = @([regex]::Matches($versionInf.Groups[1].Value,'(?im)^[ \t]*CatalogFile(?:\.NTamd64)?[ \t]*=[ \t]*"?([A-Z0-9._-]+\.cat)"?[ \t]*(?:;[^\r\n]*)?\r?$') |
            ForEach-Object {$_.Groups[1].Value} | Select-Object -Unique)
        if ($declara.Count -ne 1) { throw "El INF $($inf.elemento.Name) no declara un único catálogo x64." }
        $catalogo = Join-Path $inf.elemento.DirectoryName $declara[0]
        if (!(Test-Path -LiteralPath $catalogo -PathType Leaf)) { throw "Falta el catálogo declarado por $($inf.elemento.Name)." }
        Confirmar-RutaTitanSinEnlaces $catalogo
        $firmaCat = Get-AuthenticodeSignature -LiteralPath $catalogo
        if ($firmaCat.Status -ne 'Valid' -or
            $firmaCat.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false) -ne 'Microsoft Windows Hardware Compatibility Publisher') {
            throw "Firma FTDI no válida para $($declara[0]): $($firmaCat.Status). No se toca el software BMW."
        }
    }
    $metadatos = [ordered]@{
        formato='titan-ftdi/1'
        hardwareId='USB\VID_0403&PID_6001'
        infs=@($infs | Sort-Object ruta | ForEach-Object { 'controladores/FTDI/' + $_.ruta })
    }
    [IO.File]::WriteAllText((Join-Path $drivers 'Controlador.json'),(ConvertTo-Json -InputObject $metadatos -Depth 3),(New-Object Text.UTF8Encoding($false)))

    if (-not (Test-Path -LiteralPath 'C:\NCSEXPER\DATEN\E46' -PathType Container)) { throw 'Falta C:\NCSEXPER\DATEN\E46.' }
    $excluidos = [Collections.Generic.List[object]]::new()
    foreach ($programa in @(
        @{ nombre='EDIABAS'; ruta='C:\EDIABAS' },@{ nombre='INPA'; ruta='C:\EC-APPS\INPA' },
        @{ nombre='NFS'; ruta='C:\EC-APPS\NFS' },@{ nombre='NCSEXPER'; ruta='C:\NCSEXPER' }
    )) { Copiar-BmwTitan $programa.ruta (Join-Path $paquete ('bmw\'+$programa.nombre)) $programa.nombre $excluidos }
    $obd = Join-Path $env:SystemRoot 'OBD.INI'
    if (Test-Path -LiteralPath $obd -PathType Leaf) {
        Confirmar-RutaTitanSinEnlaces $obd
        [IO.File]::Copy($obd,(Join-Path $paquete 'bmw\OBD.INI'),$false)
    }

    Nuevo-ManifiestoTitan -Raiz $paquete -Excluidos @($excluidos.ToArray())
    Verificar-ManifiestoTitan -Raiz $paquete
    $nombreZip = 'TITAN completo 6.0.zip'
    $temporalZip = Join-Path $trabajo $nombreZip
    & $tar --options 'zip:hdrcharset=UTF-8' -a -cf $temporalZip -C $paquete .
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $temporalZip -PathType Leaf)) { throw 'tar.exe no produjo el ZIP.' }
    & $tar -tf $temporalZip | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'tar.exe no puede leer el ZIP que creó.' }
    # Comprueba las entradas descomprimidas, incluidos nombres UTF-8 y contenido.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zipLeido = [IO.Compression.ZipFile]::OpenRead($temporalZip)
    $esperadas = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    $lista = Get-Content -LiteralPath (Join-Path $paquete 'Manifiesto.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($item in $lista.archivos) { $esperadas.Add($item.ruta,$item) }
    $metaManifiesto = Get-Item -LiteralPath (Join-Path $paquete 'Manifiesto.json')
    $esperadas.Add('Manifiesto.json',@{
        tamano=$metaManifiesto.Length
        sha256=(Get-FileHash -LiteralPath $metaManifiesto.FullName -Algorithm SHA256).Hash
    })
    $sum = [Security.Cryptography.SHA256]::Create()
    try {
        $dirs = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($d in $lista.directorios) { [void]$dirs.Add($d) }
        $fuera = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        foreach ($item in $lista.excluidos) { [void]$fuera.Add($item.ruta) }
        foreach ($entrada in $zipLeido.Entries) {
            $nombre = $entrada.FullName -creplace '^\./',''
            if (!$entrada.Name) {
                $d=$nombre.TrimEnd('/')
                if ($d -and !$dirs.Remove($d)) { throw 'Carpeta adicional o duplicada en el ZIP.' }
                continue
            }
            if ($fuera.Contains($nombre)) { throw 'Una traza excluida aparece en el ZIP.' }
            if (!$esperadas.ContainsKey($nombre)) { throw 'El ZIP cambió nombres o incluye archivos no previstos.' }
            $item = $esperadas[$nombre]
            $stream = $entrada.Open()
            try { $h = ([BitConverter]::ToString($sum.ComputeHash($stream))).Replace('-','') }
            finally { $stream.Dispose() }
            if ($entrada.Length -ne $item.tamano -or $h -ine $item.sha256) { throw 'El contenido del ZIP no coincide con el manifiesto.' }
            [void]$esperadas.Remove($nombre)
        }
        if ($esperadas.Count -ne 0 -or $dirs.Count -ne 0) { throw 'El ZIP no contiene todos los archivos previstos.' }
    } finally { $sum.Dispose(); $zipLeido.Dispose() }
    $huella = (Get-FileHash -LiteralPath $temporalZip -Algorithm SHA256).Hash
    $temporalSha = Join-Path $trabajo ($nombreZip + '.sha256')
    [IO.File]::WriteAllText($temporalSha,($huella.ToLowerInvariant()+'  '+$nombreZip+[Environment]::NewLine),[Text.Encoding]::ASCII)
    Confirmar-ACLPrivadaTitan $privada $sid
    $zip = Join-Path $privada $nombreZip
    [IO.File]::Move($temporalZip,$zip)
    [IO.File]::Move($temporalSha,($zip+'.sha256'))
    Write-Host ('ZIP privado: '+$zip)
    Write-Host ('Tamaño: '+(Get-Item -LiteralPath $zip).Length+' bytes')
    Write-Host ('SHA-256: '+$huella)
    Write-Host ('Registros y trazas excluidos: '+$excluidos.Count)
    Write-Host 'No subas este archivo ni lo compartas: contiene software BMW y controladores de tu propio equipo.'
} finally {
    Confirmar-ACLPrivadaTitan $privada $sid
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($trabajo)) -ieq $privada -and
        [IO.Path]::GetFileName($trabajo) -ceq ('Preparacion '+$id)) {
        # La enumeración rechaza todo enlace o punto de reanálisis antes del borrado.
        $null = @(Obtener-ArbolTitan $trabajo)
        Remove-Item -LiteralPath $trabajo -Recurse -Force
    }
}
