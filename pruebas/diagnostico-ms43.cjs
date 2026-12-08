"use strict";
const {test}=require("node:test");
const a=require("node:assert/strict");
const d=require("../escritorio/diagnostico.cjs");
const fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path");
const {start}=require("../escritorio/titan.cjs");
const ident="API Version: 7.6.0\nJOB: IDENT\nVariant: MS430DS0\nDATASET: 0\nVARIANTE: MS430DS0\nDATASET: 1\nJOB_STATUS: OKAY\nBMW_NR: 1234567\nVIN: NO MOSTRAR\n";
test("interpreta identidad, sin devolver VIN ni autorizar escritura",()=>{
  const r=d.parse(ident);
  a.equal(r.identificacion.BMW_NR,"1234567");a.equal(r.escrituraPermitida,false);
  a.equal(r.identificacion.VIN,undefined);a.equal(r.averias,undefined);
});
test("rechaza respuestas parciales, contradictorias y distintas de IDENT",()=>{
  for(const s of ["",ident.replace("OKAY","ERROR"),ident.replace("BMW_NR: 1234567","BMW_NR: W: 0 0x0000"),
    ident.replace("BMW_NR: 1234567",""),ident+"\nJOB: FS_LESEN\nDATASET: 0\n",ident+"\nDATASET: 2\nBMW_NR: 7654321\n",
    ident+"\nError occured: 0x1\n"])a.throws(()=>d.parse(s));
});
test("solo permite IDENT y un COM válido",()=>{
  const args=d.argsFor("COM10","prg","out");
  a.deepEqual(args,["--ifh=STD:OBD","-p","COM10","-s","prg","-o","out","-j","IDENT"]);
  a.throws(()=>d.argsFor("COM3 -j FS_LOESCHEN","prg","out"));
});
test("motor simulado: verifica COM y PRG antes de ejecutar, limpia el temporal",async(t)=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"titan-ident-"));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  let calls=[];
  const opts={platform:"win32",listPorts:async()=>({ports:["COM3"]}),findPrg:async()=>"C:\\EDIABAS\\ECU\\MS430DS0.PRG",archive:async()=>"<copia verificada>",
    run:async(cmd,args)=>{calls.push([cmd,args]);if(args.includes("IDENT"))await fs.writeFile(args[args.indexOf("-o")+1],Buffer.from(ident,"latin1"));}};
  await a.rejects(d.identificar("COM2",root,opts),/no aparece/);
  await a.rejects(d.identificar("COM3",root,{...opts,findPrg:async()=>null}),/MS430DS0/);
  a.equal(calls.length,0);
  const x=await d.identificar("COM3",root,opts);a.equal(x.identificacion.BMW_NR,"1234567");a.equal(x.voltajeDme,null);
  a.equal(calls.length,2);a.deepEqual(await fs.readdir(root),[]);
});
test("API local: solo identifica; no existe el endpoint de diagnóstico combinado ni de escritura",async(t)=>{
  const {server,url}=await start(os.tmpdir(),{identify:async p=>({puerto:p,...d.parse(ident)})});
  t.after(()=>{server.closeAllConnections();server.close();});
  const html=await (await fetch(url)).text(),key=html.match(/name="titan-session" content="([a-f0-9]{64})"/)[1];
  a.match(html,/Identificar centralita MS43/);a.doesNotMatch(html,/Leer centralita MS43/);
  const headers={Origin:new URL(url).origin,"X-Titan-Session":key,"Content-Type":"text/plain"};
  const request=(endpoint,body="COM3")=>fetch(url+"api/"+endpoint,{method:"POST",headers,body});
  const r=await request("identificar");a.equal(r.status,200);a.equal((await r.json()).identificacion.BMW_NR,"1234567");
  a.equal((await request("identificar","COM3;X")).status,400);
  for(const op of ["diagnostico","averias","borrar","grabar"])a.equal((await request(op)).status,404);
});
