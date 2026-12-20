const run=require('node:util').promisify(require('node:child_process').execFile);
let current;
async function read(){
 const script="$ErrorActionPreference='Stop';$all=Get-CimInstance Win32_PnPEntity | Where-Object Present;$pa=$all | Where-Object PNPDeviceID -like 'USB\\VID_0333&PID_0137*' | Select-Object -First 1;$k=$all | Where-Object {$_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS' -and $_.Name -match '\\(COM1\\)'} | Select-Object -First 1;@{pa=$pa.ConfigManagerErrorCode;service=$pa.Service;k=$k.ConfigManagerErrorCode}|ConvertTo-Json -Compress";
 const {stdout}=await run('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:14000});
 return JSON.parse(stdout);
}
module.exports=()=>current??(current=read().finally(()=>current=null));
