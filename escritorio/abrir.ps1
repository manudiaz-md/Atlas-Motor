$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'TITAN'
$node = Join-Path $base 'Node-22.23.5\node.exe'
$entry = Join-Path $PSScriptRoot 'titan.cjs'
if ((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ne '247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a') {
    throw 'La huella del componente local de TITAN no coincide.'
}
Start-Process -FilePath $node -ArgumentList ('"' + $entry + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
