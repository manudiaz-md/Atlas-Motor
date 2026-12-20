# Funciones compartidas de creación y comprobación del paquete privado.

function Confirmar-RutaTitanSinEnlaces([string]$Ruta) {
    $actual = [IO.Path]::GetFullPath($Ruta)
    while ($actual) {
        $elemento = Get-Item -LiteralPath $actual -Force -ErrorAction Stop
        if ($elemento.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'El paquete no admite enlaces, uniones ni puntos de reanálisis.'
        }
        $actual = [IO.Path]::GetDirectoryName($actual)
    }
}

function Confirmar-RutaRelativaTitan([string]$Ruta) {
    if (-not $Ruta -or $Ruta.Length -gt 1024 -or $Ruta -match '[\\:*?"<>|\x00-\x1f]') {
        throw 'El manifiesto contiene una ruta no permitida.'
    }
    foreach ($parte in ($Ruta -split '/')) {
        $base = ($parte -split '\.',2)[0].TrimEnd()
        if (-not $parte -or $parte.EndsWith('.') -or $parte.EndsWith(' ') -or
            $base -match '^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])\z') {
            throw 'El manifiesto contiene una ruta no permitida.'
        }
    }
}

function Obtener-ArbolTitan([string]$Raiz) {
    $raizAbs = [IO.Path]::GetFullPath($Raiz).TrimEnd('\')
    if ($raizAbs -eq [IO.Path]::GetPathRoot($raizAbs).TrimEnd('\')) {
        throw 'El paquete no puede ser la raíz de la unidad.'
    }
    Confirmar-RutaTitanSinEnlaces $raizAbs
    $prefijo = $raizAbs + '\'
    $pendientes = New-Object 'Collections.Generic.Stack[string]'
    $rutas = New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $pendientes.Push($raizAbs)
    while ($pendientes.Count -gt 0) {
        $carpeta = $pendientes.Pop()
        foreach ($elemento in (Get-ChildItem -LiteralPath $carpeta -Force -ErrorAction Stop)) {
            if ($elemento.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw 'El paquete no admite enlaces, uniones ni puntos de reanálisis.'
            }
            if (-not $elemento.FullName.StartsWith($prefijo,[StringComparison]::OrdinalIgnoreCase)) {
                throw 'Se encontró una ruta fuera del paquete.'
            }
            $ruta = $elemento.FullName.Substring($prefijo.Length).Replace('\','/')
            Confirmar-RutaRelativaTitan $ruta
            if (-not $rutas.Add($ruta)) { throw 'El árbol contiene rutas duplicadas en Windows.' }
            if ($elemento.PSIsContainer) {
                $pendientes.Push($elemento.FullName)
            }
            [pscustomobject]@{ ruta = $ruta; elemento = $elemento }
        }
    }
}

function Nuevo-ManifiestoTitan {
    param([Parameter(Mandatory)][string]$Raiz,[object[]]$Excluidos=@())
    $manifiesto = Join-Path $Raiz 'Manifiesto.json'
    if (Test-Path -LiteralPath $manifiesto) { throw 'El manifiesto ya existe. Se excluye únicamente su propia entrada.' }
    $arbol = @(Obtener-ArbolTitan $Raiz)
    $archivos = @($arbol | Where-Object { -not $_.elemento.PSIsContainer } |
        Sort-Object -Property ruta | ForEach-Object {
            [ordered]@{
                ruta = $_.ruta
                tamano = $_.elemento.Length
                sha256 = (Get-FileHash -LiteralPath $_.elemento.FullName -Algorithm SHA256 -ErrorAction Stop).Hash
            }
        })
    if ($archivos.Count -eq 0) { throw 'No se crea un manifiesto de un paquete vacío.' }
    $directorios = @($arbol | Where-Object { $_.elemento.PSIsContainer } | Sort-Object -Property ruta | ForEach-Object {$_.ruta})
    $exclusion = @($Excluidos | Sort-Object -Property ruta | ForEach-Object {
        [ordered]@{ruta=$_.ruta;tamano=$_.tamano}
    })
    $documento = [ordered]@{ formato = 'titan-completo/1'; archivos = $archivos; directorios=$directorios; excluidos=$exclusion }
    $json = ConvertTo-Json -InputObject $documento -Depth 4
    [IO.File]::WriteAllText($manifiesto,$json,(New-Object Text.UTF8Encoding($false)))
}

function Verificar-ManifiestoTitan {
    param([Parameter(Mandatory)][string]$Raiz)
    $arbol = @(Obtener-ArbolTitan $Raiz)
    $origen = @($arbol | Where-Object { $_.ruta -ceq 'Manifiesto.json' -and -not $_.elemento.PSIsContainer })
    if ($origen.Count -ne 1 -or $origen[0].elemento.Length -gt 64MB) {
        throw 'Falta Manifiesto.json o supera el tamaño permitido.'
    }
    $documento = Get-Content -LiteralPath $origen[0].elemento.FullName -Raw -Encoding UTF8 -ErrorAction Stop |
        ConvertFrom-Json -ErrorAction Stop
    if ($null -eq $documento -or $null -eq $documento.PSObject.Properties['formato'] -or
        $null -eq $documento.PSObject.Properties['archivos'] -or $documento.formato -cne 'titan-completo/1' -or
        $documento.archivos -isnot [array] -or $documento.archivos.Count -eq 0) { throw 'Formato del manifiesto no válido.' }
    if ($null -eq $documento.PSObject.Properties['directorios'] -or $documento.directorios -isnot [array] -or
        $null -eq $documento.PSObject.Properties['excluidos'] -or $documento.excluidos -isnot [array]) {
        throw 'Faltan directorios o exclusiones del manifiesto.'
    }
    $dirs = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $todo = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($dato in $arbol) {
        [void]$todo.Add($dato.ruta)
        if ($dato.elemento.PSIsContainer) { [void]$dirs.Add($dato.ruta) }
    }
    foreach ($directorio in $documento.directorios) {
        if ($directorio -isnot [string]) { throw 'Directorio de manifiesto no válido.' }
        Confirmar-RutaRelativaTitan $directorio
        if (!$dirs.Remove($directorio)) { throw 'Falta un directorio o está duplicado.' }
    }
    if ($dirs.Count -ne 0) { throw 'Hay directorios no declarados.' }
    $omitidos = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($x in $documento.excluidos) {
        if ($null -eq $x -or @($x.PSObject.Properties).Count -ne 2 -or
            $null -eq $x.PSObject.Properties['ruta'] -or $null -eq $x.PSObject.Properties['tamano'] -or
            $x.ruta -isnot [string] -or $x.ruta -cnotmatch '^bmw/(?:EDIABAS|INPA|NFS|NCSEXPER)/' -or
            ($x.tamano -isnot [long] -and $x.tamano -isnot [int]) -or $x.tamano -lt 0) {
            throw 'Exclusión de manifiesto no válida.'
        }
        Confirmar-RutaRelativaTitan $x.ruta
        $dir=$x.ruta.Substring(0,$x.ruta.LastIndexOf('/'))
        if (!$omitidos.Add($x.ruta) -or $todo.Contains($x.ruta) -or $documento.directorios -cnotcontains $dir) {
            throw 'Una exclusión está duplicada, presente, o no conserva su carpeta.'
        }
    }
    $reales = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    foreach ($registro in $arbol) {
        if (-not $registro.elemento.PSIsContainer -and $registro.ruta -cne 'Manifiesto.json') {
            $reales.Add($registro.ruta,$registro.elemento)
        }
    }
    $vistas = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($ficha in $documento.archivos) {
        if ($null -eq $ficha -or @($ficha.PSObject.Properties).Count -ne 3 -or
            $null -eq $ficha.PSObject.Properties['ruta'] -or $null -eq $ficha.PSObject.Properties['sha256'] -or
            $null -eq $ficha.PSObject.Properties['tamano'] -or $ficha.ruta -isnot [string] -or
            ($ficha.tamano -isnot [long] -and $ficha.tamano -isnot [int]) -or $ficha.tamano -lt 0 -or
            $ficha.sha256 -isnot [string] -or $ficha.sha256 -notmatch '^[A-Fa-f0-9]{64}\z') {
            throw 'El manifiesto contiene una ficha inválida.'
        }
        Confirmar-RutaRelativaTitan $ficha.ruta
        if ($ficha.ruta -ieq 'Manifiesto.json' -or -not $vistas.Add($ficha.ruta)) {
            throw 'El manifiesto contiene una ruta duplicada o autorreferente.'
        }
        if (-not $reales.ContainsKey($ficha.ruta)) { throw "Falta un archivo indicado en el manifiesto: $($ficha.ruta)" }
        $archivo = $reales[$ficha.ruta]
        if ($archivo.Length -ne $ficha.tamano -or
            (Get-FileHash -LiteralPath $archivo.FullName -Algorithm SHA256 -ErrorAction Stop).Hash -ine $ficha.sha256) {
            throw "Tamaño o huella incorrectos: $($ficha.ruta)"
        }
        [void]$reales.Remove($ficha.ruta)
    }
    if ($reales.Count -ne 0) { throw 'Hay archivos que no figuran en el manifiesto.' }
}
