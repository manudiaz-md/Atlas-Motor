'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
test('el banco se abre desde el panel local sin llamar al vehículo',async t=>{
 const server=require('../app/iniciar.cjs')({
  store:{},readState:async()=>a.fail('No tocar hardware'),
  workshop:{async action(){a.fail('El banco de CSV no ejecuta trabajos')}}
 });
 t.after(()=>server.close());if(!server.listening)await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 const main=await (await fetch(url)).text();
 a.match(main,/href="\/paginas\/banco\.html"/);
 const page=await fetch(url+'/paginas/banco.html');a.equal(page.status,200);
 const html=await page.text();
 a.match(html,/banco-analisis\.js/i);
 a.match(html,/banco-ui\.js/i);
 a.doesNotMatch(html,/<script[^>]+src=["'](?:https?:)?\/\//i);
 for(const script of ['banco-analisis.js','banco-ui.js'])a.equal((await fetch(url+'/paginas/'+script)).status,200);
 const js=fs.readFileSync(path.join(__dirname,'..','paginas/banco-ui.js'),'utf8');
 a.doesNotMatch(js,/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(|navigator\.(?:serial|usb)\b|\/taller\/accion/);
});
test('el banco importa CSV guardado por el taller con unidades, no un formato inventado',t=>{
 const base=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(base,'titan csv banco '));
 t.after(()=>{if(path.dirname(root)===base&&path.basename(root).startsWith('titan csv banco '))fs.rmSync(root,{recursive:true,force:true});});
 const {guardarCSV}=require('../escritorio/almacen-rev6.cjs').makeStore({root});
 const epoch=Date.parse('2026-12-20T18:00:00Z');
 const canal=(clave,etiqueta,unidad,valor)=>({clave,etiqueta,unidad,valor});
 const muestras=Array.from({length:122},(_,i)=>({fecha:new Date(epoch+1000*i).toISOString(),lectura:[
  canal('RPM','Régimen del motor','rpm',752+i%3),
  canal('ECT','Temperatura de motor','°C',87),
  canal('VEL','Velocidad','km/h',0),
  canal('UB','Tensión','V',13.5)
 ]}));
 const ref=guardarCSV({modo:'demo',modulo:'motor',muestras});
 const r=require('../paginas/banco-analisis.js').analizar(fs.readFileSync(path.join(root,ref.archivo),'utf8'),'ralenti',{combustible:'95',entorno:'banco'});
 a.equal(r.muestras,muestras.length);a.equal(r.duracionS,121);a.equal(r.frecuenciaHz,1);
 a.equal(r.serie[0].rpm,752);a.equal(r.serie[0].temperatura,87);
 a.equal(r.serie[0].velocidad,0);a.equal(r.serie[0].tension,13.5);
});
