"use strict";
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const { execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
const { promisify } = require("node:util");
const run = promisify(execFile);
const spec = Object.freeze({
  url:"https://github.com/uholeschak/ediabaslib/releases/download/binaries_20260607/Binaries-20260607.zip",
  size:90104957,
  sha:"79800aa79c172933f74eda7b618d6e63fb6768238ab6e31437aab372aba278f4",
  prg:"MS430DS0.PRG",
});
const portOK = v => typeof v==="string" && /^COM[1-9]\d{0,3}$/.test(v);
function argsFor(port, prg, report) {
  if(!portOK(port))throw Error("Elige un puerto COM de la lista.");
  return ["--ifh=STD:OBD","-p",port,"-s",prg,"-o",report,"-j","IDENT"];
}
function parse(text) {
  if(typeof text!=="string"||text.length>262144)throw Error("La respuesta de diagnóstico no es válida.");
  if(/^(?:Error occured:|Job execution failed:|ResolveSgbdFile failed:)/im.test(text))
    throw Error("No se pudo completar la lectura con EDIABAS. No se ha confirmado el estado de la centralita.");
  let started=false, row;
  const rows=[];
  for(const line of text.split(/\r?\n/)){
    const job=/^JOB:\s*(\S+)\s*$/i.exec(line);
    if(job){
      if(started||job[1].toUpperCase()!=="IDENT")throw Error("La respuesta no corresponde a una única consulta de identificación.");
      started=true;
      continue;
    }
    const set=/^DATASET:\s*\d+\s*$/.test(line);
    if(set&&started){row=new Map();rows.push(row);continue;}
    const field=/^([A-Z][A-Z_0-9]{0,50}):\s*(.*)$/i.exec(line);
    if(field&&row){
      const k=field[1].toUpperCase();
      if(row.has(k))throw Error("La centralita devolvió campos de identificación duplicados.");
      row.set(k,field[2].trim().slice(0,320));
    }
  }
  const states=rows.filter(x=>x.has("JOB_STATUS")).map(x=>x.get("JOB_STATUS"));
  const notConfirmed=()=>Error("Identificación no confirmada: respuesta incompleta o no válida de la centralita.");
  if(!started||!states.length||states.some(x=>x.toUpperCase()!=="OKAY"))throw notConfirmed();
  const identityKeys=["VARIANTE","FAMILIE","BMW_NR","BMW_TEILENUMMER","HW_NR","SW_NR","HARDWARE_NR","SOFTWARE_NR","ZUSB","ZB_NR","CODIERINDEX","DIAGNOSEINDEX","IDENT_NR"];
  const identificacion={};
  for(const k of identityKeys){
    const vals=[...new Set(rows.map(r=>r.get(k)).filter(Boolean))];
    if(vals.length>1)throw notConfirmed();
    if(vals.length)identificacion[k]=vals[0];
  }
  const refKeys=["BMW_NR","BMW_TEILENUMMER","HW_NR","SW_NR","HARDWARE_NR","SOFTWARE_NR","ZUSB","ZB_NR","IDENT_NR"];
  function usable(v){
    if (!v) return false;
    const raw=v.replace(/^(?:B|C|W|I|D|L):\s*/i,"").split(/\s+/)[0];
    return /[0-9]/.test(raw)&&!/^0+$/.test(raw);
  }
  if(!refKeys.some(k=>usable(identificacion[k])))throw notConfirmed();
  return {identificacion,escrituraPermitida:false};
}
async function archive(data) {
  const zip=path.join(data,"EdiabasLib-20260607.zip");
  try{
    const s=await fsp.lstat(zip);
    if(!s.isFile()||s.size!==spec.size||createHash("sha256").update(await fsp.readFile(zip)).digest("hex")!==spec.sha)
      throw Error("La copia local de EdiabasLib no coincide con la publicación oficial.");
    return zip;
  }catch(e){if(e.code!=="ENOENT")throw e;}
  let res;
  try{res=await fetch(spec.url,{signal:AbortSignal.timeout(180000)});}
  catch{throw Error("No se pudo descargar el motor de diagnóstico oficial.");}
  if(!res.ok||!res.body)throw Error("No se pudo descargar el motor de diagnóstico oficial.");
  const scratch=await fsp.mkdtemp(path.join(data,"Ediabas-descarga-"));
  const file=path.join(scratch,"motor.zip");
  const sum=createHash("sha256");let size=0;
  try{
    const fd=await fsp.open(file,"wx",0o600);
    try{for await(const chunk of res.body){size+=chunk.length;if(size>spec.size)throw Error("El tamaño del motor descargado no coincide.");sum.update(chunk);await fd.writeFile(chunk);}}
    finally{await fd.close();}
    if(size!==spec.size||sum.digest("hex")!==spec.sha)throw Error("La descarga no supera la comprobación SHA-256.");
    await fsp.copyFile(file,zip,fs.constants.COPYFILE_EXCL);
    return zip;
  }finally{await fsp.rm(scratch,{recursive:true,force:true});}
}
async function findPrg(systemDrive=process.env.SystemDrive||"C:") {
  const dir=path.join(systemDrive+"\\","EDIABAS","ECU");
  const file=path.join(dir,spec.prg);
  try{
    const s=await fsp.lstat(file);
    if(s.isFile()&&s.size>=1024&&s.size<=8*1024**2)return file;
  }catch(e){if(e.code!=="ENOENT")throw e;}
  return null;
}
async function identificar(port,data, options={}) {
  if((options.platform||process.platform)!=="win32")throw Error("La lectura de la centralita requiere Windows.");
  if(!portOK(port))throw Error("Elige un puerto COM de la lista.");
  if(!(await options.listPorts()).ports.includes(port))throw Error("El puerto no aparece en Windows. Comprueba el cable y vuelve a detectar.");
  const prg=await (options.findPrg||findPrg)();
  if(!prg)throw Error("No se encuentra el archivo de diagnóstico BMW MS430DS0.PRG en EDIABAS > ECU. No hace falta un BIN, pero sí ese archivo de tu instalación autorizada.");
  const invoke=options.run||run;
  await fsp.mkdir(data,{recursive:true,mode:0o700});
  const temp=await fsp.mkdtemp(path.join(data,"TITAN-Diagnostico-"));
  try{
    const zip=await (options.archive||archive)(data);
    const tar=path.join(process.env.SystemRoot||"C:\\Windows","System32","tar.exe");
    const exe=path.join(temp,"EdiabasTest","EdiabasTest.exe");
    // Authenticated archive, restricted directory, no user-controlled extraction arguments.
    await invoke(tar,["-xf",zip,"-C",temp,"EdiabasTest/"],{windowsHide:true,timeout:60000,maxBuffer:16384});
    const report=path.join(temp,"respuesta.txt");
    await invoke(exe,argsFor(port,prg,report),{cwd:path.dirname(exe),windowsHide:true,timeout:45000,maxBuffer:262144});
    const s=await fsp.lstat(report);
    if(!s.isFile()||s.size>262144)throw Error("Respuesta de diagnóstico no válida.");
    const result=parse(new TextDecoder("windows-1252").decode(await fsp.readFile(report)));
    return {...result,puerto:port,fecha:new Date().toISOString(),fuente:"EdiabasLib · MS430DS0",voltajeDme:null};
  }catch(e){
    if(e.killed||e.code==="ETIMEDOUT")throw Error("La lectura no respondió a tiempo. No se ha confirmado el estado del BMW.");
    if(typeof e.code==="number"||e.code==="ENOENT")throw Error("El motor de diagnóstico no terminó correctamente. Comprueba .NET Framework 4.8, el cable y que el puerto no esté ocupado.");
    throw e;
  }finally{
    await fsp.rm(temp,{recursive:true,force:true}).catch(()=>{});
  }
}
module.exports={argsFor,parse,identificar};
