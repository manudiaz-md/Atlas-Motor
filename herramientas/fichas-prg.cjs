'use strict';
// Consume únicamente el texto exportado por Job-Info. El PRG se usa como archivo opaco para calcular SHA-256.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const fuente='Tool32 Job-Info';
const maxExport=2*1024*1024,maxPrg=32*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase();
const validName=/^[A-Z_][A-Z0-9_]{0,79}$/;
const validPrg=/^[A-Z_][A-Z0-9_]{0,79}\.(?:PRG|GRP)$/i;
const validTipo=/^[a-z][a-z0-9_. [\]-]{0,49}$/;
const token=/(?<!\S)(name|argument|result|type|comment)[ \t]*:[ \t]*/gi;
const nombre=x=>{
 const value=x.trim().toUpperCase();
 if(!validName.test(value))throw Error('Nombre inválido en Job-Info');
 return value;
};
const comentario=x=>x.trim().replace(/[ \t]*\r?\n[ \t]*/g,' ');
function parseJobInfo(text){
 if(typeof text!=='string'||!text.trim()||Buffer.byteLength(text,'utf8')>maxExport||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\uFFFD]/.test(text))
  throw Error('Exportación Job-Info vacía, binaria o no válida');
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 const tags=[...text.matchAll(token)];
 const line=(m)=>text.slice(0,m.index).split('\n').length;
 const reject=(m,msg)=>{throw Error('Job-Info, línea '+line(m)+': '+msg)};
 if(!tags.length||!(/^(?:Job[ -]Info[\s:.-]*)?$/i.test(text.slice(0,tags[0].index).trim())))
  throw Error('No se reconoce la cabecera de Job-Info');
 const tipo=i=>{
  const v=values[i].trim().toLowerCase().replace(/[ \t]+/g,' ');
  if(!validTipo.test(v))reject(tags[i],'tipo no válido');
  return v;
 };
 const values=tags.map((m,i)=>text.slice(m.index+m[0].length,tags[i+1]?.index??text.length));
 const field=i=>tags[i]?.[1].toLowerCase();
 const trabajos=[],knownJobs=new Set();
 let i=0;
 function requireTag(index,tag){
  if(field(index)!==tag)reject(tags[index]??tags.at(-1),'se esperaba '+tag);
 }
 while(i<tags.length){
  requireTag(i,'name');const nameTag=tags[i],job=nombre(values[i++]);
  if(knownJobs.has(job))reject(nameTag,'trabajo duplicado: '+job);
  knownJobs.add(job);
  requireTag(i,'comment');
  const obj={nombre:job,comentario:comentario(values[i++]),argumentos:[],resultados:[]};
  const known={argument:new Set(),result:new Set()};
  while(i<tags.length&&field(i)!=='name'){
   const k=field(i);
   if(k!=='argument'&&k!=='result')reject(tags[i],'se esperaba argument, result o name');
   const mark=tags[i],n=nombre(values[i++]);
   if(known[k].has(n))reject(mark,'campo duplicado: '+n);
   known[k].add(n);
   requireTag(i,'type');const t=tipo(i++);
   requireTag(i,'comment');const c=comentario(values[i++]);
   obj[k==='argument'?'argumentos':'resultados'].push({nombre:n,tipo:t,comentario:c});
  }
  trabajos.push(obj);
 }
 return trabajos;
}
function readLocal(file,max){
 const fd=fs.openSync(file,'r');
 try{
  const {size}=fs.fstatSync(fd);
  if(!size||size>max||!fs.fstatSync(fd).isFile())throw Error('Tamaño o tipo de archivo no válido');
  const bytes=fs.readFileSync(fd);
  if(bytes.length!==size||bytes.length>max)throw Error('El archivo cambió durante la lectura');
  return bytes;
 }finally{fs.closeSync(fd)}
}
function fingerprintPrg(file){
 if(typeof file!=='string'||!validPrg.test(path.basename(file)))throw Error('Se esperaba un nombre de SGBD con extensión .prg o .grp');
 return hash(readLocal(file,maxPrg));
}
function decodeExport(bytes){
 const encoding=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';
 try{return new TextDecoder(encoding,{fatal:true}).decode(bytes)}
 catch{throw Error('Guarda el texto Job-Info en UTF-8 o UTF-16 con BOM')}
}
function crearFicha({prgPath,texto,exportBytes,cobertura='parcial'}={}){
 if(!['parcial','completa'].includes(cobertura))throw Error('Cobertura no válida');
 if((typeof texto==='string')===Buffer.isBuffer(exportBytes))throw Error('Indica el texto o los bytes de Job-Info, no ambos');
 const bytes=Buffer.isBuffer(exportBytes)?exportBytes:Buffer.from(texto,'utf8');
 if(bytes.length>maxExport||!bytes.length)throw Error('Tamaño de exportación Job-Info no válido');
 const sha256=fingerprintPrg(prgPath),archivo=path.basename(prgPath);
 return {sgbd:archivo.slice(0,-4).toUpperCase(),archivo,sha256,fuente,fuenteSha256:hash(bytes),cobertura,
  trabajos:parseJobInfo(typeof texto==='string'?texto:decodeExport(bytes))};
}
function camposReferencia(markdown,job){
 if(typeof markdown!=='string'||!['IDENT','FS_LESEN'].includes(job))throw Error('Referencia no válida');
 const heading='### '+job,lines=markdown.replace(/\r\n?/g,'\n').split('\n');
 const start=lines.findIndex(s=>s.trim()===heading);
 if(start<0)throw Error('Sección ausente en la referencia: '+job);
 let inTable=false;const out=[];
 for(const raw of lines.slice(start+1)){
  if(/^#+\s/.test(raw))break;
  const line=raw.trim();
  if(!inTable){if(/^\|\s*Resultado\s*\|\s*Tipo\s*\|\s*Comentario\s*\|$/.test(line))inTable=true;continue;}
  if(!line.startsWith('|')){if(!out.length)continue;break;}
  if(/^\|\s*---\s*\|\s*---\s*\|\s*---\s*\|$/.test(line))continue;
  const m=/^\|\s*([A-Z_][A-Z0-9_]*)\s*\|\s*([a-z][a-z0-9_. -]*)\s*\|\s*([^|]*?)\s*\|$/.exec(line);
  if(!m)throw Error('Fila de referencia no válida: '+job);
  out.push({nombre:m[1],tipo:m[2].trim(),comentario:m[3]});
 }
 if(out.length!==({IDENT:20,FS_LESEN:48})[job])throw Error('Número de filas de referencia inesperado: '+job);
 if(new Set(out.map(x=>x.nombre)).size!==out.length)throw Error('Campos duplicados en la referencia: '+job);
 return out;
}
function verificarReferenciaMS43(ficha,markdown){
 if(ficha?.sgbd!=='MS430DS0'||typeof ficha.archivo!=='string'||ficha.archivo.toLowerCase()!=='ms430ds0.prg'||
    ficha.fuente!==fuente||!Array.isArray(ficha.trabajos))throw Error('No es una ficha Job-Info de MS430DS0');
 const declared=/^\|\s*MS430DS0\.prg\s*\|\s*([A-F0-9]{64})\s*\|/mi.exec(markdown)?.[1];
 if(!declared||String(ficha.sha256).toUpperCase()!==declared.toUpperCase())throw Error('SHA-256 de MS430DS0 distinto de la referencia');
 const expectedComments={IDENT:'Ident-Daten fuer DME',FS_LESEN:'Auslesen des Fehlerspeichers'};
 for(const job of ['IDENT','FS_LESEN']){
  const rows=camposReferencia(markdown,job),items=ficha.trabajos.filter(x=>x?.nombre===job);
  if(items.length!==1||items[0].comentario!==expectedComments[job]||!Array.isArray(items[0].resultados)||
     items[0].resultados.length!==rows.length)throw Error('Ficha no coincide en '+job);
  for(const [i,row] of rows.entries()){
   const got=items[0].resultados[i];
   if(!got||Object.keys(row).some(k=>row[k]!==got[k]))throw Error('Fila distinta en '+job+' #'+(i+1)+' ('+row.nombre+')');
  }
 }
 return true;
}
if(require.main===module){
 try{
  const [prgPath,exportPath,cobertura,...extra]=process.argv.slice(2);
  if(!prgPath||!exportPath||extra.length)throw Error('Uso: node herramientas/fichas-prg.cjs <archivo.prg|archivo.grp> <Job-Info.txt> [parcial|completa]');
  const ficha=crearFicha({prgPath,exportBytes:readLocal(exportPath,maxExport),cobertura});
  process.stdout.write(JSON.stringify(ficha,null,2)+'\n');
 }catch(e){process.stderr.write(e.message+'\n');process.exitCode=1}
}
module.exports={parseJobInfo,fingerprintPrg,crearFicha,camposReferencia,verificarReferenciaMS43};
