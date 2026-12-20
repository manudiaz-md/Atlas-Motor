const pins={
  "ncs": [
    "C:\\NCSEXPER\\BIN\\NCSEXPER.exe",
    "3b88b0ba54cc9190394d0c7910529547eb805389d234532cfa876f261ccc894c"
  ],
  "winkfp": [
    "C:\\EC-APPS\\NFS\\BIN\\winkfpt.exe",
    "d19106c4aca96aa9eb455ae3d457a16b460e2d3225578cbad3ff9fd0d52eca6b"
  ],
  "tool32": [
    "C:\\EDIABAS\\Bin\\Tool32.exe",
    "c1f7db786c5c2df16a17749fdd61756f68f30258a617bd3826f7b9f7cd7ccc3f"
  ]
};
const fs=require('node:fs'),path=require('node:path');
const running=new Map();
function valid(id){
 try{
 const [exe,sha]=pins[id];
 return fs.realpathSync.native(exe).toLowerCase()===exe.toLowerCase() &&
 require('node:crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex')===sha;
 }catch{return false}
}
module.exports=async id=>{
 if(id==='estado')return Object.fromEntries(Object.keys(pins).map(k=>[k,valid(k)]));
 if(!Object.hasOwn(pins,id)||!valid(id))throw Error('Archivo no verificado');
 if(running.has(id))return {message:'Ya abierta desde esta sesión.'};
 const [exe]=pins[id];
 return new Promise((resolve,reject)=>{
  const child=require('node:child_process').spawn(exe,[],{cwd:path.dirname(exe),shell:false,detached:true,stdio:'ignore'});
  running.set(id,child);
  child.once('error',e=>{running.delete(id);reject(e)});
  child.once('exit',()=>running.delete(id));
  child.once('spawn',()=>{child.unref();resolve({message:'Inicio solicitado. Comprueba la ventana.'})});
 });
};
