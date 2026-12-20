'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {preparar}=require('../herramientas/lote fichas.cjs');
const fichaMotor=require('../docs/fichas/MS430DS0.json');
const referencia=fs.readFileSync(path.join(__dirname,'..','docs','tool32-ms43-ms42.md'),'utf8');
const item=nombre=>'name : '+nombre+' comment : Sintético result : JOB_STATUS type : string comment : ';
function set(t){
 const base=fs.realpathSync(os.tmpdir()),d=fs.mkdtempSync(path.join(base,'titan lote '));
 t.after(()=>{if(path.dirname(d)===base&&path.basename(d).startsWith('titan lote '))fs.rmSync(d,{recursive:true,force:true});});
 const ecu=path.join(d,'ECU'),exportaciones=path.join(d,'exportaciones');
 fs.mkdirSync(ecu);fs.mkdirSync(exportaciones);
 const bytes=Buffer.from([1,2,3]),huella=createHash('sha256').update(bytes).digest('hex').toUpperCase();
 for(const n of ['DEMOA','DEMOB','EWSDEMO'])fs.writeFileSync(path.join(ecu,n+'.PRG'),bytes);
 const put=(n,items)=>fs.writeFileSync(path.join(exportaciones,n+'.txt'),items.map(item).join('\n'));
 const inventario={modulos:{motor:{variantes:[{sgbd:'DEMOA',sha256:huella},{sgbd:'DEMOB',sha256:'A'.repeat(64)},{sgbd:'DEMOC',sha256:huella}]},ews:{variantes:[{sgbd:'EWSDEMO',sha256:huella}]}}};
 return {ecu,exportaciones,inventario,referencia,fichaMotor,put};
}
test('lote distingue pendiente, huella distinta y PRG ausente sin inventar fichas',t=>{
 const x=set(t);
 x.put('DEMOB',['IDENT']);x.put('DEMOC',['IDENT']);x.put('INVENTADO',['IDENT']);
 const r=preparar(x);
 a.deepEqual(r.fichas,{});
 a.deepEqual(r.candidatos.map(c=>c.estado),['pendiente de ficha','huella distinta','PRG ausente','pendiente de ficha']);
});
test('lote usa solo fichas explícitas; EWS queda en lectura y no se modifica el catálogo',t=>{
 const x=set(t);const antes=structuredClone(x.inventario);
 x.put('DEMOA',['IDENT','FS_LESEN','FS_LOESCHEN','STATUS_TEMP','OTRO']);
 x.put('EWSDEMO',['IDENT','FS_LESEN','FS_LOESCHEN','OTRO']);
 const r=preparar(x);
 a.deepEqual(r.fichas.DEMOA.trabajos.map(j=>j.nombre),['IDENT','FS_LESEN','FS_LOESCHEN','STATUS_TEMP']);
 a.deepEqual(r.fichas.EWSDEMO.trabajos.map(j=>j.nombre),['IDENT','FS_LESEN']);
 a.equal(r.fichas.DEMOA.sha256, x.inventario.modulos.motor.variantes[0].sha256);
 a.deepEqual(x.inventario,antes);
 x.put('DEMOA',['IDENT','IDENT']);
 a.throws(()=>preparar(x),/duplicado/);
});
