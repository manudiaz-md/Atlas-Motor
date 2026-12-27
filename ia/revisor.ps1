# Solo en la cuenta privada del revisor de Windows. Sin secretos por argumento o consola.
param(
  [Parameter(Mandatory)][ValidateSet('crear','revocar','consultar','aceptada','rechazada')][string]$Accion,
  [Parameter(Mandatory)][string]$Directorio,
  [ValidateRange(1,65535)][int]$Puerto,
  [string]$Motivo
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$raiz = (Get-Item -LiteralPath $Directorio).FullName
$huella = Join-Path $raiz 'revisor.sha256'
$caja = Join-Path $raiz 'revisor.dpapi'
$dp = [Security.Cryptography.ProtectedData]
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
function ConvertirHex([byte[]]$Bytes) {
  [BitConverter]::ToString($Bytes).Replace('-','').ToLowerInvariant()
}
if ($Accion -eq 'revocar') {
  [IO.File]::Delete($huella)
  [IO.File]::Delete($caja)
  return
}
if ($Accion -eq 'crear') {
  if ((Test-Path -LiteralPath $huella) -or (Test-Path -LiteralPath $caja)) { throw 'Ya existe un revisor' }
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $hash = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::ASCII.GetBytes((ConvertirHex $bytes)))
  [IO.File]::WriteAllBytes($caja,$dp::Protect($bytes,$null,$scope))
  [IO.File]::WriteAllText($huella,(ConvertirHex $hash))
  return
}
if (!$Puerto) { throw 'Falta el puerto local' }
$payload = @{}
if ($Accion -ne 'consultar') {
  $payload.decision = @{estado=$Accion;motivo=$Motivo}
}
Add-Type -AssemblyName System.Net.Http
$handler = [Net.Http.HttpClientHandler]::new()
$handler.UseProxy = $false
$handler.AllowAutoRedirect = $false
$client = [Net.Http.HttpClient]::new($handler)
try {
  $raw = $dp::Unprotect([IO.File]::ReadAllBytes($caja),$null,$scope)
  $client.DefaultRequestHeaders.Authorization = [Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',(ConvertirHex $raw))
  $content = [Net.Http.StringContent]::new(($payload | ConvertTo-Json),[Text.Encoding]::UTF8,'application/json')
  $reply = $client.PostAsync("http://127.0.0.1:$Puerto/relevos/revision",$content).GetAwaiter().GetResult()
  if (!$reply.IsSuccessStatusCode) { throw 'Revision denegada o no disponible' }
  $reply.Content.ReadAsStringAsync().GetAwaiter().GetResult()
} finally { $client.Dispose() }
