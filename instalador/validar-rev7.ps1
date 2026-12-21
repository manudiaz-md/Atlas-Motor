# Ejecutar únicamente en un runner Windows desechable.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP) { throw 'Se requiere un runner de pruebas.' }
Set-Location (Split-Path $PSScriptRoot)
$base = Join-Path $env:RUNNER_TEMP 'TITAN-control'
$stage = Join-Path $base 'TITAN'
$out = Join-Path $env:RUNNER_TEMP 'TITAN-salida'
$dest = Join-Path $base 'Instalacion de prueba'
New-Item -ItemType Directory -Path $stage,$out | Out-Null
$cfg = (Get-Content escritorio/config.json -Raw | ConvertFrom-Json).node
$node = (Get-Command node.exe).Source
if ((Get-FileHash $node).Hash -ne $cfg.sha256) { throw 'Node no coincide con el verificado.' }
$iss = (Resolve-Path instalador/TITAN.iss).Path
foreach ($line in Get-Content $iss) {
    if ($line -notmatch '^Source: "\{#Staging\}\\([^"]+)"') { continue }
    $rel = $Matches[1]
    if ($rel -match '(^|\\)\.\.(\\|$)|:|^[\\/]') { throw 'Ruta no relativa' }
    $source = if ($rel -eq 'runtime\node.exe') { $node } else { Join-Path $PWD $rel }
    if (!(Test-Path -LiteralPath $source) -and $line.Contains('skipifsourcedoesntexist')) { continue }
    $file = Join-Path $stage $rel
    New-Item -ItemType Directory -Force -Path (Split-Path $file) | Out-Null
    Copy-Item -LiteralPath $source -Destination $file
}
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$cert = Get-AuthenticodeSignature $csc
if ($cert.Status -ne 'Valid' -or $cert.SignerCertificate.Subject -notmatch 'Microsoft') { throw 'Compilador sin verificar.' }
$launcher = Join-Path $stage 'TITAN.exe'
& $csc /nologo /target:winexe /codepage:65001 "/out:$launcher" /win32icon:lanzador\titan.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll lanzador\TITAN.cs
if ($LASTEXITCODE) { throw 'Falló la compilación del lanzador.' }
function Test-TitanPackage($dir) {
    $app = Join-Path $dir 'TITAN.exe'
    if ((Start-Process $app -ArgumentList '--verificar' -Wait -PassThru).ExitCode) { throw 'Autocomprobación fallida.' }
    if ((Get-FileHash "$dir\runtime\node.exe").Hash -ne $cfg.sha256) { throw 'Runtime incorrecto' }
    & "$dir\runtime\node.exe" "$PSScriptRoot\prueba-paquete.cjs" $dir
    if ($LASTEXITCODE) { throw 'Falló la prueba del taller instalado.' }
}
Test-TitanPackage $stage
$zip = Join-Path $out 'TITAN-PC-Rev8-portable.zip'
& "$env:WINDIR\System32\tar.exe" -a -cf $zip -C $base TITAN
if ($LASTEXITCODE) { throw 'No se pudo crear el ZIP.' }
$iscc = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Inno Setup 6\ISCC.exe'
if (!(Test-Path $iscc)) {
    choco install innosetup --yes --no-progress
    if ($LASTEXITCODE) { throw 'Falta Inno Setup.' }
}
& $iscc /Qp "/DStaging=$stage" "/DLauncher=$launcher" "/DOutput=$out" $iss
if ($LASTEXITCODE) { throw 'Falló la compilación del instalador.' }
$setup = (Get-ChildItem "$out\*.exe").FullName
$install = Start-Process $setup -Wait -PassThru -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="' + $dest + '"'))
if ($install.ExitCode) { throw "Error de instalación $($install.ExitCode)" }
Test-TitanPackage $dest
& "$dest\runtime\node.exe" "$PSScriptRoot\interfaz-windows.cjs" $dest
if ($LASTEXITCODE) { throw 'Falló la prueba de interfaz.' }
foreach ($file in Get-ChildItem $stage -File -Recurse) {
    $rel = [IO.Path]::GetRelativePath($stage,$file.FullName)
    if ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash (Join-Path $dest $rel)).Hash) { throw "Diferencia en $rel" }
}
$uninstall = Start-Process "$dest\unins000.exe" -Wait -PassThru -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
if ($uninstall.ExitCode -or (Test-Path "$dest\TITAN.exe")) { throw 'Error de desinstalación.' }
Get-ChildItem $out -File | ForEach-Object { (Get-FileHash $_.FullName).Hash + '  ' + $_.Name } | Set-Content "$out\SHA256.txt" -Encoding ascii
Get-Content "$out\SHA256.txt"
