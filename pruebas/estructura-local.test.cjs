
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const paginas={'Banco.html':'banco','Codificacion.html':'codificacion','DME.html':'dme','Evaluacion.html':'evaluacion','Hardware.html':'hardware','Instalacion.html':'instalacion','Performance.html':'performance','Preparacion.html':'preparacion','TITÁN.html':'titan','Taller.html':'taller'};
test('páginas locales conservan sus enlaces antiguos sin publicar el servidor o el panel privado',async t=>{
 const server=require('../app/iniciar.cjs')({store:{},readState:async()=>assert.fail('Fuera de alcance'),workshop:{async action(data){
  assert.equal(data.modo,'demo');return {modo:'demo'};
 }}});
 t.after(()=>server.close());if(!server.listening)await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 for(const [antigua,nombre] of Object.entries(paginas)){
  const ruta='/paginas/'+nombre+'.html';
  const vieja=await fetch(base+'/'+encodeURIComponent(antigua),{redirect:'manual'});
  assert.equal(vieja.status,302,antigua);
  assert.equal(vieja.headers.get('location'),ruta);
  const nueva=await fetch(base+ruta);
  assert.equal(nueva.status,200,ruta);
  const html=await nueva.text();
  assert.equal(html,readFileSync(join(__dirname,'..',ruta),'utf8'));
  for(const [,script] of html.matchAll(/<script[^>]+src="([^"]+)"/g)){
   const asset=new URL(script,base+ruta);
   assert.equal(asset.origin,base);
   assert.equal((await fetch(asset)).status,200,asset.pathname);
  }
 }
 for(const ruta of ['/app/panel.html','/app/iniciar.cjs','/agente/panel.html','/agente/pasarela.cjs','/escritorio/bridge.cjs','/paginas/%2e%2e%2fapp%2fpanel.html']){
  const r=await fetch(base+ruta);assert.ok(r.status===403||r.status===404,ruta);
 }
 const panel=await (await fetch(base+'/')).text();
 const key=panel.match(/id="rev6-session">"([a-f0-9]{64})"/)[1];
 const headers={origin:base,'X-Session':key};
 for(const ruta of ['/demo/ident','/demo/fallos/0','/demo/fallos/1','/demo/fallos/3']){
  const r=await fetch(base+ruta,{method:'POST',headers});assert.equal(r.status,403,ruta);
 }
 const simulacion=await fetch(base+'/taller/accion',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({modo:'demo'})});
 assert.deepEqual(await simulacion.json(),{modo:'demo'});
});
