'use strict';
// Ensambla exportaciones oficiales en claro. No carga EDIABAS ni ejecuta trabajos.
const fs=require('node:fs'),path=require('node:path');
const {crearFicha,fingerprintPrg,verificarReferenciaMS43}=require('./fichas-prg.cjs');
const raiz=path.join(__dirname,'..');
const name=/^[A-Z_][A-Z0-9_]{0,79}$/;
const sha=/^[A-F0-9]{64}$/;
const motor='MS430DS0';
const maxText=2*1024*1024;
const permitido=/^(?:IDENT|FS_LESEN|FS_LOESCHEN|STATUS_[A-Z0-9_]+|ADAPT_LEERLAUF_LOESCHEN)$/;
function file(dir,n){
 const p=path.join(dir,n);
 try{const s=fs.lstatSync(p);if(!s.isFile()||s.isSymbolicLink())throw Error('Entrada no regular: '+n);return {p,s};}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function preparar({ecu,exportaciones,inventario,referencia,fichaMotor}){
 if(!fs.statSync(ecu).isDirectory()||!fs.statSync(exportaciones).isDirectory())throw Error('Se requieren dos directorios existentes.');
 if(!verificarReferenciaMS43(fichaMotor,referencia))throw Error('La referencia de motor no es válida.');
 const fichas={},candidatos=[];
 for(const [modulo,m] of Object.entries(inventario.modulos)){
  for(const v of m.variantes){
   if(!name.test(v.sgbd)||!sha.test(v.sha256))throw Error('Candidato inválido en el inventario.');
   const sgbd=v.sgbd, entry={modulo,sgbd,sha256:v.sha256};
   candidatos.push(entry);
   const p=file(ecu,sgbd+'.PRG');
   if(!p){entry.estado='PRG ausente';continue;}
   if(fingerprintPrg(p.p)!==v.sha256){entry.estado='huella distinta';continue;}
   const e=file(exportaciones,sgbd+'.txt');
   if(!e){entry.estado=sgbd===motor?'ficha previa conservada':'pendiente de ficha';continue;}
   if(e.s.size<1||e.s.size>maxText)throw Error('Tamaño inválido de Job-Info: '+sgbd);
   const raw=fs.readFileSync(e.p);
   if(raw.length!==e.s.size)throw Error('Job-Info cambió durante la lectura: '+sgbd);
   const ficha=crearFicha({prgPath:p.p,exportBytes:raw});
   if(ficha.sha256!==v.sha256)throw Error('El PRG cambió durante la lectura: '+sgbd);
   if(sgbd===motor)verificarReferenciaMS43(ficha,referencia);
   ficha.trabajos=ficha.trabajos.filter(j=>modulo==='ews'?['IDENT','FS_LESEN'].includes(j.nombre):permitido.test(j.nombre));
   if(!ficha.trabajos.length){entry.estado='sin trabajos de diagnóstico reconocidos';continue;}
   if(Object.hasOwn(fichas,sgbd))throw Error('SGBD repetido: '+sgbd);
   fichas[sgbd]=ficha;
   entry.estado='ficha preparada para revisión';
   entry.trabajos=ficha.trabajos.length;
  }
 }
 return {tipo:'revisión sin activar trabajos',candidatos,fichas};
}
if(require.main===module){
 try{
  const [ecu,exportaciones,...rest]=process.argv.slice(2);
  if(!ecu||!exportaciones||rest.length)throw Error('Uso: node "herramientas/lote fichas.cjs" <carpeta ECU> <carpeta exportaciones Job-Info>');
  const read=p=>fs.readFileSync(path.join(raiz,p),'utf8');
  const r=preparar({ecu,exportaciones,inventario:JSON.parse(read('docs/fichas/inventario-ampliado.json')),referencia:read('docs/tool32-ms43-ms42.md'),fichaMotor:JSON.parse(read('docs/fichas/MS430DS0.json'))});
  process.stdout.write(JSON.stringify(r,null,2)+'\n');
 }catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}
}
module.exports={preparar};
