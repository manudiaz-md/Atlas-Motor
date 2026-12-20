'use strict';
const {join}=require('node:path').win32;
const {spawn}=require('node:child_process');
function launch(file,args){
 return new Promise(resolve=>{
  const child=spawn(file,args,{shell:false,stdio:'ignore',windowsHide:false});
  child.once('error',()=>resolve(false));
  const timer=setTimeout(()=>{child.unref();resolve(true)},1500);
  child.once('exit',code=>{clearTimeout(timer);resolve(code===0)});
 });
}
module.exports=async function open(url,start=launch,env=process.env,print=console.log){
 if(!/^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(url))throw Error('URL local obligatoria');
 for(const base of [env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA]){
  if(!base)continue;
  try{if(await start(join(base,'Google','Chrome','Application','chrome.exe'),[url]))return true}catch{}
 }
 try{if(await start(join(env.SystemRoot,'System32','rundll32.exe'),['url.dll,FileProtocolHandler',url]))return true}catch{}
 print('Abre esta dirección en el navegador y deja la consola abierta: '+url);
 return false;
};
