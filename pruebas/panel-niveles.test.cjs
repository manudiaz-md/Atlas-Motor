'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const panel=read('app/panel.html');
test('tabla JSON cubre el inventario, documenta cada nivel y no autoriza escrituras',()=>{
 const d=JSON.parse(read('escritorio/taller-niveles.json'));
 const inventory=[...read('docs/inventario-e46-rev5.md').matchAll(/^\|([^|\n]+)\|[^|\n]*\|[^|\n]*\|[^|\n]*\|[^|\n]*\|$/gm)].map(x=>x[1]).slice(2);
 a.equal(inventory.length,10);
 a.deepEqual([...new Set(d.funciones.map(r=>r.inventario))].sort(),inventory.sort());
 a.deepEqual(d.niveles.map(r=>r.nivel),[0,1,2,3,4]);
 for(const r of d.funciones){
  a.ok(r.nivel===null||d.niveles.some(n=>n.nivel===r.nivel));a.ok(r.estado&&r.requisito);
  if(r.nivel===3)a.equal(r.reversionDemostrada,true);
  if(/FS_LOESCHEN|Reiniciar adaptaciones/.test(r.funcion)){a.equal(r.nivel,4);a.equal(r.estado,'Bloqueado');}
  if(r.inventario==='Cuadro servicio')a.equal(r.nivel,2);
  if(r.inventario==='Cuadro preferencias')a.equal(r.nivel,null);
 }
 const view=require('../escritorio/taller-vista.cjs');
 a.equal(read('docs/taller-niveles.md'),view.markdown());
 a.equal((view.html().match(/<td role="cell">/g)||[]).length,d.funciones.length*5);
 a.doesNotMatch(view.html(),/<(?:button|form|script)\b/);
});
test('las dos páginas muestran Panel Rev 5 solo en HTTP 127.0.0.1',()=>{
 for(const page of ['paginas/titan.html','paginas/taller.html']){
  const s=read(page);
  a.match(s,/<a href="\/" id="panel-rev5" hidden>Panel Rev 5<\/a>/);
  if(page==='paginas/taller.html')a.match(s,/<script src="panel-rev5\.js"><\/script>/);
  else a.equal(s.match(/<script id="panel-rev5-local">\n([\s\S]+?)<\/script>/)[1],read('paginas/panel-rev5.js'));
 }
 const source=read('paginas/panel-rev5.js');
 for(const url of ['file:///C:/TITAN.html','http://localhost:9000/','http://127.0.0.1.example.org/','https://127.0.0.1/','http://127.0.0.1:9000/Taller.html']){
  const link={hidden:true};vm.runInNewContext(source,{location:new URL(url),document:{getElementById:()=>link}});
  a.equal(!link.hidden,url.startsWith('http://127.0.0.1:9000/'));
 }
});

test('módulos en orden; codificar y mapas se hacen en TITÁN, sin mandar a otro programa',()=>{
 const nav=panel.match(/<nav class="module-nav"[^>]*>[\s\S]*?<\/nav>/)[0];
 a.deepEqual([...nav.matchAll(/<a href="([^"]+)">(.*?)<\/a>/g)].map(m=>[m[1],m[2].replace(/<[^>]+>/g, "")]),[
  ['#motor','Motor · DME Siemens'],
  ['#cuadro','Cuadro · IKE'],
  ['#dsc','Frenos · ABS/ASC/DSC'],
  ['#clima','Climatización · IHKA/IHKR'],
  ['#luces','Luces · LSZ'],
  ['#confort','Confort · GM5'],
  ['#airbag','Airbag · MRS'],
  ['#ews','Inmovilizador · EWS']
 ]);
 const coding=panel.match(/<section id="codificacion"[\s\S]*?<\/section>/)[0];
 a.deepEqual([...coding.matchAll(/<a class="icono-boton" href="#([^"]+)"/g)].map(m=>m[1]),['personalizar','componentes','llaves','actualizar-modulo','copias']);a.doesNotMatch(coding,/data-app|<(?:form|script)\b/);
 const flash=panel.match(/<section id="mapas"[\s\S]*?<\/section>/)[0];
 a.match(flash,/Mapas y rendimiento/);
 a.doesNotMatch(panel,/Mapas \(solo lectura\)/);
 a.doesNotMatch(flash,/<(?:form|script)\b|data-app|MS43X/i);
});
