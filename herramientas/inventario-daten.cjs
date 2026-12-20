'use strict';
// Inventario local de NCS Expert y WinKFP. Nunca abre NCS/WinKFP ni interpreta binarios.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const roots=Object.freeze({
 ncs:'C:\\NCSEXPER\\DATEN\\E46',
 winKfp:'C:\\EC-APPS\\NFS\\DATA'
});
const sha256=data=>createHash('sha256').update(data).digest('hex').toUpperCase();
const byName=(a,b)=>a.nombre<b.nombre?-1:a.nombre>b.nombre?1:0;
const sortNames=(a,b)=>a<b?-1:a>b?1:0;
const securityName=/(?:^|[_. -])(?:EWS\d*[A-Z]*|CAS\d*[A-Z]*|ISN|PIN|IMMO\w*|DWA\d*|PASS(?:WORD|WORT)?)(?:[_. -]|$)/i;
const families=Object.freeze({
 gm5:{nombre:'Confort GM5',files:/^GM5\.C[0-9A-F]{2}$/i,tokens:['GM5']},
 lsz:{nombre:'Luces LSZ',files:/^(?:LSZ|ALSZ)\.C[0-9A-F]{2}$/i,tokens:['LSZ','ALSZ']},
 dsc:{nombre:'Frenos DSC MK60',files:/^MK60\.C[0-9A-F]{2}$/i,tokens:['MK60']},
 cuadro:{nombre:'Cuadro E46',files:/^KMB_?E46(?:M3)?\.C[0-9A-F]{2}$/i,tokens:['KMB_E46','KMBE46M3','AKMB']},
 clima:{nombre:'Climatización IHKA',files:/^IHKR?_E46\.C[0-9A-F]{2}$/i,tokens:['IHK_E46','IHKR_E46','IHKA']},
 airbag:{nombre:'Airbag MRS (solo inventario)',files:/^MRS\d+(?:_\d+)?\.C[0-9A-F]{2}$/i,tokens:['MRS2','MRS3','MRS4_16']},
 motor:{nombre:'Motor MS42/MS43',files:/^MS4[23][A-Z0-9_]*\.C[0-9A-F]{2}$/i,tokens:['MS42','MS43','MS420DS0','MS430DS0']}
});
const safeTokens=Object.freeze(Object.values(families).flatMap(x=>x.tokens));
function hashEntries(entries){
 const payload=[...entries].sort(byName).map(({nombre,bytes,sha256})=>[nombre,bytes,sha256]);
 return sha256(Buffer.from(JSON.stringify(payload),'utf8'));
}
function plainFamilyTokens(buffer){
 // Sin descompresión ni búsqueda de cadenas en binarios. La única tabla autorizada
 // para interpretar es E46SGFAM.DAT y se publica solo una lista cerrada de nombres.
 if(!Buffer.isBuffer(buffer)||buffer.length===0||buffer.length>65536)return null;
 if(buffer.some(x=>x<32&&x!==9&&x!==10&&x!==13||x>=127&&x<160))return null;
 const names=new Set(buffer.toString('latin1').toUpperCase().match(/[A-Z0-9_]+/g)||[]);
 return safeTokens.filter(x=>names.has(x)).sort(sortNames);
}
function directoryEntries(directory){
 const st=fs.lstatSync(directory);
 if(!st.isDirectory()||st.isSymbolicLink())throw Error('Ruta instalada no verificable: '+directory);
 return fs.readdirSync(directory,{withFileTypes:true}).filter(x=>!x.isSymbolicLink())
  .sort((a,b)=>sortNames(a.name,b.name));
}
function hashFile(full,nombre){
 // Se hashea el archivo tal cual (sin decodificar), y se comprueba que no se
 // reemplazó durante la inspección. No se toca ningún archivo de la instalación.
 const before=fs.lstatSync(full);
 if(!before.isFile()||before.isSymbolicLink())throw Error('Archivo instalado no regular: '+nombre);
 const buffer=fs.readFileSync(full);
 const after=fs.lstatSync(full);
 if(before.size!==buffer.length||after.size!==before.size||after.mtimeMs!==before.mtimeMs||
    after.ino!==before.ino||after.isSymbolicLink())throw Error('Archivo cambiado durante inventario: '+nombre);
 return {info:{nombre,bytes:buffer.length,sha256:sha256(buffer)},buffer};
}
function ncsInventory(directory){
 const listed=directoryEntries(directory).filter(x=>x.isFile());
 const archivos=[], omitidos=[], formatoObservado=[];
 const revisarFormato=/^(?:(?:SWTASW06|SWTFSW06|SWTPSW06)\.DAT|GM5\.C01|LSZ\.C26|MK60\.C01|KMB_E46\.C02|IHK_E46\.C01)$/i;
 let tokens=null;
 for(const f of listed){
  if(securityName.test(f.name)){omitidos.push({nombre:f.name,motivo:'Archivo de seguridad excluido, sin abrir ni hashear.'});continue;}
  const {info,buffer}=hashFile(path.join(directory,f.name),f.name);
  archivos.push(info);
  if(revisarFormato.test(f.name))formatoObservado.push({nombre:f.name,
   contieneBytesDeControl:buffer.some(x=>x<32&&x!==9&&x!==10&&x!==13||x>=127&&x<160)});
  if(/^E46SGFAM\.DAT$/i.test(f.name))tokens=plainFamilyTokens(buffer);
 }
 const modulos=Object.fromEntries(Object.entries(families).map(([id,f])=>[id,{
  nombre:f.nombre,archivos:archivos.filter(a=>f.files.test(a.nombre)).map(a=>a.nombre),
  familiasPlano:(tokens||[]).filter(t=>f.tokens.includes(t))
 }]));
 return {
  ruta:directory,recuento:listed.length,hashes:archivos.length,sha256:hashEntries(archivos),archivos,omitidos,modulos,
  tablasTexto:tokens===null?[]:[{nombre:'E46SGFAM.DAT',formato:'texto plano compatible con Windows-1252; tokens de familias permitidos',familias:tokens}],
  opciones:{estado:'no obtenidas',motivo:'No se extraen opciones ni parámetros de formatos no documentados como texto plano.',formatoObservado},
  alcance:'Solo la carpeta instalada DATEN/E46, archivos regulares; no perfiles, trabajos, trazas, datos de vehículo ni fuentes de seguridad.'
 };
}
const payloadPattern=/\.(?:0PA|0DA)$/i;
const auxPattern=/\.(?:HIS|ZB|ZUS|PAB)$/i;
function winKfpInventory(directory){
 const names=directoryEntries(directory), fuentes=[], ficherosDatos=[], indices=[];
 const scoped=names.filter(e=>e.isFile());
 const findings=[{rel:'.',dir:directory,files:scoped}];
 for(const d of names.filter(e=>e.isDirectory()&&/^[A-Za-z0-9_-]+$/.test(e.name))){
  // directorios temporales quedan fuera (p.ej. konv.tmp)
  const target=path.join(directory,d.name);
  findings.push({rel:d.name,dir:target,files:directoryEntries(target).filter(f=>f.isFile())});
 }
 for(const hit of findings){
  const archivosGenerales=[];
  for(const f of hit.files){
   if(securityName.test(f.name))continue;
   const full=path.join(hit.dir,f.name), relative=(hit.rel==='.'?'':hit.rel+'/')+f.name;
   if(payloadPattern.test(f.name)||auxPattern.test(f.name)){
    const st=fs.lstatSync(full); if(!st.isFile()||st.isSymbolicLink())throw Error('Archivo WinKFP no regular');
    (payloadPattern.test(f.name)?ficherosDatos:indices).push({nombre:relative,bytes:st.size});
   }else if(hit.rel.toUpperCase()==='GDATEN')archivosGenerales.push(hashFile(full,f.name).info);
  }
  fuentes.push({carpeta:hit.rel,recuento:hit.files.length,archivosGenerales,
   ...(archivosGenerales.length?{sha256:hashEntries(archivosGenerales)}:{})});
 }
 return {ruta:directory,fuentes,ficherosDatos,indices,
  alcance:'DATA y sus subcarpetas de primer nivel no temporales. Los .0PA/.0DA y sus posibles índices solo se listan por nombre y tamaño; no se abren.',
  estadoSoftware:'Sin correlación comprobada entre IDENT de la DME y versión de caja automática o manual.'};
}
function inventory({ncs=roots.ncs,winKfp=roots.winKfp}={}){
 return {version:1,origen:'Instalación local en DESKTOP-OU8CJH9; evidencia estática, sin coche ni escritura.',
  huella:{algoritmo:'SHA-256',normalizacion:'JSON UTF-8 de tripletas [nombre, bytes, SHA-256] ordenadas por nombre ordinal; sin marcas de tiempo ni rutas.'},
  ncs:ncsInventory(ncs),winKfp:winKfpInventory(winKfp),
  limites:['No confirma variante física, funciones, valores ni codificación aplicada.',
   'No se abrieron trazas, perfiles ni archivos de inmovilizador; no se descifraron o descompilaron binarios.',
   'No se calcula codificación de fábrica ni se deduce software manual/automático con este inventario.']};
}
if(require.main===module){
 if(process.platform!=='win32'||process.argv.length!==2)throw Error('Ejecuta el inventario sin argumentos en el Windows de TITÁN.');
 process.stdout.write(JSON.stringify(inventory(),null,2)+'\n');
}
module.exports={hashEntries,plainFamilyTokens,ncsInventory,winKfpInventory,inventory};
