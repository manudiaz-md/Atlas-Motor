'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {parseJobInfo,fingerprintPrg,crearFicha,camposReferencia,verificarReferenciaMS43}=require('../herramientas/fichas-prg.cjs');
const raw='name : FS_LOESCHEN comment : Loeschen des Fehlerspeichers result : JOB_STATUS type : string comment :';
test('acepta exportación AX corrida, argumentos, resultado sin comentario y bloques sucesivos',()=>{
 const text='Job-Info\r\nname : demo comment : Test\r\nargument : n type : int comment : Anzahl 1: ganz\r\nresult : JOB_STATUS type : STRING comment : \r\n\r\n'+raw;
 const r=parseJobInfo(text);
 a.deepEqual(r,[{nombre:'DEMO',comentario:'Test',argumentos:[{nombre:'N',tipo:'int',comentario:'Anzahl 1: ganz'}],
  resultados:[{nombre:'JOB_STATUS',tipo:'string',comentario:''}]},{nombre:'FS_LOESCHEN',comentario:'Loeschen des Fehlerspeichers',
  argumentos:[],resultados:[{nombre:'JOB_STATUS',tipo:'string',comentario:''}]}]);
});
test('rechaza duplicación, filas sin tipo, cabecera desconocida y bytes binarios',()=>{
 for(const bad of [raw+'\n'+raw,raw+' result : JOB_STATUS type : string comment :',raw.replace(' type : string',''),
  'resultado del vehículo\n'+raw,raw+'\0x','argument : F type : int comment : R',
  'name : DEMO comment : R argument : IN type : int comment : A argument : IN type : int comment : A']){
  a.throws(()=>parseJobInfo(bad));
 }
 a.equal(parseJobInfo('name : A comment : result : A type : string comment :')[0].comentario,'');
});
test('solo huella PRG opaco y enlaza SHA-256 de los bytes del texto; acepta UTF-16 con BOM',t=>{
 const base=fs.realpathSync(os.tmpdir()),d=fs.mkdtempSync(path.join(base,'titan-ficha-prg-'));
 t.after(()=>{if(path.dirname(d)===base&&path.basename(d).startsWith('titan-ficha-prg-'))fs.rmSync(d,{recursive:true,force:true})});
 const file=path.join(d,'DEMO.PRG'),textPath=path.join(d,'Job Info.txt'),bytes=Buffer.from([0x0,0xdead&255,0xff,0x23]);
 const exported=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(raw,'utf16le')]);
 fs.writeFileSync(file,bytes);fs.writeFileSync(textPath,exported);
 const sha=x=>createHash('sha256').update(x).digest('hex').toUpperCase();
 const ficha=crearFicha({prgPath:file,exportBytes:exported});
 a.equal(fingerprintPrg(file),sha(bytes));a.equal(ficha.fuenteSha256,sha(exported));
 a.equal(ficha.sgbd,'DEMO');a.equal(ficha.archivo,'DEMO.PRG');a.equal(ficha.fuente,'Tool32 Job-Info');
 a.equal(ficha.cobertura,'parcial');
 const run=spawnSync(process.execPath,[path.join(__dirname,'..','herramientas','fichas-prg.cjs'),file,textPath,'completa'],{encoding:'utf8'});
 a.equal(run.status,0,run.stderr);a.equal(JSON.parse(run.stdout).cobertura,'completa');
 a.throws(()=>crearFicha({prgPath:file,exportBytes:Buffer.from([0xff])}),/UTF-8 o UTF-16/);
 a.throws(()=>fingerprintPrg(textPath),/extensión/);
});
test('referencia estática MS430DS0 comprueba todas las 68 filas literales, incluido comentario vacío y orden',()=>{
 const docs=fs.readFileSync(path.join(__dirname,'..','docs','tool32-ms43-ms42.md'),'utf8');
 const fixture=path.join(__dirname,'..','docs','fichas','MS430DS0.json');
 const {sgbd}=require('../escritorio/config.cjs');
 const refHash=sgbd.variantes[sgbd.fijos.motor];
 const ident=camposReferencia(docs,'IDENT'),fallos=camposReferencia(docs,'FS_LESEN');
 const expected=(job,note,rows)=>'name : '+job+' comment : '+note+'\n'+rows.map(r=>'result : '+r.nombre+' type : '+r.tipo+' comment : '+r.comentario).join('\n');
 const trabajos=parseJobInfo(expected('IDENT','Ident-Daten fuer DME',ident)+'\n'+expected('FS_LESEN','Auslesen des Fehlerspeichers',fallos));
 a.equal(ident.length,20);a.equal(fallos.length,48);a.equal(fallos[0].comentario,'');
 const ficha={sgbd:'MS430DS0',archivo:'MS430DS0.prg',sha256:refHash,fuente:'Tool32 Job-Info',cobertura:'parcial',trabajos};
 a.equal(verificarReferenciaMS43(ficha,docs),true);
 if(fs.existsSync(fixture)){a.equal(verificarReferenciaMS43(JSON.parse(fs.readFileSync(fixture,'utf8')),docs),true);}
 a.throws(()=>verificarReferenciaMS43({...ficha,sha256:'A'.repeat(64)},docs),/SHA-256/);
 const copy=structuredClone(ficha);copy.trabajos[1].resultados[0].comentario='OKAY';
 a.throws(()=>verificarReferenciaMS43(copy,docs),/FS_LESEN #1/);
 const order=structuredClone(ficha);order.trabajos[0].resultados.reverse();
 a.throws(()=>verificarReferenciaMS43(order,docs),/IDENT #1/);
});
