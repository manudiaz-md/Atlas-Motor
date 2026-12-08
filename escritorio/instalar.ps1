$ErrorActionPreference = 'Stop'
try {
    if (-not [Environment]::Is64BitOperatingSystem -or ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') -or ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64')) {
        throw 'Esta entrega es para Windows x64.'
    }
    $source = Split-Path -Parent $PSScriptRoot
    $base = Join-Path $env:LOCALAPPDATA 'TITAN'
    $runtime = Join-Path $base 'Node-22.23.5'
    $node = Join-Path $runtime 'node.exe'
    $hash = '247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a'
    $app = Join-Path $base 'Escritorio-0.6.5-integracion'
    $stage = $app + '-' + [Guid]::NewGuid().ToString('N')
    New-Item -ItemType Directory -Force -Path $runtime | Out-Null
    if (Test-Path -LiteralPath $node) {
        if ((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ne $hash) { throw 'El componente Node existente no coincide con la huella oficial.' }
    } else {
        Write-Host 'Descargando el componente oficial de TITAN...'
        $tmp = Join-Path $runtime ('node-' + [Guid]::NewGuid().ToString('N') + '.tmp')
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/v22.23.5/win-x64/node.exe' -TimeoutSec 120 -OutFile $tmp
            if ((Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash -ne $hash) { throw 'La descarga no coincide con la huella oficial; no se ejecutara.' }
            [IO.File]::Move($tmp,$node)
        } finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force } }
    }
    New-Item -ItemType Directory -Path $stage | Out-Null
    Get-ChildItem -LiteralPath $source -Force | Where-Object { $_.Name -notin @('.github','pruebas','Instalar TITAN.cmd') } | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $stage -Recurse -Force
    }
    $entry = Join-Path $stage 'escritorio\titan.cjs'
    if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) { throw 'Faltan archivos: extrae todo el ZIP antes de instalar.' }
    $launch = Join-Path $stage 'escritorio\abrir.ps1'
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    if (-not $desktop) { throw 'Windows no devolvio la carpeta Escritorio.' }
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut((Join-Path $desktop 'TITAN.lnk'))
    $link.TargetPath = Join-Path $PSHOME 'powershell.exe'
    $link.Arguments = '-NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $launch + '"'
    $link.WorkingDirectory = $stage
    $link.Description = 'TITAN 0.6.5 - herramientas locales BMW E46'
    $link.IconLocation = $node + ',0'
    $link.Save()
    Write-Host 'TITAN instalado para tu usuario. Se ha creado un acceso directo en el Escritorio.'
    & $launch
    exit 0
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
