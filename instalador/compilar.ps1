# Compila en ESTE portátil el lanzador TITAN.exe y el instalador "Instalar TITAN <versión>.exe".
# Necesita Inno Setup 6 instalado una vez (gratuito, jrsoftware.org). No descarga nada.
# El instalador resultante contiene software de BMW: se guarda fuera del repositorio.
param(
  [string]$Salida = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Instalador TITAN'),
  [string]$Version = '6.0',
  [switch]$IncluirDatos
)
. (Join-Path $PSScriptRoot 'comun.ps1')
Exigir-Administrador
$raiz = (Resolve-Path -LiteralPath (Split-Path $PSScriptRoot -Parent)).Path.TrimEnd('\')
$Salida = [IO.Path]::GetFullPath($Salida).TrimEnd('\')
$trabajo = Join-Path $env:TEMP 'TITAN compilacion'

Paso 'Comprobaciones previas'
if ($Salida.StartsWith($raiz + '\', [StringComparison]::OrdinalIgnoreCase) -or $Salida -ieq $raiz) {
  Fallo 'El instalador no puede crearse dentro de la carpeta de TITÁN: contiene software de BMW y quedaría junto al repositorio.'
}
if ($Version -notmatch '^\d+\.\d+$') { Fallo 'La versión debe tener la forma 6.0.' }
$node = Join-Path $raiz 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $node) -or (Huella $node) -ne $HuellaNode) { Fallo 'runtime\node.exe falta o no coincide con la huella fijada.' }
$iscc = @(
  (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'),
  (Join-Path $env:ProgramFiles 'Inno Setup 6\ISCC.exe'),
  (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $iscc) { Fallo 'Falta Inno Setup 6. Instálalo una vez en este portátil (gratuito, jrsoftware.org) y repite.' }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { Fallo "Falta el compilador de .NET Framework 4 ($csc)." }
foreach ($r in 'C:\EDIABAS', 'C:\EC-APPS\INPA', 'C:\NCSEXPER', 'C:\EC-APPS\NFS') {
  if (Test-Path -LiteralPath $r) { Bien "$r encontrado." } else { Aviso "$r no existe: el instalador no lo incluirá." }
}
if (-not (Test-Path -LiteralPath 'C:\NCSEXPER\DATEN\E46')) { Aviso 'Faltan los datos de NCS del E46 (C:\NCSEXPER\DATEN\E46).' }
if (Test-Path -LiteralPath $trabajo) { Remove-Item -LiteralPath $trabajo -Recurse -Force }
New-Item -ItemType Directory -Force -Path $trabajo, $Salida | Out-Null

Paso 'Compilando el lanzador TITAN.exe'
$lanzador = Join-Path $trabajo 'TITAN.exe'
& $csc /nologo /target:winexe /optimize+ /codepage:65001 "/out:$lanzador" "/win32icon:$(Join-Path $raiz 'lanzador\titan.ico')" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll (Join-Path $raiz 'lanzador\TITAN.cs')
if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $lanzador)) { Fallo 'No se pudo compilar el lanzador.' }
$global:LASTEXITCODE = 0
Bien 'TITAN.exe listo.'

Paso 'Exportando el controlador FTDI de este portátil'
$ftdi = Join-Path $trabajo 'ftdi'
New-Item -ItemType Directory -Force -Path $ftdi | Out-Null
$drivers = @(Get-WindowsDriver -Online | Where-Object { $_.OriginalFileName -match '\\(ftdibus|ftdiport)\.inf$' })
if (-not $drivers.Count) { Aviso 'No se encontró el controlador FTDI. El instalador no lo incluirá; Windows suele instalarlo al enchufar el cable.' }
foreach ($d in $drivers) {
  & pnputil.exe /export-driver $d.Driver $ftdi | Out-Null
  if ($LASTEXITCODE) { Aviso "No se pudo exportar $($d.Driver)." } else { Bien "$([IO.Path]::GetFileName($d.OriginalFileName)) $($d.Version)" }
  $global:LASTEXITCODE = 0
}

Paso 'Pruebas de TITÁN'
Push-Location -LiteralPath $raiz
try { $salidaPruebas = & $node --test 'pruebas\' 2>&1 | Out-String } finally { Pop-Location }
$global:LASTEXITCODE = 0
if ($salidaPruebas -notmatch '# fail 0') { Write-Host $salidaPruebas; Fallo 'Hay pruebas con fallo. No se compila el instalador.' }
Bien ($salidaPruebas -split "`n" | Where-Object { $_ -match '^# pass' })

Paso 'Compilando el instalador (puede tardar varios minutos)'
$datos = if ($IncluirDatos) { '1' } else { '0' }
& $iscc /Qp "/DTitan=$raiz" "/DLanzador=$lanzador" "/DFtdi=$ftdi" "/DSalida=$Salida" "/DVersion=$Version" "/DDatos=$datos" (Join-Path $PSScriptRoot 'TITAN.iss')
if ($LASTEXITCODE) { Fallo "Inno Setup devolvió el código $LASTEXITCODE." }
$global:LASTEXITCODE = 0

Paso 'Huellas del instalador'
$archivos = @(Get-ChildItem -LiteralPath $Salida -File | Where-Object { $_.Name -like "Instalar TITAN $Version*" })
$lineas = $archivos | ForEach-Object { '{0}  {1}  {2:N0} bytes' -f (Huella $_.FullName), $_.Name, $_.Length }
[IO.File]::WriteAllLines((Join-Path $Salida "Huellas TITAN $Version.txt"), [string[]]$lineas, (New-Object Text.UTF8Encoding($false)))
$lineas | ForEach-Object { Bien $_ }
Remove-Item -LiteralPath $trabajo -Recurse -Force

Paso 'Listo'
Write-Host "   $Salida"
Write-Host "   Copia a un USB todos los archivos ""Instalar TITAN $Version"" (el .exe y, si los hay, los .bin) y el archivo de huellas."
Write-Host '   No lo subas a GitHub: contiene software de BMW.'
