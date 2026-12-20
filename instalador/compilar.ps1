# Compila en ESTE portátil el lanzador TITAN.exe y el instalador "Instalar TITAN <versión>.exe".
# Necesita Inno Setup 6 instalado una vez (gratuito, jrsoftware.org). No descarga nada.
# El instalador resultante contiene software de BMW: se guarda fuera del repositorio.
param(
  [string]$Salida = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Instalador TITAN'),
  [string]$Version = '6.0',
  [switch]$IncluirDatos,
  [switch]$SinControlador
)
. (Join-Path $PSScriptRoot 'comun.ps1')
if (-not $SinControlador) {
  try { Exigir-Administrador } catch {
    Fallo 'Para exportar FTDI, abre PowerShell como administrador de forma explícita. Para compilar sin elevar, usa -SinControlador.'
  }
}
$raiz = (Resolve-Path -LiteralPath (Split-Path $PSScriptRoot -Parent)).Path.TrimEnd('\')
$Salida = [IO.Path]::GetFullPath($Salida).TrimEnd('\')

function Verificar-SinEnlaces([string]$Ruta) {
  while ($Ruta) {
    $item = Get-Item -LiteralPath $Ruta -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { Fallo "No se admiten rutas con enlaces o uniones: $Ruta" }
    $Ruta = [IO.Path]::GetDirectoryName($Ruta)
  }
}

function Preparar-Fuentes([string]$Destino) {
  # Git enumera las fuentes versionadas de esta copia; se empaqueta su contenido
  # actual, no se hace checkout ni se incluyen archivos locales desconocidos.
  $git = (Get-Command git.exe -CommandType Application).Source
  $inicio = New-Object Diagnostics.ProcessStartInfo
  $inicio.FileName = $git
  $inicio.Arguments = 'ls-files --cached -z'
  $inicio.WorkingDirectory = $raiz
  $inicio.UseShellExecute = $false
  $inicio.RedirectStandardOutput = $true
  $inicio.StandardOutputEncoding = [Text.Encoding]::UTF8
  $proceso = [Diagnostics.Process]::Start($inicio)
  try {
    $bruto = $proceso.StandardOutput.ReadToEnd()
    $proceso.WaitForExit()
    if ($proceso.ExitCode -ne 0 -or -not $bruto) { Fallo 'No se pudo determinar qué fuentes pertenecen a esta copia de TITÁN.' }
  } finally { $proceso.Dispose() }
  $rutas = @($bruto -split [char]0 | Where-Object { $_ -and $_ -notmatch '^(\.github|capturas|copias|pruebas de banco|Instalador TITAN|bmw|controladores|datos)/' -and $_ -notmatch '(^|/)(\.env(?:\..*)?|[^/]+\.token|registro[^/]*\.(jsonl|txt))$' })
  foreach ($rel in ($rutas + 'runtime/node.exe' | Sort-Object -Unique)) {
    $archivo = [IO.Path]::GetFullPath((Join-Path $raiz $rel))
    $copia = [IO.Path]::GetFullPath((Join-Path $Destino $rel))
    if (-not $archivo.StartsWith($raiz + '\', [StringComparison]::OrdinalIgnoreCase) -or
        -not $copia.StartsWith($Destino + '\', [StringComparison]::OrdinalIgnoreCase)) { Fallo "Ruta de paquete no permitida: $rel" }
    Verificar-SinEnlaces $archivo
    [void][IO.Directory]::CreateDirectory(([IO.Path]::GetDirectoryName($copia)))
    [IO.File]::Copy($archivo, $copia, $false)
  }
}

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
$temporal = (Resolve-Path -LiteralPath $env:TEMP).Path.TrimEnd('\')
Verificar-SinEnlaces $temporal
$nombreTrabajo = 'TITAN compilacion ' + [Guid]::NewGuid().ToString('N')
$trabajo = [IO.Path]::GetFullPath((Join-Path $temporal $nombreTrabajo))
if (([IO.Path]::GetDirectoryName($trabajo)) -ine $temporal) { Fallo 'Ruta temporal inesperada.' }
New-Item -ItemType Directory -Path $trabajo | Out-Null
try {
New-Item -ItemType Directory -Force -Path $Salida | Out-Null

Paso 'Compilando el lanzador TITAN.exe'
$lanzador = Join-Path $trabajo 'TITAN.exe'
& $csc /nologo /target:winexe /optimize+ /codepage:65001 "/out:$lanzador" "/win32icon:$(Join-Path $raiz 'lanzador\titan.ico')" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll (Join-Path $raiz 'lanzador\TITAN.cs')
if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $lanzador)) { Fallo 'No se pudo compilar el lanzador.' }
$global:LASTEXITCODE = 0
Bien 'TITAN.exe listo.'

$ftdi = Join-Path $trabajo 'ftdi'
$conControlador = '0'
if ($SinControlador) {
  Aviso 'Paquete sin controlador FTDI: no se consulta ni se exporta el almacén de controladores.'
} else {
  Paso 'Exportando el controlador FTDI de este portátil'
  New-Item -ItemType Directory -Path $ftdi | Out-Null
  $drivers = @(Get-WindowsDriver -Online | Where-Object { $_.OriginalFileName -match '\\(ftdibus|ftdiport)\.inf$' })
  foreach ($d in $drivers) {
    & pnputil.exe /export-driver $d.Driver $ftdi | Out-Null
    if ($LASTEXITCODE) { Aviso "No se pudo exportar $($d.Driver)." } else { Bien "$([IO.Path]::GetFileName($d.OriginalFileName)) $($d.Version)" }
    $global:LASTEXITCODE = 0
  }
  if (Get-ChildItem -LiteralPath $ftdi -Recurse -File -Filter '*.inf') { $conControlador = '1' }
  else { Aviso 'No se encontró un controlador FTDI exportado. El instalador no lo incluirá.' }
}

Paso 'Pruebas de TITÁN'
Push-Location -LiteralPath $raiz
try { $salidaPruebas = & $node --test 'pruebas\' 2>&1 | Out-String } finally { Pop-Location }
$global:LASTEXITCODE = 0
if ($salidaPruebas -notmatch '# fail 0') { Write-Host $salidaPruebas; Fallo 'Hay pruebas con fallo. No se compila el instalador.' }
Bien ($salidaPruebas -split "`n" | Where-Object { $_ -match '^# pass' })

Paso 'Compilando el instalador (puede tardar varios minutos)'
$datos = if ($IncluirDatos) { '1' } else { '0' }
$fuentes = Join-Path $trabajo 'TITAN'
Preparar-Fuentes $fuentes
& $iscc /Qp "/DTitan=$fuentes" "/DRepositorio=$raiz" "/DLanzador=$lanzador" "/DFtdi=$ftdi" "/DConControlador=$conControlador" "/DSalida=$Salida" "/DVersion=$Version" "/DDatos=$datos" (Join-Path $PSScriptRoot 'TITAN.iss')
if ($LASTEXITCODE) { Fallo "Inno Setup devolvió el código $LASTEXITCODE." }
$global:LASTEXITCODE = 0

Paso 'Huellas del instalador'
$archivos = @(Get-ChildItem -LiteralPath $Salida -File | Where-Object { $_.Name -like "Instalar TITAN $Version*" })
$lineas = $archivos | ForEach-Object { '{0}  {1}  {2:N0} bytes' -f (Huella $_.FullName), $_.Name, $_.Length }
[IO.File]::WriteAllLines((Join-Path $Salida "Huellas TITAN $Version.txt"), [string[]]$lineas, (New-Object Text.UTF8Encoding($false)))
$lineas | ForEach-Object { Bien $_ }
} finally {
  Verificar-SinEnlaces $trabajo
  if (([IO.Path]::GetDirectoryName($trabajo)) -ine $temporal -or
      ([IO.Path]::GetFileName($trabajo)) -cne $nombreTrabajo -or
      (Get-ChildItem -LiteralPath $trabajo -Force -Recurse | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1)) {
    Aviso "No se limpia la carpeta temporal por seguridad: $trabajo"
  } else {
    Remove-Item -LiteralPath $trabajo -Recurse -Force
  }
}

Paso 'Listo'
Write-Host "   $Salida"
Write-Host "   Copia a un USB todos los archivos ""Instalar TITAN $Version"" (el .exe y, si los hay, los .bin) y el archivo de huellas."
Write-Host '   No lo subas a GitHub: contiene software de BMW.'
