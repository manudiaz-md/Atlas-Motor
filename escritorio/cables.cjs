const { obd } = require('./config.cjs');
const run = require('node:util').promisify(require('node:child_process').execFile);
let current;
async function read() {
  const script =
    "$ErrorActionPreference='Stop';$all=Get-CimInstance Win32_PnPEntity | Where-Object Present;$pa=$all | Where-Object PNPDeviceID -like 'USB\\VID_0333&PID_0137*' | Select-Object -First 1;$ftdi=@($all | Where-Object {$_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS'} | ForEach-Object { if($_.Name -match '\\((COM[1-9][0-9]{0,2})\\)'){ @{puerto=$Matches[1];codigo=$_.ConfigManagerErrorCode} }});$k=$all | Where-Object {$_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS' -and $_.Name -match ('\\('+[regex]::Escape($env:TITAN_OBD_PORT)+'\\)')} | Select-Object -First 1;@{pa=$pa.ConfigManagerErrorCode;service=$pa.Service;k=$k.ConfigManagerErrorCode;idK=$k.PNPDeviceID;ftdi=$ftdi;bmwAbiertos=[bool](Get-Process -Name INPALOAD,Tool32,NCSEXPER,WinKFP -ErrorAction SilentlyContinue)}|ConvertTo-Json -Depth 3 -Compress";
  const { stdout } = await run(
    'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 14000, env: { ...process.env, TITAN_OBD_PORT: obd.puerto } },
  );
  return JSON.parse(stdout);
}
module.exports = () => current ?? (current = read().finally(() => (current = null)));
