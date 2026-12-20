'use strict';
const fs=require('node:fs'),path=require('node:path');
const {verificarReferenciaMS43}=require('./fichas-prg.cjs');
const base=path.join(__dirname,'..');
const {sgbd:configSgbd}=require('../escritorio/config.cjs');
const fichaArchivo='docs/fichas/'+configSgbd.fijos.motor+'.json';
const plan=[
 ['identificar','Identificar DME','lectura','IDENT','Identificación del motor.'],
 ['leer-averias','Leer averías','lectura','FS_LESEN','Lectura de errores guardados.'],
 ['borrar-averias','Borrar averías','borrar averías','FS_LOESCHEN','Borra toda la memoria de errores. Guarda el antes y comprueba el después; banco primero.'],
 ['datos-vivo','Datos en vivo','datos en vivo','STATUS_MOTORDREHZAHL','Régimen del motor.',{clave:'STAT_MOTORDREHZAHL_WERT',etiqueta:'Régimen del motor',unidadCampo:'STAT_MOTORDREHZAHL_EINH'}],
 ['senal-temperatura','Temperatura de motor','datos en vivo','STATUS_MOTORTEMPERATUR','Temperatura del motor.',{clave:'STAT_MOTORTEMPERATUR_WERT',etiqueta:'Temperatura de motor',unidadCampo:'STAT_MOTORTEMPERATUR_EINH'}],
 ['senal-velocidad','Velocidad','datos en vivo','STATUS_GESCHWINDIGKEIT','Velocidad de vehículo.',{clave:'STAT_GESCHWINDIGKEIT_WERT',etiqueta:'Velocidad',unidadCampo:'STAT_GESCHWINDIGKEIT_EINH'}],
 ['senal-caudal','Caudal de aire','datos en vivo','STATUS_LMM_MASSE','Caudal de aire.',{clave:'STAT_LMM_MASSE_WERT',etiqueta:'Caudal de aire',unidadCampo:'STAT_LMM_MASSE_EINH'}],
 ['senal-tension','Tensión de batería','datos en vivo','STATUS_UBATT','Lectura de la tensión de batería informada por la DME.',{clave:'STAT_UBATT_WERT',alias:'STATUS_UBATT_WERT',etiqueta:'Tensión de batería',unidadCampo:'STAT_UBATT_EINH'}],
 ['senal-mariposa','Ángulo de mariposa','datos en vivo','STATUS_DKP_WINKEL','Ángulo de mariposa.',{clave:'STAT_DKP_WINKEL_WERT',etiqueta:'Ángulo de mariposa',unidadCampo:'STAT_DKP_WINKEL_EINH'}],
 ['adaptar-ralenti','Reiniciar adaptación de ralentí','adaptación','ADAPT_LEERLAUF_LOESCHEN','El actuador debe reaprender. Primera prueba en la DME de banco.']
];
function generarMotor(ficha,referencia,inventario){
 verificarReferenciaMS43(ficha,referencia);
 if(inventario.sha256!==ficha.sha256||inventario.sgbd!==ficha.sgbd)throw Error('La ficha no corresponde a la huella del motor.');
 const acciones={},omitidos=[];
 for(const [id,nombre,tipo,trabajo,explicacion,campo] of plan){
  const job=ficha.trabajos.filter(x=>x.nombre===trabajo);
  if(job.length!==1||!Array.isArray(job[0].argumentos)||job[0].argumentos.length!==0||
     !Array.isArray(job[0].resultados)||!job[0].resultados.some(r=>r.nombre==='JOB_STATUS')||
     campo&&(!job[0].resultados.some(r=>r.nombre===campo.clave&&r.tipo==='real')||campo.alias&&!job[0].resultados.some(r=>r.nombre===campo.alias&&r.tipo==='real')||!job[0].resultados.some(r=>r.nombre===campo.unidadCampo&&r.tipo==='string'))){
   omitidos.push({nombre,falta:'No hay ficha completa sin argumentos, o faltan resultados y unidad.'});continue;
  }
  acciones[id]={id,nombre,tipo,trabajo,args:'',explicacion,
   ficha:{origen:'Job-Info',referencia:fichaArchivo+' · '+trabajo},...(campo?{campos:[campo]}:{})};
 }
 return {acciones,omitidos};
}
function generar(root=base){
 const read=p=>fs.readFileSync(path.join(root,p),'utf8');
 const c=JSON.parse(read('escritorio/catalogo-e46.json'));
 const ficha=JSON.parse(read(fichaArchivo));
 const {acciones,omitidos}=generarMotor(ficha,read('docs/tool32-ms43-ms42.md'),{sgbd:configSgbd.fijos.motor,sha256:configSgbd.variantes[configSgbd.fijos.motor]});
 c.modulos.motor.acciones=acciones;
 return {catalogo:c,omitidos};
}
if(require.main===module){
 try{const r=generar();process.stdout.write(JSON.stringify(r.catalogo,null,2)+'\n');}
 catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}
}
module.exports={generarMotor,generar};
