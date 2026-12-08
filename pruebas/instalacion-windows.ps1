param([string]$Modo = 'Preparar', [string]$Raiz = '', [string]$Paquete = '')
$ErrorActionPreference = 'Stop'

if ($Modo -eq 'Usuario') {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($id)
    if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'La prueba no puede ser de administrador.' }
    if ($env:USERNAME -notlike 'TitanCI*') { throw 'La prueba requiere el usuario estandar temporal.' }
    $base = Join-Path $env:LOCALAPPDATA 'TITAN'
    if (Test-Path -LiteralPath $base) { throw 'La instalacion no esta limpia.' }
    $cmd = Join-Path $Raiz 'TITAN Windows\Instalar TITAN.cmd'
    & $cmd
    if ($LASTEXITCODE -ne 0) { throw "El instalador termino con $LASTEXITCODE" }
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    if (-not (Test-Path -LiteralPath (Join-Path $desktop 'TITAN.lnk') -PathType Leaf)) { throw 'Falta el acceso directo.' }
    if (Get-ChildItem -LiteralPath $base -Recurse -Force | Where-Object Name -In @('.git','node_modules')) { throw 'Se instalaron archivos excluidos.' }
    $stages = @(Get-ChildItem -LiteralPath $base -Directory -Filter 'Escritorio-*')
    if ($stages.Count -ne 1) { throw 'La carpeta instalada no es la esperada.' }
    $stage = $stages[0].FullName
    if (-not (Test-Path -LiteralPath (Join-Path $stage 'escritorio\titan.cjs') -PathType Leaf)) { throw 'No se instalo el motor.' }
    $entry = Join-Path $Raiz 'perfil.txt'
    [IO.File]::WriteAllText($entry,$base)
    exit 0
}

if (-not [Environment]::Is64BitOperatingSystem) { throw 'El runner no es Windows x64.' }
$name = 'TitanCI' + ([Guid]::NewGuid().ToString('N').Substring(0,8))
$p = ConvertTo-SecureString (([Guid]::NewGuid().ToString('N')) + 'aA7!') -AsPlainText -Force
$stage = Join-Path $env:PUBLIC $name
New-Item -ItemType Directory -Path $stage | Out-Null
$user = New-LocalUser -Name $name -Password $p
$sid = $user.SID.Value
try {
    & icacls.exe $stage /grant ("${name}:(OI)(CI)M") | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la carpeta de la prueba.' }
    Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $stage 'prueba.ps1')
    if (-not $Paquete -or -not (Test-Path -LiteralPath $Paquete -PathType Leaf)) { throw 'Falta el ZIP generado por el workflow.' }
    $hashAntes = (Get-FileHash -LiteralPath $Paquete -Algorithm SHA256).Hash
    Expand-Archive -LiteralPath $Paquete -DestinationPath $stage
    $cred = [pscredential]::new("$env:COMPUTERNAME\$name",$p)
    $prefix = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + (Join-Path $stage 'prueba.ps1') + '" -Modo Usuario -Raiz "' + $stage + '"'
    $out = Join-Path $stage 'salida.txt'
    $err = Join-Path $stage 'error.txt'
    $child = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $prefix -Credential $cred -LoadUserProfile -WorkingDirectory $stage -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
    if (-not $child.WaitForExit(240000)) { Stop-Process -Id $child.Id -Force; throw 'La instalacion de prueba agoto el tiempo.' }
    if (Test-Path -LiteralPath $out) { Get-Content -LiteralPath $out }
    $ready = Join-Path $stage 'perfil.txt'
    if ((-not (Test-Path -LiteralPath $ready -PathType Leaf)) -or ($null -ne $child.ExitCode -and $child.ExitCode -ne 0)) {
        if (Test-Path -LiteralPath $err) { Get-Content -LiteralPath $err }
        throw "El usuario estandar no confirmo la instalacion: $($child.ExitCode)"
    }
    $installed = [IO.File]::ReadAllText($ready)
    $app = $null
    for ($i=0; $i -lt 30 -and -not $app; $i++) {
        $app = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($installed,[StringComparison]::OrdinalIgnoreCase) } | Select-Object -First 1
        if (-not $app) { Start-Sleep -Seconds 1 }
    }
    if (-not $app) { throw 'No se inicio el proceso instalado.' }
    $owned = Invoke-CimMethod -InputObject $app -MethodName GetOwnerSid
    if ($owned.Sid -ne $sid) { throw 'El motor no corrio bajo el usuario estandar.' }
    $socket = Get-NetTCPConnection -OwningProcess $app.ProcessId -State Listen | Select-Object -First 1
    if ($socket.LocalAddress -ne '127.0.0.1') { throw 'El motor no escucha exclusivamente en loopback.' }
    $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$($socket.LocalPort)/"
    if ($response.StatusCode -ne 200 -or $response.Content -notmatch 'desktop-diag-com') { throw 'No aparece la interfaz instalada.' }
    if ((Get-FileHash -LiteralPath $Paquete -Algorithm SHA256).Hash -ne $hashAntes) { throw 'El ZIP cambio durante la prueba.' }
    Write-Host ('ZIP instalado SHA-256: ' + $hashAntes.ToLowerInvariant())
    Write-Host 'Windows x64: ZIP, instalacion sin admin, acceso directo y servidor local verificados. No se conecto hardware.'
} finally {
    if ($app) { Stop-Process -Id $app.ProcessId -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    Remove-LocalUser -Name $name -ErrorAction SilentlyContinue
}
