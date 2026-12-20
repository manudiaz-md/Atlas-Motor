'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
test('panel offline renderiza ejemplos sin invocar DME ni procesar HTML',async t=>{
 const start=require('../iniciar.cjs'),bridge=require('../escritorio/bridge.cjs');
 const driver=t.mock.method(bridge,'run',async()=>{throw Error('No debe llamarse')});
 const metadata=t.mock.method(bridge,'check',async()=>{throw Error('No debe llamarse')});
 const s=start();t.after(()=>s.close());if(!s.listening)await require('node:events').once(s,'listening');
 const origin='http://127.0.0.1:'+s.address().port;
 const page=await (await fetch(origin)).text();
 const els=Object.fromEntries(['ident','faults','update','report','demo-report','estado','pa','notice'].map(id=>[id,{textContent:'',disabled:false}]));
 const buttons=['/demo/ident','/demo/fallos/0','/demo/fallos/1','/demo/fallos/3'].map(demo=>({dataset:{demo}}));
 const script=page.match(/<script>([\s\S]+)<\/script>/)[1].replace(/update\.onclick\(\);\s*$/,'');
 const ctx=vm.createContext({document:{getElementById:id=>els[id],querySelectorAll:s=>s==='[data-demo]'?buttons:[]},
  fetch:(p,opts)=>fetch(origin+p,{...opts,headers:{...opts.headers,origin}})});
 vm.runInContext(script,ctx);
 for(let i=0;i<buttons.length;i++){
  await buttons[i].onclick();const report=els['demo-report'].textContent;
  if(i===0)a.match(report,/IDENT simulado[\s\S]*ID_BMW_NR/);
  else a.match(report,new RegExp('Fallos: '+[0,0,1,3][i]));
 }
 a.match(els['demo-report'].textContent,/Código 17 · Fallo ficticio 1[\s\S]*Frecuencia: 2[\s\S]*Tipo: Intermitente/);
 a.match(els['demo-report'].textContent,/Código 19 · Fallo ficticio 3/);
 a.match(page,/id="ident" disabled/);a.match(page,/id="faults" disabled/);
 a.equal(driver.mock.callCount(),0);a.equal(metadata.mock.callCount(),0);
 const key=page.match(/'X-Session':'([a-f0-9]{64})'/)[1];
 const spoof=await fetch(origin+'/demo/fallos/3',{method:'POST',headers:{origin,'X-Session':key},body:'{"origin":"vehiculo"}'});
 a.equal(spoof.status,403);
 assertSimulatedText(ctx);
});
function assertSimulatedText(ctx){
 const x=vm.runInContext('renderDemo({origin:"sintetico",verified:false,job:"FS_LESEN",F_ANZ_NR:1,faults:[{F_ORT_NR:17,F_ORT_TEXT:"<b>Texto literal</b>",F_HFK:1,F_VORHANDEN:0}]})',ctx);
 a.match(x,/<b>Texto literal<\/b>/);
 a.throws(()=>vm.runInContext('renderDemo({origin:"vehiculo",verified:true})',ctx),/no simulado/);
}

