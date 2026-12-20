'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createInterface}=require('node:readline');
const entry=path.join(__dirname,'..','app/iniciar.cjs');
function temp(t){
 const b=fs.realpathSync(os.tmpdir()),d=fs.mkdtempSync(path.join(b,'titan-ventana-'));
 t.after(()=>{if(path.dirname(d)===b&&path.basename(d).startsWith('titan-ventana-'))fs.rmSync(d,{recursive:true,force:true});});return d;
}
test('lanzador nativo habla por pipe privado, abre el panel una vez y nunca emite el PIN',async t=>{
 const root=temp(t);
 const proc=spawn(process.execPath,[entry,'--agente-ventana'],{env:{...process.env,LOCALAPPDATA:root},windowsHide:true,stdio:['pipe','pipe','pipe']});
 t.after(async()=>{if(proc.exitCode===null){proc.kill();await once(proc,'close').catch(()=>{});}});
 const lines=createInterface({input:proc.stdout});
 const sent='789126';let all='',errors='';
 proc.stderr.on('data',x=>{errors+=x;});
 const frame=new Promise((ok,no)=>{
  const timer=setTimeout(()=>no(Error('No se recibió la notificación de inicio del lanzador.')),15000);
  lines.on('line',line=>{
   all+=line+'\n';
   if(line.startsWith('TITAN_AGENT_READY ')){clearTimeout(timer);ok(line.slice('TITAN_AGENT_READY '.length));}
  });
  proc.once('exit',()=>{clearTimeout(timer);no(Error('El servidor no inició.'));});
 });
 proc.stdin.end(sent+'\n');
 const addr=await frame;
 a.match(addr,/^http:\/\/127\.0\.0\.1:\d{1,5}\/agente\/panel\?clave=[a-f0-9]{64}$/);
 a.doesNotMatch(all+errors,new RegExp(sent));
 a.equal((await fetch(new URL('/agente/panel',addr))).status,403);
 a.equal((await fetch(addr)).status,200);
 a.equal((await fetch(addr)).status,403);
});
test('el modo nativo rechaza PIN corto y no entrega ninguna URL',async t=>{
 const p=spawn(process.execPath,[entry,'--agente-ventana'],{env:{...process.env,LOCALAPPDATA:temp(t)},windowsHide:true,stdio:['pipe','pipe','pipe']});
 let output='';
 p.stdout.on('data',x=>{output+=x;});
 p.stdin.end('4567\n');
 const [code]=await once(p,'close',{signal:AbortSignal.timeout(10000)});
 a.equal(code,1);
 a.equal(output,'');
});
