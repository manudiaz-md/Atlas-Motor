'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const panel=read('escritorio/panel.html');
const allowed=['/estado','/demo/ident','/demo/fallos/0','/demo/fallos/1','/demo/fallos/3','/inpa','/ncs','/winkfp','/tool32'];
test('menú fijo con cinco destinos y Tool32 separado de programación',()=>{
 const nav=panel.match(/<nav[^>]*>[\s\S]+?<\/nav>/)[0];
 a.deepEqual([...nav.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(m=>m.slice(1)),[
  ['#motor','Motor MS43'],['#paso2','Paso 2 en Tool32'],['#niveles','Taller por niveles'],
  ['/TIT%C3%81N.html','Análisis local'],['#externas','Herramientas externas']
 ]);
 for(const id of ['motor','paso2','niveles','externas'])a.match(panel,new RegExp('<section id="'+id+'" tabindex="-1"'));
 a.match(panel,/position:sticky/);a.match(panel,/<a [^>]+href="\/Taller.html"/);
 a.match(panel,/<section id="paso2"[\s\S]*?data-app="tool32"[\s\S]*?<\/section>/);
 a.doesNotMatch(panel.match(/<details>[\s\S]*?<\/details>/)[0],/tool32/i);
 a.match(panel,/<button[^>]+id="ident" disabled/);a.match(panel,/<button[^>]+id="faults" disabled/);
 a.match(panel,/Bloqueado hasta el paso 2: falta confirmar JOB_STATUS y conjuntos en Tool32\./);
 a.doesNotMatch(panel,/No hace falta cargador/i);
});
test('todos los botones usan solo rutas admitidas, sin solicitudes reales',async()=>{
 const buttons=[...panel.matchAll(/<button\b([^>]*)>/g)].map(m=>{
  const attrs=Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(a=>a.slice(1)));
  const disabled=/\bdisabled\b/.test(m[1]);
  return {attrs,dataset:{demo:attrs['data-demo'],app:attrs['data-app'],notice:attrs['data-notice']},disabled};
 });
 a.equal(buttons.length,11);
 const ids=Object.fromEntries(buttons.filter(b=>b.attrs.id).map(b=>[b.attrs.id,b]));
 for(const id of ['report','estado','pa','demo-report','notice','tool32-notice'])ids[id]={textContent:''};
 const seen=[];
 const context=vm.createContext({
  document:{getElementById:id=>ids[id],querySelectorAll:s=>buttons.filter(b=>s==='[data-demo]'?b.dataset.demo:s==='[data-app]'?b.dataset.app:false)},
  fetch:async(url,opts)=>{seen.push(url);a.equal(opts.method,'POST');a.equal(Object.keys(opts.headers).join(','),'X-Session');
   return {ok:true,json:async()=>({message:'Ficticio',origin:'sintetico',verified:false,job:'IDENT',identity:{},k:false,pa:false,ok:false})};}
 });
 vm.runInContext(panel.match(/<script>([\s\S]+)<\/script>/)[1].replace(/update\.onclick\(\);\s*$/,''),context);
 for(const b of buttons){
  if(b.attrs.id==='ident'||b.attrs.id==='faults'){a.equal(b.disabled,true);a.equal(b.onclick,undefined);continue;}
  a.equal(typeof b.onclick,'function');await b.onclick();
 }
 a.deepEqual(seen.sort(),[...allowed].sort());
 await a.rejects(vm.runInContext("api('/dme/ident')",context),/Ruta no permitida/);
 a.equal(seen.length,allowed.length);
});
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
 for(const page of ['TITÁN.html','Taller.html']){
  const s=read(page);
  a.match(s,/<a href="\/" id="panel-rev5" hidden>Panel Rev 5<\/a>/);
  if(page==='Taller.html')a.match(s,/<script src="panel-rev5\.js"><\/script>/);
  else a.equal(s.match(/<script id="panel-rev5-local">\n([\s\S]+?)<\/script>/)[1],read('panel-rev5.js'));
 }
 const source=read('panel-rev5.js');
 for(const url of ['file:///C:/TITAN.html','http://localhost:9000/','http://127.0.0.1.example.org/','https://127.0.0.1/','http://127.0.0.1:9000/Taller.html']){
  const link={hidden:true};vm.runInNewContext(source,{location:new URL(url),document:{getElementById:()=>link}});
  a.equal(!link.hidden,url.startsWith('http://127.0.0.1:9000/'));
 }
});
test('el servidor inserta la tabla sin añadir un POST ni ejecutar EDIABAS',async t=>{
 const bridge=require('../escritorio/bridge.cjs');
 const run=t.mock.method(bridge,'run',async()=>a.fail('No ejecutar trabajos'));
 const check=t.mock.method(bridge,'check',async()=>a.fail('No ejecutar EDIABAS'));
 const s=require('../iniciar.cjs')();t.after(()=>s.close());if(!s.listening)await require('node:events').once(s,'listening');
 const root='http://127.0.0.1:'+s.address().port;
 const page=await (await fetch(root)).text();
 a.match(page,/aria-label="Funciones inventariadas del E46"/);a.doesNotMatch(page,/__TALLER_NIVELES__/);
 const js=await fetch(root+'/panel-rev5.js');a.equal(js.status,200);
 for(const href of ['/TIT%C3%81N.html','/Taller.html'])a.match(await(await fetch(root+href)).text(),/id="panel-rev5" hidden/);
 a.equal(run.mock.callCount(),0);a.equal(check.mock.callCount(),0);
});
