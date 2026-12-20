const assert=require("node:assert/strict"),{test}=require("node:test");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {doCompare,checkPair,hash,verdict}=require("../herramientas/emular.cjs");
const {interpretarEvidencia}=require("../paginas/prevuelo.js");
const mock={formato:"titan-emulacion/1",emulador:"MS43_EMULATOR",version:"0.2.0",modo:"raw",escenario:"warm-start",
 huellaOriginal:"a".repeat(64),huellaCandidato:"b".repeat(64),codigo:0,informe:"a".repeat(64)+" "+"b".repeat(64),seguridadFisica:"No evaluada",escrituraPermitida:false};
const h=[mock.huellaOriginal,mock.huellaCandidato];
test("distingue un resultado de software de una autorización",()=>assert.match(interpretarEvidencia(mock,h),/no certifica equivalencia/));
test("distingue fallo y ejecución incompleta",()=>{
 assert.match(interpretarEvidencia({...mock,codigo:1},h),/fallo/);
 assert.match(interpretarEvidencia({...mock,codigo:4},h),/incompleta/);
 assert.throws(()=>verdict(2),/válido/);
});
test("rechaza resultado de bytes distintos o de un modo que corrige el BIN",()=>{
 assert.throws(()=>interpretarEvidencia(mock,[h[1],h[0]]),/huellas/);
 assert.throws(()=>interpretarEvidencia({...mock,informe:"otro"},h),/huellas/);
 assert.throws(()=>interpretarEvidencia({...mock,modo:"default"},h),/compatible/);
});
test("no ejecuta el paso siguiente si la integridad no coincide",()=>{
 const a=Buffer.alloc(524288);assert.throws(()=>checkPair(a,a,()=>({coincide:false})),/bloqueada/);
 assert.throws(()=>checkPair(a,a),/bloqueada/);
 assert.equal(checkPair(a,a,()=>({coincide:true})).escrituraPermitida,false);
});
test("ejecuta comparador aislado en raw y exporta cobertura incompleta", {skip:process.platform==="win32"}, ()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"titan-probe-"));
 try{
  const fake=path.join(root,"comparador-prueba"),drive=path.join(root,"warm-start.drive");
  const a=Buffer.alloc(524288), b=Buffer.from(a);b[0]=1;
  fs.writeFileSync(drive,"fixture");
  fs.writeFileSync(fake,`#!/bin/sh
[ "$1" = compare ] && [ "$4" = --raw ] && [ "$5" = --drive ] && [ "$7" = --out ] || exit 2
mkdir "$8" || exit 2
sha256sum "$2" "$3" >"$8/compare-report.md"
printf '{"test":true}' >"$8/assessment.json"
exit 4
`,{mode:0o700});
  const r=doCompare(fake,drive,root,a,b);
  assert.equal(r.codigo,4);
  assert.match(interpretarEvidencia(r,[hash(a),hash(b)]),/incompleta/);
  assert.equal(r.escrituraPermitida,false);
  assert.deepEqual(fs.readFileSync(path.join(root,"original.bin")),a);
  assert.deepEqual(fs.readFileSync(path.join(root,"candidato.bin")),b);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test("exige siete comparaciones y huellas concordantes para la batería", {skip:process.platform==="win32"}, ()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"titan-suite-"));
 try{
  const fake=path.join(root,"comparador-prueba"),drive=path.join(root,"warm-start.drive"),a=Buffer.alloc(524288);
  fs.writeFileSync(drive,"fixture");
  fs.writeFileSync(fake,`#!/bin/sh
[ "$4" = --raw ] && [ "$5" = --drives ] && [ "$9" = --out ] || exit 2
aa="$2"
bb="$3"
shift 9
out="$1"
mkdir "$out" || exit 2
printf 'suite' >"$out/summary.md"
printf '{}' >"$out/assessment.json"
for i in 1 2 3 4 5 6 7; do
 mkdir "$out/$i"
 sha256sum "$aa" "$bb" >"$out/$i/compare-report.md"
done
exit 4
`,{mode:0o700});
  const r=doCompare(fake,drive,root,a,a,true);
  assert.equal(r.escenario,"bateria-estandar");assert.equal(r.codigo,4);
  assert.match(interpretarEvidencia(r,[hash(a),hash(a)]),/incompleta/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test("respalda ambos BIN y huellas incluso al fallar la auditoría", {skip:!["linux","win32"].includes(process.platform)||process.arch!=="x64"}, ()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"titan-backup-"));
 try{
  const a=path.join(root,"a.bin"), b=path.join(root,"b.bin"), out=path.join(root,"report.json");
  const original=Buffer.alloc(524288), candidato=Buffer.alloc(524288,1);
  fs.writeFileSync(a,original);fs.writeFileSync(b,candidato);
  const {spawnSync}=require("node:child_process");
  const args=[path.resolve(__dirname,"../herramientas/emular.cjs"),a,b,path.join(root,"missing.zip"),out];
  for(let i=0;i<2;i++)assert.equal(spawnSync(process.execPath,args).status,1);
  const backups=fs.readdirSync(root).filter(n=>n.startsWith("TITAN-respaldo-"));
  assert.equal(backups.length,2);
  for(const name of backups){
   const p=path.join(root,name),info=JSON.parse(fs.readFileSync(path.join(p,"00-respaldo.json")));
   assert.equal(info.huellaCandidato,hash(candidato));
   assert.deepEqual(fs.readFileSync(path.join(p,"original.bin")),original);
   assert.deepEqual(fs.readFileSync(path.join(p,"candidato.bin")),candidato);
   assert.equal(JSON.parse(fs.readFileSync(path.join(p,"99-incidencia.json"))).escrituraPermitida,false);
  }
  assert.equal(fs.existsSync(out),false);
  assert.deepEqual(fs.readFileSync(a),original);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test("localiza el escenario oficial incluso cuando hay otro con el mismo nombre",()=>{
 const {officialPaths}=require("../herramientas/emular.cjs");
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"titan-release-"));
 try{
  const bundle=path.join(root,"MS43Emulator-v0.2.0"),d=path.join(bundle,"drives");
  fs.mkdirSync(path.join(d,"overlay"),{recursive:true});
  fs.writeFileSync(path.join(bundle,"ms43sim.exe"),"fixture");
  fs.writeFileSync(path.join(d,"overlay","warm-start.drive"),"escenario alternativo");
  assert.throws(()=>officialPaths(root),/estándar/);
  const drive=path.join(d,"warm-start.drive");fs.writeFileSync(drive,"estándar");
  assert.equal(officialPaths(root).drive,drive);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
